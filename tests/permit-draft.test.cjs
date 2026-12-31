const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const browserName = process.env.BROWSER || 'chromium';
const engine = require('playwright')[browserName];
const index = path.join(__dirname, '..', 'index.html');
const url = 'https://tbm.invalid/Safety/';
const mobile = { width: 390, height: 844 };
let browser;
before(async () => {
  browser = await engine.launch({ executablePath: process.env.BROWSER_PATH || undefined });
});
after(async () => browser?.close());

async function fixture(t, opts = {}) {
  const errors = [];
  const context = await browser.newContext({
    viewport: mobile,
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    locale: 'zh-TW',
    timezoneId: 'Asia/Taipei',
  });
  const state = { brief: null, briefEtag: 'null_etag', etagSeq: 0, sigs: {}, indexes:{}, calls: [], ...opts };
  await context.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
    window.relayIdentity=async(host,expected)=>({uid:expected||(host?'test-host':'test-guest'),token:host?'host-token':'guest-token'});
  },{capture:true,once:true}));
  context.on('page', (p) => {
    p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => errors.push(e.message + ' ' + e.stack));
  });
  await context.route('**/*', async (r) => {
    const request = r.request();
    const parsed = new URL(request.url());
    if (parsed.origin === 'https://tbm.invalid') return r.fulfill({ path: index, contentType: 'text/html' });
    if (!parsed.hostname.endsWith('firebasedatabase.app')) return r.abort();
    state.calls.push([request.method(), parsed.pathname]);
    const brief = parsed.pathname.includes('/tbm_briefs/');
    const action = request.method();
    const response = (payload, status = 200, extraHeaders = {}) =>
      r.fulfill({
        json: payload,
        status,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'PUT, GET, DELETE, OPTIONS',
          'access-control-allow-headers': 'content-type, x-firebase-etag, if-match',
          'access-control-expose-headers': 'ETag',
          ...extraHeaders,
        },
      });
    if (action === 'OPTIONS') return response({});
    if(parsed.pathname.includes('/tbm_relay_index/')){
      const key=parsed.pathname; if(action==='PUT'){state.indexes[key]=request.postDataJSON();return response(state.indexes[key],200,{ETag:'index'});}if(action==='DELETE'){delete state.indexes[key];return response(null,200,{ETag:'index'});}return response(state.indexes[key]||null,200,{ETag:'index'});
    }
    if (state.fail || (!brief && action === 'PUT' && state.rejectUpload)) return response({}, 403);
    if (action === 'PUT') {
      const data = request.postDataJSON();
      if (brief) {
        const ifMatch = request.headers()['if-match'];
        if (ifMatch && ifMatch !== state.briefEtag) {
          return response(state.brief, 412, { ETag: state.briefEtag });
        }
        state.brief = data;
        state.briefEtag = `etag_${++state.etagSeq}`;
        return response(data, 200, { ETag: state.briefEtag });
      }
      state.sigs[data.id] = data;
      return response(data);
    }
    if (action === 'DELETE') {
      if (brief) {
        state.brief = null;
        state.briefEtag = 'null_etag';
      } else {
        delete state.sigs[path.basename(parsed.pathname, '.json')];
      }
      return response(null);
    }
    return response(brief ? state.brief : state.sigs, 200, brief ? { ETag: state.briefEtag } : {});
  });
  t.after(async () => {
    await context.close();
    assert.deepEqual(errors, []);
  });
  const host = await context.newPage();
  if (opts.legacy)
    await host.addInitScript(
      (data) => localStorage.setItem('tbm_current_meeting_v5', JSON.stringify(data)),
      opts.legacy
    );
  await host.goto(url);
  await host.waitForFunction(
    () => window.currentMeeting && document.getElementById('hazardPresetsGrid').childElementCount > 0
  );
  return { context, host, state };
}
async function setup(p) {
  for (const [field, value] of Object.entries({
    ProjectName: '冰水泵停機檢修',
    Location: 'B1 機房',
    Contractor: "Lee's 工程",
    Host: '測試主持人',
    WorkSummary: '隔離冰水泵並更換軸封',
  }))
    await p.fill('#input' + field, value);
  await p.selectOption('#inputWeather', '室內');
  await p.locator('#hazardPresetsGrid button').first().click();
  const checks = p.locator('#preChecksContainer select');
  for (let i = 0; i < 4; i++) await checks.nth(i).selectOption(i === 1 ? 'na' : 'ok');
  assert.equal(await p.evaluate(() => meetingAudit(window.currentMeeting).briefing?.detail || ''), '');
}
async function ink(p, id) {
  const target = p.locator('#' + id);
  // Commit any focused form field before handwriting and wait for the scrollable dialog
  // to expose the actual drawing surface; never draw at stale off-screen coordinates.
  if(id.startsWith('permit-')) {
    await target.evaluate(el=>{
      if(document.activeElement instanceof HTMLElement) document.activeElement.blur();
      el.scrollIntoView({block:'center',inline:'center',behavior:'instant'});
    });
    await p.waitForFunction(id=>{
      const el=document.getElementById(id),r=el?.getBoundingClientRect();
      if(!r)return false;
      if(document.elementFromPoint(r.x+r.width*.15,r.y+r.height*.38)===el)return true;
      // Re-center only if a pending keyboard/form reflow moved the pad away.
      // Keep the real hit-test, rather than forcing a click through another element.
      el.scrollIntoView({block:'center',inline:'center',behavior:'instant'});
      return false;
    },id);
  } else await target.scrollIntoViewIfNeeded();
  await p.waitForTimeout(140);
  const r = await target.boundingBox();
  assert.ok(r.width > 100 && r.height > 70);
  await p.mouse.move(r.x + r.width * 0.15, r.y + r.height * 0.38);
  await p.mouse.down();
  for (const [x, y] of [
    [0.27, 0.7],
    [0.5, 0.25],
    [0.68, 0.65],
    [0.84, 0.44],
  ])
    await p.mouse.move(r.x + r.width * x, r.y + r.height * y, { steps: 4 });
  await p.mouse.up();
  if(id.startsWith('permit-')) assert.equal(await target.getAttribute('data-ink'),'true','pointer handwriting captured on the correct pad');
}
async function expandedInk(p,id,{rotate=false}={}) {
  const target=p.locator('#'+id), opener=target.locator('..').locator('[data-expand-signature]');
  assert.equal(await opener.count(),1,'every document pad has exactly one local expand button');
  await opener.click();
  const overlay=p.locator('dialog.field-sign-fullscreen');
  await overlay.waitFor({state:'visible'});
  assert.equal(await overlay.locator('h2').textContent(),await target.getAttribute('aria-label'));
  assert.equal(await overlay.locator('[data-field-sign-confirm]').isEnabled(),false);
  await ink(p,'fieldFullscreenSigCanvas');
  assert.equal(await overlay.locator('[data-field-sign-confirm]').isEnabled(),true);
  if(rotate){
    await p.setViewportSize({width:844,height:390});
    await p.waitForFunction(()=>document.querySelector('#fieldFullscreenSigCanvas').getBoundingClientRect().width>600);
    assert.equal(await overlay.locator('[data-field-sign-confirm]').isEnabled(),true);
    await p.setViewportSize(mobile);
    await p.waitForFunction(()=>document.querySelector('#fieldFullscreenSigCanvas').getBoundingClientRect().width<400);
  }
  await overlay.locator('[data-field-sign-confirm]').click();
  await overlay.waitFor({state:'hidden'});
  assert.equal(await target.getAttribute('data-ink'),'true');
  assert.ok(await target.evaluate(el=>!!cropSignatureCanvasToDataUrl(el)),'confirmed ink persisted to original canvas');
}
async function fsSign(p, name = '測試甲', more = false) {
  await p.fill('#fsSignerName', name);
  await ink(p, 'fullscreenSigCanvas');
  await p.click(`[onclick="submitFullscreenSignature(${more})"]`);
  await p.waitForFunction(()=>!window.localSigningBusy);
}

