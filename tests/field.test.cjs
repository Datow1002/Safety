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
    viewport: opts.desktop?{width:1500,height:1000}:mobile,
    deviceScaleFactor: opts.desktop?1:2,
    hasTouch: !opts.desktop,
    isMobile: !opts.desktop,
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

test('draft, new meeting, custom details, audit checks and restoration', async (t) => {
  const { host: p, state } = await fixture(t);
  assert.deepEqual(await p.evaluate(() => [currentMeeting.weather, currentMeeting.preChecks.length]), ['', 0]);
  await p.evaluate(() => switchTab(3));
  assert.match(await p.innerText('#a4ReportSheet'), /未簽名/);
  await p.evaluate(() => switchTab(1));
  await setup(p);
  assert.equal(await p.inputValue('#inputWorkSummary'), '隔離冰水泵並更換軸封');
  await p.fill('#customHazardInput', '測試自訂危害');
  await p.press('#customHazardInput', 'Enter');
  await p.evaluate(() => clearAllHazardPresets());
  assert.deepEqual(await p.evaluate(() => currentMeeting.hazards), ['測試自訂危害']);
  assert.equal(await p.evaluate(() => meetingAudit(currentMeeting).briefing.detail), '待補對策');
  await p.reload();
  await p.waitForFunction(() => window.currentMeeting);
  assert.deepEqual(
    await p.evaluate(() => [
      currentMeeting.preChecks.length,
      currentMeeting.notApplicable.length,
      currentMeeting.hazards[0],
    ]),
    [3, 1, '測試自訂危害']
  );
  await p.evaluate(() => cloneMeetingAsToday());
  assert.deepEqual(
    await p.evaluate(() => [
      currentMeeting.preChecks.length,
      currentMeeting.notApplicable.length,
      currentMeeting.weather,
      savedMeetings.length,
    ]),
    [0, 0, '', 2]
  );
  assert.equal(state.calls.length, 0);
});

test('fullscreen, rotation, repeated signing, inline ink and locked content', async (t) => {
  const { host: p } = await fixture(t);
  await setup(p);
  assert.equal(await p.locator('#hostMobileBottomNav [onclick="openSoloFullscreenSignature()"]').count(),0);
  assert.equal(await p.locator('#hostMobileTabGrid > button:visible').count(),4);
  await p.tap('#mobNav-2');
  await p.tap('#tabPanel-2 [onclick="openSoloFullscreenSignature()"]');
  await p.fill('#fsSignerName', '測試甲');
  await ink(p, 'fullscreenSigCanvas');
  await p.setViewportSize({ width: 844, height: 390 });
  await p.waitForTimeout(350);
  assert.ok(await p.evaluate(() => !!cropSignatureCanvasToDataUrl(fsSigCanvas)));
  await p.click('[onclick="submitFullscreenSignature(true)"]');
  // Signature state is appended before IndexedDB persistence completes.
  // Wait for the real asynchronous completion before asserting cleared UI.
  await p.waitForFunction(()=>!window.localSigningBusy);
  assert.equal(await p.evaluate(() => currentMeeting.signatures.length), 1);
  assert.equal(await p.inputValue('#fsSignerName'), '');
  assert.equal(await p.evaluate(() => fsHasInk), false);
  await fsSign(p);
  await p.click('[onclick="resolveConfirmDialog(false)"]');
  assert.equal(await p.evaluate(() => currentMeeting.signatures.length), 1);
  await fsSign(p, '測試乙');
  await p.setViewportSize(mobile);
  assert.ok(await p.isDisabled('#inputProjectName'));
  await p.tap('#mobNav-2');
  await p.fill('#signerNameInput', '測試丙');
  await p.uncheck('#tapToFullscreenToggle');
  await ink(p, 'inlineSigCanvas');
  await p.click('[onclick="submitInlineSignature()"]');
  await p.waitForFunction(()=>!window.localSigningBusy);
  assert.equal(await p.evaluate(() => currentMeeting.signatures.length), 3);
  await p.reload();
  await p.waitForFunction(() => window.currentMeeting);
  assert.deepEqual(await p.evaluate(() => currentMeeting.signatures.map((s) => s.name)), [
    '測試甲',
    '測試乙',
    '測試丙',
  ]);
  await p.evaluate(() => cloneMeetingAsToday());
  assert.equal(await p.evaluate(() => currentMeeting.signatures.length), 0);
  assert.ok(await p.isEnabled('#inputProjectName'));
});

test('rotating a device during local signature save finishes once without trapping the modal',async t=>{
  const {host:p}=await fixture(t);
  await setup(p);
  await p.evaluate(()=>openSoloFullscreenSignature());
  await p.fill('#fsSignerName','旋轉簽名');
  await ink(p,'fullscreenSigCanvas');
  await p.evaluate(()=>{
    const original=persistAllStateImmediately;
    window.releaseSignatureSave=null;
    persistAllStateImmediately=(...args)=>{
      const saved=original(...args);
      return new Promise(resolve=>window.releaseSignatureSave=()=>Promise.resolve(saved).then(resolve));
    };
  });
  await p.click('[onclick="submitFullscreenSignature(false)"]');
  await p.waitForFunction(()=>window.localSigningBusy && window.releaseSignatureSave);
  await p.setViewportSize({width:844,height:390});
  await p.waitForTimeout(300);
  await p.evaluate(()=>releaseSignatureSave());
  await p.waitForSelector('#soloFullscreenModal',{state:'hidden'});
  assert.equal(await p.evaluate(()=>currentMeeting.signatures.length),1);
  assert.equal(await p.evaluate(()=>fsHasInk),false);
});
test('failed local saves and rotation preserve retry identity without duplicate signatures',async t=>{
  const {host:p}=await fixture(t);
  await setup(p);
  await p.evaluate(()=>openSoloFullscreenSignature());
  await p.fill('#fsSignerName','重試簽名');
  await ink(p,'fullscreenSigCanvas');
  await p.evaluate(()=>{
    window.realSignaturePersistence=persistAllStateImmediately;
    persistAllStateImmediately=async()=>false;
  });
  await p.click('[onclick="submitFullscreenSignature(false)"]');
  await p.waitForFunction(()=>!window.localSigningBusy&&currentMeeting.signatures.length===1);
  await p.setViewportSize({width:844,height:390});
  await p.waitForTimeout(300);
  await p.click('[onclick="submitFullscreenSignature(false)"]');
  await p.waitForFunction(()=>!window.localSigningBusy);
  assert.equal(await p.evaluate(()=>currentMeeting.signatures.length),1);
  await p.setViewportSize(mobile);await p.waitForTimeout(300);
  await p.evaluate(()=>persistAllStateImmediately=realSignaturePersistence);
  await p.click('[onclick="submitFullscreenSignature(false)"]');
  await p.waitForSelector('#soloFullscreenModal',{state:'hidden'});
  assert.equal(await p.evaluate(()=>currentMeeting.signatures.length),1);
});
test('QR publish errors, unmatched documents and unavailable guest brief', async (t) => {
  const { host: p, context, state } = await fixture(t, { fail: true });
  await setup(p);
  await p.evaluate(() => openGuestQrModal());
  await p.waitForSelector('#qrRelayStatusBanner[data-state="error"]');
  assert.ok(await p.isDisabled('[onclick="copyGuestSignLink()"]'));
  assert.match(await p.innerText('#guestQrCodeBox'),/Realtime Database.*403/);
  const guest = await context.newPage();
  await guest.goto(url + '?g=1&d=tbm-missing');
  await guest.waitForSelector('#guestRetry');
  assert.ok(!(await guest.isVisible('#guestSignFormCard')));
  assert.equal(await guest.innerHTML('#guestHazardsList'), '');
  const before = state.calls.length;
  await guest.goto(url + '?g=1&d=tbm-missing&api=https://other.invalid/');
  await guest.waitForSelector('#guestRetry');
  assert.equal(state.calls.length, before);
});

test('host QR, guest acknowledgement, one upload, revision matching and no duplicate on poll', async (t) => {
  const { host: p, context, state } = await fixture(t);
  await setup(p);
  await p.evaluate(() => {
    switchTab(2);
    openGuestQrModal();
  });
  await p.waitForSelector('#qrRelayStatusBanner[data-state="ok"]');
  assert.equal((await p.locator('#guestQrCodeBox img,#guestQrCodeBox canvas').count()) > 0, true);
  assert.equal(state.brief.e2ee, 'aes-gcm-v1');
  assert.equal('roster' in state.brief, false);
  const guest = await context.newPage();
  await guest.goto(await p.evaluate(() => buildGuestSigningUrl()));
  await guest.waitForSelector('#guestSignFormCard');
  assert.equal(await guest.innerText('#guestSummary'), '隔離冰水泵並更換軸封');
  await guest.check('#guestRead');
  await guest.fill('#guestInputName', '測試丁');
  await guest.click('[onclick="openGuestFullscreenSignature()"]');
  await ink(guest, 'guestFullscreenSigCanvas');
  await guest.click('#btnGuestFsSubmitDirect');
  await guest.waitForSelector('#guestSuccessCard');
  const sig = Object.values(state.sigs)[0];
  assert.equal(sig.e2ee, 'aes-gcm-v1');
  assert.equal(sig.name, '[ENCRYPTED]');
  assert.equal(sig.signatureDataUrl, 'data:image/png;base64,iVBORw0KGgo=');
  await p.evaluate(async (sig) => {
    await pullGuestSigsFromRemote(true);
    await pullGuestSigsFromRemote(true);
    acceptIncomingGuestSignature({ ...sig, id: 'gsig_2', docNo: 'other' });
    acceptIncomingGuestSignature({ ...sig, id: 'gsig_3', revision: 'old' });
  }, sig);
  assert.deepEqual(await p.evaluate(() => currentMeeting.signatures.map((s) => s.name)), ['測試丁']);
});

test('QR cross-device recovery preserves same-key link and refuses missing or conflicting keys and expired links',async t=>{
  const {host:p,state}=await fixture(t);
  await setup(p);await p.evaluate(()=>openGuestQrModal());
  await p.waitForSelector('#qrRelayStatusBanner[data-state="ok"]');
  const session=await p.evaluate(()=>({key:currentMeeting.relayKey,revision:currentMeeting.relayRevision,link:buildGuestSigningUrl(),expiry:currentMeeting.relayExpiresAt}));
  await p.evaluate(()=>publishBrief());await p.waitForSelector('#qrRelayStatusBanner[data-state="ok"]');
  assert.equal(await p.evaluate(()=>buildGuestSigningUrl()),session.link);
  assert.equal(state.brief.expiresAt,session.expiry);
  const writes=()=>state.calls.filter(c=>c[0]==='PUT' && c[1].includes('tbm_briefs')).length;
  let before=writes();
  await p.evaluate(()=>{currentMeeting.relayKey=generateRelayKey();return publishBrief()});
  await p.waitForSelector('#qrRelayStatusBanner[data-state="error"]');
  assert.match(await p.innerText('#guestQrCodeBox'),/金鑰不一致|同步原金鑰/);
  assert.equal(writes(),before);
  assert.ok(await p.isDisabled('[onclick="copyGuestSignLink()"]'));
  const preflightStart=state.calls.length;
  await p.evaluate(()=>{currentMeeting.relayKey='';currentMeeting.relayPublished=false;return publishBrief()});
  assert.match(await p.innerText('#guestQrCodeBox'),/沒有原加密金鑰/);
  if(await p.evaluate(()=>Date.now()>=LEGACY_RELAY_READ_END)){
    const calls=state.calls.slice(preflightStart);
    assert.ok(calls.some(c=>c[0]==='GET'&&c[1].includes('tbm_relay_index')),'after cutoff use authenticated reservation');
    assert.ok(!calls.some(c=>c[1].includes('tbm_briefs')||c[0]==='PUT'),'no legacy lookup, replacement key or reservation write');
  }
  assert.equal(await p.evaluate(()=>currentMeeting.relayKey),'');
  assert.equal(writes(),before);
  await p.evaluate(key=>{currentMeeting.relayKey=key;currentMeeting.relayPublished=true},session.key);
  state.brief.expiresAt=Date.now()-100;
  await p.evaluate(()=>publishBrief());
  assert.match(await p.innerText('#guestQrCodeBox'),/超過有效時間/);
  assert.equal(writes(),before);
});
test('many signatures, long risk lists, page boundaries and complete offline PDF', async (t) => {
  const { host: p } = await fixture(t);
  await setup(p);
  await p.evaluate(() => openSoloFullscreenSignature());
  await fsSign(p);
  const result = await p.evaluate(() => {
    const m = currentMeeting;
    const person = m.signatures[0];
    m.signatures = Array.from({ length: 65 }, (_, i) => ({ ...person, id: 'sig_' + i, name: '人員' + (i + 1) }));
    m.hazards = Array.from({ length: 17 }, (_, i) => '測試危害' + (i + 1) + '：高處與機電作業安全確認');
    m.measures = Array.from({ length: 17 }, (_, i) => '防範對策' + (i + 1) + '：確實配戴防護具並執行斷電上鎖');
    m.notes = '第一行注意事項\n第二行備註結束';
    switchTab(3);
    const pages = Array.from(document.querySelectorAll('#a4ReportSheet .a4-paper'));
    return {
      count: pages.length,
      overflow: pages.filter((page) => {
        const body = page.querySelector('.report-body');
        return body.scrollHeight > body.clientHeight || page.scrollHeight > page.clientHeight;
      }).length,
      images: document.querySelectorAll('#a4ReportSheet .report-signatures img').length,
    };
  });
  assert.ok(result.count >= 3);
  assert.equal(result.overflow, 0);
  assert.equal(result.images, 65);
  assert.match(await p.innerText('#a4ReportSheet'), /備註結束/);
  const pdf = await p.evaluate(async () => {
    const blob = await generateSinglePagePdfBlob();
    const raw = await blob.text();
    return [raw.slice(0, 5), raw.match(/\/Type \/Page\b/g).length, blob.size];
  });
  assert.deepEqual(pdf.slice(0, 2), ['%PDF-', result.count]);
  assert.ok(pdf[2] > 20000 * result.count);
  if (browserName === 'chromium') {
    const print = await p.pdf({ preferCSSPageSize: true, printBackground: true });
    assert.equal(print.toString('latin1').match(/\/Type \/Page\b/g)?.length, result.count);
  }
});

test('loads previous v5 records without replacing earlier checks or identifiers', async (t) => {
  const legacy = {
    docNo: 'TBM-20261001-1111',
    projectName: '舊會議',
    date: '2026-10-01',
    time: '08:30',
    preChecks: ['機具電動工具檢查合格'],
    hazards: ['舊危害'],
    measures: ['舊對策'],
    signatures: [],
    updatedAt: 100,
  };
  const { host: p } = await fixture(t, { legacy });
  assert.equal(await p.inputValue('#inputProjectName'), legacy.projectName);
  assert.equal(await p.evaluate(() => currentMeeting.docNo), legacy.docNo);
  assert.equal(await p.locator('#preChecksContainer select').nth(2).inputValue(), 'ok');
});

test('manual receipt after upload failure, no false receipt or duplicate import', async (t) => {
  const { host: p, state, context } = await fixture(t, { rejectUpload: true });
  await setup(p);
  await p.evaluate(() => openGuestQrModal());
  await p.waitForSelector('#qrRelayStatusBanner[data-state="ok"]');
  const guest = await context.newPage();
  await guest.goto(await p.evaluate(() => buildGuestSigningUrl()));
  await guest.waitForSelector('#guestSignFormCard');
  await guest.fill('#guestInputName', "蘇 O'Neil");
  await guest.check('#guestRead');
  await guest.click('[onclick="openGuestFullscreenSignature()"]');
  await ink(guest, 'guestFullscreenSigCanvas');
  await guest.click('#btnGuestFsSubmitDirect');
  await guest.waitForSelector('#guestOfflineCodeBox');
  assert.ok(!(await guest.isVisible('#guestSuccessCard')));
  assert.deepEqual(state.sigs, {});
  const code = await guest.inputValue('#guestOfflineCodeText');
  assert.match(code, /^TBM_SIG_E2EE:/);
  await p.evaluate(async (code) => {
    for (let i = 0; i < 2; i++) {
      byId('offlineGuestCodeInput').value = code;
      await importOfflineGuestCode();
    }
  }, code);
  assert.deepEqual(await p.evaluate(() => currentMeeting.signatures.map((s) => s.name)), ["蘇 O'Neil"]);
  state.rejectUpload = false;
  await guest.click('#btnGuestSubmitSig');
  await guest.waitForSelector('#guestSuccessCard');
  await p.evaluate(() => pullGuestSigsFromRemote(true));
  assert.equal(await p.evaluate(() => currentMeeting.signatures.length), 1);
});

test('lost storage displays a persistent warning, IndexedDB succeeds independently', async (t) => {
  const { host: p } = await fixture(t);
  await p.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw Error('quota');
    };
  });
  await p.fill('#inputProjectName', '僅存入 IndexedDB');
  await p.evaluate(() => saveQueue);
  assert.match(await p.innerText('#formSave'), /本機已存/);
  await p.reload();
  await p.waitForFunction(() => window.currentMeeting);
  assert.equal(await p.inputValue('#inputProjectName'), '僅存入 IndexedDB');
  await p.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw Error('quota');
    };
    IDBFactory.prototype.open = () => {
      throw Error('quota');
    };
  });
  await p.fill('#inputLocation', '測試雙重儲存失敗');
  await p.waitForSelector('#saveFailure');
  assert.equal(await p.innerText('#formSave'), '未能存檔');
});

test('small screen and desktop controls, largest user font, split preview, landscape', async (t) => {
  const { host: p } = await fixture(t);
  await p.evaluate(() => {
    applyUserFontScale('xxl');
    cloneMeetingAsToday();
    hideToast();
  });
  for (const width of [320, 360, 390, 768, 1024, 1366]) {
    await p.setViewportSize({ width, height: 850 });
    assert.equal(await p.isVisible('#tabBtn-1'), width >= 1024);
    assert.equal(await p.isVisible('#hostMobileBottomNav'), width < 1024);
    for (const tab of [1, 2, 3, 4]) {
      await p.evaluate((tab) => switchTab(tab), tab);
      const clipped = await p.evaluate(() =>
        [
          ...document.querySelectorAll(
            '#mainWorkspace :is(button,select,input,textarea), #hostMobileBottomNav button, #hostMainHeader button'
          ),
        ]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width && (r.left < -1 || r.right > innerWidth + 1);
          })
          .map((el) => el.id || el.getAttribute('onclick'))
      );
      assert.deepEqual(clipped, [], `${width} px, panel ${tab}`);
    }
  }
  await p.evaluate(() => {
    applyUserFontScale('auto');
    switchTab(1);
    togglePcSplitMode();
  });
  await p.waitForSelector('#pcSplitPreviewMount .a4-paper');
  await p.setViewportSize({ width: 740, height: 320 });
  await p.evaluate(() => openSoloFullscreenSignature());
  await p.waitForTimeout(300);
  assert.ok((await p.locator('#fullscreenSigCanvas').boundingBox()).height > 95);
});

test('mock Drive session, project upload and restoration, error and logout', async (t) => {
  const { host: p } = await fixture(t);
  await setup(p);
  const record = await p.evaluate(() => currentMeeting);
  const uploads = await p.evaluate(async (record) => {
    // Capture multipart Blob content before WebKit hands it off to the network process.
    const sent = [];
    window.fetch = async (url, options = {}) => {
      const u = new URL(url);
      if (u.origin !== 'https://www.googleapis.com' || options.headers?.Authorization !== 'Bearer fixture')
        return new Response('', { status: 401 });
      const send = (data) => new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
      if (u.pathname.includes('/upload/')) {
        sent.push(await options.body.text());
        return send({ id: 'file1' });
      }
      if (u.pathname.endsWith('/file1')) return send({ meeting: record });
      if (u.pathname.endsWith('/denied')) return new Response('', { status: 403 });
      return send({ files: [] });
    };
    setLocalWorkspaceOwnerEmail('test@example.invalid');
    moveRosterOwner('test@example.invalid');
    Object.assign(googleAuthState, {
      accessToken: 'fixture',
      folderId: 'directory',
      user: { email: 'test@example.invalid' },
      expiresAt: Date.now() + 3600000,
    });
    saveGoogleAuthPersistence();
    await saveCurrentProjectToDrive();
    return sent;
  }, record);
  assert.equal(uploads.length, 1);
  assert.match(uploads[0], /冰水泵停機檢修/);
  assert.match(uploads[0], /tbm_project_v5/);
  assert.equal(await p.evaluate(() => currentMeeting.cloudProjectFileId), 'file1');
  assert.equal(await p.evaluate(() => localStorage.getItem(STORAGE_KEYS.GOOGLE_AUTH)),null);
  assert.equal(await p.evaluate(() => sessionStorage.getItem(STORAGE_KEYS.GOOGLE_AUTH)),null);
  await p.evaluate(async () => {
    cloneMeetingAsToday();
    await loadCloudProjectByFileId('file1');
  });
  assert.equal(await p.evaluate(() => currentMeeting.docNo), record.docNo);
  await p.evaluate(() => loadCloudProjectByFileId('denied'));
  assert.match(await p.innerText('#toastMessage'), /403/);
  await p.evaluate(() => signOutGoogleAccount());
  assert.equal(await p.evaluate(() => sessionStorage.getItem(STORAGE_KEYS.GOOGLE_AUTH)), null);
  assert.equal(await p.evaluate(() => localStorage.getItem(STORAGE_KEYS.GOOGLE_AUTH)), null);
});

test('photo, PNG and guest preview do not contaminate the signed list', async (t) => {
  const { host: p, state } = await fixture(t);
  await setup(p);
  const photo = await p.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 200;
    canvas.height = 120;
    canvas.getContext('2d').fillRect(0, 0, 80, 60);
    return canvas.toDataURL().split(',')[1];
  });
  await p.setInputFiles('#sitePhotoInput', {
    name: 'test.png',
    mimeType: 'image/png',
    buffer: Buffer.from(photo, 'base64'),
  });
  await p.waitForFunction(() => currentMeeting.photos.length === 1);
  await p.evaluate(() => {
    switchTab(2);
    previewGuestModeInModal();
  });
  await p.check('#guestRead');
  await p.fill('#guestInputName', '預覽');
  await p.click('[onclick="openGuestFullscreenSignature()"]');
  await ink(p, 'guestFullscreenSigCanvas');
  await p.click('#btnGuestFsSubmitDirect');
  await p.waitForSelector('#guestSuccessCard');
  assert.equal(await p.evaluate(() => currentMeeting.signatures.length), 0);
  assert.equal(state.calls.length, 0);
  await p.evaluate(() => {
    exitGuestPreviewMode();
    switchTab(3);
  });
  assert.ok(await p.isVisible('#a4ReportSheet .report-photos img'));
  const result = await p.evaluate(async () => {
    const images = [];
    triggerBlobDownload = (blob, name) => images.push({ type: blob.type, size: blob.size, name });
    await downloadReportPng();
    return images;
  });
  assert.equal(result[0].type, 'image/png');
  assert.match(result[0].name, /未簽名/);
  assert.ok(result[0].size > 30000);
});

test('locked meeting keeps Voice Briefing and trade tabs usable while blocking field edits', async (t) => {
  const { host: p } = await fixture(t);
  await setup(p);
  await p.evaluate(() => openSoloFullscreenSignature());
  await fsSign(p, '已簽工人');
  await p.evaluate(() => switchTab(1));

  // Regular fields and preset edits are blocked once signed
  assert.ok(await p.isDisabled('#inputProjectName'));
  const beforeHazards = await p.evaluate(() => currentMeeting.hazards.slice());
  await p.evaluate(() => {
    toggleHazardPreset('confined_space');
    clearAllHazardPresets();
    byId('customHazardInput').value = '偷改危害';
    addCustomHazard();
  });
  assert.deepEqual(await p.evaluate(() => currentMeeting.hazards), beforeHazards);

  // Locked selected preset button retains crisp white contrast on dark teal
  const lockedColor = await p.evaluate(() => {
    const selected = document.querySelector('#hazardPresetsGrid button[aria-pressed="true"]');
    return selected ? getComputedStyle(selected).color : '';
  });
  assert.equal(lockedColor, 'rgb(255, 255, 255)');

  // getOrBuildPdfBlob() with default null snapshot builds a valid PDF blob (used by sharePdfWithSystemSheet)
  const sharedPdfHeader = await p.evaluate(async () => {
    const blob = await getOrBuildPdfBlob();
    return (await blob.text()).slice(0, 5);
  });
  assert.equal(sharedPdfHeader, '%PDF-');

  // Lock-exempt Voice Briefing button and trade tabs remain interactive
  const voiceBtn = p.locator('#meetingFields [onclick="openVoiceBriefingModal()"]');
  assert.ok(await voiceBtn.isEnabled());
  await voiceBtn.click();
  await p.waitForSelector('#voiceBriefingModal:not(.hidden)');

  // All 23 presets produce localized non-empty scripts in vi/id/en
  const i18nMissing = await p.evaluate(() => {
    const missing = [];
    const sel = byId('voiceLangSelect');
    const preview = byId('voiceScriptPreview');
    for (const preset of HAZARD_PRESETS) {
      currentMeeting.selectedPresetIds = [preset.id];
      for (const lang of ['zh', 'vi', 'id', 'en']) {
        sel.value = lang;
        refreshVoiceScriptPreview();
        const text = (preview?.value || preview?.textContent || '').trim();
        if (text.length < 20) missing.push(`${preset.id}:${lang}`);
      }
    }
    return missing;
  });
  assert.deepEqual(i18nMissing, []);
  await p.click('[onclick="closeVoiceBriefingModal()"]');
});

