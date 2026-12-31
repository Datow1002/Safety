const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const browserName = process.env.BROWSER || 'chromium';
const engine = require('playwright')[browserName];
const index = path.join(__dirname, '..', 'index.html');
const url = 'https://tbm.invalid/Safety/';
let browser;

before(async () => {
  browser = await engine.launch({ executablePath: process.env.BROWSER_PATH || undefined });
});
after(async () => browser?.close());

async function planFixture(t, { desktop = false } = {}) {
  const errors = [];
  const context = await browser.newContext({
    viewport: desktop ? { width: 1280, height: 900 } : { width: 390, height: 844 },
    deviceScaleFactor: desktop ? 1 : 2,
    hasTouch: !desktop,
    isMobile: !desktop,
    locale: 'zh-TW',
    timezoneId: 'Asia/Taipei',
  });
  context.on('page', p => {
    p.setDefaultTimeout(10000);
    p.on('pageerror', e => errors.push(e.message + ' ' + e.stack));
  });
  await context.route('**/*', async r => {
    const parsed = new URL(r.request().url());
    if (parsed.origin === 'https://tbm.invalid') return r.fulfill({ path: index, contentType: 'text/html' });
    return r.abort();
  });
  t.after(async () => {
    await context.close();
    assert.deepEqual(errors, []);
  });
  const p = await context.newPage();
  await p.goto(url);
  await p.waitForFunction(() => window.currentMeeting && document.getElementById('hazardPresetsGrid').childElementCount > 0);
  await p.evaluate(() => {
    const project = {
      id: 'site-assist',
      name: '南科廠房機電工程',
      client: '範例業主',
      contractors: ['甲機電工程', '乙吊掛工程'],
      pmEmail: 'lead@example.test',
      pmName: '王主任',
      members: [{ name: '王主任', email: 'lead@example.test' }, { name: '陳工安', email: 'safety@example.test' }],
    };
    const rows = new Map();
    window.qaPlanRows = rows;
    const root = {
      get: async () => ({ exists: true, data: () => project }),
      collection: () => ({
        doc: id => ({ id, get: async () => ({ id, exists: rows.has(id), data: () => rows.get(id), metadata: { fromCache: false, hasPendingWrites: false } }) }),
        where: () => ({ get: async () => ({ docs: [] }) }),
      }),
    };
    const db = {
      collection: () => ({ doc: () => root }),
      runTransaction: async fn => fn({ get: ref => ref.get(), set: (ref, data) => rows.set(ref.id, data) }),
    };
    window.firebase = { apps: [{}], firestore: () => db };
    Object.assign(enterpriseState, {
      plan: 'enterprise',
      user: { uid: 'pm', email: project.pmEmail, name: '王主任' },
      projects: [project],
      selectedProjectId: project.id,
      plans: [],
      permits: [],
      qualifications: [],
    });
    switchTab(5);
    setEnterpriseSubTab('plans');
  });
  return p;
}

