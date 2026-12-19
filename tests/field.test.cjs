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
  const state = { brief: null, sigs: {}, calls: [], ...opts };
  context.on('page', (p) => {
    p.setDefaultTimeout(5500);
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
    const response = (payload, status = 200) =>
      r.fulfill({
        json: payload,
        status,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'PUT, GET, DELETE, OPTIONS',
          'access-control-allow-headers': 'content-type',
        },
      });
    if (action === 'OPTIONS') return response({});
    if (state.fail || (!brief && action === 'PUT' && state.rejectUpload)) return response({}, 403);
    if (action === 'PUT') {
      const data = request.postDataJSON();
      if (brief) state.brief = data;
      else state.sigs[data.id] = data;
      return response(data);
    }
    if (action === 'DELETE') {
      delete state.sigs[path.basename(parsed.pathname, '.json')];
      return response(null);
    }
    return response(brief ? state.brief : state.sigs);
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
  await target.scrollIntoViewIfNeeded();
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
}
async function fsSign(p, name = '測試甲', more = false) {
  await p.fill('#fsSignerName', name);
  await ink(p, 'fullscreenSigCanvas');
  await p.click(`[onclick="submitFullscreenSignature(${more})"]`);
}

test('draft, new meeting, custom details, audit checks and restoration', async (t) => {
  const { host: p, state } = await fixture(t);
  assert.deepEqual(await p.evaluate(() => [currentMeeting.weather, currentMeeting.preChecks.length]), ['', 0]);
  await p.evaluate(() => switchTab(3));
  assert.match(await p.innerText('#a4ReportSheet'), /草稿/);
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
  await p.tap('#hostMobileBottomNav [onclick="openSoloFullscreenSignature()"]');
  await p.fill('#fsSignerName', '測試甲');
  await ink(p, 'fullscreenSigCanvas');
  await p.setViewportSize({ width: 844, height: 390 });
  await p.waitForTimeout(350);
  assert.ok(await p.evaluate(() => !!cropSignatureCanvasToDataUrl(fsSigCanvas)));
  await p.click('[onclick="submitFullscreenSignature(true)"]');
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

test('QR publish errors, unmatched documents and unavailable guest brief', async (t) => {
  const { host: p, context, state } = await fixture(t, { fail: true });
  await setup(p);
  await p.evaluate(() => openGuestQrModal());
  await p.waitForSelector('#qrRelayStatusBanner[data-state="error"]');
  assert.ok(await p.isDisabled('[onclick="copyGuestSignLink()"]'));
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
  assert.equal(state.brief.roster.length, 0);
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
  assert.ok(sig.signatureDataUrl.startsWith('data:image/png'));
  await p.evaluate(async (sig) => {
    await pullGuestSigsFromRemote(true);
    await pullGuestSigsFromRemote(true);
    acceptIncomingGuestSignature({ ...sig, id: 'gsig_2', docNo: 'other' });
    acceptIncomingGuestSignature({ ...sig, id: 'gsig_3', revision: 'old' });
  }, sig);
  assert.deepEqual(await p.evaluate(() => currentMeeting.signatures.map((s) => s.name)), ['測試丁']);
});

test('A4 uses compact independent lists even when a measure wraps to several lines', async (t) => {
  const { host: p } = await fixture(t);
  const result = await p.evaluate(() => {
    toggleHazardPreset('lifting');
    toggleHazardPreset('general');
    currentMeeting.measures[2] += '加長對策測試'.repeat(12);
    switchTab(3);
    const table = document.querySelector('#a4ReportSheet .report-risks');
    const [left, right] = table.tBodies[0].rows[0].cells;
    return {
      sizes: [left.childElementCount, right.childElementCount],
      leftWidth: left.offsetWidth / table.offsetWidth,
      leftSteps: [...left.children].slice(1).map((el) => el.offsetTop - el.previousElementSibling.offsetTop),
      rightStep: right.children[3].offsetTop - right.children[2].offsetTop,
      pages: document.querySelectorAll('#a4ReportSheet .a4-paper').length,
    };
  });
  assert.deepEqual(result.sizes, [7, 7]);
  assert.ok(Math.abs(result.leftWidth - 0.48) < 0.005);
  assert.deepEqual(result.leftSteps, [16, 16, 16, 16, 16, 16]);
  assert.ok(result.rightStep > 32);
  assert.equal(result.pages, 1);
});

test('A4 reserves space for photos and fits the review and signatures on a single sheet when possible', async (t) => {
  const { host: p } = await fixture(t);
  const results = await p.evaluate(async () => {
    const m = currentMeeting;
    Object.assign(m, {
      projectName: '空調箱吊掛及搬運',
      location: 'B1 機房',
      contractor: '範例工程',
      host: '測試主持',
      weather: '晴天',
      preChecks: DEFAULT_PRE_CHECKS.slice(),
      isDefaultUnmodified: false,
    });
    toggleHazardPreset('lifting');
    toggleHazardPreset('general');
    const canvas = document.createElement('canvas');
    const rows = [];
    for (const n of [3, 20, 24]) {
      canvas.width = 600 + n;
      canvas.height = 440;
      m.photos = [canvas.toDataURL(), canvas.toDataURL()];
      canvas.height = 240;
      const signatureDataUrl = canvas.toDataURL();
      m.signatures = Array.from({ length: n }, (_, i) => ({
        name: '樣本' + i,
        contractor: m.contractor,
        role: '施工人員',
        time: '08:00',
        signatureDataUrl,
      }));
      switchTab(3);
      const root = document.querySelector('#a4ReportSheet');
      const body = root.querySelector('.report-body');
      const review = root.querySelector('.report-review');
      const before = review.offsetTop;
      await Promise.all([...root.querySelectorAll('img')].map((img) => img.decode()));
      rows.push([
        root.childElementCount,
        root.querySelectorAll('.report-photos img').length,
        root.querySelectorAll('.report-signatures img').length,
        review.offsetTop - before,
        body.scrollHeight <= body.clientHeight,
        root.firstElementChild.classList.contains('report-fit'),
      ]);
    }
    return rows;
  });
  assert.deepEqual(results, [
    [1, 2, 3, 0, true, false],
    [1, 2, 20, 0, true, true],
    [1, 2, 24, 0, true, true],
  ]);
  assert.match(await p.innerText('#tabPanel-3 [data-report-pages]'), /共 1 頁/);
  const pdf = await p.evaluate(
    async () => (await (await generateSinglePagePdfBlob()).text()).match(/\/Type \/Page\b/g).length
  );
  assert.equal(pdf, 1);
  if (browserName === 'chromium') {
    const print = await p.pdf({ preferCSSPageSize: true, printBackground: true });
    assert.equal(print.toString('latin1').match(/\/Type \/Page\b/g).length, 1);
  }
});

test('A4 carries uneven lists across pages without repeating or dropping entries', async (t) => {
  const { host: p } = await fixture(t);
  const result = await p.evaluate(() => {
    const m = currentMeeting;
    m.hazards = Array.from({ length: 128 }, (_, i) => '危害 ' + (i + 1));
    m.measures = Array.from({ length: 55 }, (_, i) => '對策 ' + (i + 1) + '現場紀錄'.repeat(24));
    switchTab(3);
    const tables = [...document.querySelectorAll('#a4ReportSheet .report-risks')];
    const column = (col) => tables.flatMap((table) => [...table.tBodies[0].rows[0].cells[col].children]);
    const intact = [m.hazards, m.measures].map((items, col) => {
      const entries = column(col);
      return entries.length === items.length && entries.every((el, i) => el.textContent === i + 1 + '. ' + items[i]);
    });
    const fits = [...document.querySelectorAll('#a4ReportSheet .report-body')].every(
      (body) => body.scrollHeight <= body.clientHeight
    );
    return { intact, fits, pages: tables.length };
  });
  assert.deepEqual(result.intact, [true, true]);
  assert.ok(result.fits && result.pages > 1);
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
    m.hazards = Array.from({ length: 60 }, (_, i) => '測試危害' + i + '機房作業'.repeat(10));
    m.notes = '緊急集合位置'.repeat(110) + '備註結束';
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
  assert.match(code, /^TBM_SIG:/);
  await p.evaluate((code) => {
    for (let i = 0; i < 2; i++) {
      byId('offlineGuestCodeInput').value = code;
      importOfflineGuestCode();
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
  assert.equal(await p.evaluate(() => localStorage.getItem(STORAGE_KEYS.GOOGLE_AUTH)), null);
  await p.evaluate(async () => {
    cloneMeetingAsToday();
    await loadCloudProjectByFileId('file1');
  });
  assert.equal(await p.evaluate(() => currentMeeting.docNo), record.docNo);
  await p.evaluate(() => loadCloudProjectByFileId('denied'));
  assert.match(await p.innerText('#toastMessage'), /403/);
  await p.evaluate(() => signOutGoogleAccount());
  assert.equal(await p.evaluate(() => sessionStorage.getItem(STORAGE_KEYS.GOOGLE_AUTH)), null);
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
  assert.match(result[0].name, /草稿/);
  assert.ok(result[0].size > 30000);
});