test('guest quick-jump preserves #k= E2EE key and unencrypted TBM_SIG is blocked without relayRevision', async (t) => {
  const { host: p, context } = await fixture(t);
  await setup(p);

  // Unencrypted TBM_SIG: is rejected when meeting has no active relayRevision
  const forged = await p.evaluate(async () => {
    const payload = {
      id: 'forged_1',
      docNo: currentMeeting.docNo,
      name: '偽造者',
      contractor: '甲',
      role: '工',
      signatureDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    };
    const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
    byId('offlineGuestCodeInput').value = 'TBM_SIG:' + b64;
    await importOfflineGuestCode();
    return currentMeeting.signatures.length;
  });
  assert.equal(forged, 0);

  // Guest quick-jump anchor preserves #k= fragment
  await p.evaluate(() => openGuestQrModal());
  await p.waitForSelector('#qrRelayStatusBanner[data-state="ok"]');
  const guestUrl = await p.evaluate(() => buildGuestSigningUrl());
  assert.match(guestUrl, /#k=/);
  const guest = await context.newPage();
  await guest.goto(guestUrl);
  await guest.waitForSelector('#guestSignFormCard');
  const hashBefore = await guest.evaluate(() => location.hash);
  await guest.click('a[href="#guestSignFormCard"]');
  const hashAfter = await guest.evaluate(() => location.hash);
  assert.equal(hashAfter, hashBefore);
  assert.match(hashAfter, /^#k=/);
});

test('brand cancel isolation, localStorage owner mismatch wipe, multi-rotation ink and CSV formula neutralization', async (t) => {
  const { host: p } = await fixture(t);

  // Brand settings modal cancels cleanly without mutating live brandProfile
  const brandKept = await p.evaluate(() => {
    const beforeTrades = [...(window.brandProfile.selectedTrades || [])];
    openBrandSettingsModal();
    toggleBrandTradeOption('electrical');
    closeBrandSettingsModal();
    return JSON.stringify(window.brandProfile.selectedTrades || []) === JSON.stringify(beforeTrades);
  });
  assert.equal(brandKept, true);

  // restoreGoogleAuthFromStorage clears both sessionStorage and localStorage on owner mismatch
  const wiped = await p.evaluate(() => {
    setLocalWorkspaceOwnerEmail('owner@example.invalid');
    const foreign = JSON.stringify({
      accessToken: 'foreign-token',
      user: { email: 'other@example.invalid' },
      expiresAt: Date.now() + 3600000,
    });
    sessionStorage.setItem(STORAGE_KEYS.GOOGLE_AUTH, foreign);
    localStorage.setItem(STORAGE_KEYS.GOOGLE_AUTH, foreign);
    const ok = restoreGoogleAuthFromStorage();
    return {
      ok,
      ss: sessionStorage.getItem(STORAGE_KEYS.GOOGLE_AUTH),
      ls: localStorage.getItem(STORAGE_KEYS.GOOGLE_AUTH),
    };
  });
  assert.deepEqual(wiped, { ok: false, ss: null, ls: null });

  // Multiple orientation changes retain lossless ink coverage
  await setup(p);
  await p.evaluate(() => openSoloFullscreenSignature());
  await ink(p, 'fullscreenSigCanvas');
  for (const vp of [
    { width: 844, height: 390 },
    { width: 390, height: 844 },
    { width: 844, height: 390 },
  ]) {
    await p.setViewportSize(vp);
    await p.waitForTimeout(260);
  }
  assert.ok(await p.evaluate(() => !!cropSignatureCanvasToDataUrl(fsSigCanvas)));
  await p.click('[onclick="closeSoloFullscreenSignature()"]');
  await p.setViewportSize(mobile);

  // CSV formula neutralization in enterprise export
  const csvText = await p.evaluate(async () => {
    let captured = null;
    const origDownload = window.triggerBlobDownload;
    window.triggerBlobDownload = (blob) => { captured = blob; };
    const origPlan = window.isEnterprisePlanActive;
    window.isEnterprisePlanActive = () => true;
    try {
      window.enterpriseState.projects = [{ id: 'p1', name: '=CMD|evil' }];
      window.enterpriseState.selectedProjectId = 'p1';
      window.enterpriseState.records = [{
        docNo: '+1234',
        date: '2026-12-25',
        projectName: '=HYPERLINK("http://evil")',
        location: '@SUM(A1)',
        contractor: '-bad',
        host: '主持人',
        signersCount: 1,
        status: 'submitted',
        submittedBy: 'a@b.c',
        submittedAt: '2026-12-25',
        integrityCode: 'ABCD',
        payload: { signatures: [{ name: '王', contractor: '甲', workerId: 'w1', signatureDataUrl: 'data:image/png;base64,AA' }] },
      }];
      window.exportEnterpriseRecordsCsv();
      return captured ? await captured.text() : '';
    } finally {
      window.triggerBlobDownload = origDownload;
      window.isEnterprisePlanActive = origPlan;
    }
  });
  assert.match(csvText, /(?:^|,)'\+1234(?:,|$)/m);
  assert.match(csvText, /"'=HYPERLINK/);
  assert.match(csvText, /(?:^|,)'@SUM\(A1\)(?:,|$)/m);
  assert.match(csvText, /(?:^|,)'-bad(?:,|$)/m);
});

test('A4 9-signer pagination has no duplicate slot numbers, docNo is masked, stale role resets, and coalesced quota-full IDB saves succeed', async (t) => {
  const { host: p } = await fixture(t);
  await setup(p);

  // 1. escapeHtml(0) preserves numeric zero
  assert.equal(await p.evaluate(() => escapeHtml(0)), '0');

  // 2. computePdfArchiveRevision changes when subtitle or weatherTemp changes
  const revDiffs = await p.evaluate(() => {
    const r0 = computePdfArchiveRevision(currentMeeting);
    window.brandProfile.subtitle = 'NEW SUBTITLE';
    const r1 = computePdfArchiveRevision(currentMeeting);
    currentMeeting.weatherTemp = 31;
    const r2 = computePdfArchiveRevision(currentMeeting);
    return { d1: r0 !== r1, d2: r1 !== r2 };
  });
  assert.deepEqual(revDiffs, { d1: true, d2: true });

  // 3. QR modal and guest preview mask full 16-hex docNo
  await p.evaluate(() => openGuestQrModal());
  await p.waitForSelector('#qrRelayStatusBanner[data-state="ok"]');
  const qrTag = await p.innerText('#qrDocNoTag');
  const fullDocNo = await p.evaluate(() => currentMeeting.docNo);
  assert.notEqual(qrTag, fullDocNo);
  assert.equal(qrTag, await p.evaluate((d) => formatDisplayDocNo(d), fullDocNo));
  await p.evaluate(() => {
    closeGuestQrModal();
    previewGuestModeInModal();
  });
  const guestHeader = await p.innerText('#guestHeaderDocNo');
  assert.ok(!guestHeader.includes(fullDocNo));
  assert.ok(guestHeader.includes(qrTag));
  await p.evaluate(() => exitGuestPreviewMode());

  // 4. Typing a new name after selecting from roster resets stale role, while editing a manual signer preserves custom role
  const roleChecks = await p.evaluate(async () => {
    workerRoster = [{ workerId: 'w_high', name: '高空王', contractor: '甲', role: '高空作業員' }];
    selectWorkerForSigning(0, true);
    const fsName = byId('fsSignerName');
    fsName.value = '新來人員';
    fsName.dispatchEvent(new Event('input', { bubbles: true }));
    const afterRosterOverride = byId('signerRoleInput').value;
    byId('signerRoleInput').value = '電焊工';
    const inlineName = byId('signerNameInput');
    inlineName.value = '新來人員修正';
    inlineName.dispatchEvent(new Event('input', { bubbles: true }));
    const afterManualTypoFix = byId('signerRoleInput').value;
    return { afterRosterOverride, afterManualTypoFix };
  });
  assert.deepEqual(roleChecks, { afterRosterOverride: '施工人員', afterManualTypoFix: '電焊工' });

  // 5. A4 pagination with 9 signatures has strictly unique sequential slot numbers (no duplicate blank slots)
  await p.evaluate(() => openSoloFullscreenSignature());
  await fsSign(p, '測試一');
  const slotCheck = await p.evaluate(() => {
    const m = currentMeeting;
    const base = m.signatures[0];
    m.hazards = Array.from({ length: 12 }, (_, i) => '危害項目' + (i + 1) + '：機電管路高處作業風險');
    m.measures = Array.from({ length: 12 }, (_, i) => '對策項目' + (i + 1) + '：配戴安全帶並落實斷電上鎖');
    m.signatures = Array.from({ length: 9 }, (_, i) => ({ ...base, id: 'sig9_' + i, name: '人員' + (i + 1) }));
    switchTab(3);
    const nums = [...document.querySelectorAll('#a4ReportSheet .report-signatures tbody tr td:nth-child(1), #a4ReportSheet .report-signatures tbody tr td:nth-child(6)')]
      .map((td) => td.textContent.trim())
      .filter(Boolean);
    const unique = new Set(nums);
    return { total: nums.length, unique: unique.size, hasDupes: nums.length !== unique.size };
  });
  assert.equal(slotCheck.hasDupes, false);
  assert.ok(slotCheck.total >= 9);

  // 6. Coalesced saves when localStorage throws QuotaExceededError still resolve true via IndexedDB
  const coalescedOk = await p.evaluate(async () => {
    cloneMeetingAsToday();
    await saveQueue;
    const origSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw Error('quota'); };
    try {
      const p1 = persistAllStateImmediately(false);
      const p2 = persistAllStateImmediately(false);
      const [r1, r2] = await Promise.all([p1, p2]);
      return [r1, r2];
    } finally {
      Storage.prototype.setItem = origSetItem;
    }
  });
  assert.deepEqual(coalescedOk, [true, true]);
});

test('enterprise Article 21-3 template opens a fresh meeting and preserves its notice in exports', async (t) => {
  const { host } = await fixture(t);
  await setup(host);
  const previous = await host.evaluate(async () => {
    const project = { id: 'p1', name: '屋頂修繕', code: 'P1', contractors: ['甲公司'], article213NoticeNo: 'R-001' };
    const ref = {
      collection: () => ref, doc: () => ref, where: () => ref,
      get: async () => ({ exists: true, data: () => project, docs: [] }),
    };
    window.firebase = { apps: [{}], firestore: () => ref };
    const ent = window.enterpriseState;
    Object.assign(ent, {
      user: { uid: 'u1', name: '負責人', email: 'pm@example.test' }, plan: 'pro',
      projects: [project], selectedProjectId: project.id,
    });
    window.setEnterpriseSubTab('archive');
    switchTab(4);
    return window.currentMeeting.docNo;
  });
  const template = host.getByRole('button', { name: '易踏穿屋頂作業・開新單' });
  assert.equal(await template.count(), 0);
  await host.evaluate(() => {
    window.enterpriseState.plan = 'enterprise';
    window.setEnterpriseSubTab('archive');
    switchTab(5);
  });
  const bank=host.locator('#enterpriseProjectsMount section').filter({has:host.getByRole('heading',{name:'第 21-3 條法定危險作業題庫',exact:true})});
  assert.equal(await bank.locator('details').count(),5);
  assert.equal(await bank.locator('details[open]').count(),0,'all statutory hazard groups start collapsed');
  await bank.locator('summary').filter({hasText:/^墜落$/}).click();
  host.once('dialog', dialog => dialog.accept());
  await template.click();
  await host.waitForFunction(docNo => window.currentMeeting.docNo !== docNo, previous);
  assert.equal(await host.locator('#inputArticle213NoticeNo').inputValue(), '', 'do not silently reuse a project receipt');
  assert.equal(await host.locator('#inputWorkSummary').inputValue(), '易踏穿屋頂作業');
  assert.equal(await host.locator('#preChecksContainer select').count(), 6);
  assert.equal(await host.locator('#preChecksContainer select').last().inputValue(), '');
  await host.locator('#inputArticle213NoticeNo').fill('R-002<&>');
  await host.evaluate(() => {
    relayReady = true;
    buildGuestSigningUrl = () => 'https://tbm.invalid/Safety/?g=1';
    copyTextSafe = async text => { window.copiedNotice = text; return true; };
  });
  const result = await host.evaluate(async () => {
    const meeting = window.currentMeeting;
    meeting.hazards.push('甲', '乙', '丙', '丁', '戊');
    await copyGuestLineNotice();
    const articleNotice = window.copiedNotice;
    const report = buildA4PagesPlan(meeting).pagesHtml.join('');
    const oldMeeting = { ...meeting };
    delete oldMeeting.article213NoticeNo;
    delete oldMeeting.article213PresetId;
    delete oldMeeting.article213PresetIds;
    delete oldMeeting.article213Checks;
    window.enterpriseState.records = [
      { id: 'article', docNo: meeting.docNo, payload: meeting, workSummary: '屋頂告知', status: 'pending' },
      { id: 'old', docNo: 'old', payload: oldMeeting, workSummary: '一般案件', status: 'pending' },
    ];
    window.setEnterpriseArchiveFilter('article213');
    window.currentMeeting = oldMeeting;
    await copyGuestLineNotice();
    return {
      articleNotice,
      ordinaryNotice: window.copiedNotice,
      archive: document.getElementById('enterpriseProjectsMount').textContent,
      report,
    };
  });
  assert.match(result.articleNotice, /法定危險作業通報編號：R-002<&>/);
  assert.match(result.articleNotice, /共 7 項危害及對應防災措施/);
  assert.match(result.articleNotice, /作業條件變更.*重新評估及通報/);
  assert.match(result.articleNotice, /12 小時/);
  assert.doesNotMatch(result.ordinaryNotice, /法定危險作業通報編號/);
  assert.match(result.report, /R-002&lt;&amp;&gt;/);
  assert.match(result.archive, /屋頂告知/);
  assert.doesNotMatch(result.archive, /一般案件/);
});

test('opening the source page loads the styled app and keeps URL parameters', async () => {
  const page = await browser.newPage();
  try {
    await page.route('**/*', route => {
      const request = new URL(route.request().url());
      if (request.origin !== 'https://tbm.invalid') return route.abort();
      const file = request.pathname === '/Safety/src/page.html'
        ? path.join(__dirname, '../src/page.html') : index;
      return route.fulfill({ path: file, contentType: 'text/html' });
    });
    for (const width of [390, 1157]) {
      await page.setViewportSize({ width, height: 840 });
      await page.goto(url + 'src/page.html?test=1#section', { waitUntil: 'commit' });
      await page.waitForURL(url + 'index.html?test=1#section');
      await page.waitForSelector('#hazardPresetsGrid button');
      assert.equal(await page.isVisible('#inputNotes'), true);
      assert.equal(await page.isVisible('#signerNameInput'), false);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      const summary = await page.locator('#inputWorkSummary').boundingBox();
      const location = await page.locator('#inputLocation').boundingBox();
      assert.ok(Math.abs(summary.x + summary.width - location.x - location.width) < 2);
      await page.click(width < 1024 ? '#mobNav-2' : '#tabBtn-2');
      assert.equal(await page.isVisible('#inputNotes'), false);
      assert.equal(await page.isVisible('#signerNameInput'), true);
      await page.click(width < 1024 ? '#mobNav-1' : '#tabBtn-1');
    }
  } finally {
    await page.close();
  }
});

async function permitFixture(t,opts={}) {
  const {host:p} = await fixture(t,opts);
  await p.evaluate(() => {
    const project = {id:'site',name:'廠房',contractors:['甲工程'],pmEmail:'lead@example.test'};
    const rows = new Map();
    window.qaPlanRows=rows;
    const root = {
      get: async () => ({exists:true,data:()=>project}),
      collection: () => ({
        doc: id => ({id,get:async()=>({id,exists:rows.has(id),data:()=>rows.get(id)})}),
        where: (key,op,value) => {const result={get:async()=>({docs:key==='planId'?[...rows.entries()].filter(([,v])=>v.planId===value&&v.kind==='work-plan-pdf-chunk-v1').map(([id,v])=>({id,data:()=>v})):[]})};return {...result,limit:()=>result};},
      }),
    };
    const db = {
      collection:()=>({doc:()=>root}),
      runTransaction:async fn=>fn({get:ref=>ref.get(),set:(ref,data)=>rows.set(ref.id,data),update:(ref,data)=>rows.set(ref.id,{...rows.get(ref.id),...data}),delete:ref=>rows.delete(ref.id)}),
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

test('enterprise backup settings download a named JSON and explicitly upload the same file', async t => {
  const p = await permitFixture(t);
  await p.evaluate(() => {
    const project=enterpriseState.projects[0];
    Object.assign(project,{code:'1150000',name:'測試廠房',status:'archived',adminEmails:[project.pmEmail]});
    const doc = {get:async()=>({data:()=>project}),collection:()=>({get:async()=>({docs:[],metadata:{fromCache:false,hasPendingWrites:false}})})};
    firebase.firestore=()=>({collection:()=>({doc:()=>doc})});
    window.backupUploads=[];
    uploadEnterpriseBackupToDrive=async(blob,name,owner,current)=>{
      if(!current())throw Error('wrong project');
      window.backupUploads.push({name,owner,data:JSON.parse(await blob.text())});
    };
    setEnterpriseSubTab('settings');
  });
  const local=p.waitForEvent('download');
  await p.getByRole('button',{name:'匯出完整備份',exact:true}).click();
  const first=await local;
  assert.match(first.suggestedFilename(),/^1150000-測試廠房-.*-完整備份-v4\.json$/);
  assert.equal(await p.evaluate(()=>backupUploads.length),0);
  await p.waitForFunction(()=>document.querySelector('#entBackupReceipt').textContent.includes('最近產檔：20'));
  assert.match(await p.locator('#entBackupReceipt').innerText(),/最近 Drive 儲存確認：本機無紀錄/);
  const original= require('node:fs').readFileSync(await first.path());
  await p.locator('#entBackupCheckFile').setInputFiles({name:'完整備份.json',mimeType:'application/json',buffer:original});
  await p.waitForFunction(()=>document.querySelector('#entBackupCheckResult').textContent.includes('檔案檢查通過'));
  assert.match(await p.locator('#entBackupCheckResult').innerText(),/未執行還原/);
  const receipt=await p.locator('#entBackupReceipt').innerText();
  const damaged=JSON.parse(original.toString());damaged.project.name='變更內容';
  await p.locator('#entBackupCheckFile').setInputFiles({name:'損壞備份.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(damaged))});
  await p.waitForFunction(()=>document.querySelector('#entBackupCheckResult').textContent.includes('檢查失敗'));
  assert.equal(await p.locator('#entBackupReceipt').innerText(),receipt);
  const dual=p.waitForEvent('download');
  await p.getByRole('button',{name:'本機＋Drive 備份',exact:true}).click();
  const second=await dual;
  await p.waitForFunction(()=>backupUploads.length===1);
  const uploaded=await p.evaluate(()=>backupUploads[0]);
  assert.equal(uploaded.name,second.suggestedFilename());
  assert.equal(uploaded.data.project.status,'archived');
  assert.equal(uploaded.data.partial,false);
  assert.equal(uploaded.owner,'lead@example.test');
  await p.waitForFunction(()=>document.querySelector('#entBackupReceipt').textContent.includes('最近 Drive 儲存確認：20'));
  await p.evaluate(()=>{
    enterpriseState.user={uid:'member',email:'worker@example.test',name:'工班'};
    setEnterpriseSubTab('settings');
  });
  assert.equal(await p.getByRole('button',{name:'本機＋Drive 備份',exact:true}).count(),0);
  assert.match(await p.locator('#entBackupReceipt').innerText(),/最近產檔：本機無紀錄｜最近 Drive 儲存確認：本機無紀錄/);
});
test('enterprise work permits require signatures, review and current approval before combined TBM', async t => {
  const p = await permitFixture(t);
  const modal = p.locator('.permit-dialog');
  const submit = modal.locator('[type=submit]');
  for (const type of ['hotwork','lifting']) {
    await p.locator(`.permit-types button[onclick*="${type}"]`).click();
    await modal.locator('[name=start]').fill('07:30');
    await modal.locator('[name=end]').fill('17:30');
    for (const input of await modal.locator('input[type=text],textarea').all()) await input.fill('測試作業');
    for (const input of await modal.locator('input[type=number]').all()) await input.fill(await input.getAttribute('data-transport-quantity')!==null?'1':'100');
    for (const box of await modal.locator('input[type=checkbox]').all()) await box.check();
    if (type === 'lifting') await modal.locator('[type=file]').setInputFiles(path.join(__dirname,'../icons/icon-192.png'));
    await submit.click();
    assert.match(await modal.locator('[role=alert]').innerText(),/簽名/);
    await expandedInk(p,'permit-applicant');
    if (type==='hotwork') await expandedInk(p,'permit-watch');
    await submit.click();
    await modal.waitFor({state:'hidden'});
    await p.getByText('檢視與審核',{exact:true}).click();
    assert.match(await modal.locator('.work-paper-review').innerText(),/業主／監造紙本簽核（留白）/);
    await modal.locator('select').selectOption('approved');
    await modal.locator('[name=comment]').fill('核對完成');
    await expandedInk(p,'permit-review');
    await submit.click();
    await modal.waitFor({state:'hidden'});
  }
  const download = p.waitForEvent('download');
  await p.getByText('A4 PDF',{exact:true}).first().click();
  assert.match((await download).suggestedFilename(),/^LT-.*\.pdf$/);
  for (const box of await p.locator('[name=tbmPermit]').all()) await box.check();
  p.once('dialog',d=>d.accept());
  await p.getByText('帶入今日工具箱會議').click();
  await p.waitForSelector('#meetingPermitRefs');
  const meeting=await p.evaluate(()=>currentMeeting);
  assert.equal(meeting.permitRefs.length,2);
  assert.equal(meeting.permitChecks.length,6);
  assert.equal(meeting.preChecks.length,0);
  assert.deepEqual(meeting.selectedPresets.sort(),['hotwork','lifting']);
  assert.equal(new Set(meeting.ppe).size,meeting.ppe.length);
  await p.evaluate(()=>{switchTab(5);setEnterpriseSubTab('permits');});
  await p.locator('.permit-row').filter({hasText:'動火作業'}).getByText('檢視紀錄').click();
  await modal.locator('[name=note]').fill('監火巡視完成');
  await modal.locator('[name=result]').fill('完工後復查完成');
  await modal.locator('[name=close]').check();
  await expandedInk(p,'permit-close');
  await submit.click();
  await modal.waitFor({state:'hidden'});
  assert.equal(await p.locator('[name=tbmPermit]').count(),1);
  assert.equal(await p.getByText('已結案',{exact:true}).filter({visible:true}).count(),1);
});

test('work plans preserve reviewed revisions, generate A4 sections and flow through permits to TBM', async t=>{
  const p = await permitFixture(t);
  await p.getByText('作業計畫書',{exact:true}).click();
  const modal = p.locator('.permit-dialog');
  const submit = modal.locator('[type=submit]');
  const types = p.locator('.plan-types button');
  assert.equal(await types.count(),7);
  for (const card of await types.all()) {
    await card.click();
    assert.ok(await modal.locator('.plan-risk').count()>0);
    await modal.getByText('關閉',{exact:true}).click();
  }
  await types.first().click();
  await modal.locator('[name=riskMethod]').selectOption('manual');
  await modal.locator('input[type=text],textarea').evaluateAll(fields=>{
    for(const field of fields) field.value='作業測試';
  });
  for (const input of await modal.locator('input[type=number]').all()) await input.fill(await input.getAttribute('data-transport-quantity')!==null?'1':'100');
  const multiline='索具識別與查驗紀錄\n保留第二行實際檢點';
  await modal.locator('[name=detail7]').fill(multiline);
  await modal.locator('[name=risk0]').first().fill('實際施工順序測試。'.repeat(45));
  await modal.locator('[name=risk1]').first().fill('實際危害及影響測試。'.repeat(45));
  await modal.locator('[name=risk3]').first().fill('實際防護及查驗方式測試。'.repeat(45));
  const operator=modal.locator('[data-person-role="起重機操作人員"]');
  await operator.locator('[data-person-part=name]').fill('測試操作員');
  await operator.locator('[data-person-part=credential]').fill('QA-123');
  await operator.locator('[data-person-part=phone]').fill('0900-000-000');
  const crew=modal.locator('[data-person-role="吊掛人員"]');
  await crew.locator('[data-person-add]').click();
  await crew.locator('[data-person-part=name]').last().fill('測試第二位');
  assert.equal(await crew.locator('[data-person-row]').count(),2);
  await modal.locator('[name=diagram]').setInputFiles(path.join(__dirname,'../icons/icon-192.png'));
  const pdfBytes=await p.evaluate(()=>Array.from(new Uint8Array(new jspdf.jsPDF().output('arraybuffer'))));
  const originalPdf=Buffer.concat([Buffer.from(pdfBytes),Buffer.alloc(600*1024,0x20)]);
  const attachment=modal.locator('[name=attachments]');
  await attachment.setInputFiles({name:'QA-超過上限.pdf',mimeType:'application/pdf',buffer:Buffer.alloc(5*1024*1024+1)});
  await p.waitForFunction(()=>document.querySelector('.work-plan-dialog [name=attachments]').validationMessage.includes('5 MB'));
  await attachment.setInputFiles([{name:'QA-機具檢查證明.pdf',mimeType:'application/pdf',buffer:originalPdf},
    {name:'QA-照片.png',mimeType:'image/png',buffer:require('node:fs').readFileSync(path.join(__dirname,'../icons/icon-192.png'))}]);
  await p.waitForFunction(()=>!document.querySelector('.work-plan-dialog [name=attachments]').validationMessage);
  assert.match(await modal.locator('[data-work-file-list]').innerText(),/QA-機具檢查證明.pdf/);
  assert.match(await modal.locator('[data-work-progress]').innerText(),/必填項目/);
  await expandedInk(p,'permit-planner');
  await submit.click();
  await modal.waitFor({state:'hidden'});
  const uploaded=await p.evaluate(()=>({plan:enterpriseState.plans[0],parts:[...qaPlanRows.values()].filter(r=>r.kind==='work-plan-pdf-chunk-v1')}));
  assert.match(uploaded.plan.details.find(x=>x.key==='起重機操作人員').value,/姓名：測試操作員\n作業資格／證明編號：QA-123\n聯絡電話：0900-000-000/);
  assert.match(uploaded.plan.details.find(x=>x.key==='吊掛人員').value,/姓名：測試第二位/);
  assert.equal(uploaded.plan.attachments[0].name,'QA-機具檢查證明.pdf');
  assert.match(uploaded.plan.attachments[1],/^data:image\/jpeg;base64,/);
  assert.equal(uploaded.parts.length,2);
  assert.ok(uploaded.parts.every(part=>!Object.hasOwn(part,'updatedAt')));
  await p.getByText('檢視與審核',{exact:true}).click();
  assert.match(await modal.innerText(),/QA-機具檢查證明.pdf/);
  // Internal audit remains visible; only the printed account row is removed.
  assert.equal(await modal.getByText('編製',{exact:true}).count(),1);
  assert.match(await modal.innerText(),/lead@example\.test/);
  const paperVerification=await p.evaluate(async row=>{
    const pages=await workPermits.plans.buildPlanPdfBlob(row,()=>true,true);
    const parsed=pages.map(page=>{const el=document.createElement('template');el.innerHTML=page;return el.content;});
    const text=parsed.map(el=>el.textContent).join(' ');
    return {text,labels:parsed.flatMap(el=>[...el.querySelectorAll('strong')].map(x=>x.textContent)),plannerSig:parsed.some(el=>!!el.querySelector('img[alt="編製人簽名"]'))};
  },uploaded.plan);
  assert.ok(!paperVerification.labels.includes('編製'));assert.doesNotMatch(paperVerification.text,/lead@example\.test/);
  assert.equal(paperVerification.plannerSig,true);assert.match(paperVerification.text,/專案審核/);assert.match(paperVerification.text,/業主／監造紙本簽核/);
  const rawDownload=p.waitForEvent('download');
  await modal.getByRole('button',{name:'下載原始 PDF：QA-機具檢查證明.pdf'}).click();
  const rawPdf=await rawDownload;
  assert.equal(rawPdf.suggestedFilename(),'QA-機具檢查證明.pdf');
  assert.deepEqual(require('node:fs').readFileSync(await rawPdf.path()),originalPdf);
  const bundleEvent=p.waitForEvent('download',{timeout:45000});
  await modal.getByRole('button',{name:'一鍵送審包 ZIP',exact:true}).click();
  const bundle=await bundleEvent;
  assert.match(bundle.suggestedFilename(),/待審核-送審包\.zip$/);
  const zip=require('fflate').unzipSync(require('node:fs').readFileSync(await bundle.path()));
  const names=Object.keys(zip);
  assert.ok(names.some(n=>n.startsWith('01-作業計畫書-')&&n.endsWith('.pdf')));
  assert.ok(names.includes('02-配置圖/01-現場配置圖.jpg'));
  assert.ok(names.includes('03-佐證附件/01-QA-機具檢查證明.pdf'));
  assert.ok(names.includes('03-佐證附件/02-已保存照片.jpg'));
  assert.deepEqual(Buffer.from(zip['03-佐證附件/01-QA-機具檢查證明.pdf']),originalPdf);
  assert.match(Buffer.from(zip[names.find(n=>n.startsWith('01-作業計畫書-'))]).subarray(0,6).toString(),/^%PDF-/);
  const manifest=Buffer.from(zip['00-送審清單.txt']).toString('utf8');
  assert.match(manifest,/專案審核狀態：待審核/);
  assert.match(manifest,/佐證附件：2 份/);
  assert.ok(manifest.includes(require('node:crypto').createHash('sha256').update(originalPdf).digest('hex')));
  assert.equal(await p.evaluate(()=>enterpriseState.plans[0].status),'pending');
  // A missing part must prevent the entire ZIP download, never omit the evidence.
  const prevented=await p.evaluate(async()=>{
    const entry=[...qaPlanRows.entries()].find(([,v])=>v.kind==='work-plan-pdf-chunk-v1');
    const original=triggerBlobDownload;let attempted=false;
    triggerBlobDownload=()=>{attempted=true};
    qaPlanRows.delete(entry[0]);
    try{await workPermits.plans.submissionPackage(enterpriseState.plans[0].id);}
    finally{qaPlanRows.set(...entry);triggerBlobDownload=original;}
    return !attempted;
  });
  assert.equal(prevented,true);
  await modal.getByText('關閉',{exact:true}).click();
  async function approve(){
    await p.getByText('檢視與審核',{exact:true}).click();
    assert.match(await modal.locator('.work-paper-review').innerText(),/業主／監造紙本簽核（留白）/);
    await modal.locator('select').selectOption('approved');
    await modal.locator('[name=comment]').fill('完成審核');
    await ink(p,'permit-review');
    await submit.click();
    await modal.waitFor({state:'hidden'});
  }
  assert.equal(await p.getByText('產生作業許可',{exact:true}).count(),0);
  await approve();
  await p.getByText('建立新版',{exact:true}).click();
  assert.equal(await modal.locator('[data-person-role="起重機操作人員"] [data-person-part=credential]').inputValue(),'QA-123');
  assert.equal(await modal.locator('[data-person-role="起重機操作人員"] [data-person-part=phone]').inputValue(),'0900-000-000');
  assert.equal(await modal.locator('[data-person-role="吊掛人員"] [data-person-row]').count(),2);
  await modal.locator('[name=reason]').fill('變更吊運路線');
  await expandedInk(p,'permit-planner');
  await submit.click();
  await modal.waitFor({state:'hidden'});
  await approve();
  assert.equal(await p.getByText('產生作業許可',{exact:true}).count(),1);
  assert.deepEqual(await p.evaluate(()=>enterpriseState.plans.map(row=>row.status)),['approved','superseded']);
  assert.equal(await p.evaluate(()=>enterpriseState.plans[0].attachments[0].fileId),uploaded.plan.attachments[0].fileId);
  const download = p.waitForEvent('download',{timeout:30000});
  await p.getByText('A4 PDF',{exact:true}).first().click();
  const file = await download;
  assert.match(file.suggestedFilename(),/-R02.pdf$/);
  const pdf = require('node:fs').readFileSync(await file.path(),'latin1');
  assert.ok(pdf.match(/\/Type\s*\/Page\b/g).length>=8);
  await p.getByText('產生作業許可',{exact:true}).click();
  assert.equal(await modal.getAttribute('aria-label'),'吊掛作業許可單');
  assert.equal(await modal.locator('[name=task]').inputValue(),'作業測試');
  await modal.getByText('關閉',{exact:true}).click();
  await p.getByText('作業許可',{exact:true}).click();
  assert.equal(await p.locator('#permitPlanSource option').count(),2,'only the current approved version is offered');
  await p.locator('#permitPlanSource').selectOption({label:await p.locator('#permitPlanSource option').nth(1).innerText()});
  await p.getByText('從核准計畫帶入',{exact:true}).click();
  await modal.waitFor();
  assert.equal(await modal.locator('[name=task]').inputValue(),'作業測試');
  assert.equal(await modal.locator('[name=location]').inputValue(),'作業測試');
  assert.equal(await modal.locator('[name=item7]').inputValue(),multiline);
  assert.equal(await modal.locator('[data-person-role="起重機操作人員"] [data-person-part=credential]').inputValue(),'QA-123');
  assert.equal(await modal.locator('[data-person-role="起重機操作人員"] [data-person-part=phone]').inputValue(),'0900-000-000');
  assert.equal(await modal.locator('[name=item1]').inputValue(),'100');
  assert.equal(await modal.locator('[name=start]').inputValue(),'');
  assert.equal(await modal.locator('[name=end]').inputValue(),'');
  assert.equal(await modal.locator('input[type=checkbox]:checked').count(),0);
  await modal.locator('[name=start]').fill('08:00');
  await modal.locator('[name=end]').fill('17:00');
  for (const box of await modal.locator('input[type=checkbox]').all()) await box.check();
  await ink(p,'permit-applicant');
  await submit.click();
  await modal.waitFor({state:'hidden'});
  await approve();
  await p.locator('[name=tbmPermit]').check();
  p.once('dialog',d=>d.accept());
  await p.getByText('帶入今日工具箱會議').click();
  await p.waitForSelector('#meetingPermitRefs');
  assert.match(await p.innerText('#meetingPermitRefs'),/PL-.*-R02/);
  assert.ok(await p.evaluate(()=>currentMeeting.hazards.includes('作業測試')));
});


test('21-3 grouped bank, quick self assessment, signed revision, PDF and combined TBM', async t=>{
  const p=await permitFixture(t);
  await p.getByText('作業計畫書',{exact:true}).click();
  assert.equal(await p.locator('[name=quickRiskPreset]').count(),17);
  const bank=await p.evaluate(()=>ENTERPRISE_PRESETS_21_3.map(p=>({id:p.id,group:p.group,scope:p.scope,clause:p.clause,paired:p.hazards.length===p.measures.length})));
  assert.equal(new Set(bank.map(p=>p.id)).size,17);
  assert.ok(bank.every(p=>p.scope&&p.clause&&p.paired));
  assert.equal(bank.filter(p=>p.group==='confined').length,4);
  await p.getByText('第 21-3 條｜自主風險評估快填').click();
  await p.locator('summary').filter({hasText:/^墜落$/}).click();
  await p.locator('[name=quickRiskPreset][value=fragile-roof]').check();
  await p.locator('summary').filter({hasText:/^缺氧／中毒$/}).click();
  await p.locator('[name=quickRiskPreset][value=confined-wastewater]').check();
  await p.getByText('開始自主風險評估',{exact:true}).click();
  const modal=p.locator('.permit-dialog');
  const submit=modal.locator('[type=submit]');
  assert.equal(await modal.locator('.plan-risk').count(),4);
  assert.equal(await modal.locator('[name=riskMethod]').inputValue(),'matrix');
  assert.equal(await modal.locator('[name=risk2L]').first().inputValue(),'');
  assert.equal(await modal.locator('[name=risk4S]').first().inputValue(),'');
  assert.match(await modal.locator('[name=risk1]').first().inputValue(),/屋面/);
  for(const key of ['location','period','procedure','controls','emergency']) await modal.locator('[name='+key+']').fill('示範測試資料');
  for(const input of await modal.locator('[name=risk2L],[name=risk2S]').all()) await input.selectOption('3');
  for(const input of await modal.locator('[name=risk4L]').all()) await input.selectOption('1');
  for(const input of await modal.locator('[name=risk4S]').all()) await input.selectOption('3');
  assert.match(await modal.locator('[data-stage=risk2] output').first().innerText(),/高.*9/);
  assert.match(await modal.locator('[data-stage=risk4] output').first().innerText(),/中.*3/);
  for(const input of await modal.locator('[name=riskStatus]').all()) await input.selectOption('尚未確認');
  await submit.click();
  assert.match(await modal.locator('[role=alert]').innerText(),/簽名/);
  await expandedInk(p,'permit-planner');
  await submit.click();
  await modal.waitFor({state:'hidden'});
  assert.equal(await p.getByText('帶入 TBM',{exact:true}).count(),0);
  await p.getByText('檢視與審核',{exact:true}).click();
  assert.match(await modal.innerText(),/尚未確認/);
  assert.match(await modal.locator('.work-paper-review').innerText(),/業主／監造紙本簽核（留白）/);
  await modal.locator('[name=decision]').selectOption('approved');
  await modal.locator('[name=comment]').fill('核備評估紀錄，未完成現場查核');
  await expandedInk(p,'permit-review');
  await submit.click();
  await modal.waitFor({state:'hidden'});
  const row=await p.evaluate(()=>enterpriseState.plans[0]);
  assert.deepEqual(row.article213PresetIds,['fragile-roof','confined-wastewater']);
  assert.equal(row.riskChecks.length,4);
  assert.equal(row.riskMatrixVersion,'osha-construction-3x3-v1');
  assert.deepEqual(row.riskScores[0],{before:{likelihood:3,severity:3,score:9,level:'高'},after:{likelihood:1,severity:3,score:3,level:'中'}});
  assert.match(row.risks[0].values[2],/高.*9/);
  assert.equal(row.status,'approved');
  const download=p.waitForEvent('download',{timeout:30000});
  await p.getByText('A4 PDF',{exact:true}).first().click();
  assert.equal((await download).suggestedFilename(),row.id+'.pdf');
  p.once('dialog',d=>d.accept());
  await p.getByText('帶入 TBM',{exact:true}).click();
  await p.waitForFunction(id=>currentMeeting.article213AssessmentRef===id,row.id);
  const meeting=await p.evaluate(()=>currentMeeting);
  assert.equal(meeting.article213NoticeNo,'');
  assert.deepEqual(meeting.article213PresetIds,row.article213PresetIds);
  assert.deepEqual(meeting.hazards,row.risks.map(r=>r.values[1]));
  assert.deepEqual(meeting.measures,row.risks.map(r=>r.values[3]));
  assert.equal(meeting.preChecks.length,0);
  assert.match(await p.evaluate(()=>buildA4PagesPlan(currentMeeting).pagesHtml.join('')),new RegExp(row.id));
  await p.evaluate(()=>cloneMeetingAsToday());
  assert.equal(await p.evaluate(()=>currentMeeting.article213AssessmentRef||''),'');
  assert.equal(await p.locator('#inputArticle213NoticeNo').inputValue(),'');
});


test('work-plan guidance is display-only and risk matrix supports all nine scores, manual mode and added rows', async t=>{
  const p=await permitFixture(t);
  await p.getByText('作業計畫書',{exact:true}).click();
  const modal=p.locator('.permit-dialog');
  const matrix=await p.evaluate(()=>[1,2,3].flatMap(l=>[1,2,3].map(s=>workRiskRating(l,s))));
  assert.deepEqual(matrix.map(r=>r.score),[1,2,3,2,4,6,3,6,9]);
  assert.deepEqual(matrix.map(r=>r.level),['低','低','中','低','中','高','中','高','高']);
  assert.equal(await p.evaluate(()=>workRiskRating('',3)),null);
  await p.locator('.plan-types button[onclick*="lifting"]').click();
  const weight=modal.locator('[name=detail1]');
  assert.equal(await weight.inputValue(),'');
  assert.match(await weight.getAttribute('placeholder'),/實際重量/);
  assert.match(await modal.locator('[name=detail5]').getAttribute('placeholder'),/荷重表/);
  assert.equal(await modal.locator('[name=criteria]').getAttribute('readonly'),'');
  assert.equal(await modal.locator('[name=risk2L]').first().inputValue(),'');
  assert.equal(await modal.locator('[name=risk2S]').first().inputValue(),'');
  await modal.locator('[name=risk2L]').first().selectOption('2');
  await modal.locator('[name=risk2S]').first().selectOption('3');
  assert.match(await modal.locator('[data-stage=risk2] output').first().innerText(),/高.*6/);
  await modal.locator('[name=riskMethod]').selectOption('manual');
  assert.equal(await modal.locator('[name=risk2]').first().isEnabled(),true);
  assert.equal(await modal.locator('[name=risk2L]').first().isEnabled(),false);
  await modal.locator('[name=criteria]').fill('公司自訂準則');
  await modal.locator('[name=riskMethod]').selectOption('matrix');
  assert.match(await modal.locator('[name=criteria]').inputValue(),/表7、9、12/);
  await modal.locator('[name=riskMethod]').selectOption('manual');
  assert.equal(await modal.locator('[name=criteria]').inputValue(),'公司自訂準則');
  await modal.locator('[name=riskMethod]').selectOption('matrix');
  const before=await modal.locator('.plan-risk').count();
  await modal.locator('.add-risk').click();
  assert.equal(await modal.locator('.plan-risk').count(),before+1);
  assert.equal(await modal.locator('[name=risk2L]').last().inputValue(),'');
  assert.equal(await modal.locator('[name=risk2L]').last().isEnabled(),true);
  assert.equal(await weight.inputValue(),'');
});


test('risk editors compare original and residual risk side by side, controls and owner below', async t=>{
  const p=await permitFixture(t);
  await p.setViewportSize({width:1280,height:900});
  await p.getByText('作業計畫書',{exact:true}).click();
  const modal=p.locator('.permit-dialog');
  async function layout(manual=false, narrow=false) {
    const boxes=await modal.locator('.plan-risk-fields').first().evaluate((el,manual)=>{
      const before=manual?el.querySelector('[name=risk2]').closest('[data-manual-field]'):el.querySelector('[data-stage=risk2]');
      const after=manual?el.querySelector('[name=risk4]').closest('[data-manual-field]'):el.querySelector('[data-stage=risk4]');
      const nodes=[before,after,el.querySelector('[name=risk3]').closest('label'),el.querySelector('[name=risk5]').closest('label')];
      return nodes.map(n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,bottom:r.bottom,width:r.width};});
    },manual);
    const [before,after,control,owner]=boxes;
    if(narrow){
      assert.ok(after.y>=before.bottom-2);
      assert.ok(control.y>=after.bottom-2);
      assert.ok(owner.y>=control.bottom-2);
    }else {
      assert.ok(Math.abs(before.y-after.y)<2);
      assert.ok(after.x>before.x+before.width-2);
      assert.ok(control.y>=Math.max(before.bottom,after.bottom)-2);
      assert.ok(Math.abs(control.y-owner.y)<2);
      assert.ok(owner.x>control.x+control.width-2);
    }
  }
  await p.locator('.plan-types button[onclick*="lifting"]').click();
  await layout();
  await modal.locator('[name=riskMethod]').selectOption('manual');
  await layout(true);
  await modal.locator('[name=riskMethod]').selectOption('matrix');
  await p.setViewportSize({width:390,height:844});
  await layout(false,true);
  await modal.getByText('關閉',{exact:true}).click();
  await p.setViewportSize({width:1280,height:900});
  await p.getByText('第 21-3 條｜自主風險評估快填').click();
  await p.locator('summary').filter({hasText:/^墜落$/}).click();
  await p.locator('[name=quickRiskPreset][value=fragile-roof]').check();
  await p.getByText('開始自主風險評估',{exact:true}).click();
  await layout();
  await modal.locator('[name=riskMethod]').selectOption('manual');
  await layout(true);
  await modal.locator('[name=riskMethod]').selectOption('matrix');
  await p.setViewportSize({width:390,height:844});
  await layout(false,true);
});

test('phone work-plan entry keeps large editable controls and scrolls within the keyboard viewport',async t=>{
  const p=await permitFixture(t);
  await p.getByText('作業計畫書',{exact:true}).click();
  await p.locator('.plan-types button[onclick*="lifting"]').click();
  const modal=p.locator('.work-plan-dialog');
  await modal.waitFor();
  const check=()=>modal.evaluate(el=>({
    width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height,
    maxOverflow:el.scrollWidth-el.clientWidth,
    viewport:document.querySelector('meta[name=viewport]').content,
    zoom:visualViewport.scale,
    fontSizes:[...el.querySelectorAll('input:not([type=checkbox]),select,textarea')].filter(n=>n.getClientRects().length).map(n=>parseFloat(getComputedStyle(n).fontSize)),
    columns:getComputedStyle(el.querySelector('.permit-grid')).gridTemplateColumns.split(' ').length,
    firstHint:getComputedStyle(el.querySelector('.work-field-help')).position,
    header:getComputedStyle(el.querySelector('.permit-bar')).position,
  }));
  let snapshot=await check();
  assert.ok(snapshot.fontSizes.every(size=>size>=17));
  assert.equal(snapshot.columns,1);
  assert.equal(snapshot.header,'sticky');
  assert.equal(snapshot.firstHint,'static');
  assert.ok(snapshot.maxOverflow<=2);
  assert.doesNotMatch(snapshot.viewport,/user-scalable=no|maximum-scale=1(?:[ ,]|$)/i);
  assert.equal(await modal.locator('[name=detail1]').getAttribute('inputmode'),'decimal');
  const longField=modal.locator('[name=detail7]');
  assert.equal(await longField.evaluate(el=>el.tagName),'TEXTAREA');
  assert.equal(await longField.getAttribute('maxlength'),'650');
  await longField.evaluate(el=>{
    el.dataset.delayedScrollCalls='0';
    const scroll=el.scrollIntoView.bind(el);
    el.scrollIntoView=(opts)=>{
      if(opts?.behavior==='smooth')el.dataset.delayedScrollCalls=String(Number(el.dataset.delayedScrollCalls)+1);
      return scroll(opts);
    };
  });
  await longField.fill('短文字');
  await p.waitForTimeout(300);
  assert.equal(await longField.getAttribute('data-delayed-scroll-calls'),'0','the global keyboard helper must not scroll the work-plan dialog again');
  const smallHeight=(await longField.boundingBox()).height;
  await longField.fill(Array.from({length:7},(_,i)=>'實際索具及查驗結果第'+(i+1)+'行').join('\n'));
  assert.ok((await longField.boundingBox()).height>smallHeight+30);
  assert.ok(await longField.evaluate(el=>el.scrollWidth<=el.clientWidth+2));
  await longField.fill('縮短');
  assert.ok(Math.abs((await longField.boundingBox()).height-smallHeight)<4);
  await modal.locator('[name=procedure]').fill('手機輸入測試');
  await p.setViewportSize({width:390,height:380});
  await p.waitForFunction(()=>{
    const el=document.querySelector('.work-plan-dialog'),a=document.activeElement;
    const r=el.getBoundingClientRect(),f=a.getBoundingClientRect(),header=el.querySelector('.permit-bar').getBoundingClientRect();
    return Math.abs(r.height-visualViewport.height)<3 && f.top>=header.bottom-2 && f.bottom<=r.bottom+1;
  });
  assert.equal(await modal.locator('[name=procedure]').inputValue(),'手機輸入測試');
  snapshot=await check();
  assert.equal(snapshot.zoom,1);
  assert.ok(snapshot.maxOverflow<=2);
  await p.setViewportSize({width:320,height:640});
  await p.waitForFunction(()=>document.querySelector('.work-plan-dialog').getBoundingClientRect().width<=321);
  assert.ok((await check()).maxOverflow<=2);
  await p.setViewportSize({width:844,height:390});
  await p.waitForFunction(()=>document.querySelector('.work-plan-dialog').getBoundingClientRect().width>800);
  assert.equal((await check()).zoom,1);
  await p.setViewportSize({width:1280,height:900});
  await p.waitForFunction(()=>document.querySelector('.work-plan-dialog').getBoundingClientRect().width<800);
  snapshot=await check();
  assert.equal(snapshot.columns,2);
  assert.equal(snapshot.header,'static');
  assert.equal(snapshot.firstHint,'static');
  const spans=await longField.evaluate(el=>getComputedStyle(el.closest('label')).gridColumn);
  assert.equal(spans,'1 / -1');
  assert.equal(await modal.locator('[name=procedure]').inputValue(),'手機輸入測試');
  await modal.getByText('關閉',{exact:true}).click();
  await p.setViewportSize(mobile);
  await p.getByText('第 21-3 條｜自主風險評估快填').click();
  await p.locator('summary').filter({hasText:/^墜落$/}).click();
  await p.locator('[name=quickRiskPreset][value=fragile-roof]').check();
  await p.getByText('開始自主風險評估',{exact:true}).click();
  snapshot=await check();
  assert.equal(snapshot.columns,1);
  assert.ok(snapshot.fontSizes.every(size=>size>=17));
  assert.ok(snapshot.maxOverflow<=2);
});

test('each plan offers a read-only example on the header without changing any actual fields', async t=>{
  const p=await permitFixture(t);
  await p.getByText('作業計畫書',{exact:true}).click();
  const editor=p.locator('.work-plan-dialog');
  const template=p.locator('.work-example-dialog');
  const types=await p.locator('.plan-types button').all();
  const coverage=await p.evaluate(()=>Object.entries(WORK_PLAN_EXAMPLES).map(([type,example])=>({
    type,expected:PERMIT_TYPES[type].fields.length+WORK_PLANS[type].length-1,
    actual:example.details.length
  })));
  assert.equal(types.length,7);
  assert.equal(coverage.length,7);
  assert.ok(coverage.every(row=>row.actual===row.expected));
  const getFields=()=>editor.evaluate(form=>[...form.querySelectorAll('input,textarea,select')].map(el=>[el.name,el.value,el.checked,el.disabled]));
  for(const [index,card] of types.entries()){
    await card.click();
    const button=editor.locator('.permit-bar').getByRole('button',{name:'填寫範本',exact:true});
    assert.equal(await button.count(),1);
    if(index===0){
      await editor.locator('[name=task]').fill('實際工程原本資料');
      await editor.locator('[name=detail1]').fill('999');
    }
    const before=await getFields();
    await button.click();
    await template.waitFor();
    assert.match(await template.innerText(),/示範專用・不是正式計畫書/);
    assert.match(await template.innerText(),/原始與殘餘風險填寫示例/);
    const evidence=template.locator('.work-example-row').filter({hasText:'建議準備的佐證'}).locator('dd');
    const lines=await evidence.innerText();
    assert.doesNotMatch(lines,/\\n/);
    assert.match(lines,/^1\. [^\n]+\n2\. [^\n]+\n3\. /);
    assert.equal(await evidence.evaluate(el=>getComputedStyle(el).whiteSpace),'pre-line');

    assert.equal(await template.locator('input,select,textarea,[type=submit]').count(),0);
    if(index===0){
      assert.match(await template.innerText(),/2,100.*示例 kg/);
      assert.match(await template.innerText(),/有效檢查及識別資料/);
    }
    await template.getByRole('button',{name:'返回填寫',exact:true}).first().click();
    await template.waitFor({state:'hidden'});
    assert.deepEqual(await getFields(),before);
    assert.equal(await p.evaluate(()=>qaPlanRows.size),0);
    await editor.getByRole('button',{name:'關閉',exact:true}).click();
  }
  await p.getByText('第 21-3 條｜自主風險評估快填').click();
  await p.locator('summary').filter({hasText:/^墜落$/}).click();
  await p.locator('[name=quickRiskPreset][value=fragile-roof]').check();
  await p.locator('summary').filter({hasText:/^缺氧／中毒$/}).click();
  await p.locator('[name=quickRiskPreset][value=confined-wastewater]').check();
  await p.getByText('開始自主風險評估',{exact:true}).click();
  const before=await getFields();
  await editor.getByRole('button',{name:'填寫範本',exact:true}).click();
  assert.match(await template.innerText(),/尚未確認/);
  assert.match(await template.innerText(),/通報/);
  const chosen=await p.evaluate(()=>[article213Preset('fragile-roof').name,article213Preset('confined-wastewater').name]);
  const exampleText=await template.innerText();
  const quickEvidence=await template.locator('.work-example-row').filter({hasText:'建議準備的佐證'}).locator('dd').innerText();
  assert.doesNotMatch(quickEvidence,/\\n/);
  assert.match(quickEvidence,/^1\. [^\n]+\n2\. [^\n]+\n3\. /);
  assert.ok(chosen.every(name=>exampleText.includes(name)));
  assert.equal(await template.locator('input,select,textarea,[type=submit]').count(),0);
  await template.getByRole('button',{name:'返回填寫',exact:true}).last().click();
  assert.deepEqual(await getFields(),before);
  assert.equal(await p.evaluate(()=>qaPlanRows.size),0);
});


test('one machine can serve several loads and separate work conditions, preserved in A4 and permits',async t=>{
  const p=await permitFixture(t);
  await p.getByText('作業計畫書',{exact:true}).click();
  const modal=p.locator('.permit-dialog'), machines=modal.locator('[data-transport-card=machines]'),
    cargo=modal.locator('[data-transport-card=cargo]'),ops=modal.locator('[data-transport-card=operations]');
  for(const type of ['lifting','moving']){
    await p.locator('.plan-types button[onclick*="'+type+'"]').click();
    assert.equal(await machines.count(),1);assert.equal(await cargo.count(),1);assert.equal(await ops.count(),1);
    await machines.first().locator('[name=detailTransportM01Name]').fill('QA-共用機具');
    await cargo.first().locator('[name=detail0]').fill('QA-AHU-01');
    await modal.locator('[data-transport-add=cargo]').click();
    assert.equal(await cargo.count(),2);
    const secondId=await cargo.nth(1).getAttribute('data-transport-id');
    await cargo.nth(1).locator('textarea').first().fill('QA-管材');
    const addOperation=modal.locator('[data-transport-add=operations]');
    // A real user navigates away from the text field and scrolls to the next
    // section. Wait for that focus/viewport change before the actual click.
    await addOperation.evaluate(el=>{
      document.activeElement?.blur();
      el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
    });
    await p.waitForFunction(()=>{
      const el=document.querySelector('[data-transport-add=operations]'),r=el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    });
    await addOperation.click();
    assert.equal(await ops.count(),2);
    const op2=await ops.nth(1).getAttribute('data-transport-id');
    await ops.nth(1).locator('[data-transport-ref=machines]').selectOption('M01');
    await ops.nth(1).locator('[data-transport-ref=cargo]').selectOption(secondId);
    if(type==='moving'){
      await modal.locator('[name=s116-scope]').selectOption('applicable');
      await modal.locator('[name=s116-route]').fill('車輛通過工區交叉點，隔離人車動線');
      await modal.locator('[name=s116-guide]').fill('王工：指定管制引導，通訊中斷停車');
    }
    await modal.locator('[name=riskMethod]').selectOption('manual');
    await modal.locator('input[type=text],textarea').evaluateAll(fields=>{
      for(const field of fields)if(!field.value)field.value='設備測試';
    });
    for(const input of await modal.locator('input[type=number]').all())await input.fill(await input.getAttribute('data-transport-quantity')!==null?'1':'100');
    const extraWeight=cargo.nth(1).locator('input[type=number]:not([data-transport-quantity])');
    await extraWeight.fill('200');
    if(type==='lifting'){
      const numbers=ops.nth(1).locator('input[type=number]:not([data-transport-quantity])');
      await numbers.nth(2).fill('300');await numbers.nth(3).fill('190');
      await p.waitForFunction(()=>document.querySelector('[data-work-review-warning]').textContent.includes('W02：'));
    }
    await modal.locator('[name=diagram]').setInputFiles(path.join(__dirname,'../icons/icon-192.png'));
    await ink(p,'permit-planner');
    if(type==='lifting'){
      await modal.locator('[type=submit]').click();
      assert.match(await modal.locator('[role=alert]').innerText(),/W02.*本次物件重量/);
      await ops.nth(1).locator('input[type=number]:not([data-transport-quantity])').nth(3).fill('230');
    }
    await modal.locator('[type=submit]').click();
    await modal.waitFor({state:'hidden'});
    const record=await p.evaluate(type=>enterpriseState.plans.find(r=>r.type===type),type);
    assert.equal(record.details.filter(x=>x.section==='machines'&&x.key==='name').length,1);
    assert.deepEqual(record.details.filter(x=>x.key==='machineRef').map(x=>x.ref),['M01','M01']);
    assert.deepEqual(record.details.filter(x=>x.key==='cargoRef').map(x=>x.ref),['L01',secondId]);
    assert.deepEqual(record.details.filter(x=>x.section==='cargo'&&x.key==='name').map(x=>x.value),['QA-AHU-01','QA-管材']);
    const row=p.locator('.permit-row').filter({hasText:record.id});
    await row.getByText('檢視與審核',{exact:true}).click();
    assert.match(await modal.innerText(),/M01｜機具名稱／識別/);
    assert.match(await modal.innerText(),/QA-管材/);
    await modal.locator('select[name=decision]').selectOption('approved');
    await modal.locator('[name=comment]').fill('測試核對');
    await ink(p,'permit-review');
    await modal.locator('[type=submit]').click();await modal.waitFor({state:'hidden'});
    // Revisions preserve ids, names, and references. Approved versions are not rewritten.
    await row.getByText('建立新版',{exact:true}).click();
    assert.equal(await machines.count(),1);assert.equal(await cargo.count(),2);assert.equal(await ops.count(),2);
    assert.equal(await cargo.nth(1).locator('textarea').first().inputValue(),'QA-管材');
    assert.equal(await ops.nth(1).locator('[data-transport-ref=machines]').inputValue(),'M01');
    assert.equal(await ops.nth(1).locator('[data-transport-ref=cargo]').inputValue(),secondId);
    await modal.getByText('關閉',{exact:true}).click();
    const printed=await p.evaluate(async id=>{
      const original=window.html2canvas,seen=[];
      window.html2canvas=async(el,opts)=>{seen.push(el.textContent);return original(el,opts);};
      try {await workPermits.plans.pdf(id);return seen.join('\n');}
      finally {window.html2canvas=original;}
    },record.id);
    assert.match(printed,/M01｜機具名稱／識別.*QA-共用機具/s);
    assert.match(printed,/L02｜物件名稱／設備編號.*QA-管材/s);
    assert.match(printed,/W02｜選用機具.*M01｜QA-共用機具/s);
    await row.getByText('產生作業許可',{exact:true}).click();
    assert.equal(await machines.count(),1);assert.equal(await cargo.count(),2);assert.equal(await ops.count(),2);
    assert.equal(await ops.nth(1).locator('[data-transport-ref=machines]').inputValue(),'M01');
    assert.equal(await ops.nth(1).locator('[data-transport-ref=cargo]').inputValue(),secondId);
    assert.equal(await modal.locator('[data-transport-add]').count(),0);
    assert.equal(await modal.locator('input[type=checkbox]:checked').count(),0);
    await modal.locator('[name=start]').fill('08:00');await modal.locator('[name=end]').fill('17:00');
    if(type==='moving'){
      assert.equal(await modal.locator('[name=s116-scope]').inputValue(),'applicable');
      assert.match(await modal.locator('[name=s116-guide]').inputValue(),/王工/);
      assert.equal(await modal.locator('[name=s116-inspection]').inputValue(),'');
      assert.equal(await modal.locator('[data-safety-confirm]').isChecked(),false);
      await modal.locator('[name=s116-inspection]').fill('08:00 王工確認引導到位及人車路線區隔');
    }

    for(const box of await modal.locator('input[type=checkbox]').all())await box.check();
    await ink(p,'permit-applicant');await modal.locator('[type=submit]').click();await modal.waitFor({state:'hidden'});
    const permit=await p.evaluate(type=>enterpriseState.permits.find(r=>r.type===type),type);
    assert.deepEqual(permit.details.filter(x=>x.key==='machineRef').map(x=>x.ref),['M01','M01']);
    assert.deepEqual(permit.details.filter(x=>x.key==='cargoRef').map(x=>x.ref),['L01',secondId]);
    assert.equal(permit.planId,record.id);
    if(type==='moving'){
      assert.match(permit.details.find(x=>x.compliance==='s116-guide').value,/王工/);
      assert.match(permit.details.find(x=>x.compliance==='s116-inspection').value,/08:00/);
      assert.equal(permit.checks.length,2);assert.match(permit.details.find(x=>x.compliance==='s116-confirm').value,/引導人員到位/);
    }

    await p.getByText('作業計畫書',{exact:true}).click();
  }
});

test('legacy single and multi equipment details retain original values for a new transport revision',async t=>{
  const p=await permitFixture(t);
  const result=await p.evaluate(()=>{
    const type='lifting',labels=[...PERMIT_TYPES[type].fields,...WORK_PLANS[type].slice(1)];
    const one=labels.map((label,i)=>({label,value:i===0?'原始吊物 A；尺寸 2×1 m':i===1?'123':i===2?'原始吊車規格':i===8?'王工\n原始證號':'原始 '+i}));
    const two=one.map((item,i)=>({label:'設備 2｜'+item.label,value:i===0?'原始管材 B':i===1?'456':item.value}));
    const original=JSON.stringify([...one,...two]),both=workTransportInitial(type,labels,[...one,...two]);
    const single=workTransportInitial(type,labels,one);
    return {both,single,unchanged:original===JSON.stringify([...one,...two])};
  });
  assert.equal(result.unchanged,true);
  assert.equal(result.single.machines.length,1);
  assert.equal(result.both.machines.length,2,'legacy machine identity is never guessed from repeated text');
  assert.equal(result.both.machines[0].values['起重機操作人員'],'王工\n原始證號');
  assert.equal(result.both.cargo[0].name,'原始吊物 A；尺寸 2×1 m');
  assert.equal(result.both.cargo[1].values['吊物重量（kg）'],'456');
  assert.equal(result.both.operations[1].machine,'M02');
  assert.deepEqual(result.both.operations[1].links,[{cargo:'L02',qty:'1'}]);
});

test('header account name collapses when cramped and restores when room returns',async t=>{
  const {host:p}=await fixture(t);
  const name='測試工程師（完整姓名）';
  await p.evaluate(name=>{
    window.brandProfile.name='測試工程有限公司';applyBrandProfileToUi();
    Object.assign(googleAuthState,{accessToken:'fixture',expiresAt:Date.now()+3600000,user:{name,email:'qa@example.invalid',picture:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+Xn0sAAAAASUVORK5CYII='}});
    updateGoogleAccountUi();
  },name);
  const pill=p.locator('#googleUserHeaderPill'),label=p.locator('#googleUserNameText');
  assert.equal(await pill.isVisible(),true);
  assert.equal(await label.isVisible(),false);
  assert.equal(await p.locator('#googleUserAvatar').isVisible(),true);
  assert.equal(await pill.getAttribute('aria-label'),'Google 帳號：'+name);
  await pill.click();assert.equal(await p.locator('#accountPopover').isVisible(),true);
  assert.equal(await p.locator('#popName').textContent(),name);
  await pill.click();assert.equal(await p.locator('#accountPopover').isVisible(),false);
  await p.evaluate(()=>{googleAuthState.user.name='測試工程師';updateGoogleAccountUi();});
  assert.equal(await label.isVisible(),false);
  await p.setViewportSize({width:1440,height:900});
  await label.waitFor({state:'visible'});
  assert.equal(await label.textContent(),'測試工程師');
  await p.setViewportSize({width:320,height:700});
  await p.evaluate(()=>{applyUserFontScale('xxl');googleAuthState.user.picture='';updateGoogleAccountUi();});
  assert.equal(await label.isVisible(),false);
  assert.equal(await p.locator('#googleUserInitial').isVisible(),true);
  await p.setViewportSize({width:1440,height:900});
  await p.evaluate(()=>applyUserFontScale('auto'));
  assert.equal(await label.isVisible(),true);
  assert.equal(await p.locator('#googleUserInitial').isVisible(),true);
});

test('narrow large-font screens keep account details, record names and calendar controls readable',async t=>{
  const p=await permitFixture(t);
  const long='測試工程｜高科技廠房空調設備及公用系統安裝新建改善專案超長名稱';
  await p.evaluate(long=>{
    const e=enterpriseState;
    Object.assign(e.projects[0],{name:long,code:'115012345678',client:'測試業主股份有限公司',pmName:'測試專案負責人'});
    window.brandProfile.name='測試工程有限公司';applyBrandProfileToUi();
    Object.assign(googleAuthState,{accessToken:'fixture',expiresAt:Date.now()+3600000,user:{name:'測試工程師（專案負責人）',email:'extremely-long-qa-test-account@example.invalid'}});updateGoogleAccountUi();
    window.savedMeetings=[{...currentMeeting,projectName:long}];
    e.records=[{id:'record',docNo:'TBM-20261231-TEST123',date:'2026-12-31',time:'08:00',status:'pending',projectName:long,workSummary:long,submittedBy:'測試工程師',contractor:'甲工程',people:1}];
    e.dailyLogs=[{date:'2026-12-31',workState:'正常施工',workItems:long,summary:{totalHeadcount:1}}];
  },long);
  const readable=async selector=>{
    const el=p.locator(selector).first();await el.waitFor();
    const box=await el.evaluate(n=>({left:n.getBoundingClientRect().left,right:n.getBoundingClientRect().right,width:innerWidth,overflow:n.scrollWidth-n.clientWidth}));
    assert.ok(box.left>=-1 && box.right<=box.width+1,`${selector} fits viewport: ${JSON.stringify(box)}`);
    assert.ok(box.overflow<=2,`${selector} full text fits: ${JSON.stringify(box)}`);
  };
  for(const [width,mode] of [[390,'auto'],[320,'xxl'],[430,'auto']]){
    await p.setViewportSize({width,height:844});await p.evaluate(mode=>applyUserFontScale(mode),mode);
    await readable('#headerBrandTitle');await readable('#headerBrandSub');
    await p.locator('#googleUserHeaderPill').click();await readable('#accountPopover');await readable('#popName');await readable('#popEmail');
    await p.locator('#googleUserHeaderPill').click();
    await p.evaluate(()=>switchTab(4));await readable('#kpiDocNoText');await readable('#savedRecordsList .record-card-title');
    await p.evaluate(()=>setEnterpriseSubTab('archive'));await readable('#enterpriseProjectsMount .record-card-title');
    await p.evaluate(()=>setEnterpriseSubTab('dailylog'));await readable('#enterpriseProjectsMount .record-card-title');await readable('label:has(#entDailyDate)');await readable('label:has(#entReportMonth)');
    await p.evaluate(()=>setEnterpriseSubTab('inspections'));await readable('label:has(#entInspDueDate)');
  }
});

test('guest header keeps document number and signing shortcut readable on narrow large-font phones',async t=>{
  const {host:p,context}=await fixture(t);await setup(p);
  await p.evaluate(()=>openGuestQrModal());await p.waitForSelector('#qrRelayStatusBanner[data-state="ok"]');
  const guest=await context.newPage();await guest.goto(await p.evaluate(()=>buildGuestSigningUrl()));await guest.waitForSelector('#guestSignFormCard');
  for(const [width,mode] of [[390,'auto'],[320,'xxl'],[430,'auto']]){
    await guest.setViewportSize({width,height:844});await guest.evaluate(mode=>applyUserFontScale(mode),mode);
    for(const selector of ['#guestBrandHeaderTitle','#guestHeaderDocNo','#guestSigningPage header a[href="#guestSignFormCard"]']){
      const box=await guest.locator(selector).evaluate(n=>({left:n.getBoundingClientRect().left,right:n.getBoundingClientRect().right,width:innerWidth,overflow:n.scrollWidth-n.clientWidth}));
      assert.ok(box.left>=-1&&box.right<=box.width+1&&box.overflow<=2,`${selector}: ${JSON.stringify(box)}`);
    }
  }
});

test('contractor prework notice is independent from TBM and preserves both signed versions and A4',async t=>{
  const p=await permitFixture(t);
  const before=await p.evaluate(()=>JSON.stringify(currentMeeting));
  await p.evaluate(()=>openProfessionalWorkbenchHome());
  await p.getByRole('button',{name:'展開全部功能',exact:true}).click();
  await p.locator('#professionalWorkbenchMount').getByRole('button',{name:'承攬商行前危害告知',exact:true}).click();
  await p.getByRole('button',{name:'建立承攬商告知單',exact:true}).click();
  const modal=p.locator('.work-plan-dialog');
  const fill=async()=>{
    for(const el of await modal.locator('input[type=text],textarea').all())await el.fill('測試承攬安全事項');
    await modal.locator('[name=recipientRole]').selectOption('承攬人代表人');
    await modal.locator('[name=method]').selectOption('書面／電子文件');
    await modal.locator('[name=contractDate]').fill('2026-12-31');
    await modal.locator('[name=noticeDate]').fill('2026-12-31');
    await modal.locator('[name=noticeTime]').fill('08:00');
    await modal.locator('[name=startDate]').fill('2027-01-01');
    await modal.locator('[name=startTime]').fill('08:00');
  };
  await fill();
  const beforeFields=await modal.evaluate(el=>Array.from(new FormData(el.querySelector('form')).entries()));
  const example=modal.locator('.permit-bar').getByRole('button',{name:'填寫範本',exact:true});
  await example.click();
  const template=p.locator('.work-example-dialog');
  await template.waitFor();assert.match(await template.innerText(),/示範專用・不是正式危害告知單/);assert.match(await template.innerText(),/RA-DEMO-001/);
  assert.equal(await template.locator('input,textarea,select,[type=submit]').count(),0);
  await template.getByRole('button',{name:'返回填寫',exact:true}).first().click();await template.waitFor({state:'hidden'});
  assert.deepEqual(await modal.evaluate(el=>Array.from(new FormData(el.querySelector('form')).entries())),beforeFields);
  assert.equal(await p.evaluate(()=>qaPlanRows.size),0);
  const paper=p.waitForEvent('download');await modal.getByText('下載待紙本簽認 A4',{exact:true}).click();
  assert.match((await paper).suggestedFilename(),/-待紙本簽認.pdf$/);
  assert.equal(await p.evaluate(()=>qaPlanRows.size),0,'unsigned paper draft must not be archived');
  await modal.locator('[name=confirmed]').check();
  await modal.locator('[type=submit]').click();assert.match(await modal.locator('[role=alert]').innerText(),/簽名/);
  await ink(p,'permit-noticeIssuer');await ink(p,'permit-noticeRecipient');
  await example.click();await template.getByRole('button',{name:'返回填寫',exact:true}).first().click();
  assert.equal(await modal.locator('canvas[data-ink=true]').count(),2,'read-only example does not change signature state');
  await modal.locator('[name=hazards]').fill('變更後的測試危害');
  assert.equal(await modal.locator('canvas[data-ink=true]').count(),0,'any changed text invalidates both signatures');
  assert.equal(await modal.locator('[name=confirmed]').isChecked(),false);
  await modal.locator('[name=confirmed]').check();
  await ink(p,'permit-noticeIssuer');await ink(p,'permit-noticeRecipient');
  await modal.locator('[type=submit]').click();await modal.waitFor({state:'hidden'});
  const row=await p.evaluate(()=>[...qaPlanRows.values()][0]);assert.equal(row.status,'signed');assert.equal(row.kind,'contractor-prework-notice-v1');assert.equal(row.hazards,'變更後的測試危害');
  assert.ok(row.issuerInk.startsWith('data:image/png'));assert.ok(row.recipientInk.startsWith('data:image/png'));
  assert.equal(await p.evaluate(()=>JSON.stringify(currentMeeting)),before,'notice must not change TBM');
  const record=p.locator('[data-notice-id="'+row.id+'"]');
  const pdf=p.waitForEvent('download');await record.getByRole('button',{name:'A4 PDF',exact:true}).click();const noticePdf=await pdf;assert.equal(noticePdf.suggestedFilename(),row.id.slice(-8).toUpperCase()+'.pdf');assert.match(require('node:fs').readFileSync(await noticePdf.path(),'latin1'),new RegExp('SafeSite Notice ID: '+row.id));
  await record.getByRole('button',{name:'依此重開新版',exact:true}).click();assert.equal(await modal.locator('canvas[data-ink=true]').count(),0);
  await fill();await modal.locator('[name=confirmed]').check();await ink(p,'permit-noticeIssuer');await ink(p,'permit-noticeRecipient');await modal.locator('[type=submit]').click();await modal.waitFor({state:'hidden'});
  const rows=await p.evaluate(()=>[...qaPlanRows.values()]);assert.equal(rows.length,2);assert.deepEqual(rows[0],row);assert.equal(rows[1].previousId,row.id);
  await p.evaluate(()=>setEnterpriseSubTab('plans'));assert.equal(await p.locator('#enterpriseProjectsMount').getByText(row.id,{exact:false}).count(),0);
  await p.evaluate(()=>setEnterpriseSubTab('permits'));assert.equal(await p.locator('#permitPlanSource option').filter({hasText:row.id}).count(),0);
  await p.evaluate(()=>{
    const project=enterpriseState.projects[0];Object.assign(project,{status:'active',adminEmails:[project.pmEmail]});
    const ref={get:async()=>({data:()=>project}),collection:key=>({get:async()=>({docs:key==='plans'?[...qaPlanRows.entries()].map(([id,data])=>({id,data:()=>data})):[],metadata:{fromCache:false,hasPendingWrites:false}})})};
    firebase.firestore=()=>({collection:()=>({doc:()=>ref})});
  });
  const backup=p.waitForEvent('download');await p.evaluate(()=>exportEnterpriseHandoverPack());
  const pack=JSON.parse(require('node:fs').readFileSync(await (await backup).path(),'utf8'));
  assert.equal(pack.rows.plans.length,2);assert.deepEqual(pack.rows.plans.map(x=>x.data),rows,'full project backup includes both independent signed notices');
  await p.evaluate(()=>{enterpriseState.projects[0].status='archived';setEnterpriseSubTab('notices');});
  assert.equal(await p.getByRole('button',{name:'建立承攬商告知單',exact:true}).count(),0);
});

test('professional workbench is first for enterprise, preserves existing tabs and routes to original actions',async t=>{
  const p=await permitFixture(t);
  const mount=p.locator('#professionalWorkbenchMount');
  assert.match(await p.locator('#mobNav-1').textContent(),/工具箱會議/);
  assert.match(await p.locator('#tabBtn-1').textContent(),/工具箱會議/);
  assert.equal(await p.locator('#mobNav-5').isVisible(),true);
  assert.equal(await p.locator('#hostMobileTabGrid > button').first().getAttribute('id'),'mobNav-5');
  await p.locator('#mobNav-5').click();
  assert.equal(await p.evaluate(()=>window.activeTab),5);
  assert.equal(await p.locator('#tabPanel-4').isVisible(),false);
  assert.match(await mount.innerText(),/廠房/);
  assert.equal(await mount.getByRole('button',{name:'開始今日工具箱會議',exact:true}).count(),1);
  await mount.getByRole('button',{name:'展開全部功能',exact:true}).click();
  await mount.getByRole('button',{name:'建立作業計畫書',exact:true}).click();
  assert.equal(await p.evaluate(()=>window.activeTab),5);
  assert.ok(await p.locator('#tabPanel-5 .plan-types button').count()>0);
  assert.equal(await p.locator('#tabPanel-4 #enterpriseProjectsMount').count(),0);
  assert.equal(await p.locator('#hostMobileTabGrid > button:visible').count(),5);
  assert.equal(await p.locator('#hostMobileTabGrid button[onclick*="openSoloFullscreenSignature"]').count(),0);
  await p.locator('#mobNav-5').click();
  assert.deepEqual(await p.locator('.workbench-subnav button').allTextContents(),['工作台','計畫與許可','現場作業','文件檔案室','團隊與設定']);
  assert.equal(await p.locator('#enterpriseWorkbenchSlot').isVisible(),false,'overview is not followed by the old archive shell');
  assert.equal(await mount.locator('#workbenchAllActions').getAttribute('open'),'');
  assert.equal(await p.evaluate(()=>localStorage.getItem('tbm_workbench_all_actions')),'1');
  await mount.getByRole('button',{name:'新增工安缺失',exact:true}).click();
  assert.equal(await p.evaluate(()=>window.activeTab),5);
  assert.match(await p.locator('#tabPanel-5 #enterpriseProjectsMount').innerText(),/新增工安稽查缺失單/);
  assert.equal(await p.locator('#enterpriseProjectsMount').getByText('企業專案工程小組＆檔案室',{exact:true}).count(),0);
  await mount.getByRole('button',{name:'施工日誌',exact:true}).click();
  assert.match(await p.locator('#enterpriseProjectsMount').innerText(),/每日施工日誌/);
  await mount.getByRole('button',{name:'團隊與設定',exact:true}).click();
  await mount.getByRole('button',{name:'負責人移交',exact:true}).click();
  assert.equal(await p.locator('[data-workbench-module=handover]').count(),1);
  await mount.getByRole('button',{name:'專案設定',exact:true}).click();
  assert.equal(await p.locator('[data-workbench-module=settings]').count(),1);
  await mount.getByRole('button',{name:'文件檔案室',exact:true}).click();
  assert.equal(await p.locator('[data-workbench-module=archive]').count(),1);
  await mount.getByRole('button',{name:'＋ 建立專案',exact:true}).click();
  assert.equal(await p.locator('#tabPanel-5 #entNewProjName').isVisible(),true,'existing project users can open the same create form');
  assert.equal(await p.evaluate(()=>qaPlanRows.size),0);
  await mount.getByRole('button',{name:'‹ 返回工作台',exact:true}).click();
  assert.equal(await p.locator('#enterpriseWorkbenchSlot').isVisible(),false);
  await p.setViewportSize({width:1280,height:900});
  assert.deepEqual(await p.locator('#hostDesktopTabGrid > button').evaluateAll(bs=>bs.map(b=>b.id)),['tabBtn-5','tabBtn-1','tabBtn-2','tabBtn-3','tabBtn-4']);
  await p.locator('#tabBtn-5').click();
  await p.evaluate(()=>{enterpriseState.detailErrors=['plans'];renderProfessionalWorkbench();});
  assert.match(await mount.innerText(),/待確認/);
  await p.evaluate(()=>{enterpriseState.projects=[];enterpriseState.selectedProjectId='';renderProfessionalWorkbench();});
  await mount.getByRole('button',{name:'建立第一個工程專案',exact:true}).click();
  assert.equal(await p.evaluate(()=>window.activeTab),5);
  assert.equal(await p.locator('#tabPanel-5 #entNewProjName').isVisible(),true);
  await p.evaluate(()=>{switchTab(5);enterpriseState.plan='free';renderAccountPlanBadges();});
  assert.equal(await p.evaluate(()=>window.activeTab),1);
  assert.equal(await p.locator('#tabBtn-5').isVisible(),false);
  assert.equal(await p.locator('#tabPanel-4 #enterpriseProjectsMount').count(),1);
  await p.evaluate(()=>switchTab(5));
  assert.equal(await p.evaluate(()=>window.activeTab),1);
  assert.equal(await p.evaluate(()=>qaPlanRows.size),0);
});

// Regression: project quick-apply must not overwrite a locked briefing or move
// away from a signed meeting until its local save has actually succeeded.
test('project quick-apply preserves signed and live QR meetings on failed saves and stale confirmations',async t=>{
  const p=await permitFixture(t);
  const result=await p.evaluate(async()=>{
    const old=window.currentMeeting;
    Object.assign(old,{projectName:'原始工程',isDefaultUnmodified:false,signatures:[{name:'測試簽名'}]});
    const originalPersist=persistAllStateImmediately, originalConfirm=openConfirmDialog;
    let confirmed, calls=0, saved=false;
    openConfirmDialog=(_title,_message,cb)=>{confirmed=cb;};
    persistAllStateImmediately=async()=>{calls++;return saved;};
    try{
      applyEnterpriseProjectToMeeting();
      await confirmed();
      const failedSigned={same:currentMeeting===old,calls,name:old.projectName,signatureCount:old.signatures.length};
      window.currentMeeting=old;old.signatures=[];old.relayKey='qa-live';old.relayPublished=true;
      confirmed=null;calls=0;
      applyEnterpriseProjectToMeeting();
      const qrPrompt=typeof confirmed==='function';
      if(qrPrompt) await confirmed();
      const failedQR={same:currentMeeting===old,name:old.projectName,key:old.relayKey,calls};
      // A confirmation belongs to the selected account, project and meeting.
      window.currentMeeting=old;old.signatures=[{name:'測試簽名'}];delete old.relayKey;
      confirmed=null;calls=0;saved=true;
      applyEnterpriseProjectToMeeting();
      const replacement=createDefaultMeeting(true);window.currentMeeting=replacement;
      await confirmed();
      const stale={same:currentMeeting===replacement,calls};
      // Successful save keeps the original record and creates a distinct new draft.
      window.currentMeeting=old;confirmed=null;calls=0;
      applyEnterpriseProjectToMeeting();await confirmed();
      return {failedSigned,qrPrompt,failedQR,stale,success:{different:currentMeeting.docNo!==old.docNo,project:currentMeeting.projectName,signatures:currentMeeting.signatures.length,calls}};
    }finally{persistAllStateImmediately=originalPersist;openConfirmDialog=originalConfirm;}
  });
  assert.deepEqual(result.failedSigned,{same:true,calls:1,name:'原始工程',signatureCount:1});
  assert.equal(result.qrPrompt,true);
  assert.deepEqual(result.failedQR,{same:true,name:'原始工程',key:'qa-live',calls:1});
  assert.deepEqual(result.stale,{same:true,calls:0});
  assert.deepEqual(result.success,{different:true,project:'廠房',signatures:0,calls:2});
});

test('enterprise invite cannot join using a newly switched account or report unverified membership',async t=>{
  const p=await permitFixture(t);
  const result=await p.evaluate(async()=>{
    const originalUser=enterpriseState.user, originalRefresh=window.refreshEnterpriseProjects;
    const projectName='測試邀請', projectId='target';
    let writes=0, switchOnRead=true, messages=[];
    const originalToast=showToast;
    showToast=(msg,type)=>messages.push({msg,type});
    firebase.firestore=Object.assign(()=>({collection:name=>({doc:()=>name==='inviteCodes'?{
      get:async()=>{if(switchOnRead)enterpriseState.user={uid:'other',email:'other@example.test',name:'另一帳號'};
        return {exists:true,data:()=>({projectId,projectName})};}
    }:{get:async()=>({exists:false}),update:async()=>{writes++;}}})}),{FieldValue:{arrayUnion:v=>v}});
    firebase.auth=()=>({currentUser:enterpriseState.user});
    window.refreshEnterpriseProjects=async()=>{};
    try{
      await joinEnterpriseProjectByCode('TBM-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
      const switched={writes,success:messages.some(x=>x.type==='success')};
      switchOnRead=false;enterpriseState.user=originalUser;messages=[];writes=0;
      await joinEnterpriseProjectByCode('TBM-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
      const notVerified={writes,success:messages.some(x=>x.type==='success')};
      messages=[];writes=0;
      window.refreshEnterpriseProjects=async()=>{enterpriseState.projects.push({id:projectId,name:projectName});};
      await joinEnterpriseProjectByCode('TBM-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
      const verified={writes,success:messages.some(x=>x.type==='success')};
      return {switched,notVerified,verified};
    }finally{showToast=originalToast;window.refreshEnterpriseProjects=originalRefresh;}
  });
  assert.deepEqual(result.switched,{writes:0,success:false});
  assert.deepEqual(result.notVerified,{writes:1,success:false});
  assert.deepEqual(result.verified,{writes:1,success:true});
});

test('free plan reports keep the transparent raster watermark without tainting PDF canvases',async t=>{
  const {host:p}=await fixture(t);
  await setup(p);
  const result=await p.evaluate(async()=>{
    switchTab(3);
    const watermark=document.querySelector('#a4ReportSheet [data-report-watermark]');
    const css=watermark.style.backgroundImage;
    const src=css.match(/data:image\/png;base64,[A-Za-z0-9+/=]+/)?.[0];
    if(!src)throw Error('Missing PNG watermark');
    const img=new Image();img.src=src;await img.decode();
    const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
    const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
    let transparent=0, ink=0;
    for(let i=3;i<pixels.length;i+=4){if(pixels[i]===0)transparent++;else ink++;}
    const blob=await generateSinglePagePdfBlob();
    const originalPlan=enterpriseState.plan, originalUser=enterpriseState.user;
    enterpriseState.plan='enterprise';enterpriseState.user={uid:'qa',email:'qa@example.test'};
    const enterprise=buildFreePlanWatermarkHtml();
    enterpriseState.plan=originalPlan;enterpriseState.user=originalUser;
    return {transparent,ink,pdf:(await blob.text()).slice(0,5),enterprise};
  });
  assert.ok(result.transparent>0&&result.ink>0);
  assert.equal(result.pdf,'%PDF-');
  assert.equal(result.enterprise,'');
});

test('approved assessments and signed notices seed fresh documents without reusing approvals or signatures',async t=>{
  const p=await permitFixture(t);
  const assessment={id:'PL-TEST-R01',type:'article213',status:'approved',task:'實際風管施工',location:'A 棟機房',contractor:'實際甲廠商',period:'本週施工',procedure:'依批准圖說與共同作業安排',controls:'待現場查驗後才可施作',emergency:'依現場設置撤離集合點',submittedAt:'2026-12-30T01:00:00Z',updatedAt:1,
    risks:[['第一工項','觸電','高','確認隔離','低','現場工安'],['第二工項','夾傷','高','確認警戒','中','作業主管']],riskChecks:['尚未確認','已查核']};
  await p.evaluate(row=>{
    qaPlanRows.set(row.id,row);
    const pending={...row,id:'PL-PENDING-R01',status:'pending'};qaPlanRows.set(pending.id,pending);
    enterpriseState.plans=[row,pending];enterpriseState.partialDetails=['plans'];setEnterpriseSubTab('notices');
  },assessment);
  const rejected=await p.evaluate(async row=>{
    const ref={collection:()=>({doc:()=>({})})};
    const results=[];
    for(const metadata of [{fromCache:true},{hasPendingWrites:true}]){
      try{await requireReusableWorkSource({get:async()=>({exists:true,metadata,data:()=>row})},ref,row,'notice');results.push(false);}
      catch(e){results.push(/來源文件已變更/.test(e.message));}
    }
    return results;
  },assessment);
  assert.deepEqual(rejected,[true,true]);
  await p.getByRole('button',{name:'建立承攬商告知單',exact:true}).click();
  const modal=p.locator('.work-plan-dialog');
  assert.match(await modal.locator('[data-work-source]').innerText(),/目前僅顯示已載入文件/);
  await modal.locator('[name=task]').fill('原填寫作業');
  await modal.locator('[data-work-source-id]').selectOption(assessment.id);
  assert.equal(await modal.locator('[data-work-source-id] option[value="PL-PENDING-R01"]').count(),0);
  p.once('dialog',d=>d.dismiss());
  await modal.locator('[data-work-source-import]').click();
  await p.waitForFunction(()=>!document.querySelector('[data-work-source-import]').disabled);
  assert.equal(await modal.locator('[name=task]').inputValue(),'原填寫作業');
  await modal.locator('[name=confirmed]').check();
  await ink(p,'permit-noticeIssuer');await ink(p,'permit-noticeRecipient');
  await modal.locator('[data-work-source-id]').selectOption('');
  await modal.locator('[data-work-source-id]').selectOption(assessment.id);
  p.once('dialog',d=>d.dismiss());
  await modal.locator('[data-work-source-import]').click();
  await p.waitForFunction(()=>!document.querySelector('[data-work-source-import]').disabled);
  assert.equal(await modal.locator('canvas[data-ink=true]').count(),2);
  p.once('dialog',d=>d.accept());
  await modal.locator('[data-work-source-import]').click();
  await p.waitForFunction(()=>document.querySelector('[data-work-source-status]').textContent.includes('已帶入'));
  assert.equal(await modal.locator('[name=task]').inputValue(),assessment.task);
  assert.equal(await modal.locator('[name=contractor]').inputValue(),assessment.contractor);
  assert.equal(await modal.locator('[name=scope]').inputValue(),assessment.procedure);
  assert.match(await modal.locator('[name=hazards]').inputValue(),/觸電/);
  assert.match(await modal.locator('[name=controls]').inputValue(),/確認隔離/);
  assert.match(await modal.locator('[name=assessmentRef]').inputValue(),/PL-TEST-R01.*自主風險評估/);
  assert.match(await modal.locator('[name=assessmentRef]').inputValue(),/尚未確認/);
  assert.equal(await modal.locator('canvas[data-ink=true]').count(),0);
  assert.equal(await modal.locator('[name=confirmed]').isChecked(),false);
  assert.equal(await modal.locator('[name=contractDate]').inputValue(),'');
  assert.equal(await modal.locator('[name=recipientRole]').inputValue(),'');
  assert.equal(await p.evaluate(()=>qaPlanRows.size),2);
  for(const key of ['issuerRole','recipientName','environment'])await modal.locator('[name='+key+']').fill('實際現場補充');
  await modal.locator('[name=recipientRole]').selectOption('承攬人代表人');
  await modal.locator('[name=method]').selectOption('書面／電子文件');
  await modal.locator('[name=contractDate]').fill('2026-12-31');
  await modal.locator('[name=startDate]').fill('2027-01-01');await modal.locator('[name=startTime]').fill('08:00');
  await modal.locator('[name=confirmed]').check();
  await ink(p,'permit-noticeIssuer');await ink(p,'permit-noticeRecipient');
  await p.evaluate(id=>qaPlanRows.set(id,{...qaPlanRows.get(id),status:'superseded'}),assessment.id);
  await modal.locator('[type=submit]').click();
  assert.match(await modal.locator('[role=alert]').innerText(),/來源文件已變更/);
  assert.equal(await p.evaluate(()=>qaPlanRows.size),2);
  await p.evaluate(row=>qaPlanRows.set(row.id,row),assessment);
  await modal.locator('[type=submit]').click();
  await modal.waitFor({state:'hidden'});
  const notice=await p.evaluate(()=>[...qaPlanRows.values()].find(r=>r.kind==='contractor-prework-notice-v1'));
  assert.equal(notice.status,'signed');assert.match(notice.assessmentRef,/PL-TEST-R01/);
  assert.deepEqual(await p.evaluate(id=>qaPlanRows.get(id),assessment.id),assessment);
  await p.evaluate(()=>setEnterpriseSubTab('plans'));
  await p.locator('.plan-types button[onclick*="hotwork"]').click();
  await modal.locator('[data-work-source-id]').selectOption(notice.id);
  p.once('dialog',d=>d.accept());
  await modal.locator('[data-work-source-import]').click();
  await p.waitForFunction(()=>document.querySelector('[data-work-source-status]').textContent.includes('已帶入'));
  assert.equal(await modal.locator('[name=task]').inputValue(),assessment.task);
  assert.equal(await modal.locator('[name=risk1]').count(),2);
  assert.match(await modal.locator('[name=risk1]').first().inputValue(),/觸電/);
  assert.equal(await modal.locator('[name=risk2L]').first().inputValue(),'');
  assert.equal(await modal.locator('[name=risk4S]').first().inputValue(),'');
  assert.equal(await modal.locator('canvas[data-ink=true]').count(),0);
  assert.equal(await modal.locator('[name=diagram]').evaluate(el=>el.files.length),0);
  for(const field of await modal.locator('input[type=text],textarea,[data-person-part=name]').all()){
    if(!await field.isVisible() || !await field.isEditable() || await field.inputValue())continue;
    await field.fill('實際施工補充資料');
  }
  for(const input of await modal.locator('input[type=number]').all())await input.fill('1');
  for(const input of await modal.locator('[name=risk2L],[name=risk2S],[name=risk4L],[name=risk4S]').all())await input.selectOption('1');
  await modal.locator('[name=diagram]').setInputFiles(path.join(__dirname,'../icons/icon-192.png'));
  await ink(p,'permit-planner');
  await modal.locator('[type=submit]').click();
  await modal.waitFor({state:'hidden'});
  const plan=await p.evaluate(()=>[...qaPlanRows.values()].find(r=>r.type==='hotwork'));
  assert.equal(plan.status,'pending');assert.equal(plan.reusedSourceId,notice.id);assert.equal(plan.reusedSourceType,'contractor-notice');
  assert.equal(plan.reviewInk,undefined);assert.equal(plan.attachments.length,0);
  assert.match(plan.risks[0].values[1],/觸電/);
  await p.evaluate(()=>setEnterpriseSubTab('notices'));
  p.once('dialog',d=>d.accept());
  await p.locator('[data-notice-id="'+notice.id+'"]').getByRole('button',{name:'帶入 TBM',exact:true}).click();
  await p.waitForFunction(task=>currentMeeting.workSummary===task,assessment.task);
  const meeting=await p.evaluate(()=>currentMeeting);
  assert.equal(meeting.contractor,assessment.contractor);assert.equal(meeting.location,assessment.location);
  assert.match(meeting.notes,new RegExp(notice.id));assert.match(meeting.hazards.join(' '),/觸電/);assert.match(meeting.measures.join(' '),/確認隔離/);
  assert.equal(meeting.signatures.length,0);assert.equal(meeting.preChecks.length,0);assert.equal(meeting.article213NoticeNo||'','');
  assert.equal((meeting.permitRefs||[]).length,0);
  assert.deepEqual(await p.evaluate(id=>qaPlanRows.get(id),notice.id),notice);
});

test('project qualification ledger uploads and reuses evidence with explicit selection, status and write restrictions',async t=>{
  const p=await permitFixture(t);
  p.on('dialog',d=>d.accept());
  await p.locator('#mobNav-5').click();
  await p.getByRole('button',{name:'展開全部功能',exact:true}).click();
  await p.getByRole('button',{name:'人員及機具資格台帳',exact:true}).click();
  await p.getByRole('button',{name:'新增人員資格',exact:true}).click();
  let modal=p.locator('.permit-dialog');
  await modal.locator('[name=name]').fill('QA 操作員');
  await modal.locator('[name=company]').fill('QA 公司');
  await modal.locator('[name=detail]').fill('起重機操作資格');
  await modal.locator('[name=cert1No]').fill('QA-OP');
  await modal.locator('[name=cert1Expiry]').fill('2099-12-31');
  await modal.locator('[name=cert1Ref]').fill('QA 原件');
  const pdf=Buffer.from(await p.evaluate(()=>Array.from(new Uint8Array(new jspdf.jsPDF().output('arraybuffer')))));
  await modal.locator('[name=files]').setInputFiles({name:'資格測試.pdf',mimeType:'application/pdf',buffer:pdf});
  await modal.getByRole('button',{name:'儲存台帳',exact:true}).click();
  await modal.waitFor({state:'hidden'});
  const initial=await p.evaluate(()=>enterpriseState.qualifications[0]);
  assert.equal(initial.status,'qualification');assert.equal(initial.version,1);assert.ok(initial.attachments[0].fileId);
  assert.equal(await p.evaluate(()=>qaPlanRows.size),2);
  assert.equal(await p.getByText('效期尚未屆滿',{exact:true}).count(),1);
  await p.locator('#qualLedgerList summary').click();
  const download=p.waitForEvent('download');await p.getByRole('button',{name:'下載 資格測試.pdf',exact:true}).click();
  const received=Buffer.from(require('node:fs').readFileSync(await (await download).path()));assert.deepEqual(received,pdf);
  await p.getByRole('button',{name:'新增機具／證明',exact:true}).click();
  await modal.locator('[name=name]').fill('QA-CR01');
  await modal.locator('[name=detail]').fill('測試吊車規格');
  await modal.locator('[name=cert1No]').fill('QA-M');
  await modal.locator('[name=cert1Expiry]').fill('2020-01-01');
  await modal.getByRole('button',{name:'儲存台帳',exact:true}).click();
  await modal.waitFor({state:'hidden'});
  assert.equal(await p.getByText('已過期',{exact:true}).count(),1);
  await p.evaluate(()=>{enterpriseState.user={uid:'worker',email:'worker@example.test',name:'工班'};renderEnterpriseWorkspace();});
  assert.equal(await p.getByRole('button',{name:'新增機具／證明',exact:true}).count(),0);
  await p.evaluate(()=>{enterpriseState.user={uid:'pm',email:'lead@example.test',name:'王工'};setEnterpriseSubTab('plans');});
  assert.equal(await p.locator('#enterpriseProjectsMount .permit-row').count(),0);
  await p.locator('.plan-types button').first().click();
  const operator=modal.locator('[data-person-role="起重機操作人員"]');
  await operator.locator('[data-qualification-pick=person]').selectOption(initial.id);
  assert.equal(await operator.locator('[data-person-part=name]').inputValue(),'QA 操作員');
  assert.match(await operator.locator('[data-person-part=credential]').inputValue(),/QA-OP.*2099-12-31/);
  const machine=await p.evaluate(()=>enterpriseState.qualifications.find(x=>x.category==='machine'));
  await modal.locator('[data-qualification-pick=machine]').selectOption(machine.id);
  assert.equal(await modal.locator('[name=detailTransportM01Name]').inputValue(),'QA-CR01');
  assert.equal(await modal.locator('[name=detail2]').inputValue(),'測試吊車規格');
  const quote=modal.getByText('引用資格台帳 PDF 佐證（選填）',{exact:true});await quote.click();
  await modal.locator('[data-qualification-file]').check();
  const result=await modal.evaluate(async(_,original)=>{
    const form=document.querySelector('.permit-dialog form');
    const ref=await getQualificationEvidence(form,enterpriseState,()=>enterpriseState.projects[0],()=>firebase.firestore(),enterpriseState.projects[0],enterpriseState.user);
    return [ref.length,ref[0].sha256,original.attachments[0].sha256];
  },initial);
  assert.deepEqual(result,[1,result[1],result[1]]);
  await modal.locator('[name=riskMethod]').selectOption('manual');
  await modal.locator('input[type=text],textarea').evaluateAll(fields=>{
    for(const field of fields)if(!field.value.trim())field.value='QA 測試';
  });
  for(const input of await modal.locator('input[type=number]').all())await input.fill(await input.getAttribute('data-transport-quantity')!==null?'1':'100');
  await modal.locator('[name=diagram]').setInputFiles(path.join(__dirname,'../icons/icon-192.png'));
  await ink(p,'permit-planner');await modal.locator('[type=submit]').click();await modal.waitFor({state:'hidden'});
  const signed=await p.evaluate(()=>enterpriseState.plans[0]);
  assert.deepEqual(signed.attachments,[initial.attachments[0]]);
  assert.equal(await p.evaluate(()=>[...qaPlanRows.values()].filter(r=>r.kind==='work-plan-pdf-chunk-v1').length),1,'reused evidence has no duplicate chunks');
  await p.evaluate(()=>setEnterpriseSubTab('qualifications'));
  const existing=p.locator('#qualLedgerList details').filter({hasText:'QA 操作員'});
  await existing.locator('summary').click();
  await existing.getByRole('button',{name:'編輯台帳',exact:true}).click();
  await modal.locator('[name=disabled]').check();
  await modal.getByRole('button',{name:'儲存台帳',exact:true}).click();await modal.waitFor({state:'hidden'});
  assert.deepEqual(await p.evaluate(id=>qaPlanRows.get(id),signed.id),signed,'existing plan snapshot stays intact after ledger disabled');
  await p.evaluate(()=>{enterpriseState.projects[0].status='archived';setEnterpriseSubTab('qualifications');});
  assert.equal(await p.getByRole('button',{name:'新增人員資格',exact:true}).count(),0);
});

test('enterprise plan and permit creation tiles share order, icons and responsive column layout',async t=>{
  const p=await permitFixture(t);
  const getTiles=async tab=>{
    await p.evaluate(tab=>setEnterpriseSubTab(tab),tab);
    const grid=p.locator('#enterpriseProjectsMount .plan-types');
    assert.equal(await grid.count(),1);
    return grid.evaluate(el=>({columns:getComputedStyle(el).gridTemplateColumns.split(' ').length,
      types:[...el.querySelectorAll('button')].map(b=>({type:b.getAttribute('onclick').match(/'([^']+)'/)[1],icon:b.querySelector('i').className})),
      overflow:el.scrollWidth>el.clientWidth}));
  };
  for(const [width,columns] of [[390,1],[1280,2],[1600,2]]){
    await p.setViewportSize({width,height:900});
    const plans=await getTiles('plans'),permits=await getTiles('permits');
    assert.equal(plans.columns,columns);assert.equal(permits.columns,columns);
    assert.deepEqual(plans.types,permits.types);assert.equal(plans.types.length,7);
    assert.equal(plans.overflow,false);assert.equal(permits.overflow,false);
    assert.ok(await p.getByText('從核准作業計畫直接開許可',{exact:true}).isVisible());
  }
});

test('notice cloud drafts resume across devices, preserve exact issuer ink, print paper, and finalize only after recipient signature',async t=>{
  const p=await permitFixture(t);
  const currentBefore=await p.evaluate(()=>JSON.stringify(currentMeeting));
  await p.evaluate(()=>setEnterpriseSubTab('notices'));
  await p.getByRole('button',{name:'建立承攬商告知單',exact:true}).click();
  const modal=p.locator('.work-plan-dialog');
  const save=modal.getByRole('button',{name:'儲存草稿／待簽認'});
  const submit=modal.locator('[type=submit]');
  await modal.locator('[name=task]').fill('未填完草稿');
  await save.click();await modal.waitFor({state:'hidden'});
  let row=await p.evaluate(()=>[...qaPlanRows.values()][0]);
  assert.equal(row.status,'draft');assert.equal(row.issuerInk,'');assert.equal(row.recipientInk,'');assert.equal(row.confirmed,false);
  assert.equal(row.task,'未填完草稿');assert.equal(row.location,'');
  const record=p.locator('[data-notice-id="'+row.id+'"]');
  assert.match(await record.innerText(),/未簽認草稿/);
  assert.equal(await record.getByRole('button',{name:'帶入 TBM',exact:true}).count(),0);
  assert.equal(await record.getByRole('button',{name:'依此重開新版',exact:true}).count(),0);
  const draftPdf=p.waitForEvent('download');await record.getByRole('button',{name:'下載 A4（紙本）',exact:true}).click();
  assert.equal((await draftPdf).suggestedFilename(),row.id.slice(-8).toUpperCase()+'-草稿未填完.pdf');
  await p.evaluate(()=>{enterpriseState.user={uid:'other',email:'worker@example.test',name:'另一人'};setEnterpriseSubTab('notices');});
  assert.equal(await record.getByRole('button',{name:'續填／簽認',exact:true}).count(),0);
  await p.evaluate(()=>{enterpriseState.user={uid:'pm',email:'lead@example.test',name:'王工'};setEnterpriseSubTab('notices');});
  await record.getByRole('button',{name:'續填／簽認',exact:true}).click();await modal.waitFor();
  assert.equal(await modal.locator('[name=task]').inputValue(),'未填完草稿');
  assert.equal(await modal.locator('[name=location]').inputValue(),'');
  for(const el of await modal.locator('input[type=text],textarea').all()){
    if(!await el.inputValue())await el.fill('實際測試承攬安全事項');
  }
  await modal.locator('[name=recipientRole]').selectOption('承攬人代表人');
  await modal.locator('[name=method]').selectOption('書面／電子文件');
  await modal.locator('[name=contractDate]').fill('2026-12-31');
  await modal.locator('[name=noticeDate]').fill('2026-12-31');await modal.locator('[name=noticeTime]').fill('08:00');
  await modal.locator('[name=startDate]').fill('2027-01-01');await modal.locator('[name=startTime]').fill('08:00');
  await expandedInk(p,'permit-noticeIssuer');
  await save.click();await modal.waitFor({state:'hidden'});
  let pending=await p.evaluate(id=>qaPlanRows.get(id),row.id);
  assert.equal(pending.status,'waiting-recipient');assert.equal(pending.confirmed,false);assert.equal(pending.recipientInk,'');
  assert.match(pending.issuerInk,/^data:image\/png;base64,/);
  assert.equal(pending.submittedAt,row.submittedAt);assert.ok(pending.updatedAt>row.updatedAt);
  assert.equal(await p.evaluate(()=>qaPlanRows.size),1);
  assert.match(await record.innerText(),/待承攬商簽認/);
  assert.equal(await record.getByRole('button',{name:'帶入 TBM',exact:true}).count(),0);
  // PDF generation captures the exact issuer PNG and a true paper signature blank for recipient.
  await p.evaluate(()=>{const original=html2canvas;window.qaNoticePrint=[];html2canvas=(el,opts)=>{qaNoticePrint.push({text:el.innerText,images:[...el.querySelectorAll('img')].map(i=>[i.alt,i.getAttribute('src')])});return original(el,opts);};});
  const paper=p.waitForEvent('download',{timeout:30000});await record.getByRole('button',{name:'下載 A4（紙本）',exact:true}).click();
  assert.equal((await paper).suggestedFilename(),row.id.slice(-8).toUpperCase()+'-待紙本簽認.pdf');
  const rendered=await p.evaluate(()=>qaNoticePrint);
  assert.match(rendered.map(x=>x.text).join('\n'),/待承攬商紙本親簽/);
  assert.match(rendered.map(x=>x.text).join('\n'),/待紙本親簽：/);
  assert.match(rendered.map(x=>x.text).join('\n'),new RegExp(row.id.slice(-8).toUpperCase()));
  assert.ok(!rendered.map(x=>x.text).join('\n').includes(row.id),'short code is visible while full ID remains internal');
  assert.ok(rendered.flatMap(x=>x.images).some(([alt,src])=>alt==='交付承攬方告知人簽名'&&src===pending.issuerInk));
  assert.ok(!rendered.flatMap(x=>x.images).some(([alt])=>alt==='承攬商代表人／代理人簽名'));
  assert.deepEqual(await p.evaluate(id=>qaPlanRows.get(id),row.id),pending);
  await record.getByRole('button',{name:'續填／簽認',exact:true}).click();await modal.waitFor();
  assert.equal(await modal.locator('[data-saved-notice-label]').isVisible(),true);
  assert.equal(await modal.locator('#permit-noticeIssuer').isVisible(),false);
  assert.equal(await modal.locator('#permit-noticeIssuer').locator('..').locator('[data-expand-signature]').isVisible(),false);
  assert.equal(await modal.locator('img[alt="原告知人簽名"]').getAttribute('src'),pending.issuerInk);
  assert.equal(await modal.locator('[name=noticeTime]').inputValue(),'08:00');
  await modal.locator('[name=hazards]').fill('異動後危害');
  assert.equal(await modal.locator('[data-saved-notice-label]').isVisible(),false);
  assert.equal(await modal.locator('#permit-noticeIssuer').isVisible(),true);
  await save.click();await modal.waitFor({state:'hidden'});
  row=await p.evaluate(id=>qaPlanRows.get(id),row.id);
  assert.equal(row.status,'draft');assert.equal(row.issuerInk,'');assert.equal(row.hazards,'異動後危害');
  await record.getByRole('button',{name:'續填／簽認',exact:true}).click();await modal.waitFor();
  await ink(p,'permit-noticeIssuer');await save.click();await modal.waitFor({state:'hidden'});
  pending=await p.evaluate(id=>qaPlanRows.get(id),row.id);
  await record.getByRole('button',{name:'續填／簽認',exact:true}).click();await modal.waitFor();
  await modal.locator('[name=confirmed]').check();
  await submit.click();assert.match(await modal.locator('[role=alert]').innerText(),/簽名/);
  await expandedInk(p,'permit-noticeRecipient');
  await p.evaluate(id=>{const old=qaPlanRows.get(id);qaPlanRows.set(id,{...old,updatedAt:old.updatedAt+1});},row.id);
  await submit.click();assert.match(await modal.locator('[role=alert]').innerText(),/其他裝置修改/);
  assert.equal((await p.evaluate(id=>qaPlanRows.get(id),row.id)).status,'waiting-recipient');
  await modal.getByRole('button',{name:'關閉',exact:true}).click();
  await record.getByRole('button',{name:'續填／簽認',exact:true}).click();await modal.waitFor();
  await ink(p,'permit-noticeRecipient');
  // Confirmation checkbox is allowed AFTER signatures because it doesn't modify the notice content.
  await modal.locator('[name=confirmed]').check();
  await submit.click();await modal.waitFor({state:'hidden'});
  const final=await p.evaluate(id=>qaPlanRows.get(id),row.id);
  assert.equal(final.status,'signed');assert.equal(final.confirmed,true);
  assert.equal(final.issuerInk,pending.issuerInk);assert.match(final.recipientInk,/^data:image\/png;base64,/);
  assert.equal(await p.evaluate(()=>qaPlanRows.size),1);
  assert.equal(await record.getByRole('button',{name:'續填／簽認',exact:true}).count(),0);
  assert.equal(await record.getByRole('button',{name:'帶入 TBM',exact:true}).count(),1);
  assert.equal(await p.evaluate(()=>JSON.stringify(currentMeeting)),currentBefore);
  // Exercise the final exact-version transaction used only after explicit remote receipt review.
  const remote=await p.evaluate(async({pending,ink})=>{
    const id='CN-11111111111111111111111111111111';
    const old={...pending,id};qaPlanRows.set(id,old);
    const keys=['task','location','issuerCompany','issuerName','issuerRole','contractor','recipientName','recipientRole','method','contractDate','noticeDate','noticeTime','startDate','startTime','scope','environment','assessmentRef','hazards','controls','followup','emergency'];
    const snap=JSON.stringify([old.project,old.projectCode,...keys.map(k=>old[k])]);
    const results=[];
    for(const [version,content] of [[old.updatedAt+1,snap],[old.updatedAt,snap+'x']]){
      try{await workPermits.notices.completeRemote(id,version,content,ink);results.push(false);}catch(_){results.push(true);}
    }
    const row=await workPermits.notices.completeRemote(id,old.updatedAt,snap,ink);
    try{await workPermits.notices.completeRemote(id,old.updatedAt,snap,ink);results.push(false);}catch(_){results.push(true);}
    return {results,row};
  },{pending,ink:final.recipientInk});
  assert.deepEqual(remote.results,[true,true,true]);
  assert.equal(remote.row.status,'signed');assert.equal(remote.row.issuerInk,pending.issuerInk);
  assert.equal(remote.row.recipientInk,final.recipientInk);
});

test('professional scenario guide guides novices with optional existing routes, safe local context and return navigation',async t=>{
  const p=await permitFixture(t);
  await p.locator('#mobNav-5').click();
  const guide=p.locator('#professionalWorkflowGuide');
  const panel=guide.locator('#workflowGuideSteps');
  const mount=p.locator('#professionalWorkbenchMount');
  assert.equal(await guide.isVisible(),true);
  assert.equal(await panel.isVisible(),false,'guide initially compact');
  assert.deepEqual(await mount.locator('.workbench-subnav button').allTextContents(),['工作台','計畫與許可','現場作業','文件檔案室','團隊與設定']);
  const oldQuick=mount.locator('.workbench-quick button');
  assert.ok((await oldQuick.allTextContents()).includes('開始今日工具箱會議'));
  assert.ok((await oldQuick.allTextContents()).includes('承攬商行前危害告知'));
  const begin=await p.evaluate(()=>JSON.stringify(currentMeeting));
  const mode=key=>guide.locator('[data-guide-mode="'+key+'"]');
  const action=key=>guide.locator('[data-guide-action="'+key+'"]').first();
  await mode('new').click();
  assert.equal(await panel.isVisible(),true);
  assert.equal(await mode('new').getAttribute('aria-pressed'),'true');
  assert.match(await panel.innerText(),/待確認/);
  assert.match(await panel.innerText(),/承攬商代表或授權代理人/);
  assert.match(await panel.innerText(),/不同紀錄/);
  assert.equal(await action('report').isDisabled(),true,'report not opened using unrelated local meeting');
  await mode('routine').click();
  assert.match(await panel.innerText(),/不能直接假設今日條件與昨天相同/);
  assert.equal(await panel.locator('.workflow-guide-steps > li').count(),3);
  assert.match(await panel.innerText(),/既有文件仍適用不必重填/);
  await mode('dangerous').click();
  assert.match(await panel.innerText(),/不會送出政府通報/);
  assert.match(await panel.innerText(),/不會判定可開工/);
  assert.equal(await p.evaluate(()=>JSON.stringify(currentMeeting)),begin,'choosing scenarios never creates or resets a meeting');
  assert.equal(await p.evaluate(()=>qaPlanRows.size),0);
  await p.setViewportSize({width:320,height:780});
  assert.equal(await guide.evaluate(el=>el.scrollWidth<=el.clientWidth+2),true,'compact guide wraps on a narrow phone');
  await action('plans').click();
  assert.equal(await p.locator('[data-workbench-module=plans]').count(),1);
  assert.match(await mount.locator('.workflow-guide-return').innerText(),/危險／特殊作業.*目前：評估／作業計畫/);
  await mount.getByRole('button',{name:'‹ 返回作業引導',exact:true}).click();
  assert.equal(await mode('dangerous').getAttribute('aria-pressed'),'true');
  assert.match(await guide.locator('.workflow-guide-last').innerText(),/評估與作業計畫.*上次前往・待確認/s);
  assert.match(await guide.locator('.workflow-guide-next').innerText(),/依法另行通報.*下一項參考/s);
  assert.match(await panel.innerText(),/僅開啟頁面，不代表完成/);
  await action('notices').click();assert.equal(await p.locator('[data-workbench-module=notices]').count(),1);
  await mount.getByRole('button',{name:'‹ 返回作業引導',exact:true}).click();
  if(await action('coordination').isEnabled()){
    await action('coordination').click();
    assert.equal(await p.locator('[data-workbench-module=coordination]').count(),1);
    await mount.getByRole('button',{name:'‹ 返回作業引導',exact:true}).click();
  }else assert.match(await action('coordination').innerText(),/尚未開放/);
  await action('qualifications').click();assert.equal(await p.locator('[data-workbench-module=qualifications]').count(),1);
  await mount.getByRole('button',{name:'‹ 返回作業引導',exact:true}).click();
  await action('permits').click();assert.equal(await p.locator('[data-workbench-module=permits]').count(),1);
  await mount.getByRole('button',{name:'‹ 返回作業引導',exact:true}).click();
  assert.equal(await p.evaluate(()=>JSON.stringify(currentMeeting)),begin,'module navigation alone never changes signed meeting');
  await p.evaluate(()=>{currentMeeting.enterpriseProjectId='another';currentMeeting.date=getLocalDateString();renderProfessionalWorkbench();});
  assert.match(await panel.innerText(),/待確認/);
  assert.equal(await action('report').isDisabled(),true);
  await p.evaluate(()=>{currentMeeting.enterpriseProjectId=enterpriseState.selectedProjectId;renderProfessionalWorkbench();});
  assert.match(await panel.innerText(),/本機已開立本專案今日 TBM/);
  assert.equal(await action('report').isEnabled(),true);
  const linked=await p.evaluate(()=>JSON.stringify(currentMeeting));
  await action('tbm').click();assert.equal(await p.evaluate(()=>window.activeTab),1);
  assert.equal(await p.locator('#workflowGuideBack-1').isVisible(),true);
  await p.locator('#workflowGuideBack-1 button').click();
  assert.equal(await mode('dangerous').getAttribute('aria-pressed'),'true');
  await action('report').click();assert.equal(await p.evaluate(()=>window.activeTab),3);
  await p.locator('#workflowGuideBack-3 button').click();
  assert.equal(await p.evaluate(()=>JSON.stringify(currentMeeting)),linked);
  // Desktop guide still retains the user's same chosen scenario and fits the workbench.
  await p.setViewportSize({width:1280,height:900});
  assert.equal(await guide.evaluate(el=>el.scrollWidth<=el.clientWidth+2),true);
  await action('inspections').click();assert.equal(await p.locator('[data-workbench-module=inspections]').count(),1);
  await mount.getByRole('button',{name:'‹ 返回作業引導',exact:true}).click();
  await action('dailylog').click();assert.equal(await p.locator('[data-workbench-module=dailylog]').count(),1);
  await mount.getByRole('button',{name:'‹ 返回作業引導',exact:true}).click();
  await p.evaluate(()=>{enterpriseState.loadingDetails=true;renderProfessionalWorkbench();});
  assert.match(await panel.innerText(),/載入中/);
  assert.equal(await action('plans').isDisabled(),true);
  await p.evaluate(()=>{enterpriseState.loadingDetails=false;enterpriseState.projects[0].status='archived';renderProfessionalWorkbench();});
  assert.match(await panel.innerText(),/僅提供檔案查閱/);
  assert.equal(await action('tbm').isDisabled(),true);assert.equal(await action('archive').isEnabled(),true);
  await action('archive').click();assert.equal(await p.locator('[data-workbench-module=archive]').count(),1);
  await mount.getByRole('button',{name:'‹ 返回作業引導',exact:true}).click();
  await p.evaluate(()=>{
    enterpriseState.projects.push({...enterpriseState.projects[0],id:'other',name:'另一專案',status:'active'});
    enterpriseState.selectedProjectId='other';renderProfessionalWorkbench();
  });
  assert.equal(await panel.isVisible(),false,'new project resets scenario');
  assert.equal(await p.locator('#workflowGuideBack-1').count(),0,'other project cannot inherit guide context');
  await mode('routine').click();
  await p.evaluate(()=>{enterpriseState.user={uid:'other',email:'worker@example.test',name:'另一帳戶'};renderProfessionalWorkbench();});
  assert.equal(await panel.isVisible(),false,'account switch resets scenario');
  assert.equal(await p.evaluate(()=>qaPlanRows.size),0,'guide performed no synthetic cloud writes');
});

test('joint work coordination imports signed notice references, allows draft and paper, and requires all actual signatures',async t=>{
  const p=await permitFixture(t);
  const before=await p.evaluate(()=>JSON.stringify(currentMeeting));
  const notices=await p.evaluate(()=>{
    const a='CN-'+ 'a'.repeat(32), b='CN-'+ 'b'.repeat(32);
    const newNotice=(id,company,name,task)=>({id,kind:'contractor-prework-notice-v1',type:'contractor-notice',status:'signed',updatedAt:100,task,contractor:company,recipientName:name,recipientRole:'承攬人代表人',location:'A 棟機房',scope:'實際施工範圍 '+task,hazards:'實際危害 '+task,controls:'實際對策 '+task,environment:'實際環境',issuerInk:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB',recipientInk:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB'});
    const rows=[newNotice(a,'甲工程','甲代表','吊運設備'),newNotice(b,'乙工程','乙代表','交錯施工')];
    const waiting={...rows[0],id:'CN-'+ 'c'.repeat(32),status:'waiting-recipient'};
    enterpriseState.plans=[...rows,waiting];for(const row of enterpriseState.plans)qaPlanRows.set(row.id,row);
    setEnterpriseSubTab('notices');return rows;
  });
  const first=p.locator('[data-notice-id="'+notices[0].id+'"]');
  await first.getByRole('button',{name:'建立共同作業協調',exact:true}).click();
  const picker=p.getByRole('dialog',{name:'選擇共同作業協調資料來源'});
  assert.equal(await picker.locator('[data-coord-source]').count(),2);
  assert.equal(await picker.locator('[data-coord-source][value="'+notices[0].id+'"]').isChecked(),true);
  await picker.locator('[data-coord-source][value="'+notices[1].id+'"]').check();
  await picker.getByRole('button',{name:'帶入所選告知並建立'}).click();
  const modal=p.getByRole('dialog',{name:'共同作業協調（協議組織會議）'});await modal.waitFor();
  assert.equal(await p.evaluate(()=>enterpriseState.activeSubTab),'coordination');
  assert.match(await modal.locator('[name=scope]').inputValue(),/吊運設備/);
  assert.match(await modal.locator('[name=sourceContext]').inputValue(),/實際危害 交錯施工/);
  assert.match(await modal.locator('[name=sourceContext]').inputValue(),/實際對策 吊運設備/);
  assert.equal(await modal.locator('[data-coord-person]').count(),2);
  assert.equal(await modal.locator('[data-coord-theme-check]:checked').count(),0);
  assert.equal(await modal.locator('canvas[data-ink=true]').count(),0);
  await modal.locator('[data-coord-person]').first().locator('[data-person=name]').fill('本次實際甲代表');
  await modal.locator('[data-add-person]').click();await modal.locator('[data-add-person]').click();
  for(let i=2;i<4;i++){
    const person=modal.locator('[data-coord-person]').nth(i);
    await person.locator('[data-person=company]').fill('其他工班 '+i);
    await person.locator('[data-person=name]').fill('實際姓名 '+i);
    await person.locator('[data-person=role]').fill('現場人員');
  }
  await modal.locator('[name=location]').fill('實際會議地點');await modal.locator('[name=siteLead]').fill('本次實際甲代表');
  const theme=modal.locator('[data-coord-theme=management]');
  await theme.locator('[data-coord-theme-check]').check();
  await theme.locator('[data-decision=decision]').fill('本次決議：分時段進行，保持通道及查核措施。');
  await theme.locator('[data-decision=company]').fill('甲工程');await theme.locator('[data-decision=owner]').fill('實際負責人');
  await theme.locator('[data-decision=due]').fill('2027-01-01');await theme.locator('[data-decision=followup]').fill('現場依實際安排複核。');
  assert.equal(await modal.locator('[data-expand-signature]').count(),5);
  await modal.locator('[data-coord-save]').click();await modal.waitFor({state:'hidden'});
  const draft=await p.evaluate(()=>[...qaPlanRows.values()].find(x=>x.kind==='contractor-coordination-v1'));
  assert.equal(draft.status,'draft');assert.equal(draft.participants.name.length,4);assert.ok(draft.participants.ink.every(x=>!x));
  assert.equal(draft.participants.name[0],'本次實際甲代表');assert.equal(draft.decisions.theme.length,1);
  assert.deepEqual(draft.sourceRefs,notices.map(r=>({id:r.id,updatedAt:r.updatedAt})));
  const record=p.locator('#enterpriseProjectsMount .permit-row').filter({hasText:draft.id});
  assert.match(await record.innerText(),/未簽認草稿/);
  // Actual PDF generation includes paper signature boxes for all attendees and long source context.
  await p.evaluate(()=>{const original=html2canvas;window.qaCoordPrint=[];html2canvas=(el,opts)=>{qaCoordPrint.push({text:el.innerText,images:[...el.querySelectorAll('img')].map(i=>i.alt)});return original(el,opts);};});
  const paper=p.waitForEvent('download',{timeout:45000});await record.getByRole('button',{name:'下載 A4（紙本）',exact:true}).click();
  assert.equal((await paper).suggestedFilename(),draft.id+'-待紙本簽認.pdf');
  const printed=await p.evaluate(()=>qaCoordPrint);assert.ok(printed.length>=2);
  const printedText=printed.map(x=>x.text).join('\n');assert.match(printedText,/待紙本簽認・未完成/);assert.match(printedText,/實際危害/);
  assert.match(printedText,/出席人員 4 本人簽名/);assert.match(printedText,/附頁出席人員 8/);assert.equal(printed.flatMap(x=>x.images).length,0);
  assert.deepEqual(await p.evaluate(id=>qaPlanRows.get(id),draft.id),draft);
  await record.getByRole('button',{name:'繼續編輯',exact:true}).click();await modal.waitFor();
  assert.equal(await modal.locator('[data-coord-person]').count(),4);
  await modal.locator('[name=siteLead]').fill('未出席負責人');
  await modal.locator('[name=confirmed]').check();const submit=modal.locator('[type=submit]');
  await submit.click();assert.match(await modal.locator('[role=alert]').innerText(),/工作場所負責人/);
  await modal.locator('[name=siteLead]').fill('本次實際甲代表');
  await modal.locator('[name=confirmed]').check();
  await submit.click();assert.match(await modal.locator('[role=alert]').innerText(),/簽名/);
  await ink(p,'permit-coord-organizer');
  const pads=await modal.locator('[data-coord-person] canvas').evaluateAll(els=>els.map(el=>el.id));
  for(const pad of pads.slice(0,3))await ink(p,pad);
  await submit.click();assert.match(await modal.locator('[role=alert]').innerText(),/簽名/);
  await ink(p,pads[3]);
  await modal.locator('[name=scope]').fill('依實際重填的共同作業內容');
  assert.equal(await modal.locator('canvas[data-ink=true]').count(),0);
  assert.equal(await modal.locator('[name=confirmed]').isChecked(),false);
  await expandedInk(p,'permit-coord-organizer');for(const pad of pads)await expandedInk(p,pad);
  await modal.locator('[name=confirmed]').check();
  await p.evaluate(id=>{const r=qaPlanRows.get(id);qaPlanRows.set(id,{...r,updatedAt:101});},notices[1].id);
  await submit.click();assert.match(await modal.locator('[role=alert]').innerText(),/來源行前告知版本已變更/);
  await p.evaluate(row=>qaPlanRows.set(row.id,row),notices[1]);
  await submit.click();await modal.waitFor({state:'hidden'});
  const signed=await p.evaluate(id=>qaPlanRows.get(id),draft.id);
  assert.equal(signed.status,'signed');assert.ok(signed.organizerInk);assert.ok(signed.participants.ink.every(x=>x.startsWith('data:image/png')));
  assert.equal(signed.participants.name.length,4);assert.equal(signed.decisions.owner[0],'實際負責人');
  assert.equal(await record.getByRole('button',{name:'繼續編輯',exact:true}).count(),0);
  assert.equal(await p.evaluate(()=>JSON.stringify(currentMeeting)),before);
  for(const row of notices)assert.deepEqual(await p.evaluate(id=>qaPlanRows.get(id),row.id),row);
  await p.evaluate(()=>setEnterpriseSubTab('plans'));assert.equal(await p.locator('.permit-row').filter({hasText:draft.id}).count(),0);
  await p.evaluate(()=>setEnterpriseSubTab('permits'));assert.equal(await p.locator('#permitPlanSource option').filter({hasText:draft.id}).count(),0);
  await p.evaluate(()=>setEnterpriseSubTab('coordination'));
  await p.getByRole('button',{name:'建立共同作業協調會議',exact:true}).click();
  await p.getByRole('button',{name:'建立空白會議',exact:true}).click();await modal.waitFor();
  assert.equal(await modal.locator('[data-coord-person]').count(),1);
  assert.equal(await modal.locator('[data-coord-theme-check]:checked').count(),0);
  await modal.getByRole('button',{name:'關閉',exact:true}).click();
});

test('notice eight-character display code preserves full IDs, parallel reads and visible cloud-save feedback',async t=>{
  const p=await permitFixture(t);
  await p.evaluate(()=>setEnterpriseSubTab('notices'));
  await p.getByRole('button',{name:'建立承攬商告知單',exact:true}).click();
  const modal=p.locator('.work-plan-dialog'),draft=modal.locator('[data-notice-save]');
  const code=(await modal.locator('[data-notice-display-code]').innerText()).trim();
  assert.match(code,/^[A-F0-9]{8}$/);
  await modal.locator('[name=task]').fill('延遲儲存測試原單');
  const gate=async()=>p.evaluate(()=>{
    const db=firebase.firestore();
    window.qaOriginalNoticeTransaction??=db.runTransaction;
    let release;const hold=new Promise(resolve=>release=resolve);
    window.qaReleaseNoticeSave=release;window.qaNoticeReadCount=0;window.qaNoticeTxCount=0;
    db.runTransaction=async fn=>{
      qaNoticeTxCount++;
      return qaOriginalNoticeTransaction(tx=>fn({...tx,get:async ref=>{qaNoticeReadCount++;await hold;return tx.get(ref);}}));
    };
  });
  await gate();
  await p.emulateMedia({reducedMotion:'reduce'});
  await draft.click();
  await p.waitForFunction(()=>qaNoticeReadCount===2);
  const busy=modal.locator('[data-notice-save-status]');
  assert.equal(await busy.isVisible(),true);
  assert.match(await busy.innerText(),/正在同步／儲存中/);
  assert.match(await draft.textContent(),/儲存中/);
  assert.equal(await busy.locator('.notice-save-spinner').evaluate(el=>getComputedStyle(el).animationName),'none');
  assert.equal(await p.evaluate(()=>qaPlanRows.size),0,'no success or write before gated server validation');
  assert.equal(await p.evaluate(()=>qaNoticeTxCount),1,'one transaction, not duplicated');
  await p.keyboard.press('Escape');assert.equal(await modal.isVisible(),true,'save progress keeps editor open');
  await p.evaluate(()=>qaReleaseNoticeSave());await modal.waitFor({state:'hidden'});
  const row=await p.evaluate(()=>[...qaPlanRows.values()][0]);
  assert.match(row.id,/^CN-[a-f0-9]{32}$/);assert.equal(row.id.slice(-8).toUpperCase(),code);
  const record=p.locator('[data-notice-id="'+row.id+'"]');
  assert.match(await record.innerText(),new RegExp(code));assert.ok(!(await record.innerText()).includes(row.id));
  const collisionId=await p.evaluate(row=>{
    const id='CN-'+(row.id.slice(3,27)==='1'.repeat(24)?'2':'1').repeat(24)+row.id.slice(-8);
    const collision={...row,id,task:'另一份短碼相同的草稿',updatedAt:row.updatedAt+1};qaPlanRows.set(id,collision);enterpriseState.plans=[collision,row];setEnterpriseSubTab('notices');return id;
  },row);
  assert.notEqual(collisionId,row.id);assert.equal(collisionId.slice(-8).toUpperCase(),code);
  assert.match(await record.innerText(),/短碼相同/);
  await record.getByRole('button',{name:'續填／簽認',exact:true}).click();await modal.waitFor();
  assert.equal(await modal.locator('[name=task]').inputValue(),row.task,'look up by full ID even if display codes collide');
  await modal.locator('[name=task]').fill('儲存失敗須保留內容');
  await p.evaluate(()=>{firebase.firestore().runTransaction=async()=>{throw Error('模擬雲端儲存失敗');};});
  await draft.click();
  assert.match(await modal.locator('[role=alert]').innerText(),/模擬雲端儲存失敗/);
  assert.equal(await modal.locator('[name=task]').inputValue(),'儲存失敗須保留內容');
  assert.equal(await draft.textContent(),'儲存草稿／待簽認');
  assert.equal(await p.evaluate(id=>qaPlanRows.get(id).task,row.id),row.task);
  for(const el of await modal.locator('input[type=text],textarea').all())if(!await el.inputValue())await el.fill('實際測試資料');
  await modal.locator('[name=recipientRole]').selectOption('承攬人代表人');
  await modal.locator('[name=method]').selectOption('書面／電子文件');
  await modal.locator('[name=contractDate]').fill('2026-12-31');
  await modal.locator('[name=startTime]').fill('08:00');
  await ink(p,'permit-noticeIssuer');await ink(p,'permit-noticeRecipient');await modal.locator('[name=confirmed]').check();
  await p.emulateMedia({reducedMotion:'no-preference'});
  await gate();const submit=modal.locator('[type=submit]');await submit.click();
  await p.waitForFunction(()=>qaNoticeReadCount===2);
  assert.match(await submit.textContent(),/儲存中/);assert.match(await busy.innerText(),/尚未確認雲端儲存/);
  assert.equal(await busy.locator('.notice-save-spinner').evaluate(el=>getComputedStyle(el).animationName),'notice-save-spin');
  assert.equal(await p.evaluate(id=>qaPlanRows.get(id).status,row.id),'draft');
  await p.evaluate(()=>qaReleaseNoticeSave());await modal.waitFor({state:'hidden'});
  const final=await p.evaluate(id=>qaPlanRows.get(id),row.id);
  assert.equal(final.status,'signed');assert.equal(final.id,row.id);
  assert.equal(await p.evaluate(id=>qaPlanRows.get(id).status,collisionId),'draft');
  await record.getByRole('button',{name:'檢視',exact:true}).click();await modal.waitFor();
  assert.ok(!(await modal.innerText()).includes(row.id));assert.match(await modal.innerText(),new RegExp(code));
  await modal.getByText('查看完整識別碼（追溯用）',{exact:true}).click();assert.match(await modal.innerText(),new RegExp(row.id));
  await modal.getByRole('button',{name:'關閉',exact:true}).click();
});

test('full-screen document signatures isolate fields, preserve cancellation and survive rotation without saving',async t=>{
  const p=await permitFixture(t),modal=p.locator('.permit-dialog');
  await p.locator('.permit-types button[onclick*="hotwork"]').click();
  const source=modal.locator('#permit-applicant'),other=modal.locator('#permit-watch');
  await p.setViewportSize({width:320,height:720});
  await expandedInk(p,'permit-applicant',{rotate:true});
  assert.notEqual(await other.getAttribute('data-ink'),'true');
  const before=await source.evaluate(el=>cropSignatureCanvasToDataUrl(el));
  await source.locator('..').locator('[data-expand-signature]').click();
  const overlay=p.locator('dialog.field-sign-fullscreen');await overlay.waitFor();
  assert.equal(await overlay.locator('[data-field-sign-confirm]').isEnabled(),true);
  await overlay.locator('[data-field-sign-clear]').click();
  assert.equal(await overlay.locator('[data-field-sign-confirm]').isEnabled(),false);
  await overlay.locator('[data-field-sign-cancel]').click();await overlay.waitFor({state:'hidden'});
  assert.equal(await source.evaluate(el=>cropSignatureCanvasToDataUrl(el)),before,'cancel preserves original ink');
  await other.locator('..').locator('[data-expand-signature]').click();await overlay.waitFor();
  await ink(p,'fieldFullscreenSigCanvas');
  // Programmatic form edits invalidate an in-progress expanded signature.
  await p.evaluate(()=>{const field=document.querySelector('.permit-dialog input[name=task]')||document.querySelector('.permit-dialog input');field.dispatchEvent(new Event('input',{bubbles:true}));});
  await overlay.locator('[data-field-sign-confirm]').click();await overlay.waitFor({state:'hidden'});
  assert.notEqual(await other.getAttribute('data-ink'),'true');
  assert.equal(await source.evaluate(el=>cropSignatureCanvasToDataUrl(el)),before);
  await expandedInk(p,'permit-watch');assert.equal(await p.evaluate(()=>qaPlanRows.size),0);
  await modal.getByRole('button',{name:'關閉',exact:true}).click();
});

test('plan drafts persist incomplete fields, attachments and risk selections across reopen; owner only and fresh submit',async t=>{
  const p=await permitFixture(t);await p.evaluate(()=>setEnterpriseSubTab('plans'));
  await p.locator('.plan-types button[onclick*="hotwork"]').click();
  const modal=p.locator('.work-plan-dialog');
  await modal.locator('[name=task]').fill('草稿動火作業');
  await modal.locator('[name=risk2L]').first().selectOption('2');
  await modal.locator('[name=diagram]').setInputFiles(path.join(__dirname,'../icons/icon-192.png'));
  await modal.locator('[name=attachments]').setInputFiles({name:'proof.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nproof')});
  await modal.getByRole('button',{name:'儲存草稿',exact:true}).click();await modal.waitFor({state:'hidden'});
  const draft=await p.evaluate(()=>[...qaPlanRows.values()].find(r=>r.type==='hotwork'));
  assert.equal(draft.status,'draft');assert.equal(draft.plannerInk,'');assert.equal(draft.attachments.length,1);assert.ok(draft.diagram);
  const row=p.locator('.permit-row').filter({hasText:draft.id});
  assert.equal(await row.getByRole('button',{name:'一鍵送審包 ZIP'}).count(),0);
  assert.equal(await row.getByRole('button',{name:'產生作業許可'}).count(),0);
  await row.getByRole('button',{name:'繼續編輯'}).click();
  assert.equal(await modal.locator('[name=task]').inputValue(),'草稿動火作業');
  assert.equal(await modal.locator('[name=risk2L]').first().inputValue(),'2');
  assert.equal(await modal.locator('canvas[data-ink=true]').count(),0);
  for(const field of await modal.locator('input[type=text],textarea,[data-person-part=name]').all()){
    if(!await field.isVisible() || !await field.isEditable() || await field.inputValue())continue;
    await field.fill('實際施工補充資料');
  }
  for(const input of await modal.locator('input[type=number]').all())await input.fill('1');
  for(const input of await modal.locator('[name=risk2L],[name=risk2S],[name=risk4L],[name=risk4S]').all())await input.selectOption('1');
  await ink(p,'permit-planner');await modal.locator('[type=submit]').click();await modal.waitFor({state:'hidden'});
  const final=await p.evaluate(id=>qaPlanRows.get(id),draft.id);
  assert.equal(final.status,'pending');assert.ok(final.plannerInk);assert.equal(final.attachments[0].fileId,draft.attachments[0].fileId);assert.equal(final.draftFields,undefined);
  await p.locator('.plan-types button[onclick*="lifting"]').click();
  await modal.locator('[data-transport-add=machines]').click();
  await modal.locator('[data-transport-card=machines]').last().locator('input[type=text]').first().fill('第二台吊車');
  await modal.getByRole('button',{name:'儲存草稿',exact:true}).click();await modal.waitFor({state:'hidden'});
  const lift=await p.evaluate(()=>[...qaPlanRows.values()].find(r=>r.type==='lifting'));
  await p.locator('.permit-row').filter({hasText:lift.id}).getByRole('button',{name:'繼續編輯'}).click();
  assert.equal(await modal.locator('[data-transport-card=machines]').count(),2);
  assert.equal(await modal.locator('[data-transport-card=machines]').last().locator('input[type=text]').first().inputValue(),'第二台吊車');
  await modal.getByRole('button',{name:'關閉',exact:true}).click();
});

test('article213 risk assessment saves incomplete draft and preserves checked rows without claiming approval',async t=>{
  const p=await permitFixture(t);await p.evaluate(()=>setEnterpriseSubTab('plans'));
  await p.locator('input[name=quickRiskPreset]').first().evaluate(el=>{el.checked=true;});
  await p.evaluate(()=>workPermits.plans.quickSelected());
  const modal=p.locator('.work-plan-dialog');
  await modal.locator('[name=location]').fill('評估草稿區域');
  await modal.locator('[name=risk2L]').first().selectOption('3');
  await modal.locator('[name=risk2S]').first().selectOption('3');
  await modal.locator('[name=riskStatus]').first().selectOption('未通過、待改善');
  await modal.getByRole('button',{name:'儲存草稿',exact:true}).click();await modal.waitFor({state:'hidden'});
  const row=await p.evaluate(()=>[...qaPlanRows.values()].find(r=>r.type==='article213'));
  assert.equal(row.status,'draft');assert.equal(row.risks[0].values[2],'高（L3×S3＝9）');assert.equal(row.riskChecks[0],'未通過、待改善');
  const record=p.locator('.permit-row').filter({hasText:row.id});
  assert.equal(await record.getByRole('button',{name:'帶入 TBM'}).count(),0);
  await record.getByRole('button',{name:'繼續編輯'}).click();
  assert.equal(await modal.locator('[name=risk2L]').first().inputValue(),'3');
  assert.equal(await modal.locator('[name=riskStatus]').first().inputValue(),'未通過、待改善');
  await modal.locator('[name=location]').fill('草稿修訂區域');
  await modal.getByRole('button',{name:'儲存草稿',exact:true}).click();await modal.waitFor({state:'hidden'});
  assert.equal(await p.evaluate(id=>qaPlanRows.get(id).draftVersion,row.id),2);
  assert.equal(await p.evaluate(id=>qaPlanRows.get(id).location,row.id),'草稿修訂區域');
  await record.getByRole('button',{name:'繼續編輯'}).click();
  for(const field of await modal.locator('input[type=text],textarea,[data-person-part=name]').all()){
    if(!await field.isVisible() || !await field.isEditable() || await field.inputValue())continue;
    await field.fill('實際評估補充資料');
  }
  for(const select of await modal.locator('[name=risk2L],[name=risk2S],[name=risk4L],[name=risk4S]').all())await select.selectOption('1');
  for(const select of await modal.locator('[name=riskStatus]').all())await select.selectOption('未通過、待改善');
  await ink(p,'permit-planner');await modal.locator('[type=submit]').click();await modal.waitFor({state:'hidden'});
  assert.equal(await p.evaluate(id=>qaPlanRows.get(id).status,row.id),'pending');
  assert.equal(await p.evaluate(id=>qaPlanRows.get(id).riskChecks[0],row.id),'未通過、待改善');
});

test('daily and inspection local drafts retain compressed photos after reload, isolate project/date and clear only the successfully archived draft',async t=>{
  const {host:p}=await fixture(t);
  async function hydrate(){
    await p.evaluate(()=>{
      const a={id:'draft-a',name:'甲測試專案',contractors:['甲工程'],pmEmail:'lead@example.test'},b={...a,id:'draft-b',name:'乙測試專案'};
      window.qaDraftCloud=new Map();window.qaDraftWrites=[];window.qaDraftReject=true;
      const db={collection:()=>({doc:id=>({id,get:async()=>({data:()=>id===a.id?a:b}),collection:type=>{
        const q={doc:(rowId='generated-inspection')=>({id:rowId,key:id+'/'+type+'/'+rowId,get:async()=>({data:()=>qaDraftCloud.get(id+'/'+type+'/'+rowId)})}),orderBy:()=>q,limit:()=>q,startAfter:()=>q,get:async()=>({docs:[...qaDraftCloud].filter(([key])=>key.startsWith(id+'/'+type+'/')).map(([key,data])=>({id:key.split('/').pop(),data:()=>data})),metadata:{fromCache:false,hasPendingWrites:false}})};return q;
      }})}),runTransaction:async fn=>{if(qaDraftReject)throw Error('mock offline');return fn({get:ref=>ref.get(),set:(ref,data)=>{qaDraftWrites.push(ref.key);qaDraftCloud.set(ref.key,data);}});}};
      window.firebase={apps:[{}],firestore:()=>db};
      Object.assign(enterpriseState,{plan:'enterprise',user:{uid:'draft-user',email:a.pmEmail,name:'測試員'},projects:[a,b],selectedProjectId:a.id,busy:false,detailErrors:[],partialDetails:[],loadingDetails:false,dailyLogDate:'2026-12-30'});
      switchTab(5);setEnterpriseSubTab('dailylog');
    });
  }
  await hydrate();
  const image=path.join(__dirname,'../icons/icon-192.png');
  const daily=()=>p.locator('#entDailyWorkItems');
  await daily().fill('甲專案第一日工作');
  await p.locator('input[onchange="onDailyLogPhotosSelected(this)"]').setInputFiles(image);
  await p.locator('input[oninput^="updateDailyLogPhotoCaption"]').fill('施工照標題');
  await p.getByRole('button',{name:'儲存草稿',exact:true}).click();
  assert.match(await p.locator('#entDailyDraftStatus').innerText(),/本機草稿/);
  assert.equal(await p.evaluate(()=>qaDraftWrites.length),0);
  await p.locator('#entDailyDate').fill('2026-12-31');
  await daily().fill('第二日草稿');
  await p.locator('#entDailyDate').fill('2026-12-30');assert.equal(await daily().inputValue(),'甲專案第一日工作');
  assert.equal(await p.locator('input[oninput^="updateDailyLogPhotoCaption"]').inputValue(),'施工照標題');
  await p.evaluate(()=>setEnterpriseSubTab('inspections'));
  await p.locator('#entInspDesc').fill('甲專案缺失草稿');
  await p.locator('#entInspPhotoInput').setInputFiles(image);
  await p.locator('#entInspPhotoPreview img').waitFor();
  await p.getByRole('button',{name:'儲存草稿',exact:true}).click();
  assert.equal(await p.evaluate(()=>qaDraftWrites.length),0);
  await p.evaluate(()=>selectEnterpriseProject('draft-b'));
  assert.equal(await p.locator('#entInspDesc').inputValue(),'');
  await p.locator('#entInspDesc').fill('乙專案缺失草稿');
  await p.evaluate(()=>selectEnterpriseProject('draft-a'));
  assert.equal(await p.locator('#entInspDesc').inputValue(),'甲專案缺失草稿');
  await p.reload();await hydrate();
  assert.equal(await daily().inputValue(),'甲專案第一日工作');
  assert.equal(await p.locator('input[oninput^="updateDailyLogPhotoCaption"]').inputValue(),'施工照標題');
  await p.getByRole('button',{name:'儲存歸檔',exact:true}).click();
  await p.waitForFunction(()=>!enterpriseState.busy);
  assert.equal(await daily().inputValue(),'甲專案第一日工作');
  assert.equal(await p.evaluate(()=>qaDraftWrites.length),0);
  await p.evaluate(()=>qaDraftReject=false);
  await p.getByRole('button',{name:'儲存歸檔',exact:true}).click();
  await p.waitForFunction(()=>!enterpriseState.busy&&qaDraftWrites.length===1);
  assert.equal(await p.evaluate(()=>localStorage.getItem('tbm_dl_draft_draft-user::draft-a::2026-12-30')),null);
  assert.ok(await p.evaluate(()=>localStorage.getItem('tbm_dl_draft_draft-user::draft-a::2026-12-31')));
  const archivedDaily=await p.evaluate(()=>qaDraftCloud.get('draft-a/dailyLogs/2026-12-30'));assert.equal(archivedDaily.photos[0].caption,'施工照標題');
  await p.evaluate(()=>{setEnterpriseSubTab('inspections');qaDraftReject=true;});
  assert.equal(await p.locator('#entInspDesc').inputValue(),'甲專案缺失草稿');
  await p.locator('#entInspPhotoPreview img').waitFor();
  await p.getByRole('button',{name:'建立缺失單並歸檔',exact:true}).click();
  await p.waitForFunction(()=>!enterpriseState.busy);
  assert.equal(await p.locator('#entInspDesc').inputValue(),'甲專案缺失草稿');
  await p.evaluate(()=>qaDraftReject=false);
  await p.getByRole('button',{name:'建立缺失單並歸檔',exact:true}).click();
  await p.waitForFunction(()=>!enterpriseState.busy&&qaDraftWrites.length===2);
  assert.equal(await p.evaluate(()=>localStorage.getItem('tbm_insp_draft_draft-user::draft-a::inspection')),null);
  assert.ok(await p.evaluate(()=>localStorage.getItem('tbm_insp_draft_draft-user::draft-b::inspection')));
  assert.match(await p.evaluate(()=>qaDraftCloud.get('draft-a/inspections/generated-inspection').beforePhoto),/^data:image\/jpeg;base64,/);
  // Quota failure must not claim a saved draft or discard its in-memory fields.
  await p.evaluate(()=>{window.qaOriginalSet=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k.startsWith('tbm_insp_draft_'))throw new DOMException('storage full','QuotaExceededError');return qaOriginalSet.call(this,k,v);};});
  await p.locator('#entInspDesc').fill('容量測試');
  await p.getByRole('button',{name:'儲存草稿',exact:true}).click();
  assert.match(await p.locator('#entInspectionDraftStatus').innerText(),/未能儲存/);
  assert.equal(await p.locator('#entInspDesc').inputValue(),'容量測試');
  await p.evaluate(()=>Storage.prototype.setItem=qaOriginalSet);
  await p.getByRole('button',{name:'儲存草稿',exact:true}).click();assert.match(await p.locator('#entInspectionDraftStatus').innerText(),/已載入／儲存/);
  // Different account cannot load prior account's drafts, even without a reload.
  await p.evaluate(()=>{enterpriseState.user={uid:'other-draft-user',email:'other@example.test',name:'其他測試員'};setEnterpriseSubTab('inspections');});
  assert.equal(await p.locator('#entInspDesc').inputValue(),'');
  assert.equal(await p.locator('#entInspPhotoPreview img').count(),0);
});

test('工安表單範本庫 custom version, cloud draft attachments, signed submit, explicit manager review, A4 and permit separation',async t=>{
 const p=await permitFixture(t);
 await p.evaluate(()=>openProfessionalShortcut('formLibrary'));
 const module=p.locator('[data-workbench-module=formLibrary]');
 await module.waitFor();
 assert.equal(await module.locator('.field-form-cards .permit-row').count(),await p.evaluate(()=>FIELD_FORM_TEMPLATES.length));
 await module.locator('input[type=search]').fill('臨時用電');assert.equal(await module.locator('.field-form-cards .permit-row:visible').count(),1);await module.locator('input[type=search]').fill('');assert.equal(await module.locator('.field-form-cards .permit-row:visible').count(),await p.evaluate(()=>FIELD_FORM_TEMPLATES.length));
 await module.getByRole('button',{name:'建立自訂範本',exact:true}).click();
 let modal=p.locator('dialog.field-form-modal');
 await modal.locator('[name=title]').fill('業主專用巡查表');
 await modal.locator('[name=category]').fill('專案測試');
 await modal.locator('[data-schema-label]').fill('實際檢查位置');
 await modal.locator('[data-schema-add]').click();
 await modal.locator('[data-schema-label]').nth(1).fill('補充備註');
 await modal.locator('[data-schema-kind]').nth(1).selectOption('long');
 await modal.locator('[data-schema-required]').nth(1).uncheck();
 await modal.getByRole('button',{name:'儲存新範本',exact:true}).click();await modal.waitFor({state:'hidden'});
 const tpl=await p.evaluate(()=>[...qaPlanRows.values()].find(isFieldTemplate));
 assert.deepEqual(tpl.labels,['實際檢查位置','補充備註']);assert.deepEqual(tpl.required,[true,false]);
 await p.evaluate(()=>{enterpriseState.user={uid:'worker',email:'worker@example.test',name:'施工員'};renderEnterpriseWorkspace();});
 assert.equal(await module.getByRole('button',{name:'建立自訂範本',exact:true}).count(),0);
 await module.locator('.permit-row').filter({hasText:'業主專用巡查表'}).getByRole('button',{name:'填寫',exact:true}).click();
 modal=p.locator('dialog.field-form-modal');
 await modal.getByRole('button',{name:'填寫範本',exact:true}).click();
 const customExample=p.getByRole('dialog',{name:'業主專用巡查表｜填寫範本',exact:true});
 assert.match(await customExample.innerText(),/依本專案的實際資料/);
 await customExample.getByRole('button',{name:'返回填寫',exact:true}).first().click();
 assert.equal(await modal.locator('[name=v0]').inputValue(),'');
 await modal.locator('[name=v0]').fill('B區');
 const bytes=Buffer.from(await p.evaluate(()=>Array.from(new Uint8Array(new jspdf.jsPDF().output('arraybuffer')))));
 await modal.locator('[name=attachments]').setInputFiles([{name:'證明.pdf',mimeType:'application/pdf',buffer:bytes},{name:'現場.png',mimeType:'image/png',buffer:require('fs').readFileSync(path.join(__dirname,'../icons/icon-192.png'))}]);
 await modal.getByRole('button',{name:'儲存草稿',exact:true}).click();await modal.waitFor({state:'hidden'});
 let r=await p.evaluate(()=>[...qaPlanRows.values()].find(isFieldRecord));
 assert.equal(r.status,'draft');assert.equal(r.ink,'');assert.equal(r.attachments.length,2);assert.equal(r.templateVersion,1);
 await module.getByRole('button',{name:'繼續編輯',exact:true}).click();modal=p.locator('dialog.field-form-modal');await modal.waitFor();
 assert.equal(await modal.locator('[name=v0]').inputValue(),'B區');assert.equal(await modal.locator('[name=v1]').inputValue(),'');
 await modal.locator('[name=date]').fill('2026-12-31');
 await modal.locator('[name=confirmed]').check();
 await modal.getByRole('button',{name:'簽認並送審',exact:true}).click();assert.match(await modal.locator('[role=alert]').innerText(),/親筆簽名/);
 const ink=async()=>{const c=modal.locator('#field-library-pad');await c.scrollIntoViewIfNeeded();const r=await c.boundingBox();await p.mouse.move(r.x+r.width*.2,r.y+r.height*.2);await p.mouse.down();await p.mouse.move(r.x+r.width*.7,r.y+r.height*.7,{steps:8});await p.mouse.up();};
 await ink();
 await modal.getByRole('button',{name:'簽認並送審',exact:true}).click();await modal.waitFor({state:'hidden'});
 r=await p.evaluate(()=>[...qaPlanRows.values()].find(isFieldRecord));assert.equal(r.status,'pending');assert.match(r.ink,/^data:image\/png/);assert.equal(r.attachments.length,2);
 assert.equal(await module.getByRole('button',{name:'審核',exact:true}).count(),0);
 await p.evaluate(()=>{enterpriseState.user={uid:'pm',email:'lead@example.test',name:'主管'};renderEnterpriseWorkspace();});
 await module.getByRole('button',{name:'審核',exact:true}).click();modal=p.locator('dialog.field-form-modal');await modal.waitFor();
 await modal.locator('[name=result]').selectOption('approved');await modal.locator('[name=review]').fill('核對現場及附件');
 await ink();await modal.getByRole('button',{name:'確認審核結果',exact:true}).click();await modal.waitFor({state:'hidden'});
 r=await p.evaluate(()=>[...qaPlanRows.values()].find(isFieldRecord));assert.equal(r.status,'approved');assert.equal(r.reviewer,'lead@example.test');
 assert.equal(r.submittedBy,'worker@example.test');
 await module.getByRole('button',{name:'預覽 A4',exact:true}).click();
 const formPreview=p.locator('dialog.work-paper-preview-dialog[open]');await formPreview.locator('.work-live-paper').first().waitFor();
 const shown=await formPreview.locator('.work-live-pages').innerText();
 assert.doesNotMatch(shown,/填寫帳號|主管審核帳號|worker@example.test|lead@example.test/);
 assert.match(shown,/填寫人簽名|主管審核簽名/);
 assert.match(shown,/核對現場及附件/);
 await formPreview.getByRole('button',{name:'關閉',exact:true}).click();
 await p.evaluate(()=>{window.qaFieldPdfText=[];const render=window.html2canvas;window.html2canvas=(el,opts)=>{if(el.closest('.plan-print'))qaFieldPdfText.push(el.innerText);return render(el,opts);};});

 const downloaded=p.waitForEvent('download');await module.getByRole('button',{name:'A4 PDF',exact:true}).click();const doc=await downloaded;assert.match(doc.suggestedFilename(),/已核備紀錄\.pdf$/);
 const file=await doc.path();assert.equal(require('fs').readFileSync(file).subarray(0,5).toString(),'%PDF-');
 const printed=(await p.evaluate(()=>qaFieldPdfText)).join(' ');
 assert.doesNotMatch(printed,/填寫帳號|主管審核帳號|worker@example.test|lead@example.test/);
 assert.match(printed,/核對現場及附件/);assert.match(printed,/填寫人簽名/);
 assert.equal(await p.evaluate(()=>[...qaPlanRows.values()].find(isFieldRecord).reviewer),'lead@example.test');
 await p.evaluate(()=>{enterpriseState.plans=[...qaPlanRows.values()];setEnterpriseSubTab('plans');});
 assert.equal(await p.locator('[data-workbench-module=plans]').getByText('業主專用巡查表',{exact:false}).count(),0);
});

test('all field library templates have read-only contextual examples and no automatically selected or copied values',async t=>{
 const p=await permitFixture(t);
 await p.evaluate(()=>openProfessionalShortcut('formLibrary'));
 const module=p.locator('[data-workbench-module=formLibrary]');
 await module.waitFor();
 const templates=await p.evaluate(()=>FIELD_FORM_TEMPLATES.map(t=>({id:t.id,title:t.title,count:t.fields.length,guides:t.fields.map((f,i)=>fieldFormGuide(t,f,i))})));
 assert.ok(templates.length>=16);
 assert.ok(await p.evaluate(()=>FIELD_FORM_TEMPLATES.every(t=>FIELD_FORM_GUIDES[t.id.slice(8)]?.length===t.fields.length)));
 assert.ok(templates.every(t=>t.guides.length===t.count&&t.guides.every(g=>g.help.trim().length>=6&&g.example.trim().length>=5)));
 for(const [index,template] of templates.entries()){
  const row=module.locator('.field-form-cards .permit-row').filter({hasText:template.title});
  await row.getByRole('button',{name:'填寫',exact:true}).click();
  const editor=p.locator('dialog.field-form-modal');await editor.waitFor();
  const getFields=()=>editor.evaluate(form=>Array.from(form.querySelectorAll('input,select,textarea')).map(el=>[el.name,el.value,el.checked]));
  const inputs=editor.locator('.field-form-fields :is(input,select,textarea)[name^=v]');
  assert.equal(await inputs.count(),template.count);
  assert.ok((await inputs.evaluateAll(list=>list.map(el=>el.value))).every(v=>v===''));
  assert.equal(await editor.locator('.field-form-fields .field-form-guide').count(),template.count);
  await guidanceGeometry(editor,template.title);
  assert.ok(await inputs.evaluateAll(list=>list.every(el=>document.getElementById(el.getAttribute('aria-describedby'))?.textContent.trim())));
  if(index===0)await editor.locator('[name=v0]').fill('實際已有施工架資料');
  const before=await getFields();
  await editor.getByRole('button',{name:'填寫範本',exact:true}).click();
  const example=p.getByRole('dialog',{name:template.title+'｜填寫範本',exact:true});await example.waitFor();
  assert.match(await example.innerText(),/示範專用・不是正式紀錄/);
  assert.match(await example.innerText(),/不符合／待改善/);
  assert.ok((await example.innerText()).includes(template.guides[0].help));
  assert.doesNotMatch(await example.innerText(),/\\\\n/);
  assert.equal(await example.locator('input,select,textarea,[type=submit]').count(),0);
  for(const width of index===0?[320,390,1280]:[]){await p.setViewportSize({width,height:844});assert.ok(await example.evaluate(el=>el.scrollWidth<=el.clientWidth+2));}
  await example.getByRole('button',{name:'返回填寫',exact:true}).first().click();
  await example.waitFor({state:'hidden'});
  assert.deepEqual(await getFields(),before);
  assert.equal(await p.evaluate(()=>qaPlanRows.size),0);
  if(index===0)p.once('dialog',d=>d.accept());
  await editor.getByRole('button',{name:'關閉',exact:true}).click();
  await editor.waitFor({state:'hidden'});
  if(index===0)await p.setViewportSize({width:390,height:844});
 }
 const generic=await p.evaluate(()=>fieldFormGuide({id:'custom',version:1},{label:'業主特殊欄位',kind:'long'},0));
 assert.match(generic.help,/實際情況/);assert.match(generic.example,/情況／依據/);
});

test('novice workbench and guided form offer big controls, scoped draft recovery and explicit real inspection outcomes',async t=>{
 const p=await permitFixture(t);await p.evaluate(()=>openProfessionalWorkbenchHome());
 const mount=p.locator('#professionalWorkbenchMount');
 const keys=mount.locator('.workbench-key-actions button');
 assert.equal(await keys.count(),4);
 assert.equal(await mount.locator('.workbench-more').getAttribute('open'),null);
 await mount.getByRole('button',{name:'展開全部功能',exact:true}).click();
 assert.equal(await mount.locator('#workbenchAllActions').getAttribute('open'),'');
 assert.equal(await mount.getByRole('button',{name:'申請作業許可',exact:true}).isVisible(),true);
 await p.evaluate(()=>renderProfessionalWorkbench());
 assert.equal(await mount.locator('#workbenchAllActions').getAttribute('open'),'');
 assert.equal(await p.evaluate(()=>localStorage.getItem('tbm_workbench_all_actions')),'1');
 await mount.getByRole('button',{name:'收合全部功能',exact:true}).click();
 assert.equal(await mount.locator('#workbenchAllActions').getAttribute('open'),null);
 assert.equal(await p.evaluate(()=>localStorage.getItem('tbm_workbench_all_actions')),'0');
 assert.equal(await mount.locator('#workbenchFontToggle').count(),0,'no font toggle in workbench');
 await p.locator('#hostMainHeader button[title="公司品牌與偏好設定"]').click();
 await p.locator('#fontOpt-lg').click();
 assert.equal(await p.evaluate(()=>document.documentElement.dataset.fontScale),'lg');
 await p.locator('#brandSettingsModal button[onclick="closeBrandSettingsModal()"]').first().click();
 for(const width of [320,390,1280]){
   await p.setViewportSize({width,height:844});
   assert.ok(await mount.evaluate(el=>el.scrollWidth<=el.clientWidth+2));
   assert.ok(await keys.evaluateAll(bs=>bs.every(b=>b.getBoundingClientRect().height>=44)));
 }
 await p.setViewportSize({width:390,height:844});
 await p.locator('#hostMainHeader button[title="公司品牌與偏好設定"]').click();
 await p.locator('#fontOpt-auto').click();
 await p.locator('#brandSettingsModal button[onclick="closeBrandSettingsModal()"]').first().click();
 assert.equal(await p.evaluate(()=>document.documentElement.dataset.fontScale),'auto');
 await mount.getByRole('button',{name:'開工前準備',exact:true}).click();
 await p.locator('#professionalWorkflowGuide').waitFor();
 assert.equal(await p.evaluate(()=>qaPlanRows.size),0);
 await mount.getByRole('button',{name:'現場檢查／檢點表',exact:true}).click();
 const module=p.locator('[data-workbench-module=formLibrary]');
 const scaffold=module.locator('.field-form-cards .permit-row').filter({hasText:'施工架及作業平台使用前檢點'});
 await scaffold.getByRole('button',{name:'填寫',exact:true}).click();
 let editor=p.locator('dialog.field-form-modal');
 assert.equal(await editor.locator('.field-editor-step').count(),4);
 assert.match(await editor.locator('.field-form-progress').innerText(),/0／7/);
 assert.equal(await editor.locator('.field-result-choice[aria-pressed=true]').count(),0);
 for(const width of [320,390,1280]){
   await p.setViewportSize({width,height:844});
   assert.ok(await editor.evaluate(el=>el.scrollWidth<=el.clientWidth+2));
   assert.ok(await editor.locator('.field-result-choice').evaluateAll(bs=>bs.every(b=>b.getBoundingClientRect().height>=44)));
 }
 await p.setViewportSize({width:390,height:844});
 await editor.locator('[name=date]').fill('2026-12-31');
 await editor.locator('[name=v0]').fill('A棟架體');
 const result=editor.locator('.field-result-choices').first();
 await result.getByRole('button',{name:'不符合／待改善',exact:true}).click();
 assert.equal(await editor.locator('[name=v1]').inputValue(),'不符合／待改善');
 await result.getByRole('button',{name:'待確認（先留白）',exact:true}).click();
 assert.equal(await editor.locator('[name=v1]').inputValue(),'');
 assert.equal(await result.locator('[aria-pressed=true]').count(),0);
 await result.getByRole('button',{name:'不符合／待改善',exact:true}).click();
 assert.match(await editor.locator('.field-form-progress').innerText(),/3／7/);
 await editor.getByRole('button',{name:'簽認並送審',exact:true}).click();
 assert.match(await editor.locator('[role=alert]').innerText(),/尚未填寫/);
 assert.equal(await p.evaluate(()=>qaPlanRows.size),0);
 await editor.getByRole('button',{name:'儲存草稿',exact:true}).click();
 await editor.waitFor({state:'hidden'});
 const saved=await p.evaluate(()=>[...qaPlanRows.values()][0]);assert.equal(saved.status,'draft');assert.equal(saved.values[1],'不符合／待改善');assert.equal(saved.ink,'');
 await p.evaluate(()=>openProfessionalWorkbenchHome());
 await mount.getByRole('button',{name:'繼續未完成文件',exact:true}).click();
 const drafts=mount.locator('#workbenchDrafts');await drafts.locator('button').first().waitFor();
 assert.match(await drafts.locator('summary').innerText(),/1 筆雲端/);
 await drafts.getByRole('button',{name:'工安表單 1',exact:true}).click();
 assert.ok(await module.locator('.field-library-drafts').evaluate(el=>!!(el.compareDocumentPosition(document.querySelector('.field-form-cards'))&Node.DOCUMENT_POSITION_FOLLOWING)));
 await module.locator('.field-library-drafts').getByRole('button',{name:'繼續編輯',exact:true}).click();
 editor=p.locator('dialog.field-form-modal');
 assert.equal(await editor.locator('[name=v0]').inputValue(),'A棟架體');
 assert.equal(await editor.locator('.field-result-choices').first().getByRole('button',{name:'不符合／待改善',exact:true}).getAttribute('aria-pressed'),'true');
 await editor.getByRole('button',{name:'關閉',exact:true}).click();
 await p.evaluate(()=>{
   localStorage.setItem('tbm_dl_draft_pm::site::2026-12-30',JSON.stringify({savedAt:123,workItems:'本案草稿',photos:[]}));
   localStorage.setItem('tbm_dl_draft_pm::other::2026-12-30',JSON.stringify({savedAt:123,workItems:'其他專案',photos:[]}));
   localStorage.setItem('tbm_dl_draft_peer::site::2026-12-30',JSON.stringify({savedAt:123,workItems:'他人草稿',photos:[]}));
   openProfessionalWorkbenchHome();
 });
 await mount.getByRole('button',{name:'繼續未完成文件',exact:true}).click();
 assert.equal(await mount.locator('#workbenchDrafts [data-draft-date]').count(),1);
 await mount.locator('#workbenchDrafts [data-draft-date]').click();
 assert.equal(await p.locator('#entDailyDate').inputValue(),'2026-12-30');
 assert.equal(await p.locator('#entDailyWorkItems').inputValue(),'本案草稿');
});

test('long paper-compatible plan editors offer section navigation without modifying any document data',async t=>{
 const p=await permitFixture(t);await p.evaluate(()=>openProfessionalShortcut('plans'));
 await p.locator('.plan-types button[onclick*="hotwork"]').click();
 const modal=p.locator('dialog.work-plan-dialog[open]');
 const nav=modal.locator('.long-doc-navigation');assert.equal(await nav.count(),1);
 assert.equal(await nav.getAttribute('open'),null);
 const before=await modal.evaluate(el=>[...new FormData(el.querySelector('form'))].map(([k,v])=>[k,typeof v==='string'?v:v.name]));
 await nav.locator('summary').click();
 await nav.getByRole('button',{name:'前往：施工流程與動線檢討',exact:true}).click();
 assert.equal(await nav.getAttribute('open'),null);
 assert.equal(await p.evaluate(()=>document.activeElement.textContent),'施工流程與動線檢討');
 await nav.locator('summary').click();
 await nav.getByRole('button',{name:'前往：作業條件、人員配置與查核事項',exact:true}).click();
 assert.equal(await nav.getAttribute('open'),null);
 assert.equal(await p.evaluate(()=>document.activeElement.textContent),'作業條件、人員配置與查核事項');
 await nav.locator('summary').click();
 await nav.getByRole('button',{name:'前往：儲存／送審',exact:true}).click();
 assert.equal(await p.evaluate(()=>document.activeElement.type),'submit');
 assert.deepEqual(await modal.evaluate(el=>[...new FormData(el.querySelector('form'))].map(([k,v])=>[k,typeof v==='string'?v:v.name])),before);
 assert.equal(await p.evaluate(()=>qaPlanRows.size),0);
});

test('mobile navigation stays pinned to the viewport, reserves the last card, hides for the keyboard and keeps all entrances',async t=>{
 const p=await permitFixture(t);
 await p.evaluate(()=>openProfessionalWorkbenchHome());
 const nav=p.locator('#hostMobileBottomNav');
 const metrics=()=>nav.evaluate(el=>{
  const r=el.getBoundingClientRect(),main=document.querySelector('#mainWorkspace'),panel=document.querySelector('#tabPanel-5'),last=panel.querySelector('#professionalWorkbenchMount > :last-child')||panel.lastElementChild;
  return {position:getComputedStyle(el).position,visibility:getComputedStyle(el).visibility,pointer:getComputedStyle(el).pointerEvents,top:r.top,bottom:r.bottom,navHeight:r.height,scrollY:scrollY,height:innerHeight,padding:parseFloat(getComputedStyle(main).paddingBottom),lastBottom:last.getBoundingClientRect().bottom};
 });
 for(const [width,height] of [[320,844],[390,844],[768,844],[844,390]]){
  await p.setViewportSize({width,height});
  await p.waitForFunction(()=>Math.abs(document.querySelector('#hostMobileBottomNav').getBoundingClientRect().bottom-innerHeight)<2 && parseFloat(getComputedStyle(document.querySelector('#mainWorkspace')).paddingBottom)>=document.querySelector('#hostMobileBottomNav').getBoundingClientRect().height);
  await p.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  const start=await metrics();
  assert.equal(start.position,'fixed');
  assert.ok(Math.abs(start.bottom-start.height)<2,'fixed to bottom even at first scroll');
  assert.ok(start.padding>=start.navHeight,'reserve actual nav height');
  await p.evaluate(()=>window.scrollBy({top:120,behavior:'instant'}));
  const middle=await metrics();assert.ok(middle.scrollY>start.scrollY);
  assert.ok(Math.abs(start.top-middle.top)<2,'nav does not move when scrolling main page');
  await p.evaluate(()=>window.scrollTo({top:document.scrollingElement.scrollHeight,behavior:'instant'}));
  const end=await metrics();assert.ok(end.lastBottom<=end.top+2,'last workbench card can scroll above fixed nav');
  assert.equal(await nav.locator('button:visible').count(),5);
 }
 await p.setViewportSize({width:390,height:844});
 // Simulate an iPhone home-indicator inset; the entire measured navigation
 // (including safe area) must remain reserved and the final content reachable.
 await p.evaluate(()=>document.documentElement.style.setProperty('--safe-bottom','34px'));
 await p.waitForFunction(()=>{
  const nav=document.querySelector('#hostMobileBottomNav'),main=document.querySelector('#mainWorkspace');
  return Math.abs(parseFloat(getComputedStyle(nav).paddingBottom)-34)<1 && parseFloat(getComputedStyle(main).paddingBottom)>=nav.getBoundingClientRect().height;
 });
 await p.evaluate(()=>window.scrollTo({top:document.scrollingElement.scrollHeight,behavior:'instant'}));
 const safe=await metrics();assert.ok(Math.abs(safe.bottom-safe.height)<2&&safe.lastBottom<=safe.top+2);
 await p.evaluate(()=>document.documentElement.style.removeProperty('--safe-bottom'));
 for(const id of [1,2,3,4,5]){
  await p.locator('#mobNav-'+id).click();
  assert.equal(await p.evaluate(()=>window.activeTab),id);
  assert.equal(await p.locator('#mobNav-'+id).getAttribute('aria-current'),'page');
  assert.equal(await p.locator('#tabPanel-'+id).isVisible(),true);
 }
 await p.locator('#mobNav-1').click();
 const field=p.locator('#inputProjectName');
 await field.focus();
 assert.equal(await nav.isVisible(),true,'focus alone is not a software keyboard');
 await p.setViewportSize({width:390,height:380});
 await p.waitForFunction(()=>document.documentElement.classList.contains('host-nav-keyboard'));
 assert.equal(await nav.isVisible(),false);
 assert.equal((await metrics()).pointer,'none');
 await p.setViewportSize({width:390,height:844});
 await p.waitForFunction(()=>!document.documentElement.classList.contains('host-nav-keyboard'));
 assert.equal(await nav.isVisible(),true,'restores when keyboard closes even if input remains focused');
 await field.blur();
 await p.setViewportSize({width:1280,height:844});
 assert.equal(await nav.isVisible(),false);
 assert.equal(await p.locator('#tabBtn-5').isVisible(),true);
});

test('mobile input fonts prevent focus magnification across host modules and native keyboard does not force a delayed scroll',async t=>{
 const p=await permitFixture(t);
 const audit=async label=>{
  const small=await p.evaluate(()=>[...document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=button]):not([type=reset]):not([type=submit]):not([type=image]),textarea,select,[contenteditable]:not([contenteditable=false])')]
   .filter(n=>n.getClientRects().length&&getComputedStyle(n).visibility!=='hidden')
   .map(n=>({field:n.id||n.name||n.getAttribute('aria-label')||n.type,size:parseFloat(getComputedStyle(n).fontSize)})).filter(n=>n.size<16));
  assert.deepEqual(small,[],label);
 };
 await p.evaluate(()=>applyUserFontScale('auto'));
 for(const width of [320,390,768,844]){
  await p.setViewportSize({width,height:844});
  for(const tab of [1,2,3,4,5]){
   await p.evaluate(tab=>switchTab(tab),tab);
   await audit(`${width}px tab ${tab}`);
  }
 }
 await p.setViewportSize({width:390,height:844});
 for(const module of ['dailylog','inspections','archive','team','handover','settings','qualifications','formLibrary','plans','permits','notices','coordination']){
  await p.evaluate(module=>setEnterpriseSubTab(module),module);
  await audit(`module ${module}`);
 }
 const modal=p.locator('dialog.permit-dialog[open]');
 for(const [module,button,second] of [
   ['plans',null,null],['permits',null,null],['notices','建立承攬商告知單',null],
   ['coordination','建立共同作業協調會議','建立空白會議'],['qualifications','新增人員資格',null],['formLibrary',null,null]
 ]){
  await p.evaluate(module=>setEnterpriseSubTab(module),module);
  if(module==='plans')await p.locator('.plan-types button').first().click();
  else if(module==='permits')await p.locator('.permit-types button').first().click();
  else if(module==='formLibrary')await p.locator('.field-form-cards button').first().click();
  else await p.getByRole('button',{name:button,exact:true}).click();
  if(second)await p.getByRole('button',{name:second,exact:true}).click();
  await modal.waitFor();await audit(`editor ${module}`);
  await modal.getByRole('button',{name:'關閉',exact:true}).click();await modal.waitFor({state:'hidden'});
 }
 await p.evaluate(()=>switchTab(1));
 const field=p.locator('#inputProjectName');
 await field.evaluate(el=>{el.dataset.delayedScrollCalls='0';const original=el.scrollIntoView.bind(el);el.scrollIntoView=(opts)=>{el.dataset.delayedScrollCalls=String(Number(el.dataset.delayedScrollCalls)+1);return original(opts);};});
 const snap=()=>p.evaluate(()=>({scale:visualViewport.scale,width:visualViewport.width,meta:document.querySelector('meta[name=viewport]').content}));
 const before=await snap();await field.fill('手機鍵盤輸入測試');await p.waitForTimeout(300);
 assert.equal(await field.getAttribute('data-delayed-scroll-calls'),'0');
 await p.setViewportSize({width:390,height:380});await field.blur();await p.setViewportSize({width:390,height:844});
 assert.deepEqual(await snap(),before);
 assert.equal(await field.inputValue(),'手機鍵盤輸入測試');
 assert.doesNotMatch(before.meta,/user-scalable=no|maximum-scale=1(?:[ ,]|$)/i);
 assert.equal(await p.evaluate(()=>document.body.classList.contains('kb-open')),false);
});

test('managed project custom templates can be explicitly copied without copying records or permission and keep independent target versions',async t=>{
 const p=await permitFixture(t);
 await p.evaluate(()=>{
   const target=enterpriseState.projects[0],source={id:'source',name:'公司常用範本來源',code:'S1',status:'active',pmEmail:target.pmEmail,adminEmails:[target.pmEmail]},notManaged={id:'other',name:'非管理專案',pmEmail:'another@example.test',memberEmails:[target.pmEmail]};
   enterpriseState.projects=[target,source,notManaged];
   window.qaSourceLive={...source};
   window.qaTemplateSource={id:'FT-'+'f'.repeat(32),kind:'field-form-template-v1',type:'field-form-template',status:'template',title:'業主指定檢點',category:'機電工程',previousId:'',version:1,formAt:123,author:'source-pm',submittedBy:target.pmEmail,labels:['設備編號','現場檢點'],kinds:['short','result'],required:[true,true]};
   window.qaSourceReads=0;window.qaTemplateWrites=[];
   const targetRef={get:async()=>({exists:true,data:()=>target}),collection:()=>({doc:id=>({id,get:async()=>({exists:false,data:()=>undefined})})})};
   const sourceRef={get:async()=>({exists:true,data:()=>qaSourceLive}),collection:()=>({where:(k,o,v)=>({limit:n=>({get:async()=>{qaSourceReads++;return {docs:[{id:qaTemplateSource.id,data:()=>qaTemplateSource},{id:'private-record',data:()=>({kind:'field-form-record-v1',title:'不應傳給其他專案',values:['機密']})}],metadata:{}};}})}),doc:id=>({get:async()=>({exists:id===qaTemplateSource.id,data:()=>qaTemplateSource})})})};
   firebase.firestore=()=>({collection:()=>({doc:id=>id==='source'?sourceRef:targetRef}),runTransaction:fn=>fn({get:ref=>ref.get(),set:(ref,row)=>{qaTemplateWrites.push(row);qaPlanRows.set(ref.id,row);}})});
   openProfessionalShortcut('formLibrary');
 });
 const module=p.locator('[data-workbench-module=formLibrary]');
 await module.getByRole('button',{name:'從其他專案複製範本',exact:true}).click();
 let picker=p.getByRole('dialog',{name:'從其他專案複製範本',exact:true});
 assert.deepEqual(await picker.locator('select option').evaluateAll(xs=>xs.map(x=>x.value)),['','source']);
 await picker.locator('[name=sourceProject]').selectOption('source');
 await picker.getByRole('button',{name:'複製並編輯',exact:true}).waitFor();
 assert.equal(await picker.getByRole('button',{name:'複製並編輯',exact:true}).count(),1);
 assert.doesNotMatch(await picker.innerText(),/不應傳給其他專案|機密/);
 assert.equal(await p.evaluate(()=>qaTemplateWrites.length),0);
 // Source change while list is open must not be copied silently.
 await p.evaluate(()=>{qaTemplateSource={...qaTemplateSource,title:'來源改版'};});
 await picker.getByRole('button',{name:'複製並編輯',exact:true}).click();
 await p.waitForFunction(()=>document.querySelector('[data-template-status]').textContent.includes('已變更'));
 assert.equal(await p.evaluate(()=>qaTemplateWrites.length),0);
 await picker.locator('[name=sourceProject]').selectOption('');
 await p.evaluate(()=>{qaSourceLive={...qaSourceLive,pmEmail:'revoked@example.test',adminEmails:[]};});
 await picker.locator('[name=sourceProject]').selectOption('source');
 await p.waitForFunction(()=>document.querySelector('[data-template-status]').textContent.includes('管理權限已變更'));
 assert.equal(await p.evaluate(()=>qaSourceReads),1);
 await picker.locator('[name=sourceProject]').selectOption('');
 await p.evaluate(()=>{qaSourceLive=enterpriseState.projects.find(x=>x.id==='source');});
 await picker.locator('[name=sourceProject]').selectOption('source');
 await picker.getByRole('button',{name:'複製並編輯',exact:true}).click();
 const editor=p.getByRole('dialog',{name:'另存專案自訂範本',exact:true});await editor.waitFor();
 assert.match(await editor.innerText(),/只複製範本欄位/);
 assert.equal(await editor.locator('[name=title]').inputValue(),'來源改版');
 assert.deepEqual(await editor.locator('[data-schema-label]').evaluateAll(xs=>xs.map(x=>x.value)),['設備編號','現場檢點']);
 await editor.locator('[name=title]').fill('本案業主檢點');
 await editor.getByRole('button',{name:'儲存新範本',exact:true}).click();await editor.waitFor({state:'hidden'});
 const row=await p.evaluate(()=>qaTemplateWrites[0]);assert.equal(row.version,1);assert.equal(row.previousId,'');assert.notEqual(row.id,'FT-'+'f'.repeat(32));
 assert.equal(row.author,'pm');assert.deepEqual(row.labels,['設備編號','現場檢點']);assert.equal(Object.keys(row).length,14);assert.equal(await p.evaluate(()=>qaTemplateSource.title),'來源改版');
 await module.locator('.permit-row').filter({hasText:'本案業主檢點'}).getByRole('button',{name:'填寫',exact:true}).click();
 const doc=p.locator('dialog.field-form-modal[open]');assert.equal(await doc.locator('[name=v0]').inputValue(),'');assert.equal(await doc.locator('[name=v1]').inputValue(),'');
 await doc.getByRole('button',{name:'關閉',exact:true}).click();
 await p.evaluate(()=>{enterpriseState.user={uid:'member',email:'worker@example.test',name:'施工員'};renderEnterpriseWorkspace();});
 assert.equal(await module.getByRole('button',{name:'從其他專案複製範本',exact:true}).count(),0);
});

test('opt-in opening-project backup only uploads with same private Drive account, rate-limits retries, and never triggers a local download',async t=>{
 const p=await permitFixture(t);
 await p.evaluate(()=>{
   const project=enterpriseState.projects[0];Object.assign(project,{code:'AUTO-1',name:'自動備份測試',adminEmails:[project.pmEmail]});
   window.qaBackupRead=0;window.qaAutoUploads=[];window.qaAutoFailure=false;window.qaAutoDownloads=0;
   const ref={get:async()=>({data:()=>project}),collection:()=>({get:async()=>{qaBackupRead++;return {docs:[],metadata:{fromCache:false,hasPendingWrites:false}};}})};
   firebase.firestore=()=>({collection:()=>({doc:()=>ref})});
   triggerBlobDownload=()=>{qaAutoDownloads++;};
   uploadEnterpriseBackupToDrive=async(blob,filename,owner,current)=>{if(!current())throw Error('wrong account');qaAutoUploads.push({filename,owner,pack:JSON.parse(await blob.text())});if(qaAutoFailure)throw Error('測試 Drive 失敗');};
   Object.assign(googleAuthState,{accessToken:'synthetic',expiresAt:Date.now()+3600000,user:{email:'wrong@example.test'}});
   setLocalWorkspaceOwnerEmail('wrong@example.test');setEnterpriseSubTab('settings');
 });
 const select=p.locator('#entAutoBackupInterval');assert.equal(await select.inputValue(),'0');
 await p.waitForTimeout(850);assert.equal(await p.evaluate(()=>qaBackupRead),0);
 p.once('dialog',d=>d.dismiss());await select.selectOption('7');assert.equal(await select.inputValue(),'0');
 p.once('dialog',d=>d.accept());await select.selectOption('7');
 assert.match(await p.locator('#entAutoBackupStatus').innerText(),/等候相同 Google Drive 帳號連線/);
 await p.waitForTimeout(850);assert.equal(await p.evaluate(()=>qaBackupRead),0);
 await p.evaluate(()=>{googleAuthState.user.email='lead@example.test';setLocalWorkspaceOwnerEmail('lead@example.test');renderProfessionalWorkbench();});
 await p.waitForFunction(()=>qaAutoUploads.length===1&&JSON.parse(localStorage.getItem('tbm_backup_receipt_v1:pm:site')).autoResult==='success');
 assert.equal(await p.evaluate(()=>qaAutoDownloads),0);
 assert.equal(await p.evaluate(()=>qaAutoUploads[0].owner),'lead@example.test');
 assert.match(await p.locator('#entBackupReceipt').innerText(),/最近產檔：本機無紀錄｜最近 Drive 儲存確認：20/);
 await p.evaluate(()=>{renderProfessionalWorkbench();renderProfessionalWorkbench();});await p.waitForTimeout(850);assert.equal(await p.evaluate(()=>qaAutoUploads.length),1);
 const receipt=await p.evaluate(()=>{const key='tbm_backup_receipt_v1:pm:site',r=JSON.parse(localStorage.getItem(key));r.driveAt=Date.now()-8*86400000;r.autoAttemptAt=Date.now()-8*86400000;localStorage.setItem(key,JSON.stringify(r));qaAutoFailure=true;renderProfessionalWorkbench();return r;});
 await p.waitForFunction(()=>qaAutoUploads.length===2&&JSON.parse(localStorage.getItem('tbm_backup_receipt_v1:pm:site')).autoResult==='failed');
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('tbm_backup_receipt_v1:pm:site')).driveAt),receipt.driveAt);
 await p.evaluate(()=>renderProfessionalWorkbench());await p.waitForTimeout(850);assert.equal(await p.evaluate(()=>qaAutoUploads.length),2);
 await select.selectOption('0');assert.equal(await select.inputValue(),'0');
 await p.evaluate(()=>{qaAutoFailure=false;renderEnterpriseWorkspace();});await p.waitForTimeout(850);assert.equal(await p.evaluate(()=>qaAutoUploads.length),2);
 await p.locator('button[onclick="exportEnterpriseHandoverPack(true)"]').click();await p.waitForFunction(()=>qaAutoUploads.length===3);
 assert.equal(await p.evaluate(()=>qaAutoDownloads),1,'manual backup remains available');
});

test('explicit private cloud field drafts recover across devices without overwriting, archive only after official success',async t=>{
  const {host:p}=await fixture(t);
  await p.evaluate(()=>{
    const a={id:'cloud-a',name:'甲測試專案',contractors:['甲工程'],pmEmail:'lead@example.test'},b={...a,id:'cloud-b',name:'乙測試專案'};
    window.qaCloudFieldRows=new Map([['projects/cloud-a',a],['projects/cloud-b',b]]);
    window.qaCloudFieldWrites=[];window.qaCloudRejectOfficial=false;window.qaCloudRace=false;window.qaCloudHold=false;
    const ref=key=>({key,id:key.split('/').at(-1),collection:name=>query(key+'/'+name),
      get:async()=>{if(qaCloudHold&&key.includes('/drafts/')){qaCloudHold=false;await new Promise(resolve=>window.qaCloudRelease=resolve);}return {exists:qaCloudFieldRows.has(key),data:()=>structuredClone(qaCloudFieldRows.get(key)),metadata:{fromCache:false,hasPendingWrites:false}};}});
    const query=key=>{const q={doc:(id='official-inspection')=>ref(key+'/'+id),
      where:()=>q,orderBy:()=>q,limit:()=>q,startAfter:()=>q,get:async()=>({docs:[...qaCloudFieldRows].filter(([k])=>k.startsWith(key+'/')&&k.split('/').length===key.split('/').length+1).map(([k,data])=>({id:k.split('/').at(-1),data:()=>structuredClone(data)})),metadata:{fromCache:false,hasPendingWrites:false}})};return q;};
    window.qaCloudFieldDb={collection:name=>query(name),runTransaction:async fn=>{
      const staged=[];const result=await fn({get:async r=>{
        if(qaCloudRace&&r.key.includes('/drafts/')){qaCloudRace=false;const row=qaCloudFieldRows.get(r.key);if(row){const changed={...row,version:row.version+1,token:'f'.repeat(32),updatedAt:row.updatedAt+1};qaCloudFieldRows.set(r.key,changed);const ik='fieldDraftOwners/cloud-user/index/'+row.projectId+'::'+row.draftId;qaCloudFieldRows.set(ik,{...qaCloudFieldRows.get(ik),version:changed.version,token:changed.token,updatedAt:changed.updatedAt});}}
        return r.get();},set:(r,data)=>staged.push(['set',r.key,structuredClone(data)]),delete:r=>staged.push(['delete',r.key])});
      if(qaCloudRejectOfficial&&staged.some(s=>s[1].startsWith('projects/')))throw Error('mock official write failure');
      for(const [op,key,data] of staged){qaCloudFieldWrites.push([op,key]);if(op==='set')qaCloudFieldRows.set(key,data);else qaCloudFieldRows.delete(key);}return result;
    }};
    window.firebase={apps:[{}],firestore:()=>qaCloudFieldDb};
    Object.assign(enterpriseState,{plan:'enterprise',user:{uid:'cloud-user',email:a.pmEmail,name:'測試員'},projects:[a,b],selectedProjectId:a.id,busy:false,detailErrors:[],partialDetails:[],loadingDetails:false,dailyLogDate:'2026-12-30'});
    switchTab(5);setEnterpriseSubTab('dailylog');
  });
  const dailyBody='fieldDraftOwners/cloud-user/projects/cloud-a/drafts/daily-2026-12-30';
  const dailyIndex='fieldDraftOwners/cloud-user/index/cloud-a::daily-2026-12-30';
  const image=path.join(__dirname,'../icons/icon-192.png');
  await p.locator('#entDailyWorkItems').fill('第一裝置施工日誌');
  await p.locator('input[onchange="onDailyLogPhotosSelected(this)"]').setInputFiles(image);
  await p.locator('input[oninput^="updateDailyLogPhotoCaption"]').fill('施工照片說明');
  await p.getByRole('button',{name:'儲存草稿',exact:true}).click();
  assert.equal(await p.evaluate(()=>qaCloudFieldWrites.length),0);
  await p.locator('[data-cloud-draft-save]').click();
  await p.waitForFunction(key=>qaCloudFieldRows.has(key),dailyBody);
  assert.match(await p.locator('#entDailyCloudDraftStatus').innerText(),/第 1 版/);
  const cloud=await p.evaluate(k=>qaCloudFieldRows.get(k),dailyBody);
  assert.equal(cloud.payload.workItems,'第一裝置施工日誌');assert.equal(cloud.payload.photos[0].caption,'施工照片說明');
  assert.ok(await p.evaluate(k=>qaCloudFieldRows.has(k),dailyIndex));
  assert.equal(await p.evaluate(()=>qaCloudFieldRows.has('projects/cloud-a/dailyLogs/2026-12-30')),false);
  // Simulate another device with no local draft, not a new official record.
  await p.evaluate(()=>{
    localStorage.removeItem('tbm_dl_draft_cloud-user::cloud-a::2026-12-30');
    enterpriseState.dailyLogDrafts={};enterpriseState.dailyLogPhotos=[];enterpriseState.dailyDraftScope='';enterpriseState.fieldCloudDraftState={};setEnterpriseSubTab('dailylog');
  });
  await p.locator('#entDailyWorkItems').fill('未同步的第二裝置內容');
  p.once('dialog',d=>d.dismiss());await p.locator('[data-cloud-draft-load]').click();
  await p.waitForFunction(()=>!document.querySelector('[data-cloud-draft-load]').disabled);
  assert.equal(await p.locator('#entDailyWorkItems').inputValue(),'未同步的第二裝置內容');
  await p.evaluate(()=>{openProfessionalWorkbenchHome();});
  await p.getByRole('button',{name:/^(繼續未完成文件|查看我的草稿)$/}).click();
  await p.getByRole('button',{name:'查看個人雲端草稿',exact:true}).click();
  const indexModal=p.getByRole('dialog',{name:'我的雲端草稿'});await indexModal.waitFor();
  p.once('dialog',d=>d.accept());await indexModal.getByRole('button',{name:'前往載入',exact:true}).click();
  await p.waitForFunction(()=>document.querySelector('#entDailyWorkItems').value==='第一裝置施工日誌');
  assert.equal(await p.locator('input[oninput^="updateDailyLogPhotoCaption"]').inputValue(),'施工照片說明');
  assert.match(await p.locator('#entDailyCloudDraftStatus').innerText(),/第 1 版/);
  // Concurrent cloud edit must not be overwritten after a confirmation.
  await p.locator('#entDailyWorkItems').fill('第二裝置修正內容');
  await p.evaluate(()=>qaCloudRace=true);p.once('dialog',d=>d.accept());await p.locator('[data-cloud-draft-save]').click();
  await p.waitForFunction(()=>document.querySelector('#entDailyCloudDraftStatus').textContent.includes('另一裝置'));
  assert.equal(await p.evaluate(k=>qaCloudFieldRows.get(k).payload.workItems,dailyBody),'第一裝置施工日誌');
  assert.equal(await p.locator('#entDailyWorkItems').inputValue(),'第二裝置修正內容');
  p.once('dialog',d=>d.accept());await p.locator('[data-cloud-draft-save]').click();
  await p.waitForFunction(()=>document.querySelector('#entDailyCloudDraftStatus').textContent.includes('第 3 版'));
  await p.evaluate(()=>qaCloudRejectOfficial=true);
  await p.getByRole('button',{name:'儲存歸檔',exact:true}).click();await p.waitForFunction(()=>!enterpriseState.busy);
  assert.ok(await p.evaluate(k=>qaCloudFieldRows.has(k),dailyBody));
  assert.equal(await p.locator('#entDailyWorkItems').inputValue(),'第二裝置修正內容');
  await p.evaluate(()=>qaCloudRejectOfficial=false);
  await p.getByRole('button',{name:'儲存歸檔',exact:true}).click();
  await p.waitForFunction(k=>!enterpriseState.busy&&!qaCloudFieldRows.has(k),dailyBody);
  assert.equal(await p.evaluate(k=>qaCloudFieldRows.has(k),dailyIndex),false);
  assert.equal(await p.evaluate(()=>qaCloudFieldRows.get('projects/cloud-a/dailyLogs/2026-12-30').workItems),'第二裝置修正內容');
  // Date switch during a delayed read must neither write the old form nor leave the new view blocked.
  await p.locator('#entDailyDate').fill('2026-12-31');await p.locator('#entDailyWorkItems').fill('切換日期時未同步');
  await p.evaluate(()=>{qaCloudHold=true;window.qaCloudRelease=null;});
  await p.locator('[data-cloud-draft-save]').click();await p.waitForFunction(()=>typeof window.qaCloudRelease==='function');
  await p.locator('#entDailyDate').fill('2026-12-30');await p.locator('#entDailyDate').fill('2026-12-31');
  await p.evaluate(()=>qaCloudRelease());
  await p.waitForFunction(()=>!document.querySelector('[data-cloud-draft-save]').disabled);
  assert.equal(await p.evaluate(()=>qaCloudFieldRows.has('fieldDraftOwners/cloud-user/projects/cloud-a/drafts/daily-2026-12-31')),false);
  assert.equal(await p.locator('#entDailyWorkItems').inputValue(),'切換日期時未同步');
  // Inspection cloud recovery also retains photos and exact-snapshot cleanup.
  await p.evaluate(()=>setEnterpriseSubTab('inspections'));
  await p.locator('#entInspDesc').fill('稽查雲端草稿');
  await p.locator('#entInspPhotoInput').setInputFiles(image);
  await p.locator('#entInspPhotoPreview img').waitFor();
  await p.locator('[data-cloud-draft-save]').click();
  await p.waitForFunction(()=>document.querySelector('#entInspectionCloudDraftStatus').textContent.includes('第 1 版'));
  const inspBody='fieldDraftOwners/cloud-user/projects/cloud-a/drafts/inspection';
  assert.match(await p.evaluate(k=>qaCloudFieldRows.get(k).payload.photo,inspBody),/^data:image\/jpeg;base64,/);
  await p.evaluate(()=>{localStorage.removeItem('tbm_insp_draft_cloud-user::cloud-a::inspection');enterpriseState.inspectionDrafts={};enterpriseState.inspectionDraftScope='';enterpriseState.inspDraft=null;enterpriseState.inspDraftPhoto='';enterpriseState.fieldCloudDraftState={};setEnterpriseSubTab('inspections');});
  p.once('dialog',d=>d.accept());await p.locator('[data-cloud-draft-load]').click();
  await p.waitForFunction(()=>document.querySelector('#entInspDesc').value==='稽查雲端草稿');
  await p.locator('#entInspPhotoPreview img').waitFor();
  await p.evaluate(()=>{qaCloudRace=true;});
  await p.getByRole('button',{name:'建立缺失單並歸檔',exact:true}).click();await p.waitForFunction(()=>!enterpriseState.busy);
  assert.ok(await p.evaluate(k=>qaCloudFieldRows.has(k),inspBody),'concurrent cloud revision must survive official submit');
  assert.match(await p.evaluate(()=>qaCloudFieldRows.get('projects/cloud-a/inspections/official-inspection').beforePhoto),/^data:image\/jpeg;base64,/);
  await p.getByRole('button',{name:'查看／清理我的雲端草稿'}).click();
  const modal=p.getByRole('dialog',{name:'我的雲端草稿'});
  await modal.waitFor();assert.match(await modal.innerText(),/稽查缺失/);
  const acceptBoth=d=>d.accept();p.on('dialog',acceptBoth);await modal.getByRole('button',{name:'清除雲端草稿',exact:true}).click();
  await p.waitForFunction(k=>!qaCloudFieldRows.has(k),inspBody);p.off('dialog',acceptBoth);
  await p.waitForFunction(k=>!qaCloudFieldRows.has(k),inspBody);
  await modal.getByRole('button',{name:'關閉'}).click();
});


test('site incident and stop / restart forms are optional, explicitly distinguish urgent reporting and actual authority; draft and A4 keep caution',async t=>{
 const p=await permitFixture(t);
 await p.evaluate(()=>openProfessionalShortcut('formLibrary'));
 const lib=p.locator('[data-workbench-module=formLibrary]');await lib.waitFor();
 const find=title=>lib.locator('.field-form-cards .permit-row').filter({hasText:title});
 await lib.locator('input[type=search]').fill('異常及事故');
 assert.equal(await find('職業災害初報及調查改善紀錄').count(),1);
 await find('職業災害初報及調查改善紀錄').getByRole('button',{name:'填寫',exact:true}).click();
 let ed=p.locator('dialog.field-form-modal[open]');await ed.waitFor();
 assert.match(await ed.innerText(),/八小時內/);assert.match(await ed.innerText(),/不會對外送件/);
 const official=ed.getByRole('link',{name:'職安署官方通報方式'});assert.match(await official.getAttribute('href'),/^https:\/\/www.osha.gov.tw\//);
 assert.equal(await ed.locator('[name=v1]').inputValue(),'');
 await ed.locator('[name=v0]').fill('虛構測試初報');
 await ed.getByRole('button',{name:'儲存草稿',exact:true}).click();await ed.waitFor({state:'hidden'});
 const draft=await p.evaluate(()=>[...qaPlanRows.values()].find(r=>r.templateId==='builtin-incident'));
 assert.equal(draft.status,'draft');assert.equal(draft.ink,'');assert.equal(draft.values[6],'');
 await lib.getByRole('button',{name:'繼續編輯',exact:true}).click();ed=p.locator('dialog.field-form-modal[open]');await ed.waitFor();assert.match(await ed.innerText(),/不等待本系統存檔/);
 assert.equal(await ed.locator('[name=v0]').inputValue(),'虛構測試初報');
 await ed.getByRole('button',{name:'關閉',exact:true}).click();await ed.waitFor({state:'hidden'});
 await find('停工後改善複查與復工作業紀錄').getByRole('button',{name:'填寫',exact:true}).click();ed=p.locator('dialog.field-form-modal[open]');await ed.waitFor();
 assert.match(await ed.innerText(),/核備此表不等於復工許可/);
 assert.equal(await ed.locator('[name=v4]').inputValue(),'');await ed.getByRole('button',{name:'關閉',exact:true}).click();
 await lib.locator('.field-library-drafts').getByRole('button',{name:'檢視',exact:true}).click();ed=p.locator('dialog.field-form-modal[open]');await ed.waitFor();
 assert.match(await ed.innerText(),/不會對外送件/);await ed.getByRole('button',{name:'關閉',exact:true}).click();await ed.waitFor({state:'hidden'});
 const downloaded=p.waitForEvent('download');await lib.locator('.field-library-drafts').getByRole('button',{name:'A4 PDF',exact:true}).click();const pdf=await downloaded;
 assert.equal(require('fs').readFileSync(await pdf.path()).subarray(0,5).toString(),'%PDF-');
});

test('site entry verifies actual evidence and ledger version; periodic inspection tracks only independently signed matching reviewed record',async t=>{
 const p=await permitFixture(t),today=await p.evaluate(()=>getLocalDateString());
 const person='QL-'+'1'.repeat(32),machine='QL-'+'2'.repeat(32);
 await p.evaluate(({person,machine})=>{
   const base={kind:QUALIFICATION_KIND,type:QUALIFICATION_TYPE,status:'qualification',company:'甲工程',version:1,revisedAt:1,disabled:false,author:'pm',submittedBy:'lead@example.test',attachments:[],cert1No:'訓練證明',cert1Expiry:'2030-12-31',cert1Ref:'原件',cert2No:'',cert2Expiry:'',cert2Ref:'',cert3No:'',cert3Expiry:'',cert3Ref:'',detail:'測試',phone:''};
   const rows=[{...base,id:person,name:'人員甲',category:'person'},{...base,id:machine,name:'機具 M001',category:'machine'}];
   for(const r of rows)qaPlanRows.set(r.id,r);enterpriseState.qualifications=rows;openProfessionalShortcut('qualifications');
 },{person,machine});
 const mod=p.locator('[data-workbench-module=qualifications]');
 await mod.locator('details').filter({hasText:'人員甲'}).locator('summary').click();
 await mod.locator('details').filter({hasText:'人員甲'}).getByRole('button',{name:'進場實際核對'}).click();
 const m=p.locator('dialog.field-form-modal');await m.waitFor();
 assert.equal(await m.locator('[name=v0]').inputValue(),'人員甲');assert.ok((await m.locator('[name=v3]').inputValue()).startsWith(person+'@v1\n'));assert.match(await m.locator('[name=v3]').inputValue(),/台帳參考快照.*訓練證明/s);
 for(const i of [4,5,6,7,8,9])assert.equal(await m.locator('[name=v'+i+']').inputValue(),'','no auto approval/evidence');
 await m.locator('[name=date]').fill(today);await m.locator('[name=v2]').fill('B區配管');
 await m.locator('[name=v4]').fill('訓練證明類別、發證單位、編號及適用範圍');
 await m.locator('[name=v5]').fill('2000-01-01');
 await m.locator('.field-result-wrap').nth(0).getByRole('button',{name:'符合',exact:true}).click();
 await m.locator('.field-result-wrap').nth(1).getByRole('button',{name:'符合',exact:true}).click();
 await m.locator('[name=v8]').fill('實際查驗人乙');await m.locator('[name=v9]').fill('核對原件及處置');
 await m.locator('[name=confirmed]').check();
 const submit=()=>m.getByRole('button',{name:'簽認並送審',exact:true}).click();
 await submit();assert.match(await m.locator('[role=alert]').innerText(),/已到期/);
 await m.locator('.field-result-wrap').nth(0).getByRole('button',{name:'不符合／待改善',exact:true}).click();
 await m.locator('[name=notes]').fill('原件已到期，待補件，不可視為進場許可。');
 const ink=async()=>{const c=m.locator('#field-library-pad');await c.scrollIntoViewIfNeeded();const r=await c.boundingBox();await p.mouse.move(r.x+r.width*.2,r.y+r.height*.2);await p.mouse.down();await p.mouse.move(r.x+r.width*.7,r.y+r.height*.7,{steps:8});await p.mouse.up();};
 await ink();
 await p.evaluate(id=>qaPlanRows.set(id,{...qaPlanRows.get(id),version:2}),person);
 await submit();await p.waitForFunction(()=>document.querySelector('dialog.field-form-modal [role=alert]')?.textContent.includes('台帳版本'));
 assert.equal(await p.evaluate(()=>[...qaPlanRows.values()].filter(isFieldRecord).length),0);
 await m.locator('[data-site-clear-ledger]').click();await submit();await m.waitFor({state:'hidden'});
 const entry=await p.evaluate(()=>[...qaPlanRows.values()].find(r=>r.templateId===SITE_PERSON_ENTRY));
 assert.equal(entry.status,'pending');assert.equal(entry.values[6],'不符合／待改善');assert.equal(entry.values[3],'');
 // Machine ledger prefill is also identity only, not actual check/expiry.
 await p.evaluate(()=>openProfessionalShortcut('qualifications'));
 await mod.locator('details').filter({hasText:'機具 M001'}).locator('summary').click();
 await mod.locator('details').filter({hasText:'機具 M001'}).getByRole('button',{name:'進場實際核對'}).click();await m.waitFor();
 assert.equal(await m.locator('[name=v0]').inputValue(),'機具 M001');assert.ok((await m.locator('[name=v3]').inputValue()).startsWith(machine+'@v1\n'));
 for(const i of [4,5,6,7,8,9,10,11])assert.equal(await m.locator('[name=v'+i+']').inputValue(),'');
 await m.getByRole('button',{name:'關閉',exact:true}).click();await m.waitFor({state:'hidden'});
 const library=p.locator('[data-workbench-module=formLibrary]'),panel=library.locator('.site-compliance-summary');
 await panel.locator('summary').click();
 await panel.getByRole('button',{name:'建立檢查排程'}).click();await m.waitFor();
 await m.locator('[name=date]').fill(today);
 for(const [i,v] of Object.entries({0:'配電盤 QA-1',1:'定期檢點',2:'依確認的業主週期',3:'預定檢查人甲',4:today,5:'原始測值及照片'}))await m.locator('[name=v'+i+']').fill(v);
 await m.locator('[name=confirmed]').check();await ink();await submit();await m.waitFor({state:'hidden'});
 const schedule=await p.evaluate(()=>[...qaPlanRows.values()].find(r=>r.templateId===SITE_INSPECTION_SCHEDULE));
 assert.equal(schedule.status,'pending');
 if(!(await panel.getAttribute('open')!==null))await panel.locator('summary').click();
 assert.match(await panel.innerText(),/排程尚未核備/);
 const approve=async(title)=>{await library.locator('.permit-row').filter({hasText:title}).getByRole('button',{name:'審核',exact:true}).click();await m.waitFor();await m.locator('[name=result]').selectOption('approved');await m.locator('[name=review]').fill('已核對內容與佐證，非開工許可');await ink();await m.getByRole('button',{name:'確認審核結果'}).click();await m.waitFor({state:'hidden'});};
 await approve('定期檢查排程紀錄');
 if(!(await panel.getAttribute('open')!==null))await panel.locator('summary').click();
 assert.match(await panel.innerText(),/尚無已核備的對應檢查紀錄/);
 await panel.getByRole('button',{name:'新增實際檢查'}).click();await m.waitFor();
 assert.equal(await m.locator('[name=v0]').inputValue(),schedule.id);assert.equal(await m.locator('[name=v1]').inputValue(),'配電盤 QA-1');
 assert.equal(await m.locator('[name=v6]').inputValue(),'');assert.equal(await m.locator('[name=date]').inputValue(),'');
 await m.locator('[name=date]').fill(today);await m.locator('[name=v4]').fill('實際檢查人乙');await m.locator('[name=v5]').fill('實際查驗、測值及原始證明識別');
 await m.locator('.field-result-wrap').getByRole('button',{name:'不符合／待改善',exact:true}).click();
 await m.locator('[name=v7]').fill('實際異常待改善；複查另留紀錄');await m.locator('[name=notes]').fill('有缺失待改善');
 await m.locator('[name=confirmed]').check();await ink();await submit();await m.waitFor({state:'hidden'});
 if(!(await panel.getAttribute('open')!==null))await panel.locator('summary').click();
 assert.match(await panel.innerText(),/已有檢查送審，尚未核備/);
 await approve('定期檢查實際紀錄');
 if(!(await panel.getAttribute('open')!==null))await panel.locator('summary').click();
 assert.match(await panel.innerText(),/已有核備紀錄・待改善/);assert.match(await panel.innerText(),/實際檢查人乙/);
 assert.equal(await p.evaluate(()=>{const rows=[...qaPlanRows.values()];return siteInspectionTracking(rows.find(r=>r.templateId===SITE_INSPECTION_SCHEDULE),rows,false).label.includes('資料尚未完整');}),true);
 // Without any schedule, direct actual inspection uses manually entered
 // identity, basis, actual checker and next due; it never satisfies a schedule.
 await panel.getByRole('button',{name:'直接記錄實際檢查'}).click();await m.waitFor();
 assert.equal(await m.locator('[name=v0]').inputValue(),'');
 assert.equal(await m.locator('[name=v1]').isEditable(),true);await m.locator('[name=v1]').fill('配電盤 QA-1');
 await m.locator('[name=v2]').fill('定期檢點');await m.locator('[name=date]').fill(today);
 await m.locator('[name=v4]').fill('獨立檢查人甲');await m.locator('[name=v5]').fill('實際依據、測值、原件識別');
 await m.locator('.field-result-wrap').getByRole('button',{name:'符合',exact:true}).click();
 await m.locator('[name=v7]').fill('確認本次實際情況，另依確認週期安排');
 await m.locator('[name=v8]').fill(today);await m.locator('[name=confirmed]').check();await ink();await submit();await m.waitFor({state:'hidden'});
 const independent=await p.evaluate(()=>[...qaPlanRows.values()].find(r=>r.templateId===SITE_INSPECTION_RESULT&&!r.values[0]));
 assert.equal(independent.status,'pending');assert.equal(independent.values[8],today);
 assert.equal(await p.evaluate(id=>{const rows=[...qaPlanRows.values()];return siteResultForSchedule(rows.find(r=>r.id===id),rows.find(r=>r.templateId===SITE_INSPECTION_SCHEDULE));},independent.id),false);
});




test('maintenance article57 conditional running-state plan preserves draft, requires actual permit checks and prevents scope changes',async t=>{
  const p=await permitFixture(t);await p.evaluate(()=>setEnterpriseSubTab('permits'));
  const modal=p.locator('.work-plan-dialog,.permit-dialog').first();
  await p.locator('.plan-types button[onclick*="panel-loto"]').click();
  await modal.locator('[name=s57-scope]').selectOption('not-applicable');
  assert.deepEqual(await modal.locator('[data-permit-check-label]').allTextContents(),['已核對隔離點、個人鎖與掛牌','已確認無電及殘餘能量處置']);
  assert.equal(await modal.locator('[data-permit-check]:checked').count(),0);
  assert.equal(await modal.locator('[data-safety-confirm]').isChecked(),false);
  assert.match(await modal.innerText(),/本表不是帶電電氣作業許可/);
  await modal.getByText('關閉',{exact:true}).click();
  await p.evaluate(()=>setEnterpriseSubTab('plans'));
  await p.locator('.plan-types button[onclick*="panel-loto"]').click();
  await modal.locator('[name=s57-scope]').selectOption('applicable');
  await modal.locator('[name=s57-electrical]').selectOption('mechanical');
  await modal.locator('[name=s57-electricalReason]').fill('純機械檢查，無帶電電氣檢修；依另行核定安全程序。');
  await modal.locator('[name=s57-mode]').selectOption('running');
  await modal.locator('[name=s57-continuous]').selectOption('yes');
  assert.equal(await modal.locator('[name=s57-stop]').isEnabled(),false);
  assert.equal(await modal.locator('[name=s57-written]').isVisible(),true);
  await modal.locator('[name=s57-work]').fill('空調箱維修及檢查');
  await modal.locator('[name=s57-energy]').fill('依核定程序辨識液壓、氣壓與彈簧蓄能');
  await modal.locator('[name=s57-falling]').fill('固定配件並隔離下方區域');
  await modal.locator('[name=s57-runningReason]').fill('特殊連續送料狀態，核對必要性及安全措施');
  await modal.locator('[name=s57-written]').fill('依實際書面安全確認與安全機能裝置紀錄');
  await modal.getByRole('button',{name:'儲存草稿',exact:true}).click();await modal.waitFor({state:'hidden'});
  const draft=await p.evaluate(()=>enterpriseState.plans.find(r=>r.type==='panel-loto'));
  assert.equal(draft.status,'draft');assert.equal(draft.details.find(x=>x.compliance==='s57-mode').answer,'running');
  assert.equal(draft.details.find(x=>x.compliance==='s57-supervisor').value,'');
  await p.locator('.permit-row').filter({hasText:draft.id}).getByRole('button',{name:'繼續編輯'}).click();
  assert.equal(await modal.locator('[name=s57-continuous]').inputValue(),'yes');
  assert.equal(await modal.locator('[name=s57-supervisor]').inputValue(),'');
  await modal.locator('[name=s57-supervisor]').fill('王主管：在場監督及停工責任');
  await modal.locator('[name=s57-procedure]').fill('依實際危害防止計畫、許可程序及勞工周知安排');
  await modal.locator('[name=s57-inspection]').fill('計畫檢點方法、責任及不合格停工條件');
  await modal.locator('[name=riskMethod]').selectOption('manual');
  for(const field of await modal.locator('input[type=text],textarea,[data-person-part=name]').all()){
    if(!await field.isVisible()||!await field.isEditable()||await field.inputValue())continue;
    await field.fill('實際設備計畫資料');
  }
  await modal.locator('[name=diagram]').setInputFiles(path.join(__dirname,'../icons/icon-192.png'));
  await ink(p,'permit-planner');
  await modal.locator('[name=s57-electrical]').selectOption('electrical');
  await modal.locator('[type=submit]').click();
  assert.match(await modal.locator('[role=alert]').innerText(),/不可授權帶電電氣作業/);
  await modal.locator('[name=s57-electrical]').selectOption('mechanical');
  await modal.locator('[type=submit]').click();await modal.waitFor({state:'hidden'});
  const plan=await p.evaluate(id=>qaPlanRows.get(id),draft.id);
  assert.equal(plan.status,'pending');assert.match(plan.details.find(x=>x.compliance==='s57-supervisor').value,/王主管/);
  const row=p.locator('.permit-row').filter({hasText:plan.id});
  await row.getByText('檢視與審核',{exact:true}).click();assert.match(await modal.innerText(),/在場監督主管/);
  await modal.locator('select[name=decision]').selectOption('approved');await modal.locator('[name=comment]').fill('核對計畫內容與特殊工況');
  await ink(p,'permit-review');await modal.locator('[type=submit]').click();await modal.waitFor({state:'hidden'});
  await row.getByText('產生作業許可',{exact:true}).click();
  assert.equal(await modal.locator('[name=s57-mode]').inputValue(),'running');
  assert.equal(await modal.locator('[name=s57-electrical]').inputValue(),'mechanical');
  assert.match(await modal.locator('[data-permit-check-label]').first().innerText(),/不授權帶電電氣作業/);
  assert.match(await modal.locator('[name=s57-supervisor]').inputValue(),/王主管/);
  assert.equal(await modal.locator('[name=s57-procedure]').inputValue(),'');
  assert.equal(await modal.locator('[name=s57-inspection]').inputValue(),'');
  assert.equal(await modal.locator('[data-safety-confirm]').isChecked(),false);
  await modal.locator('[name=start]').fill('08:00');await modal.locator('[name=end]').fill('17:00');
  await modal.locator('[name=s57-procedure]').fill('本次依核定計畫實施，08:00 施作人員周知');
  await modal.locator('[name=s57-inspection]').fill('08:10 王主管在場確認必要防護與安全檢點紀錄');
  await modal.locator('[data-safety-confirm]').check();
  await modal.getByRole('button',{name:'儲存草稿',exact:true}).click();await modal.waitFor({state:'hidden'});
  const permitDraft=await p.evaluate(()=>enterpriseState.permits.find(r=>r.type==='panel-loto'));
  assert.equal(permitDraft.status,'draft');
  assert.match(permitDraft.details.find(x=>x.compliance==='s57-confirm').value,/草稿曾勾選/);
  // Previously created draft titles are immutable on formal submit under existing Firestore rules.
  await p.evaluate(id=>{const old=qaPlanRows.get(id);old.title='停送電作業許可單（LOTO）';enterpriseState.permits.find(r=>r.id===id).title=old.title;},permitDraft.id);
  await p.evaluate(()=>setEnterpriseSubTab('permits'));
  await p.locator('.permit-row').filter({hasText:permitDraft.id}).getByRole('button',{name:'續填草稿'}).click();
  await modal.waitFor();
  assert.match(await modal.locator('[name=s57-inspection]').inputValue(),/08:10/);
  assert.equal(await modal.locator('[data-safety-confirm]').isChecked(),false);
  await modal.locator('[name=s57-mode]').selectOption('stopped');
  await modal.locator('[name=s57-stop]').fill('實際停機停料及上鎖標示確認');
  for(const box of await modal.locator('[data-permit-check],[data-safety-confirm]').all())if(await box.isEnabled())await box.check();
  await ink(p,'permit-applicant');await modal.locator('[type=submit]').click();
  assert.match(await modal.locator('[role=alert]').innerText(),/與核准計畫不同/);
  await modal.locator('[name=s57-mode]').selectOption('running');
  assert.equal(await modal.locator('[data-safety-confirm]').isChecked(),false);
  await modal.locator('[data-safety-confirm]').check();
  await modal.locator('[name=s57-inspection]').fill('08:12 王主管重新核對本次運轉防護及監督');
  assert.equal(await modal.locator('[data-safety-confirm]').isChecked(),false);
  await modal.locator('[data-safety-confirm]').check();
  for(const box of await modal.locator('[data-permit-check]').all())await box.check();
  await modal.locator('[type=submit]').click();await modal.waitFor({state:'hidden'});
  const permit=await p.evaluate(()=>enterpriseState.permits.find(r=>r.type==='panel-loto'));
  assert.equal(permit.status,'pending');assert.equal(permit.planId,plan.id);assert.equal(permit.title,'停送電作業許可單（LOTO）');
  assert.match(permit.details.find(x=>x.compliance==='s57-inspection').value,/08:12/);
  assert.equal(permit.checks.length,2);assert.match(permit.details.find(x=>x.compliance==='s57-confirm').value,/危害防止計畫/);
  assert.equal(permit.reviewInk,undefined);
});


test('draft x requires two confirmations, removes only owner draft and own PDF chunks, preserves signed and voids partial notice',async t=>{
 const p=await permitFixture(t);
 const ids=await p.evaluate(()=>{
   const id='FF-'+'a'.repeat(32),foreign='FF-'+'b'.repeat(32),official='FF-'+'c'.repeat(32),chunk='PDF-'+'a'.repeat(32)+'-00',otherChunk='PDF-'+'b'.repeat(32)+'-00',notice='CN-'+'a'.repeat(32),permit='HW-'+'a'.repeat(16),plan='PL-draft-qa',coord='CM-'+'a'.repeat(32);
   const t=FIELD_FORM_TEMPLATES.find(r=>r.id==='builtin-scaffold');
   const owner={author:'pm',submittedBy:'lead@example.test'},base={id,kind:FIELD_RECORD_KIND,type:'field-form-record',status:'draft',title:t.title,category:t.category,templateId:t.id,templateVersion:t.version,...fieldSchema(t),values:t.fields.map(()=>''),date:'',notes:'',attachments:[],...owner,formAt:1,confirmed:false,ink:'',reviewInk:''};
   const other={...base,id:foreign,author:'other',submittedBy:'other@example.test'};
   const signed={...base,id:official,status:'approved',confirmed:true,ink:'ink'};
   const mineChunk={kind:WORK_PLAN_PDF_CHUNK_KIND,planId:id,submittedBy:owner.submittedBy,data:'JVBERg==',status:'pending'},sharedChunk={...mineChunk,planId:official};
   const waiting={id:notice,...owner,type:'contractor-notice',kind:CONTRACTOR_NOTICE_KIND,status:'waiting-recipient',issuerInk:'data:image/png;base64,'+'A'.repeat(60),recipientInk:'',confirmed:false,updatedAt:1,contractor:'虛構承商',recipientName:'測試代表',task:'合成作業',noticeDate:'2027-01-01',noticeTime:'08:00'};
   const permitDraft={id:permit,...owner,type:'hotwork',kind:PERMIT_DRAFT_KIND,status:'draft',version:1,updatedAt:1,task:'QA 許可'};
   const planDraft={id:plan,...owner,type:'hotwork',status:'draft',draftVersion:1,updatedAt:1,task:'QA 計畫',plannerInk:'',reviewInk:''};
   const coordDraft={id:coord,...owner,kind:COORDINATION_KIND,type:COORDINATION_TYPE,status:'draft',confirmed:false,organizerInk:'',updatedAt:1,location:'QA 協調'};
   for(const row of [base,other,signed,waiting,permitDraft,planDraft,coordDraft])qaPlanRows.set(row.id,row);qaPlanRows.set(chunk,mineChunk);qaPlanRows.set(otherChunk,sharedChunk);
   Object.assign(enterpriseState,{formLibrary:[base,other,signed],plans:[waiting,planDraft,coordDraft],permits:[permitDraft]});openProfessionalShortcut('formLibrary');
   return {id,foreign,official,chunk,otherChunk,notice,permit,plan,coord};
 });
 let lib=p.locator('[data-workbench-module=formLibrary]');
 assert.equal(await lib.locator('.draft-delete-btn').count(),1);
 const messages=[];let mode='cancel1';const handler=async d=>{messages.push(d.message());if(mode==='cancel1'||(mode==='cancel2'&&/第 2／2/.test(d.message())))await d.dismiss();else await d.accept();};
 p.on('dialog',handler);
 await lib.locator('.draft-delete-btn').click();await p.waitForTimeout(100);
 assert.equal(messages.length,1);assert.ok(await p.evaluate(id=>qaPlanRows.has(id),ids.id));
 mode='cancel2';messages.length=0;await lib.locator('.draft-delete-btn').click();await p.waitForTimeout(100);
 assert.equal(messages.length,2);assert.ok(await p.evaluate(id=>qaPlanRows.has(id),ids.id));
 mode='ok';messages.length=0;await lib.locator('.draft-delete-btn').click();
 await p.waitForFunction(id=>!qaPlanRows.has(id),ids.id);assert.equal(messages.length,2);
 assert.equal(await p.evaluate(id=>qaPlanRows.has(id),ids.chunk),false);
 for(const id of [ids.foreign,ids.official,ids.otherChunk])assert.ok(await p.evaluate(id=>qaPlanRows.has(id),id));
 for(const [module,id] of [['plans',ids.plan],['permits',ids.permit],['coordination',ids.coord]]){
   await p.evaluate(module=>openProfessionalShortcut(module),module);
   await p.locator('[data-workbench-module='+module+'] .draft-delete-btn').click();
   await p.waitForFunction(id=>!qaPlanRows.has(id),id);
 }
 await p.evaluate(()=>openProfessionalShortcut('notices'));
 const notices=p.locator('[data-workbench-module=notices]');
 // If the browser has a known QR ticket, cannot discard before normal close flow.
 await p.evaluate(id=>sessionStorage.setItem('safesite-cn-qr-v1:pm:site:'+id,'test'),ids.notice);
 messages.length=0;await notices.getByRole('button',{name:'作廢待簽單'}).click();await p.waitForTimeout(100);
 assert.equal(messages.length,0);assert.equal(await p.evaluate(id=>qaPlanRows.get(id).status,ids.notice),'waiting-recipient');
 await p.evaluate(id=>sessionStorage.removeItem('safesite-cn-qr-v1:pm:site:'+id),ids.notice);
 await notices.getByRole('button',{name:'作廢待簽單'}).click();
 await p.waitForFunction(id=>qaPlanRows.get(id).status==='voided',ids.notice);
 assert.match(await p.evaluate(id=>qaPlanRows.get(id).issuerInk,ids.notice),/^data:image\/png/);
 assert.equal(await notices.locator('.draft-delete-btn').count(),1);
 assert.match(await notices.innerText(),/已作廢待簽單/);
 // Simulate a concurrent update after both confirmations but before transaction.
 const racing=await p.evaluate(()=>{
   const id='FF-'+'d'.repeat(32),base=qaPlanRows.get('FF-'+'b'.repeat(32));
   const row={...base,id,author:'pm',submittedBy:'lead@example.test',formAt:10};
   qaPlanRows.set(id,row);enterpriseState.formLibrary=[row,...enterpriseState.formLibrary];openProfessionalShortcut('formLibrary');
   const db=firebase.firestore(),tx=db.runTransaction;db.runTransaction=async fn=>{qaPlanRows.set(id,{...qaPlanRows.get(id),formAt:11,notes:'另一裝置修改'});return tx(fn);};return id;
 });
 mode='ok';messages.length=0;await p.locator('[data-workbench-module=formLibrary] .draft-delete-btn').click();
 await p.waitForFunction(id=>qaPlanRows.get(id)?.formAt===11,racing);
 assert.equal(await p.evaluate(id=>qaPlanRows.get(id).notes,racing),'另一裝置修改');
 assert.equal(messages.length,2);p.off('dialog',handler);
});

test('local daily/inspection draft X is scoped to account/project and requires both confirmations',async t=>{
  const p=await permitFixture(t);
  await p.evaluate(()=>{
    const prefix='tbm_dl_draft_pm::site::';
    localStorage.setItem(prefix+'2027-01-01',JSON.stringify({savedAt:1,workItems:'甲'}));
    localStorage.setItem(prefix+'2027-01-02',JSON.stringify({savedAt:2,workItems:'乙'}));
    localStorage.setItem('tbm_insp_draft_pm::site::inspection',JSON.stringify({savedAt:3,description:'稽查'}));
    localStorage.setItem('tbm_dl_draft_pm::other::2027-01-01',JSON.stringify({savedAt:4,workItems:'其他案'}));
    localStorage.setItem('tbm_dl_draft_other::site::2027-01-01',JSON.stringify({savedAt:5,workItems:'其他帳號'}));
    openProfessionalWorkbenchHome();
  });
  const draft=p.locator('#workbenchDrafts');await draft.locator('summary').click();
  let n=0;const handler=async d=>{n++;if(n===2)await d.dismiss();else await d.accept();};
  p.on('dialog',handler);
  await draft.getByRole('button',{name:'刪除本機施工日誌草稿 2027-01-01',exact:true}).click();
  assert.equal(n,2);assert.ok(await p.evaluate(()=>localStorage.getItem('tbm_dl_draft_pm::site::2027-01-01')));
  p.off('dialog',handler);const accept=d=>d.accept();p.on('dialog',accept);
  await draft.getByRole('button',{name:'刪除本機施工日誌草稿 2027-01-01',exact:true}).click();
  assert.equal(await p.evaluate(()=>localStorage.getItem('tbm_dl_draft_pm::site::2027-01-01')),null);
  for(const key of ['tbm_dl_draft_pm::site::2027-01-02','tbm_insp_draft_pm::site::inspection','tbm_dl_draft_pm::other::2027-01-01','tbm_dl_draft_other::site::2027-01-01'])assert.ok(await p.evaluate(key=>localStorage.getItem(key),key));
  if(!await draft.evaluate(el=>el.open))await draft.locator('summary').click();
  await draft.getByRole('button',{name:'刪除本機稽查草稿',exact:true}).click();
  assert.equal(await p.evaluate(()=>localStorage.getItem('tbm_insp_draft_pm::site::inspection')),null);p.off('dialog',accept);
});

test('local unsigned TBM draft x uses two confirmations, leaves signed copies unaltered',async t=>{
 const p=await permitFixture(t);
 const ids=await p.evaluate(()=>{
   const m=createDefaultMeeting(false),other=createDefaultMeeting(false);
   m.projectName='Synthetic unsigned';m.signatures=[];other.projectName='Synthetic signed';
   other.signatures=[{name:'Synthetic signature'}];savedMeetings=[m,other];renderSavedRecordsList();switchTab(4);return {draft:m.docNo,other:other.docNo};
 });
 const buttons=p.locator('#savedRecordsList .draft-delete-btn');
 assert.equal(await buttons.count(),1);
 p.once('dialog',d=>d.dismiss());await buttons.first().click();
 assert.ok(await p.evaluate(id=>savedMeetings.some(m=>m.docNo===id),ids.draft));
 p.once('dialog',d=>d.accept());await buttons.first().click();
 assert.match(await p.locator('#confirmDialogTitle').innerText(),/第 2／2 階段/);
 await p.locator('[onclick="resolveConfirmDialog(false)"]').click();
 assert.ok(await p.evaluate(id=>savedMeetings.some(m=>m.docNo===id),ids.draft));
 p.once('dialog',d=>d.accept());await buttons.first().click();
 await p.locator('[onclick="resolveConfirmDialog(true)"]').click();
 await p.waitForFunction(id=>!savedMeetings.some(m=>m.docNo===id),ids.draft);
 assert.ok(await p.evaluate(id=>savedMeetings.some(m=>m.docNo===id),ids.other));
});


test('voided test notice permanent purge requires manager, non-delivery attestation and matching code; only minimal marker survives',async t=>{
  const p=await permitFixture(t);
  const ids=await p.evaluate(()=>{
    firebase.firestore.FieldValue={serverTimestamp:()=>({serverTime:'QA'})};
    const id='CN-'+'a'.repeat(32),signedId='CN-'+'b'.repeat(32),waitingId='CN-'+'c'.repeat(32);
    const base={id,kind:CONTRACTOR_NOTICE_KIND,type:CONTRACTOR_NOTICE_TYPE,status:'voided',author:'other',submittedBy:'other@example.test',issuerInk:'data:image/png;base64,'+'A'.repeat(60),recipientInk:'',confirmed:false,updatedAt:1,task:'合成測試作業',contractor:'測試承商',recipientName:'虛構代表'};
    const signed={...base,id:signedId,status:'signed',confirmed:true,recipientInk:base.issuerInk};
    const waiting={...base,id:waitingId,status:'waiting-recipient'};
    for(const row of [base,signed,waiting])qaPlanRows.set(row.id,row);
    enterpriseState.plans=[base,signed,waiting];openProfessionalShortcut('notices');
    return {id,signedId,waitingId};
  });
  const panel=p.locator('[data-workbench-module=notices]');
  const btn=panel.getByRole('button',{name:'永久刪除作廢測試單'});
  await panel.locator('summary').click();
  assert.equal(await btn.count(),1);
  let stage='cancel',dialogs=[];
  const handler=async d=>{
    dialogs.push(d.message());
    if(stage==='cancel'||(stage==='cancel2'&&d.type()==='prompt'))await d.dismiss();
    else if(d.type()==='prompt')await d.accept(stage==='wrong'?'INVALID':'AAAAAAAA');
    else await d.accept();
  };
  p.on('dialog',handler);
  await btn.click();await p.waitForTimeout(150);
  assert.equal(dialogs.length,1);assert.match(dialogs[0],/從未實際告知/);
  assert.equal(await p.evaluate(id=>qaPlanRows.get(id).status,ids.id),'voided');
  stage='cancel2';dialogs=[];await btn.click();await p.waitForTimeout(150);
  assert.equal(dialogs.length,2);assert.equal(await p.evaluate(id=>qaPlanRows.get(id).status,ids.id),'voided');
  stage='wrong';dialogs=[];await btn.click();await p.waitForTimeout(150);
  assert.equal(dialogs.length,2);assert.equal(await p.evaluate(id=>qaPlanRows.get(id).status,ids.id),'voided');
  stage='ok';dialogs=[];
  await p.evaluate(id=>sessionStorage.setItem('safesite-cn-qr-v1:other:site:'+id,'QA'),ids.id);
  await btn.click();await p.waitForTimeout(150);assert.equal(dialogs.length,0);
  await p.evaluate(id=>sessionStorage.removeItem('safesite-cn-qr-v1:other:site:'+id),ids.id);
  // Account role can change after the list was rendered: the handler rejects.
  await p.evaluate(()=>{enterpriseState.user={uid:'other',email:'other@example.test'};openProfessionalShortcut('notices');});
  const nonManager=panel.getByRole('button',{name:'永久刪除作廢測試單'});
  assert.equal(await nonManager.count(),0);
  await p.evaluate(id=>deleteProjectDraft('voided-notice',id),ids.id);
  assert.equal(dialogs.length,0);
  await p.evaluate(()=>{enterpriseState.user={uid:'pm',email:'lead@example.test'};openProfessionalShortcut('notices');});
  await panel.locator('summary').click();
  await btn.click();await p.waitForFunction(id=>qaPlanRows.get(id)?.status==='purged',ids.id);
  assert.equal(dialogs.length,2);
  const marker=await p.evaluate(id=>qaPlanRows.get(id),ids.id);
  assert.deepEqual(Object.keys(marker).sort(),['id','kind','type','status','purgedBy','purgedByEmail','purgedAt','purgeReason','attestation'].sort());
  assert.equal(marker.purgedBy,'pm');assert.equal(marker.status,'purged');
  await p.waitForFunction(id=>!enterpriseState.plans.some(row=>row.id===id),ids.id);
  assert.equal(await btn.count(),0);
  assert.equal(await p.evaluate(id=>qaPlanRows.get(id).status,ids.signedId),'signed');
  assert.equal(await p.evaluate(id=>qaPlanRows.get(id).status,ids.waitingId),'waiting-recipient');
  await p.evaluate(id=>{enterpriseState.plans.push(qaPlanRows.get(id));openProfessionalShortcut('notices');},ids.id);
  assert.equal(await btn.count(),0);assert.doesNotMatch(await panel.innerText(),/已作廢待簽單/);
  p.off('dialog',handler);
});


test('desktop professional workbench A4 follows each editable document, switches cleanly, and never writes',async t=>{
  const p=await permitFixture(t,{desktop:true});
  await p.evaluate(()=>{if(!window.isPcSplitMode)togglePcSplitMode();openProfessionalShortcut('notices');});
  const split=p.locator('#pcSplitPreviewMount');
  await split.getByText('選擇一份文件開始預覽').waitFor();
  assert.equal(await split.locator('.a4-paper').count(),0);
  assert.equal(await p.locator('#btnPcSplitUploadDrivePdf').isVisible(),false);
  await p.getByRole('button',{name:'建立承攬商告知單',exact:true}).click();
  const modal=p.locator('dialog.permit-dialog[open]');
  await p.waitForSelector('dialog.work-live-split-dialog .work-live-paper');
  const paper=modal.locator('.work-live-paper');
  await modal.locator('[name=task]').fill('QA 新工項即時預覽');
  await paper.getByText('QA 新工項即時預覽',{exact:true}).waitFor();
  await modal.locator('[name=task]').fill('QA 修正承攬告知');
  await paper.getByText('QA 修正承攬告知',{exact:true}).waitFor();
  assert.equal(await paper.getByText('QA 新工項即時預覽',{exact:true}).count(),0);
  assert.match(await modal.locator('.work-live-editor-preview').innerText(),/未完成|編輯預覽/);
  if(process.env.QA_PREVIEW_SCREENSHOT)await p.screenshot({path:process.env.QA_PREVIEW_SCREENSHOT});
  await modal.locator('[name=task]').fill('QA <img src=x onerror=alert(1)>');
  await paper.getByText('QA <img src=x onerror=alert(1)>',{exact:true}).waitFor();assert.equal(await paper.locator('img[src=x]').count(),0);
  assert.equal(await p.evaluate(()=>qaPlanRows.size),0);
  await modal.getByRole('button',{name:'關閉',exact:true}).click();
  await modal.waitFor({state:'hidden'});
  await p.evaluate(()=>openProfessionalShortcut('permits'));
  await p.locator('.permit-types button[onclick*="hotwork"]').click();
  await modal.locator('[name=task]').fill('QA 動火許可即時預覽');
  await paper.getByText('QA 動火許可即時預覽',{exact:true}).waitFor();
  assert.match(await modal.locator('.work-live-editor-preview').innerText(),/未送審草稿/);
  await modal.getByRole('button',{name:'收合 A4',exact:true}).click();
  assert.equal(await modal.locator('.work-live-editor-preview').isVisible(),false);
  await modal.getByRole('button',{name:'A4 預覽',exact:true}).click();
  await paper.getByText('QA 動火許可即時預覽',{exact:true}).waitFor();
  await modal.getByRole('button',{name:'關閉',exact:true}).click();
  await p.evaluate(()=>openProfessionalShortcut('plans'));
  const button=p.locator('.permit-types button[onclick*="hotwork"]').first();
  if(await button.count())await button.click();else await p.evaluate(()=>workPermits.plans.edit('hotwork'));
  await modal.locator('[name=task]').fill('QA 計畫書即時預覽');
  await paper.getByText('QA 計畫書即時預覽',{exact:true}).first().waitFor();
  assert.match(await modal.locator('.work-live-editor-preview').innerText(),/未送審/);
  assert.equal(await paper.getByText('編製',{exact:true}).count(),0);
  const paperText=(await paper.allTextContents()).join(' ');
  assert.match(paperText,/專案審核/);
  assert.match(paperText,/業主／監造紙本簽核/);
  assert.doesNotMatch(paperText,/lead@example\.test/);
  await modal.locator('[name=diagram]').setInputFiles(path.join(__dirname,'../icons/icon-192.png'));
  await paper.locator('img[alt="現場配置圖"]').waitFor();
  await modal.getByRole('button',{name:'關閉',exact:true}).click();
  await p.evaluate(()=>openProfessionalShortcut('dailylog'));
  await p.locator('#entDailyWorkItems').fill('QA 工程日誌即時預覽');
  await split.getByText('QA 工程日誌即時預覽',{exact:true}).waitFor();
  assert.match(await split.innerText(),/每日施工日誌/);
  const assertHeaderTop=async host=>{
    const rect=await host.locator('.work-live-paper').first().evaluate(page=>{
      const note=page.querySelector('.work-live-paper-note'),table=page.querySelector('table'),footer=page.lastElementChild;
      const n=note.getBoundingClientRect(),h=table.getBoundingClientRect(),p=page.getBoundingClientRect(),f=footer.getBoundingClientRect();
      return {gap:h.top-n.bottom,header:h.top-p.top,footer:p.bottom-f.bottom,scale:p.width/794,inside:note.parentElement===table.parentElement};
    });
    assert.ok(rect.inside,'preview banner and form header belong to the same content flex block');
    assert.ok(rect.gap<20*rect.scale,'no artificial vertical whitespace before header: '+JSON.stringify(rect));
    assert.ok(rect.header<100*rect.scale,'header stays near the page top: '+JSON.stringify(rect));
    assert.ok(rect.footer<50*rect.scale,'signature footer stays near the bottom: '+JSON.stringify(rect));
  };
  await assertHeaderTop(split);
  await p.locator('#entActualWorkers').fill('8');await split.getByText(/實際出工 8 人/).waitFor();
  await p.evaluate(()=>openProfessionalShortcut('inspections'));
  await p.locator('#entInspDesc').fill('QA 缺失單即時預覽');
  await split.getByText('QA 缺失單即時預覽',{exact:true}).waitFor();
  assert.doesNotMatch(await split.innerText(),/QA 工程日誌即時預覽/);
  assert.match(await split.innerText(),/尚未歸檔/);
  await assertHeaderTop(split);
  await p.evaluate(()=>{openProfessionalShortcut('coordination');workPermits.coordination.start();});
  await p.locator('[data-coord-empty]').click();
  await modal.locator('[name=scope]').fill('QA 共同作業協調即時預覽');
  await paper.getByText('QA 共同作業協調即時預覽',{exact:true}).waitFor();
  await modal.getByRole('button',{name:'關閉',exact:true}).click();
  await p.evaluate(()=>openProfessionalShortcut('formLibrary'));
  await p.evaluate(()=>workFieldForms.open('builtin-scaffold'));
  await modal.locator('[name=v0]').fill('QA 表單即時預覽');
  await paper.getByText('QA 表單即時預覽',{exact:true}).waitFor();
  assert.match(await modal.locator('.work-live-editor-preview').innerText(),/草稿/);
  assert.equal(await p.evaluate(()=>qaPlanRows.size),0);
  // Clear preview in-place when the account/project changes, even if an old modal is open.
  await p.evaluate(()=>{enterpriseState.user={uid:'other',email:'other@example.test',name:'其他人'};refreshAllLiveWorkPreviews();});
  assert.equal(await modal.locator('.work-live-editor-preview').isVisible(),false);
  assert.equal(await paper.count(),0);
  await p.evaluate(()=>document.querySelector('dialog.permit-dialog[open]').close());
  await p.evaluate(()=>switchTab(1));
  await split.locator('.a4-paper').first().waitFor();
  assert.equal(await p.locator('#btnPcSplitUploadDrivePdf').isVisible(),true);
});


test('mobile document preview is explicit single-column, daily and inspection paper previews do not download or write',async t=>{
  const p=await permitFixture(t);
  await p.evaluate(()=>openProfessionalShortcut('notices'));
  await p.getByRole('button',{name:'建立承攬商告知單',exact:true}).click();
  const editor=p.locator('dialog.permit-dialog[open]');
  await editor.locator('[name=task]').fill('QA 小螢幕預覽');
  assert.equal(await editor.locator('.work-live-editor-preview').count(),0);
  await editor.getByRole('button',{name:'預覽 A4',exact:true}).click();
  const preview=p.locator('dialog.work-paper-preview-dialog[open]');
  await preview.getByText('QA 小螢幕預覽',{exact:true}).waitFor();
  await preview.getByRole('button',{name:'關閉',exact:true}).click();
  assert.equal(await editor.locator('[name=task]').inputValue(),'QA 小螢幕預覽');
  await editor.getByRole('button',{name:'關閉',exact:true}).click();
  await p.evaluate(()=>openProfessionalShortcut('dailylog'));
  await p.locator('#entDailyWorkItems').fill('QA 日誌手動預覽');
  await p.getByRole('button',{name:'預覽 A4 日誌',exact:true}).click();
  await preview.getByText('QA 日誌手動預覽',{exact:true}).waitFor();
  assert.ok(await preview.locator('.work-live-paper').first().evaluate(page=>{
    const note=page.querySelector('.work-live-paper-note'),table=page.querySelector('table');
    return !!note&&note.parentElement===table.parentElement&&table.getBoundingClientRect().top-note.getBoundingClientRect().bottom<20;
  }),'standalone daily draft preview header is top aligned');
  await preview.getByRole('button',{name:'關閉',exact:true}).click();
  await p.evaluate(()=>openProfessionalShortcut('inspections'));
  await p.locator('#entInspDesc').fill('QA 缺失手動預覽');
  await p.getByRole('button',{name:'預覽 A4',exact:true}).click();
  await preview.getByText('QA 缺失手動預覽',{exact:true}).waitFor();
  assert.equal(await preview.locator('[data-paper-download]').isVisible(),false);
  await preview.getByRole('button',{name:'關閉',exact:true}).click();
  assert.equal(await p.evaluate(()=>qaPlanRows.size),0);
});

test('plan emergency and crane diagrams update live, persist per machine in draft, and export A4 without replacing actual rigging requirements',async t=>{
  const p=await permitFixture(t,{desktop:true});
  await p.evaluate(()=>{if(!window.isPcSplitMode)togglePcSplitMode();openProfessionalShortcut('plans');workPermits.plans.edit('lifting');});
  const modal=p.locator('dialog.permit-dialog[open]'),paper=modal.locator('.work-live-paper');
  await modal.waitFor();
  const radius=modal.locator('[name=detail3]'),capacity=modal.locator('[name=detail5]');
  const originalRadius=await radius.inputValue(),originalCapacity=await capacity.inputValue();
  await modal.locator('[name=emergency]').fill('原本現場補充說明，保留此句。');
  await modal.locator('[data-plan-emergency-toggle]').click();
  assert.match(await modal.locator('[data-plan-emergency-field=scenario]').inputValue(),/吊物墜落/);
  assert.equal(await modal.locator('[data-plan-emergency-field=resources]').inputValue(),'');
  await modal.locator('[data-plan-emergency-field=resources]').fill('確認救援器材實際位置、支援窗口及演練安排');
  for(const [key,value] of Object.entries({site:'測試工安 0900-000-000',owner:'測試業主窗口',target:'立即',rescue:'受訓急救人員到場並聯絡救護',route:'A區集合點及北門救護車動線',branch:'停工隔離並依實際事故分工',follow:'會同勞工代表調查改善回報'}))
    await modal.locator('[data-plan-emergency-field='+key+']').fill(value);
  const crane=modal.locator('[data-plan-crane-machine=M01]');
  await crane.locator('[data-plan-crane-toggle]').click();
  await crane.locator('[data-plan-crane-input=tonnage]').fill('50');
  await crane.locator('[data-plan-crane-input=scope]').fill('A區設備預計吊運範圍');
  await crane.locator('[data-plan-crane-input=height]').fill('12');
  assert.equal(await radius.inputValue(),originalRadius);
  assert.equal(await capacity.inputValue(),originalCapacity);
  assert.equal(await modal.locator('[name=diagram]').evaluate(el=>el.required),true);
  await paper.locator('[data-plan-emergency-diagram]').waitFor();
  await p.waitForFunction(()=>document.querySelector('.work-live-paper [data-plan-crane-sheet=M01]')?.textContent.includes('A區設備預計吊運範圍'));
  assert.match((await paper.locator('[data-plan-emergency-diagram]').allTextContents()).join(' '),/明知或可得而知起八小時內/);
  assert.match((await paper.locator('[data-plan-crane-sheet=M01]').allTextContents()).join(' '),/非機型荷重／作業能力圖/);
  await p.evaluate(()=>{const add=document.querySelector('[data-transport-add=machines]');add.click();});
  await modal.locator('[data-plan-crane-machine=M02]').waitFor();
  await modal.locator('[data-plan-crane-machine=M02] [data-plan-crane-toggle]').click();
  await modal.locator('[data-plan-crane-machine=M02] [data-plan-crane-input=scope]').fill('第二台待確認');
  // Incomplete optional diagram remains saveable as a draft, but native formal validation prevents approval.
  assert.equal(await modal.locator('[data-plan-crane-machine=M02] [data-plan-crane-input=tonnage]').evaluate(el=>el.validity.valueMissing),true);
  await modal.getByRole('button',{name:'儲存草稿',exact:true}).click();
  await modal.waitFor({state:'hidden'});
  const saved=await p.evaluate(()=>[...qaPlanRows.values()].find(x=>x.type==='lifting'&&x.status==='draft'));
  assert.ok(saved.emergency.includes('原本現場補充說明'));
  assert.ok(saved.emergency.includes('【緊急應變流程圖 v2】'));
  assert.ok(saved.emergency.includes('吊物墜落'));
  assert.ok(saved.emergency.includes('確認救援器材實際位置'));
  assert.ok(saved.emergency.includes('測試工安 0900-000-000'));
  assert.equal(saved.details.find(x=>x.id==='M01'&&x.key==='cranePlanningTonnageV1').value,'50');
  assert.equal(saved.details.find(x=>x.id==='M02'&&x.key==='cranePlanningTonnageV1').value,'');
  assert.equal(saved.plannerInk,'');
  await p.evaluate(id=>workPermits.plans.edit('lifting',id),saved.id);
  await modal.waitFor();
  assert.equal(await modal.locator('[data-plan-emergency-field=site]').inputValue(),'測試工安 0900-000-000');
  assert.equal(await modal.locator('[data-plan-crane-machine=M01] [data-plan-crane-input=tonnage]').inputValue(),'50');
  assert.equal(await modal.locator('[data-plan-crane-machine=M02] [data-plan-crane-input=scope]').inputValue(),'第二台待確認');
  await modal.getByRole('button',{name:'關閉',exact:true}).click();
  await modal.waitFor({state:'hidden'});
  const rendered=await p.evaluate(async row=>{
    const pages=await workPermits.plans.buildPlanPdfBlob(row,()=>true,true);
    const all=pages.join('');
    const blob=await workPermits.plans.buildPlanPdfBlob(row,()=>true,false);
    return {emergency:all.includes('data-plan-emergency-diagram'),scenario:all.includes('吊物墜落'),resources:all.includes('確認救援器材實際位置'),cranes:(all.match(/data-plan-crane-sheet=/g)||[]).length,header:new TextDecoder().decode(await blob.slice(0,5).arrayBuffer())};
  },saved);
  assert.deepEqual(rendered,{emergency:true,scenario:true,resources:true,cranes:2,header:'%PDF-'});
});

test('preliminary crane planning hides unknown actual fields, prints a concise unapproved A4, and opens independent actual lifting permit',async t=>{
  const p=await permitFixture(t,{desktop:true});
  await p.evaluate(()=>{if(!window.isPcSplitMode)togglePcSplitMode();openProfessionalShortcut('plans');workPermits.plans.edit('lifting');});
  const modal=p.locator('dialog.permit-dialog[open]'),paper=modal.locator('.work-live-paper');
  await modal.waitFor();
  await modal.locator('[name=task]').fill('預定吊裝空調設備');
  await modal.locator('[name=location]').fill('A棟卸料區');
  await modal.locator('[data-crane-phase=planning]').click();
  assert.equal(await modal.locator('[data-transport-section=machines]').isVisible(),false);
  assert.equal(await modal.locator('[data-transport-section=operations]').isVisible(),false);
  assert.equal(await modal.locator('[data-transport-section=cargo]').isVisible(),true);
  assert.equal(await modal.locator('[data-prelim-crane-flow] [name=procedure]').count(),1);
  assert.equal(await modal.locator('[data-prelim-crane-flow] [name=diagram]').count(),1);
  await modal.locator('[name=detail0]').fill('預定空調設備');
  await modal.locator('[name=detail1]').fill('900');
  await modal.locator('[name=detailTransportL01PlannedQty]').fill('2');
  await modal.locator('[data-plan-crane-flow]').click();
  assert.match(await modal.locator('[name=procedure]').inputValue(),/進場定位/);
  assert.match(await modal.locator('[name=procedure]').inputValue(),/吊運前/);
  assert.equal(await modal.locator('[type=submit]').isDisabled(),true);
  const first=modal.locator('[data-plan-crane-machine=M01]');
  await first.locator('[data-plan-crane-input=tonnage]').fill('50');
  await first.locator('[data-plan-crane-input=scope]').fill('由A棟卸料區至機房');
  assert.equal(await first.locator('[data-plan-crane-input=radius]').isVisible(),false);
  await modal.locator('[data-plan-crane-add]').click();
  const second=modal.locator('[data-plan-crane-machine=M02]');
  await second.waitFor();
  await second.locator('[data-plan-crane-input=tonnage]').fill('25');
  await second.locator('[data-plan-crane-input=scope]').fill('B區材料');
  await p.waitForFunction(()=>[...document.querySelectorAll('.work-live-paper')].some(el=>el.textContent.includes('B區材料')));
  const text=(await paper.allTextContents()).join(' ');
  assert.match(text,/一機三證（進場查驗要求）/);
  const pages=await paper.evaluateAll(els=>els.map(el=>el.querySelector('h2')?.textContent));
  assert.ok(pages.indexOf('施工流程與動線檢討')>=0);
  assert.ok(pages.indexOf('施工流程與動線檢討')<pages.indexOf('預定吊車及進場查驗'));
  assert.ok(pages.indexOf('風險評估表')<pages.indexOf('預定吊車及進場查驗'));
  assert.match(text,/待實際進場查驗/);
  assert.match(text,/50 t/);assert.match(text,/25 t/);assert.match(text,/預定物料 L01/);assert.match(text,/900 kg/);assert.match(text,/進場定位/);
  assert.doesNotMatch(text,/M01｜起重機型式、規格及車號/);
  assert.doesNotMatch(text,/W01｜該工況額定荷重（kg）/);
  assert.match(text,/不是核准吊掛計畫或開工許可/);
  await modal.getByRole('button',{name:'儲存草稿',exact:true}).click();
  await modal.waitFor({state:'hidden'});
  const saved=await p.evaluate(()=>[...qaPlanRows.values()].find(x=>x.type==='lifting'&&x.status==='draft'));
  assert.equal(saved.draftFields.planCranePhase[0],'planning');
  assert.equal(saved.plannerInk,'');
  assert.equal(saved.details.find(x=>x.id==='M01'&&x.key==='cranePlanningTonnageV1').value,'50');
  assert.equal(saved.details.find(x=>x.id==='W01'&&x.key==='該工況額定荷重（kg）').value,'');
  const pdf=await p.evaluate(async row=>{const blob=await workPermits.plans.buildPlanPdfBlob(row,()=>true,false);return new TextDecoder().decode(await blob.slice(0,5).arrayBuffer());},saved);
  assert.equal(pdf,'%PDF-');
  await p.evaluate(id=>workPermits.plans.edit('lifting',id),saved.id);
  await modal.waitFor();
  assert.equal(await modal.locator('[name=planCranePhase]').inputValue(),'planning');
  assert.equal(await first.locator('[data-plan-crane-input=tonnage]').inputValue(),'50');
  await modal.locator('[data-crane-phase=actual]').click();
  assert.equal(await modal.locator('[data-work-transport-type=lifting]').isVisible(),true);
  assert.equal(await modal.locator('[data-prelim-crane-flow] [name=procedure]').count(),0);
  assert.equal(await modal.locator('[type=submit]').isDisabled(),false);
  assert.equal(await modal.locator('[name=detail5]').inputValue(),'');
  assert.equal(await modal.locator('[name=detail5]').evaluate(el=>el.required),true);
  assert.equal(await first.locator('[data-plan-crane-input=tonnage]').inputValue(),'50');
  await modal.getByRole('button',{name:'關閉',exact:true}).click();
  await modal.waitFor({state:'hidden'});
  await p.getByRole('button',{name:'開現場吊掛許可（規劃參考）',exact:true}).click();
  await modal.waitFor();
  assert.match(await modal.locator('[data-preliminary-permit-reference]').innerText(),/非核准計畫帶入/);
  assert.match(await modal.locator('[name=task]').inputValue(),/預定規劃參考/);
  assert.equal(await modal.locator('[name=item0]').inputValue(),'');
  assert.equal(await modal.locator('[name=item1]').inputValue(),'');
  assert.equal(await modal.locator('[name=item5]').inputValue(),'');
  assert.equal(await modal.locator('[name=item6]').inputValue(),'');
  assert.equal(await modal.locator('[name=controls]').inputValue(),'');
  assert.match(await modal.innerText(),/進場實際查核｜一機三證/);
  assert.equal(await modal.locator('[data-permit-check]').count(),3);
  assert.equal(await modal.locator('[data-permit-check]:checked').count(),0);
  assert.equal(await modal.locator('form').evaluate(f=>f.checkValidity()),false);
  await modal.getByRole('button',{name:'儲存草稿',exact:true}).click();
  await modal.waitFor({state:'hidden'});
  const permit=await p.evaluate(()=>[...qaPlanRows.values()].find(x=>x.kind===PERMIT_DRAFT_KIND&&x.type==='lifting'));
  assert.equal(permit.status,'draft');assert.equal(permit.planId,'');assert.deepEqual(permit.draftChecks,[]);
  assert.equal(permit.details.find(x=>x.id==='W01'&&x.key==='該工況額定荷重（kg）').value,'');
});

test('six non-lifting plan editors and A4 use workflow-first order without weakening actual checks',async t=>{
  const p=await permitFixture(t,{desktop:true});
  await p.evaluate(()=>{if(!window.isPcSplitMode)togglePcSplitMode();openProfessionalShortcut('plans');});
  const modal=p.locator('dialog.permit-dialog[open]');
  const cases=[['confined','救援安排'],['height','防墜設施'],['hotwork','監火安排'],['panel-loto','零能量驗證'],['excavation','地下設施'],['moving','搬運物件']];
  for(const [type,word] of cases){
    await p.evaluate(type=>workPermits.plans.edit(type),type);
    await modal.waitFor();
    assert.equal(await modal.locator('[name=diagram]').count(),1);
    assert.equal(await modal.locator('[name=procedure]').count(),1);
    assert.equal(await modal.locator('[name=procedure]').evaluate(e=>e.required),true);
    assert.equal(await modal.locator('[name=diagram]').evaluate(e=>e.required),true);
    const headings=await modal.locator('h3').allTextContents();
    assert.ok(headings.indexOf('施工流程與動線檢討')<headings.indexOf('風險評估'));
    assert.ok(headings.indexOf('風險評估')<headings.indexOf('作業條件、人員配置與查核事項'));
    assert.ok((await modal.locator('[name=procedure]').inputValue()).includes(word));
    await modal.locator('[name=procedure]').fill('現場工程師先寫的內容');
    await modal.locator('[data-plan-flow-example]').click();
    const value=await modal.locator('[name=procedure]').inputValue();
    assert.match(value,/^現場工程師先寫的內容/);
    assert.ok(value.includes(word));
    await modal.locator('[data-plan-flow-example]').click();
    assert.equal(await modal.locator('[name=procedure]').inputValue(),value);
    assert.equal(await modal.locator('[name=controls]').inputValue(),'');
    assert.equal(await modal.locator('form').evaluate(f=>f.checkValidity()),false);
    await p.waitForFunction(()=>Array.from(document.querySelectorAll('.work-live-paper')).some(el=>el.textContent.includes('現場工程師先寫的內容')) && Array.from(document.querySelectorAll('.work-live-paper h2')).some(h=>h.textContent==='作業條件、人員配置與查核事項'));
    const pages=await modal.locator('.work-live-paper h2').allTextContents();
    assert.ok(pages.indexOf('施工流程與動線檢討')<pages.indexOf('風險評估表'));
    assert.ok(pages.indexOf('風險評估表')<pages.indexOf('作業條件、人員配置與查核事項'));
    assert.match((await modal.locator('.work-live-paper').allTextContents()).join(' '),/現場工程師先寫的內容/);
    await modal.getByRole('button',{name:'關閉',exact:true}).click();
    await modal.waitFor({state:'hidden'});
  }
});

// Real editor DOM, not a CSS-only assertion: the compact desktop dialog used to
// position an absolute hint against a fragmented inline label, causing a one-character
// column across the next input. The same shared guidance is used throughout the app.
async function guidanceGeometry(modal,kind) {
  const result=await modal.evaluate(el=>{
    const issues=[];
    const tips=[...el.querySelectorAll('.work-field-help,.field-form-guide')].filter(n=>n.getClientRects().length&&n.getBoundingClientRect().height>0);
    for(const tip of tips){
      const label=tip.closest('label'),control=label?.querySelector('input:not([type=hidden]),textarea,select');
      if(!control||!control.getClientRects().length)continue;
      const r=tip.getBoundingClientRect(),c=control.getBoundingClientRect(),l=label.getBoundingClientRect(),style=getComputedStyle(tip);
      const name=control.name||label.textContent.slice(0,20);
      if(style.position!=='static'||style.writingMode!=='horizontal-tb'||r.width<Math.min(110,c.width-2)||r.top<c.bottom-1||r.bottom>l.bottom+1||r.left<l.left-1||r.right>l.right+1||tip.scrollWidth>tip.clientWidth+2){
        issues.push({name,position:style.position,width:r.width,fieldWidth:c.width,top:r.top,fieldBottom:c.bottom,labelBottom:l.bottom});
      }
      if(tip.classList.contains('work-field-help')&&getComputedStyle(label).display!=='block')issues.push({name,labelDisplay:getComputedStyle(label).display});
    }
    return {count:tips.length,issues};
  });
  assert.ok(result.count>0,kind+' has visible tips');
  assert.deepEqual(result.issues,[],kind+' contains misplaced or overflowing hints');
}
test('all plan and permit editors keep hints horizontal, inside their own fields and stable across focus at desktop and phone widths',async t=>{
  const p=await permitFixture(t,{desktop:true});
  const modal=p.locator('dialog.permit-dialog[open]');
  const kinds=await p.evaluate(()=>Object.keys(PERMIT_TYPES));
  for(const width of [960,1500,390,320]){
    await p.setViewportSize({width,height:900});
    for(const mode of ['plan','permit']){
      await p.evaluate(mode=>openProfessionalShortcut(mode==='plan'?'plans':'permits'),mode);
      for(const type of kinds){
        await p.evaluate(({mode,type})=>mode==='plan'?workPermits.plans.edit(type):workPermits.open(type),{mode,type});
        await modal.waitFor();
        await modal.evaluate(el=>{
          for(const card of el.querySelectorAll('details.work-transport-card'))card.open=true;
        });
        await guidanceGeometry(modal,mode+'/'+type+'/'+width);
        const controls=modal.locator('.work-guided-label :is(input,textarea,select):visible');
        const first=controls.first();
        await first.evaluate(e=>e.focus({preventScroll:true}));
        const positions=await first.evaluate(e=>{
          const label=e.closest('label'),tip=label.querySelector('.work-field-help');
          if(!tip)return null;
          const snapshot=()=>[label.offsetHeight,tip.offsetWidth,tip.offsetHeight,tip.offsetTop];
          const active=snapshot();
          e.blur();
          return {active,blurred:snapshot()};
        });
        if(positions)assert.deepEqual(positions.active,positions.blurred,mode+'/'+type+'/'+width+' focus must not shift fields');
        await modal.getByRole('button',{name:'關閉',exact:true}).click();
        await modal.waitFor({state:'hidden'});
      }
    }
    await p.evaluate(()=>openProfessionalShortcut('plans'));
    await p.getByText('第 21-3 條｜自主風險評估快填').click();
    await p.locator('summary').filter({hasText:/^墜落$/}).click();
    await p.locator('[name=quickRiskPreset][value=fragile-roof]').check();
    await p.getByText('開始自主風險評估',{exact:true}).click();
    await guidanceGeometry(modal,'article213/'+width);
    await modal.getByRole('button',{name:'關閉',exact:true}).click();
    await modal.waitFor({state:'hidden'});
  }
  assert.equal(await p.evaluate(()=>qaPlanRows.size),0,'layout checks must never write records');
});

test('full workbench layout with populated long records, maximum font and document dialogs stays inside the viewport',async t=>{
 const p=await permitFixture(t,{desktop:true});
 await p.evaluate(()=>{const item=enterpriseState.projects[0]; item.name='中央空調設備改造及機電消防監控系統安裝與測試工程ProjectNameWithoutSpacesABCDEFGHIJKLMNOPQRSTUVWXYZ12345678901234567890';item.code='LONG-PROJECT-CODE-12345678901234567890';item.client='業主單位長名稱工程專案管理組ABCDEFGHIJKLMNOPQRSTUVWXYZ123456789012';item.contractors=['承攬商長名稱ABCDEFGHIJKLMNOPQRSTUVWXYZ12345678901234567890'];enterpriseState.user.name='測試工程負責人ABCDEFGHIJKLMNOPQRSTUVWXYZ';
 const long='MEP-TEST-ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.repeat(3);
 const today=getLocalDateString(), email='long-engineer-account-'+long+'@example.test';
 Object.assign(item,{pmName:long,inviteCode:long,members:[{name:long,email,title:long}],adminEmails:[email]});
 Object.assign(enterpriseState,{
  records:[{id:'r1',docNo:long,displayDocNo:long,date:today,time:'08:00',status:'pending',workSummary:long,submittedBy:email,contractor:long,signersCount:3}],
  plans:[{id:'PL-'+long,type:'hotwork',status:'pending',task:long,contractor:long,location:long,period:long,details:[],risks:[],submittedBy:email},
         {id:'CN-'+'a'.repeat(32),kind:CONTRACTOR_NOTICE_KIND,type:CONTRACTOR_NOTICE_TYPE,status:'signed',task:long,contractor:long,recipientName:long,location:long,scope:long}],
  permits:[{id:'WP-'+long,type:'hotwork',status:'approved',task:long,date:today,start:'08:00',end:'23:59',contractor:long,location:long,details:[],checks:[]}],
  inspections:[{id:'i1',status:'open',description:long,contractor:long,location:long,regulation:long,createdBy:email,createdAt:today,dueDate:today,severity:'major'}],
  qualifications:[{id:'QL-'+'a'.repeat(32),kind:QUALIFICATION_KIND,type:QUALIFICATION_TYPE,status:'qualification',category:'person',name:long,company:long,detail:long,cert1No:long,cert1Ref:long,cert1Expiry:'2030-12-31',version:1}],
  handoverLogs:[{at:today,operator:email,fromName:long,toName:long,note:long}],
  ownerSubmissions:[{id:'OS-'+'a'.repeat(32),kind:OWNER_SUBMISSION_KIND,type:'owner-submission',status:'submission-tracking',state:'returned',title:long,version:1,eventDate:today,sourceRef:long,reason:long,dueDate:today,trackingAt:1}]
 }); renderProfessionalWorkbench();});
 const modules=['home','plans','permits','notices','ownerSubmissions','dailylog','inspections','coordination','formLibrary','archive','team','qualifications','handover','settings','create'];
 const audit=async label=>{
  await p.waitForTimeout(100);
  const issues=await p.evaluate(()=>{
    const root=document.querySelector('dialog[open]') || document.querySelector('#tabPanel-'+window.activeTab);
    const els=[...root.querySelectorAll('*')].filter(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&el.getClientRects().length&&getComputedStyle(el).visibility==='visible'&&!el.closest('.work-live-pages,.work-live-editor-preview,.sr-only,[hidden],svg');});
    const issues=[];
    const vw=document.documentElement.clientWidth;
    for(const el of els) {
      const r=el.getBoundingClientRect(),cs=getComputedStyle(el),name=el.id||el.className.toString().slice(0,80)||el.tagName,txt=(el.innerText||'').trim().replace(/\s+/g,' ').slice(0,55);
      if(r.left < -2 || r.right>vw+2) issues.push({kind:'viewport',name,tag:el.tagName,left:Math.round(r.left),right:Math.round(r.right),vw,txt});
      // Keep the deliberately scaled A4 paper and the trade strip's decorative bleed out of the overflow check. Their interactive controls are checked independently.
      if(el.id==='a4ReportScaleWrapper'||el.querySelector(':scope > #hazardTradeTabs'))continue;
      if(el.clientWidth>0&&el.scrollWidth>el.clientWidth+3&&['hidden','clip','visible'].includes(cs.overflowX) && !['INPUT','TEXTAREA','SELECT','OPTION'].includes(el.tagName)&&!cs.textOverflow.includes('ellipsis')&& !el.closest('.workbench-subnav'))issues.push({kind:'overflow',name,tag:el.tagName,sw:el.scrollWidth,cw:el.clientWidth,txt});
    }
    return {visible:els.length,root:root.id||root.className,issues:[...new Map(issues.map(x=>[JSON.stringify(x),x])).values()].slice(0,25)};
  });
  assert.ok(issues.visible>1,label+' must render real content');
  assert.deepEqual(issues.issues,[],label+' clipped or overflowing content');
 };
 for(const font of ['auto','xxl']){await p.evaluate(f=>applyUserFontScale(f),font);
 for(const width of font==='auto'?[320,390,768,960,1280,1500]:[320,390,960,1500]){
  await p.setViewportSize({width,height:900});
  for(const module of modules){
   await p.evaluate(module=>module==='home'?openProfessionalWorkbenchHome():openProfessionalShortcut(module),module);
   await p.evaluate(()=>{for(const d of document.querySelectorAll('#tabPanel-5 details'))d.open=true;});
   await audit(font+'/'+width+'/'+module);
  }
  for(const tab of [1,2,3,4]){
   await p.evaluate(tab=>switchTab(tab),tab);await audit(font+'/'+width+'/tab'+tab);
  }
 }
 }
 await p.evaluate(()=>applyUserFontScale('auto'));
 for(const width of [320,390,960,1500]){
  await p.setViewportSize({width,height:900});
  const modal=p.locator('dialog.permit-dialog[open]');
  for(const [module,button,second] of [
   ['plans','建立整合送審文件包',null],['notices','建立承攬商告知單',null],
   ['coordination','建立共同作業協調會議','建立空白會議'],['qualifications','新增人員資格',null],
   ['qualifications','新增機具／證明',null],['formLibrary','填寫',null],['ownerSubmissions','登錄實際送件',null]
  ]){
   await p.evaluate(module=>openProfessionalShortcut(module),module);
   await p.getByRole('button',{name:button,exact:true}).first().click();
   if(second)await p.getByRole('button',{name:second,exact:true}).click();
   await modal.waitFor();await audit(width+'/dialog/'+module+'/'+button);
   await modal.evaluate(el=>el.close());await modal.waitFor({state:'hidden'});
  }
 }
 assert.equal(await p.evaluate(()=>qaPlanRows.size),0);
});

test('plan task guide gives all eight types six contextual data-review missions without duplicating or changing values',async t=>{
  const p=await permitFixture(t,{desktop:true});const modal=p.locator('dialog.work-plan-dialog[open]');
  const before=()=>modal.evaluate(el=>JSON.stringify([...new FormData(el.querySelector('form'))].map(([k,v])=>[k,v instanceof File?{name:v.name,size:v.size}:v])));
  const pnames=await p.evaluate(()=>Object.keys(WORK_PLANS).filter(k=>k!=='article213'));
  for(const type of pnames){
    await p.evaluate(type=>{openProfessionalShortcut('plans');workPermits.plans.edit(type);},type);
    await modal.waitFor();
    const guide=modal.locator('[data-plan-task-guide]');
    assert.equal(await guide.locator('[data-plan-task-index]').count(),6);
    assert.match(await guide.locator('[data-plan-task-progress]').innerText(),/本次核對 0／6/);
    const old=await before();
    await guide.locator('[data-plan-task-index="1"]').click();
    assert.match(await guide.locator('[data-plan-task-title]').innerText(),/施工流程與動線/);
    assert.match(await guide.locator('[data-plan-task-goal]').innerText(),{lifting:/吊物/,confined:/空間/,height:/作業面/,hotwork:/動火點/,'panel-loto':/能源來源/,moving:/搬運路線/,excavation:/開挖範圍/}[type]);
    await guide.locator('[data-plan-task-jump]').click();
    assert.equal(await before(),old,'jump must not change form');
    assert.equal(await guide.locator('[data-plan-task-review]').isEnabled(),false);
    await modal.locator('[data-plan-task-return]').click();
    await guide.locator('[data-plan-task-toggle]').click();
    assert.equal(await guide.locator('[data-plan-task-content]').isVisible(),false);
    assert.equal(await modal.locator('[name=procedure]').isVisible(),true);
    assert.equal(await before(),old);
    await guide.locator('[data-plan-task-toggle]').click();
    assert.equal(await guide.locator('[data-plan-task-content]').isVisible(),true);
    await modal.getByRole('button',{name:'關閉',exact:true}).click();
    await modal.waitFor({state:'hidden'});
  }
  await p.evaluate(()=>openProfessionalShortcut('plans'));
  await p.getByText('第 21-3 條｜自主風險評估快填').click();
  await p.locator('summary').filter({hasText:/^墜落$/}).click();
  await p.locator('[name=quickRiskPreset][value=fragile-roof]').check();
  await p.getByText('開始自主風險評估',{exact:true}).click();
  const guide=modal.locator('[data-plan-task-guide]');
  assert.equal(await guide.locator('[data-plan-task-index]').count(),6);
  await guide.locator('[data-plan-task-index="3"]').click();
  assert.match(await guide.locator('[data-plan-task-title]').innerText(),/措施查驗與改善/);
  assert.equal(await guide.locator('[data-plan-task-review]').isEnabled(),false);
  await modal.getByRole('button',{name:'關閉',exact:true}).click();await modal.waitFor({state:'hidden'});
  assert.equal(await p.evaluate(()=>qaPlanRows.size),0);
});

test('task guide reflects missing data, explicit review, edits and planning mode without allowing formal approval',async t=>{
  const p=await permitFixture(t);await p.evaluate(()=>{openProfessionalShortcut('plans');workPermits.plans.edit('lifting');});
  const modal=p.locator('dialog.work-plan-dialog[open]'),guide=modal.locator('[data-plan-task-guide]');
  const card=i=>guide.locator('[data-plan-task-index="'+i+'"]');
  assert.equal(await card(0).getAttribute('data-state'),'incomplete');
  assert.match(await guide.locator('[data-plan-task-missing]').innerText(),/作業名稱/);
  await guide.locator('[data-plan-task-jump]').click();
  assert.equal(await modal.locator('[name=task]').evaluate(e=>document.activeElement===e),true);
  for(const [k,v] of Object.entries({task:'合成吊裝作業',location:'A棟B1',contractor:'測試承商',period:'預定2027/1/4',manager:'測試負責人',recipient:'測試業主'})){
    const field=modal.locator('[name='+k+']:visible');if(await field.count())await field.fill(v);else await modal.locator('[data-person-field]:has([name='+k+']) [data-person-part=name]').first().fill(v);
  }
  await p.waitForFunction(()=>document.querySelector('[data-plan-task-index="0"]').dataset.state==='editing'&&!document.querySelector('[data-plan-task-review]').disabled);
  const s=await modal.evaluate(el=>JSON.stringify([...new FormData(el.querySelector('form'))].map(([k,v])=>[k,v instanceof File?v.size:v])));
  await modal.locator('[data-plan-task-return]').click();await guide.locator('[data-plan-task-review]').click();
  assert.equal(await card(0).getAttribute('data-state'),'complete');
  assert.match(await guide.locator('[data-plan-task-progress]').innerText(),/1／6/);
  assert.equal(await modal.evaluate(el=>JSON.stringify([...new FormData(el.querySelector('form'))].map(([k,v])=>[k,v instanceof File?v.size:v]))),s);
  await guide.locator('[data-plan-task-next]').click();
  assert.equal(await card(1).getAttribute('aria-pressed'),'true');
  await modal.locator('[name=location]').fill('B棟');
  await p.waitForFunction(()=>document.querySelector('[data-plan-task-index="0"]').dataset.state==='editing');
  await modal.locator('[data-crane-phase=planning]').click();
  await modal.locator('[data-plan-task-return]').click();
  await card(3).click();
  assert.match(await guide.locator('[data-plan-task-note]').innerText(),/只能儲存草稿/);
  assert.match(await guide.locator('[data-plan-task-missing]').innerText(),/噸級/);
  assert.equal(await modal.locator('button[type=submit]').isEnabled(),false);
  await modal.locator('[data-plan-crane-input=tonnage]').first().fill('50');
  await modal.locator('[data-plan-crane-input=scope]').first().fill('測試區域');
  await p.waitForFunction(()=>document.querySelector('[data-plan-task-index="3"]').dataset.state==='editing'&&!document.querySelector('[data-plan-task-review]').disabled);
  await modal.locator('[data-plan-task-return]').click();await guide.locator('[data-plan-task-review]').click();
  assert.equal(await card(3).getAttribute('data-state'),'complete');
  assert.equal(await modal.locator('button[type=submit]').isEnabled(),false);
  for(const width of [320,390,960,1500]){
    await p.setViewportSize({width,height:844});
    assert.ok(await guide.evaluate(el=>el.scrollWidth<=el.clientWidth+2),width+' task card overflow');
  }
  assert.equal(await p.evaluate(()=>qaPlanRows.size),0);
  await modal.getByRole('button',{name:'關閉',exact:true}).click();await modal.waitFor({state:'hidden'});
});