test('P0: quick period presets, control chips, risk step/owner fill, 3x3 single-tap matrix, and clone-as-new-plan', async t => {
  const p = await planFixture(t, { desktop: true });
  await p.locator('.plan-types button[onclick*="lifting"]').click();
  const modal = p.locator('dialog.work-plan-dialog[open]');
  await modal.waitFor();

  // Basic quick tools: datalist + period preset
  assert.ok(await modal.locator('[name=contractor]').getAttribute('list'));
  assert.ok(await modal.locator('[name=manager]').getAttribute('list'));
  await modal.locator('[data-period-preset=today]').click();
  assert.match(await modal.locator('[name=period]').inputValue(), /^\d{4}\/\d{2}\/\d{2} 08:00–17:00$/);

  // Control chips start empty and append without duplication
  assert.equal(await modal.locator('[name=controls]').inputValue(), '');
  await modal.locator('[data-control-chip="0"]').click();
  await modal.locator('[data-control-chip="1"]').click();
  const controlsVal = await modal.locator('[name=controls]').inputValue();
  assert.match(controlsVal, /一機三證/);
  assert.match(controlsVal, /強風/);
  assert.equal(await modal.locator('[data-control-chip="0"]').getAttribute('aria-pressed'), 'true');
  await modal.locator('[data-control-chip="0"]').click();
  assert.equal(await modal.locator('[name=controls]').inputValue(), controlsVal, 're-clicking chip does not duplicate');

  // Risk quick tools: fill steps (only empty), fill owners, 3x3 single-tap matrix
  await modal.locator('[name=risk0]').first().fill('工程師自訂步驟');
  await modal.locator('[data-risk-fill-steps]').click();
  assert.equal(await modal.locator('[name=risk0]').first().inputValue(), '工程師自訂步驟', 'does not overwrite filled step');
  assert.equal(await modal.locator('[name=risk0]').nth(1).inputValue(), '吊車定位與支腿確認');

  await modal.locator('[data-risk-fill-owners]').click();
  assert.equal(await modal.locator('[name=risk5]').first().inputValue(), '王主任');

  const firstBefore = modal.locator('[data-stage=risk2]').first();
  await firstBefore.locator('[data-risk-l="2"][data-risk-s="3"]').click();
  assert.equal(await firstBefore.locator('select[name=risk2L]').inputValue(), '2');
  assert.equal(await firstBefore.locator('select[name=risk2S]').inputValue(), '3');
  assert.match(await firstBefore.locator('output').innerText(), /高（L2×S3＝6）/);
  assert.equal(await firstBefore.locator('[data-risk-l="2"][data-risk-s="3"]').getAttribute('aria-pressed'), 'true');

  // Sync reverse direction (select -> quick grid highlight)
  await firstBefore.locator('select[name=risk2L]').selectOption('1');
  await firstBefore.locator('select[name=risk2S]').selectOption('2');
  assert.equal(await firstBefore.locator('[data-risk-l="1"][data-risk-s="2"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await firstBefore.locator('[data-risk-l="2"][data-risk-s="3"]').getAttribute('aria-pressed'), 'false');

  await modal.getByRole('button', { name: '關閉', exact: true }).click();
  await modal.waitFor({ state: 'hidden' });

  // Seed an approved lifting plan with actual measurements & scores, then clone it
  await p.evaluate(() => {
    const approved = {
      id: 'PL-OLD1-R01',
      root: 'PL-OLD1',
      revision: 1,
      type: 'lifting',
      title: '吊掛作業計畫書',
      status: 'approved',
      task: 'A棟冰水主機吊裝',
      location: 'A棟3樓機房',
      contractor: '甲機電工程',
      period: '2026/12/01 08:00–17:00',
      manager: '王主任',
      recipient: '範例業主',
      procedure: '1. 進場確認\n2. 吊裝定位',
      controls: '強風立即停吊。',
      criteria: '參考職安署矩陣',
      emergency: '舊案應變文字',
      riskMethod: 'matrix',
      risks: [{ values: ['吊運', '吊索斷裂', '高（L2×S3＝6）', '雙重檢點', '低（L1×S2＝2）', '王主任'] }],
      details: [
        { section: 'machines', id: 'M01', key: 'name', label: 'M01｜機具名稱／識別', value: '50T 吊車' },
        { section: 'machines', id: 'M01', key: '起重機型式、規格及車號', label: 'M01｜起重機型式、規格及車號', value: 'KATO 50T' },
        { section: 'cargo', id: 'L01', key: 'name', label: 'L01｜吊物名稱及尺寸', value: '冰水主機' },
        { section: 'cargo', id: 'L01', key: '吊物重量（kg）', label: 'L01｜吊物重量（kg）', value: '2400' },
        { section: 'operations', id: 'W01', key: 'name', label: 'W01｜工況名稱／識別', value: '主吊運' },
        { section: 'operations', id: 'W01', key: 'machineRef', ref: 'M01', label: 'W01｜機具', value: 'M01' },
        { section: 'operations', id: 'W01', key: 'cargoRef', ref: 'L01', qty: '1', label: 'W01｜物件', value: 'L01' },
        { section: 'operations', id: 'W01', key: '作業半徑（m）', label: 'W01｜作業半徑（m）', value: '12' },
        { section: 'operations', id: 'W01', key: '該工況額定荷重（kg）', label: 'W01｜該工況額定荷重（kg）', value: '5000' },
        { section: 'operations', id: 'W01', key: '含吊具總吊重（kg）', label: 'W01｜含吊具總吊重（kg）', value: '2600' },
      ],
      diagram: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      attachments: [],
      plannerInk: 'data:image/png;base64,AAA',
      reviewInk: 'data:image/png;base64,BBB',
      updatedAt: Date.now(),
    };
    qaPlanRows.set(approved.id, approved);
    enterpriseState.plans = [approved];
    renderEnterpriseWorkspace();
  });

  const row = p.locator('.permit-row').filter({ hasText: 'PL-OLD1-R01' });
  await row.getByRole('button', { name: '複製另開新計畫', exact: true }).click();
  await modal.waitFor();

  assert.equal(await modal.locator('[data-plan-cloned-from="PL-OLD1-R01"]').count(), 1);
  assert.equal(await modal.locator('[name=task]').inputValue(), 'A棟冰水主機吊裝');
  assert.equal(await modal.locator('[name=controls]').inputValue(), '強風立即停吊。');
  // Location, period, numeric measurements, risk scores, diagram & signatures must be cleared
  assert.equal(await modal.locator('[name=location]').inputValue(), '');
  assert.equal(await modal.locator('[name=period]').inputValue(), '');
  assert.equal(await modal.locator('[name=detail1]').inputValue(), '');
  assert.equal(await modal.locator('[name=detail3]').inputValue(), '');
  assert.equal(await modal.locator('[name=detail5]').inputValue(), '');
  assert.equal(await modal.locator('[name=detail6]').inputValue(), '');
  assert.equal(await modal.locator('[name=risk2L]').first().inputValue(), '');
  assert.equal(await modal.locator('[name=risk4S]').first().inputValue(), '');
  assert.equal(await modal.locator('[name=diagram]').evaluate(el => el.required), true);
  assert.equal(await modal.locator('canvas[data-ink=true]').count(), 0);
  // Same-type approved plan also selectable in source picker
  assert.equal(await modal.locator('[data-work-source-id] option[value="PL-OLD1-R01"]').count(), 1);
});

test('P1 & P2: project emergency preset, stay-open cloud draft, local autosave recovery, smooth ledger attach, annotator & template JSON', async t => {
  const p = await planFixture(t, { desktop: true });

  // Seed one qualification with real PDF evidence in mock Firestore so we can test smooth reuse & 1-click PDF attach + stay-open draft save
  await p.evaluate(async () => {
    const rawPdf = new TextEncoder().encode('%PDF-1.4\n%test-qual-pdf');
    const sha256 = await workPlanPdfHash(rawPdf);
    const fileId = 'PDF-' + 'b'.repeat(32);
    const qualId = 'QL-' + 'a'.repeat(32);
    const qual = {
      id: qualId,
      kind: QUALIFICATION_KIND,
      type: QUALIFICATION_TYPE,
      status: 'qualification',
      category: 'person',
      name: '林吊掛手',
      company: '甲機電工程',
      detail: '吊掛作業人員',
      phone: '0912-345-678',
      cert1No: 'RIG-2026-01',
      cert1Expiry: '2099-12-31',
      cert1Ref: '正本存工務所',
      version: 1,
      disabled: false,
      attachments: [{
        kind: WORK_PLAN_PDF_KIND,
        fileId,
        name: '林吊掛手證照.pdf',
        size: rawPdf.length,
        sha256,
        parts: 1,
      }],
    };
    const chunk = {
      kind: WORK_PLAN_PDF_CHUNK_KIND,
      fileId,
      index: 0,
      parts: 1,
      data: bytesToBase64(rawPdf),
      planId: qualId,
      status: 'pending',
      submittedBy: 'lead@example.test',
    };
    qaPlanRows.set(qualId, qual);
    qaPlanRows.set(fileId + '-00', chunk);
    enterpriseState.qualifications = [qual];
  });

  await p.locator('.plan-types button[onclick*="hotwork"]').click();
  const modal = p.locator('dialog.work-plan-dialog[open]');
  await modal.waitFor();

  // 1. Project emergency preset save & reuse
  await modal.locator('[data-plan-emergency-toggle]').click();
  assert.equal(await modal.locator('[data-plan-emergency-field=site]').inputValue(), '', 'opt-in only, starts empty');
  await modal.locator('[data-plan-emergency-field=site]').fill('王主任 0911-111-111');
  await modal.locator('[data-plan-emergency-field=rescue]').fill('急救員陳工安');
  await modal.locator('[data-plan-emergency-field=route]').fill('北門集合點→奇美醫院');
  await modal.locator('[data-plan-emergency-field=branch]').fill('現場隔離與通報分工');
  await modal.locator('[data-plan-emergency-field=follow]').fill('工安組調查改善');
  await modal.locator('[data-plan-emergency-field=resources]').fill('B1滅火器與急救箱');
  await modal.locator('[data-plan-emergency-save-preset]').click();
  assert.match(await modal.locator('[data-plan-emergency-status]').innerText(), /已存為本專案常用應變底稿/);

  // 2. Diagram annotator injects valid JPEG file into input[name=diagram]
  await modal.locator('[data-plan-diagram-annotate]').click();
  const ann = p.locator('dialog.plan-annotator-dialog[open]');
  await ann.waitFor();
  await ann.locator('[data-ann-stamp="警戒區"]').click();
  const box = await ann.locator('[data-ann-canvas]').boundingBox();
  await p.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.4);
  await ann.locator('[data-ann-apply]').click();
  await ann.waitFor({ state: 'hidden' });
  assert.equal(await modal.locator('[name=diagram]').evaluate(el => el.files.length), 1);
  assert.equal(await modal.locator('[name=diagram]').evaluate(el => el.files[0].type), 'image/jpeg');

  // 3. Qualification smooth reuse (no confirm popup) + undo + quick-attach PDF
  const hotPerson = modal.locator('[data-person-role="動火人員"]');
  const qualId = await p.evaluate(() => enterpriseState.qualifications[0].id);
  await hotPerson.locator('[data-qualification-pick=person]').selectOption(qualId);
  assert.equal(await hotPerson.locator('[data-person-part=name]').inputValue(), '林吊掛手');
  assert.equal(await hotPerson.locator('.plan-qual-feedback').count(), 1);
  await hotPerson.locator('[data-qual-quick-attach]').click();
  assert.equal(await modal.locator('[data-qualification-file]').first().isChecked(), true);
  await hotPerson.locator('[data-qual-undo]').click();
  assert.equal(await hotPerson.locator('[data-person-part=name]').inputValue(), '');

  // 4. Stay-open cloud draft save twice cleanly increments draftVersion without closing modal
  await modal.locator('[name=task]').fill('B棟管路焊接草稿');
  await modal.locator('[data-plan-draft-continue]').click();
  await p.waitForFunction(() => [...qaPlanRows.values()].some(r => r.task === 'B棟管路焊接草稿' && r.draftVersion === 1));
  assert.equal(await modal.isVisible(), true, 'stay-open draft keeps editor open');
  await modal.locator('[name=task]').fill('B棟管路焊接草稿v2');
  await modal.locator('[data-plan-draft-continue]').click();
  await p.waitForFunction(() => [...qaPlanRows.values()].some(r => r.task === 'B棟管路焊接草稿v2' && r.draftVersion === 2));
  assert.equal(await modal.isVisible(), true);

  // 5. Cross-project JSON template import
  await modal.locator('[data-plan-template-transfer] summary').click();
  p.once('dialog', d => d.accept());
  const tpl = JSON.stringify({
    kind: 'safesite-plan-template-v1',
    type: 'hotwork',
    procedure: '1. 匯入範本工序\n2. 完工復查',
    controls: '匯入停工條件測試',
    risks: [['動火前', '火花飛濺', '鋪設防火毯']],
  });
  await modal.locator('[data-plan-tpl-import]').setInputFiles({
    name: 'tpl.json',
    mimeType: 'application/json',
    buffer: Buffer.from(tpl),
  });
  await p.waitForFunction(() => document.querySelector('[name=controls]')?.value === '匯入停工條件測試');
  assert.equal(await modal.locator('[name=risk0]').first().inputValue(), '動火前');
  assert.equal(await modal.locator('[name=risk2L]').first().inputValue(), '');

  await modal.getByRole('button', { name: '關閉', exact: true }).click();
  await modal.waitFor({ state: 'hidden' });

  // 6. Open a fresh plan of another trade (height) -> 1-click load project emergency preset + test local autosave recovery
  await p.locator('.plan-types button[onclick*="height"]').click();
  await modal.waitFor();
  await modal.locator('[data-plan-emergency-toggle]').click();
  await modal.locator('[data-plan-emergency-load-preset]').click();
  assert.equal(await modal.locator('[data-plan-emergency-field=site]').inputValue(), '王主任 0911-111-111');
  assert.equal(await modal.locator('[data-plan-emergency-field=route]').inputValue(), '北門集合點→奇美醫院');

  // Trigger local autosave (wait >2.1s debounce), close without saving, reopen and verify opt-in recovery banner
  await modal.locator('[name=task]').fill('高處風管未存草稿');
  await p.waitForTimeout(2300);
  await modal.getByRole('button', { name: '關閉', exact: true }).click();
  await modal.waitFor({ state: 'hidden' });

  await p.locator('.plan-types button[onclick*="height"]').click();
  await modal.waitFor();
  assert.equal(await modal.locator('[name=task]').inputValue(), '', 'never silently overwrites before click');
  assert.equal(await modal.locator('[data-plan-autosave-recovery]').count(), 1);
  await modal.locator('[data-autosave-restore]').click();
  assert.equal(await modal.locator('[name=task]').inputValue(), '高處風管未存草稿');
});

test('audit repair: rapid close restores exact transport and hazard topology, including deleted indices', async t=>{
  const p=await planFixture(t,{desktop:true});
  const modal=p.locator('dialog.work-plan-dialog[open]');
  await p.locator('.plan-types button[onclick*="lifting"]').click();
  await modal.waitFor();
  await modal.locator('[data-transport-add=machines]').click();
  await modal.locator('[data-transport-add=machines]').click();
  await modal.locator('[name=detailTransportM03Name]').fill('第三台機具');
  p.once('dialog',d=>d.accept());
  await modal.locator('[data-transport-id=M02] [data-transport-remove]').click();
  await modal.locator('[data-transport-add=cargo]').click();
  await modal.locator('[name=detailTransportW01Machine]').selectOption('M03');
  await modal.locator('[data-transport-link-add]').first().click();
  await modal.locator('[name=detailTransportW01Cargo1]').selectOption('L02');
  await modal.locator('[name=detailTransportW01Qty1]').fill('4');
  await modal.locator('[data-transport-link="0"] [data-transport-unlink]').first().click();
  const count=await modal.locator('.risk-lines > fieldset').count();
  await modal.locator('.risk-lines > fieldset').last().getByRole('button',{name:'移除此步驟'}).click();
  await modal.locator('[name=task]').fill('最後一秒輸入');
  await modal.getByRole('button',{name:'關閉',exact:true}).click();
  await modal.waitFor({state:'hidden'});
  await p.locator('.plan-types button[onclick*="lifting"]').click();
  await modal.locator('[data-autosave-restore]').click();
  assert.equal(await modal.locator('[name=task]').inputValue(),'最後一秒輸入');
  assert.deepEqual(await modal.locator('[data-transport-card=machines]').evaluateAll(es=>es.map(e=>e.dataset.transportId)),['M01','M03']);
  assert.equal(await modal.locator('[name=detailTransportM03Name]').inputValue(),'第三台機具');
  assert.equal(await modal.locator('[name=detailTransportW01Machine]').inputValue(),'M03');
  assert.equal(await modal.locator('[name=detailTransportW01Cargo1]').inputValue(),'L02');
  assert.equal(await modal.locator('[name=detailTransportW01Qty1]').inputValue(),'4');
  assert.equal(await modal.locator('[data-transport-link="0"]').count(),0);
  assert.equal(await modal.locator('.risk-lines > fieldset').count(),count-1);
});

test('audit repair: consecutive cloud draft replacement preserves new attachments and rekeys subsequent local edits', async t=>{
  const p=await planFixture(t,{desktop:true});
  const modal=p.locator('dialog.work-plan-dialog[open]');
  await p.locator('.plan-types button[onclick*="hotwork"]').click();
  const upload=async name=>modal.locator('[name=attachments]').setInputFiles({name,mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\n%'+name)});
  await modal.locator('[name=task]').fill('附件替換測試');
  await upload('first.pdf');
  await modal.locator('[data-plan-draft-continue]').click();
  await p.waitForFunction(()=>[...qaPlanRows.values()].some(r=>r.draftVersion===1&&r.task==='附件替換測試'));
  await modal.locator('[name=removeFiles]').check();
  await upload('replacement.pdf');
  await modal.locator('[data-plan-draft-continue]').click();
  await p.waitForFunction(()=>[...qaPlanRows.values()].some(r=>r.draftVersion===2));
  assert.equal(await modal.locator('[name=removeFiles]').isChecked(),false);
  await modal.locator('[data-plan-draft-continue]').click();
  await p.waitForFunction(()=>[...qaPlanRows.values()].some(r=>r.draftVersion===3));
  const result=await p.evaluate(()=>[...qaPlanRows.values()].find(r=>r.draftVersion===3));
  assert.equal(result.attachments.length,1);
  assert.equal(result.attachments[0].name,'replacement.pdf');
  await modal.locator('[name=task]').fill('雲端暫存後的本機變更');
  await modal.getByRole('button',{name:'關閉',exact:true}).click();
  await modal.waitFor({state:'hidden'});
  const key=await p.evaluate(id=>Object.keys(localStorage).find(k=>k.startsWith('safesite_plan_autosave_v1:')&&k.endsWith('|'+id)),result.id);
  assert.ok(key,'local recovery follows saved cloud ID');
  assert.equal(await p.evaluate(key=>JSON.parse(localStorage.getItem(key)).snapshot.draftFields.task[0],key),'雲端暫存後的本機變更');
});

test('audit repair: oversized import is atomic, exports disclose free text, clone drops actual detail and local account cleanup',async t=>{
  const p=await planFixture(t,{desktop:true});
  const modal=p.locator('dialog.work-plan-dialog[open]');
  await p.locator('.plan-types button[onclick*="height"]').click();
  await modal.locator('[name=controls]').fill('原本防護措施');
  await modal.locator('[data-plan-template-transfer] summary').click();
  const upload=async payload=>modal.locator('[data-plan-tpl-import]').setInputFiles({name:'test.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({kind:'safesite-plan-template-v1',type:'height',...payload}))});
  await upload({controls:'x'.repeat(651),risks:[['A','B','C']]});
  await p.waitForFunction(()=>document.querySelector('[data-plan-tpl-status]')?.textContent.includes('超過'));
  assert.equal(await modal.locator('[name=controls]').inputValue(),'原本防護措施');
  await upload({controls:'不同文字',risks:Array.from({length:21},()=>['A','B','C'])});
  await p.waitForFunction(()=>document.querySelector('[data-plan-tpl-status]')?.textContent.includes('超限'));
  assert.equal(await modal.locator('[name=controls]').inputValue(),'原本防護措施');
  assert.match(await modal.locator('[data-plan-template-transfer]').innerText(),/自由文字可能含姓名、電話/);
  const cloned=await p.evaluate(()=>clonePlanSourcePayload({manager:'舊負責人',emergency:'舊聯絡',details:[{label:'作業高度與位置',value:'3.5m'},{label:'作業人員',value:'舊姓名'},{label:'防墜設施配置與檢查',value:'已查驗'}],risks:[{values:['步驟','危害','高','措施','低','舊負責人']}]},'height'));
  assert.deepEqual(cloned.details.map(x=>x.value),['','','']);
  assert.equal(cloned.manager,'');assert.equal(cloned.emergency,'');assert.equal(cloned.risks[0][5],'');
  await p.evaluate(()=>{localStorage.setItem(planAutosaveKey(enterpriseState.projects[0],enterpriseState.user,'height',''),'{}');localStorage.setItem(planEmergencyPresetKey(enterpriseState.projects[0],enterpriseState.user),'{}');});
  assert.equal(await p.evaluate(()=>hasFieldDrafts()),true);
  await p.evaluate(async()=>{await clearPreviousWorkspace();});
  assert.equal(await p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('safesite_plan_')).length),0);
});

test('audit repair: live A4 and annotator use the saved diagram while keeping editor open', async t=>{
  const p=await planFixture(t,{desktop:true});
  const modal=p.locator('dialog.work-plan-dialog[open]');
  await p.locator('.plan-types button[onclick*="hotwork"]').click();
  await modal.locator('[name=task]').fill('配置圖預覽測試');
  await modal.locator('[data-plan-diagram-annotate]').click();
  let ann=p.locator('dialog.plan-annotator-dialog[open]');
  await ann.locator('[data-ann-stamp="警戒區"]').click();
  const box=await ann.locator('[data-ann-canvas]').boundingBox();
  await p.mouse.click(box.x+box.width*.4,box.y+box.height*.4);
  await ann.locator('[data-ann-apply]').click();
  await ann.waitFor({state:'hidden'});
  await modal.locator('[data-plan-draft-continue]').click();
  await p.waitForFunction(()=>[...qaPlanRows.values()].some(r=>r.draftVersion===1&&r.diagram));
  const saved=await p.evaluate(()=>[...qaPlanRows.values()].find(r=>r.draftVersion===1).diagram);
  assert.ok(saved.startsWith('data:image/'));
  assert.equal(await modal.locator('[name=diagram]').evaluate(el=>el.files.length),0);
  await p.evaluate(()=>{window.qaPreviewFallbacks=[];const original=livePreviewImage;livePreviewImage=(file,fallback,compress)=>{window.qaPreviewFallbacks.push(fallback);return original(file,fallback,compress);};});
  const preview=modal.locator('.work-live-preview-toggle,.work-mobile-paper-toggle');
  if(await preview.evaluate(el=>el.getAttribute('aria-expanded')!=='true'))await preview.click();
  await p.waitForFunction(saved=>qaPreviewFallbacks.includes(saved),saved);
  // A saved diagram remains the source when annotating a second time.
  await modal.locator('[data-plan-diagram-annotate]').click();
  ann=p.locator('dialog.plan-annotator-dialog[open]');
  await ann.waitFor();
  await p.waitForTimeout(250);
  const pixel=await ann.locator('[data-ann-canvas]').evaluate(el=>Array.from(el.getContext('2d').getImageData(0,0,el.width,el.height).data).some((v,i,a)=>i%4===0&&v>120&&a[i+1]<100&&a[i+2]<100));
  assert.ok(pixel,'saved red stamp is rendered on annotator background');
});