async function permitFixture(t) {
  const {host:p} = await fixture(t);
  await p.evaluate(() => {
    const project = {id:'site',name:'廠房',contractors:['甲工程'],pmEmail:'lead@example.test'};
    const rows = new Map();
    window.qaPlanRows=rows;
    const root = {
      get: async () => ({exists:true,data:()=>project}),
      collection: () => ({
        doc: id => ({id,get:async()=>({id,exists:rows.has(id),data:()=>rows.get(id)})}),
        where: () => ({get:async()=>({docs:[]})}),
      }),
    };
    const db = {
      collection:()=>({doc:()=>root}),
      runTransaction:async fn=>fn({get:ref=>ref.get(),set:(ref,data)=>rows.set(ref.id,data)}),
    };
    window.firebase = {apps:[{}],firestore:()=>db};
    Object.assign(enterpriseState, {plan:'enterprise',user:{uid:'pm',email:project.pmEmail,name:'王工'},
      projects:[project],selectedProjectId:project.id});
    getLocalTimeString = ()=>'08:00';
    switchTab(5);
    setEnterpriseSubTab('permits');
  });
  return p;
}


test('incomplete permit saves cloud draft and restores person rows; owner alone submits with fresh checks and signatures',async t=>{
  const p=await permitFixture(t),modal=p.locator('dialog.permit-dialog');
  const workType=p.locator('.permit-types button[onclick*="hotwork"]');
  await workType.click();
  await modal.locator('[name=task]').fill('現場動火草稿');
  await modal.locator('[name=location]').fill('');
  const people=modal.locator('[data-person-role="動火人員"]');
  await people.locator('[data-person-part=name]').fill('甲工');
  await people.locator('[data-person-add]').click();
  await people.locator('[data-person-part=credential]').last().fill('待確認資格B');
  await modal.locator('[data-permit-check="0"]').check();
  await expandedInk(p,'permit-applicant');
  // Observe the actual PDF rasterization while leaving the renderer and download intact.
  await p.evaluate(()=>{
    window.qaDraftPrintPages=[];
    const render=window.html2canvas;
    window.html2canvas=(el,opts)=>{
      if(el.closest('.plan-print'))qaDraftPrintPages.push({text:el.innerText,images:[...el.querySelectorAll('img')].map(x=>x.alt)});
      return render(el,opts);
    };
  });
  const unsavedDownload=p.waitForEvent('download',{timeout:60000});
  await modal.getByRole('button',{name:'下載待紙本簽核 A4'}).click();
  const unsaved=await unsavedDownload;
  assert.match(unsaved.suggestedFilename(),/未儲存草稿-待紙本簽核\.pdf$/);
  const unsavedBytes=require('node:fs').readFileSync(await unsaved.path(),'latin1');
  assert.match(unsavedBytes,/^%PDF-/);assert.match(unsavedBytes,/SafeSite Permit DRAFT:/);
  const a4=unsavedBytes.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/);
  assert.ok(a4&&Math.abs(Number(a4[1])-595.28)<.1&&Math.abs(Number(a4[2])-841.89)<.1);
  const pages=await p.evaluate(()=>qaDraftPrintPages);
  assert.ok(pages.length>0&&pages.every(page=>page.text.includes('未送審草稿／待紙本簽核')));
  assert.ok(pages.every(page=>page.images.length===0),'drawn applicant signature must not be exported');
  assert.match(pages.map(page=>page.text).join(' '),/待確認資格B/);
  assert.match(pages.map(page=>page.text).join(' '),/監火人簽名（留白）/);
  assert.equal(await p.evaluate(()=>enterpriseState.permits.length),0);
  await modal.getByRole('button',{name:'儲存草稿',exact:true}).click();
  await modal.waitFor({state:'hidden'});
  const saved=await p.evaluate(()=>enterpriseState.permits[0]);
  assert.equal(saved.kind,'work-permit-draft-v1');assert.equal(saved.status,'draft');
  assert.equal(saved.task,'現場動火草稿');assert.equal(saved.location,'');assert.equal(saved.version,1);
  assert.deepEqual(saved.draftChecks,[0]);assert.equal(Object.hasOwn(saved,'applicantInk'),false);assert.equal(Object.hasOwn(saved,'checks'),false);
  assert.equal(await p.evaluate(()=>permitUsable(enterpriseState.permits[0])),false);
  assert.equal(await p.locator('[name=tbmPermit]').count(),0);
  assert.equal(await p.getByText('檢視與審核',{exact:true}).count(),0);
  assert.equal(await p.getByText('A4 PDF',{exact:true}).count(),0);
  const stale=await p.evaluate(()=>{enterpriseState.user={uid:'peer',email:'peer@example.test',name:'其他人'};renderEnterpriseWorkspace();return enterpriseState.permits[0].id;});
  assert.equal(await p.getByRole('button',{name:'續填草稿'}).count(),0);
  assert.equal(await p.getByRole('button',{name:'下載 A4（草稿紙本）'}).count(),0);
  await p.evaluate(async id=>{window.qaDraftPrintPages=[];await workPermits.draftPdf(id);},stale);
  assert.equal(await p.evaluate(()=>qaDraftPrintPages.length),0,'another member cannot export via the owner-only draft route');
  await p.evaluate(id=>workPermits.resume(id),stale);
  assert.equal(await modal.count(),0);
  await p.evaluate(()=>{enterpriseState.user={uid:'pm',email:'lead@example.test',name:'王工'};renderEnterpriseWorkspace();});
  await p.getByRole('button',{name:'續填草稿'}).click();
  await modal.waitFor({state:'visible'});
  assert.equal(await modal.locator('[name=task]').inputValue(),'現場動火草稿');
  assert.equal(await modal.locator('[name=location]').inputValue(),'');
  assert.equal(await people.locator('[data-person-part=name]').count(),2);
  assert.equal(await people.locator('[data-person-part=name]').last().inputValue(),'');
  assert.equal(await people.locator('[data-person-part=credential]').last().inputValue(),'待確認資格B');
  assert.equal(await modal.locator('[data-permit-check="0"]').isChecked(),false);
  assert.match(await modal.innerText(),/草稿曾勾選；本次須重新確認/);
  assert.notEqual(await modal.locator('#permit-applicant').getAttribute('data-ink'),'true');
  await modal.locator('[name=location]').fill('甲區');
  await modal.getByRole('button',{name:'儲存草稿',exact:true}).click();await modal.waitFor({state:'hidden'});
  assert.equal(await p.evaluate(()=>enterpriseState.permits[0].version),2);
  // A concurrent server version change must prevent stale overwrite without losing the active form.
  await p.getByRole('button',{name:'續填草稿'}).click();await modal.waitFor({state:'visible'});
  await p.evaluate(()=>{const row=qaPlanRows.get(enterpriseState.permits[0].id);qaPlanRows.set(enterpriseState.permits[0].id,{...row,version:row.version+1,updatedAt:row.updatedAt+1});});
  await modal.getByRole('button',{name:'儲存草稿',exact:true}).click();
  await p.waitForFunction(()=>document.querySelector('.permit-dialog [role=alert]').textContent.includes('紀錄已變更'));
  assert.equal(await modal.isVisible(),true);
  await modal.getByRole('button',{name:'關閉',exact:true}).click();
  await p.getByRole('button',{name:'續填草稿'}).click();await modal.waitFor({state:'visible'});
  await modal.locator('[name=start]').fill('07:30');await modal.locator('[name=end]').fill('17:30');
  for(const el of await modal.locator('input[type=text],textarea').all())if(!(await el.inputValue()))await el.fill('實際確認資料');
  for(const el of await modal.locator('[data-permit-check]').all())await el.check();
  await modal.locator('[type=submit]').click();
  assert.match(await modal.locator('[role=alert]').innerText(),/簽名/);
  await expandedInk(p,'permit-applicant');await expandedInk(p,'permit-watch');
  await modal.locator('[type=submit]').click();await modal.waitFor({state:'hidden'});
  const submitted=await p.evaluate(()=>enterpriseState.permits[0]);
  assert.equal(submitted.status,'pending');assert.equal(submitted.id,saved.id);
  assert.equal(submitted.version,4);assert.equal(Object.hasOwn(submitted,'kind'),false);
  assert.equal(Object.hasOwn(submitted,'people'),false);assert.equal(Object.hasOwn(submitted,'draftChecks'),false);
  assert.match(submitted.applicantInk,/^data:image\/png;base64,/);assert.match(submitted.watchInk,/^data:image\/png;base64,/);
  assert.ok(await p.getByText('檢視與審核',{exact:true}).count());
  assert.equal(await p.locator('[name=tbmPermit]').count(),0);
});
test('lifting permit draft preserves unfinished multi-machine links, empty numeric inputs and actual uploaded diagram',async t=>{
  const p=await permitFixture(t),modal=p.locator('dialog.permit-dialog');
  await p.locator('.permit-types button[onclick*="lifting"]').click();
  await modal.locator('[name=task]').fill('吊掛草稿');
  await modal.locator('[name=itemTransportM01Name]').fill('第一台機具');
  await modal.locator('[data-transport-add=machines]').click();
  await modal.locator('[name=itemTransportM02Name]').fill('第二台機具');
  // Press and release across a rendering frame, like a real mobile tap.
  // A blur must not move the target while the previous field's hint disappears.
  const addCargo=modal.locator('[data-transport-add=cargo]');
  await addCargo.scrollIntoViewIfNeeded();
  const before=await addCargo.boundingBox();
  assert.ok(before);
  await p.mouse.move(before.x+before.width/2,before.y+before.height/2);
  await p.mouse.down();
  await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const after=await addCargo.boundingBox();
  assert.ok(after&&Math.abs(after.y-before.y)<=2,'new cargo button moves when prior field loses focus');
  await p.mouse.up();
  await modal.locator('[name=itemTransportL02PlannedQty]').fill('');
  await modal.locator('[data-transport-add=operations]').click();
  await modal.locator('[name=itemTransportW02Machine]').selectOption('');
  await modal.locator('[name=itemTransportW02Cargo0]').selectOption('');
  await modal.locator('[name=itemTransportW02Qty0]').fill('');
  await modal.locator('[name=diagram]').setInputFiles(path.join(__dirname,'../icons/icon-192.png'));
  // The focused controls textarea sits immediately above the checklist.
  await modal.locator('[name=controls]').fill('確認現場防護措施');
  const firstCheck=modal.locator('[data-permit-check]').first();
  await firstCheck.scrollIntoViewIfNeeded();
  const checkBefore=await firstCheck.boundingBox();
  assert.ok(checkBefore);
  await p.mouse.move(checkBefore.x+checkBefore.width/2,checkBefore.y+checkBefore.height/2);
  await p.mouse.down();
  await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const checkAfter=await firstCheck.boundingBox();
  assert.ok(checkAfter&&Math.abs(checkBefore.y-checkAfter.y)<=2,'checklist moved during prior textarea blur');
  await p.mouse.up();
  assert.ok(await firstCheck.isChecked());
  await modal.getByRole('button',{name:'儲存草稿',exact:true}).click();await modal.waitFor({state:'hidden'});
  const draft=await p.evaluate(()=>enterpriseState.permits[0]);
  assert.match(draft.diagram,/^data:image\/jpeg;base64,/);
  await p.evaluate(()=>{
    window.qaDraftPrintPages=[];
    const render=window.html2canvas;
    window.html2canvas=(el,opts)=>{
      if(el.closest('.plan-print'))qaDraftPrintPages.push({text:el.innerText,images:[...el.querySelectorAll('img')].map(x=>x.alt)});
      return render(el,opts);
    };
  });
  const savedDownload=p.waitForEvent('download',{timeout:60000});
  await p.getByRole('button',{name:'下載 A4（草稿紙本）'}).click();
  const savedPdf=await savedDownload;
  assert.equal(savedPdf.suggestedFilename(),draft.id+'-未送審草稿-待紙本簽核.pdf');
  const savedBytes=require('node:fs').readFileSync(await savedPdf.path(),'latin1');
  assert.match(savedBytes,/^%PDF-/);assert.match(savedBytes,/SafeSite Permit DRAFT:/);
  const draftPages=await p.evaluate(()=>qaDraftPrintPages);
  assert.ok(draftPages.length>1&&draftPages.every(page=>page.text.includes('未送審草稿／待紙本簽核')));
  assert.ok(draftPages.some(page=>page.images.includes('草稿配置圖')));
  assert.match(draftPages.map(page=>page.text).join(' '),/第二台機具/);
  assert.match(draftPages.map(page=>page.text).join(' '),/申請人簽名（留白）/);
  assert.equal(await p.evaluate(()=>enterpriseState.permits[0].status),'draft');
  await p.getByRole('button',{name:'續填草稿'}).click();await modal.waitFor({state:'visible'});
  assert.equal(await modal.locator('[data-transport-card=machines]').count(),2);
  assert.equal(await modal.locator('[name=itemTransportM02Name]').inputValue(),'第二台機具');
  assert.equal(await modal.locator('[name=itemTransportL02PlannedQty]').inputValue(),'');
  assert.equal(await modal.locator('[name=itemTransportW02Machine]').inputValue(),'');
  assert.equal(await modal.locator('[name=itemTransportW02Cargo0]').inputValue(),'');
  assert.equal(await modal.locator('[name=itemTransportW02Qty0]').inputValue(),'');
  assert.equal(await modal.locator('img[alt="已保存草稿配置圖"]').getAttribute('src'),draft.diagram);
  assert.equal(await modal.locator('[name=diagram]').getAttribute('required'),null);
  await modal.getByRole('button',{name:'儲存草稿',exact:true}).click();await modal.waitFor({state:'hidden'});
  assert.equal(await p.evaluate(()=>enterpriseState.permits[0].diagram),draft.diagram);
});
