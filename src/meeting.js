// A meeting keeps its original docNo, even after a date correction.
const byId = (id) => document.getElementById(id);
const eventArg = (value) =>
  escapeHtml(
    JSON.stringify(String(value ?? ''))
      .slice(1, -1)
      .replaceAll("'", '\\u0027')
  );
const imageSource = (value) =>
  typeof value === 'string' && /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/]+=*$/i.test(value) ? value : '';
const workerKey = (person) =>
  JSON.stringify([
    String(person.name || '').trim(),
    String(person.contractor || window.currentMeeting?.contractor || '').trim(),
  ]);

// Count valid signers independently of the number of signature rows.
// Legacy entries have no worker ID. Only link them to a unique matching identity.
function meetingAttendance(m) {
  const valid = (m.signatures || []).filter(s => typeof s?.name === 'string' && s.name.trim() && imageSource(s.signatureDataUrl));
  const ids = new Set(), known = new Map(), legacy = new Set();
  let needsCheck = false;
  for (const s of valid) {
    const key = JSON.stringify([s.name.trim(), String(s.contractor || m.contractor || '').trim()]);
    if (s.workerId) {
      ids.add(s.workerId);
      if (!known.has(key)) known.set(key,new Set());
      known.get(key).add(s.workerId);
    } else {
      if (legacy.has(key)) needsCheck = true;
      legacy.add(key);
    }
  }
  let people = ids.size;
  for (const key of legacy) {
    if (!known.has(key)) people++;
    else needsCheck = true;
  }
  return {people, entries:valid.length, needsCheck};
}

function generateMeetingKey() {
  let id;
  do {
    id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => n.toString(16).padStart(2, '0')).join('');
  } while (window.savedMeetings.some((m) => m.pin === id));
  return id;
}

function validMeeting(m) {
  if (!m || typeof m.docNo !== 'string' || !m.docNo.trim()) return false;
  for (const key of [
    'projectName',
    'location',
    'contractor',
    'host',
    'weather',
    'time',
    'date',
    'notes',
    'workSummary',
    'article213PresetId',
    'article213AssessmentRef',
    'article213AssessmentWarning',
    'article213NoticeNo',
  ]) {
    if (m[key] != null && typeof m[key] !== 'string') return false;
  }
  for (const field of ['permitRefs','permitChecks','article213PresetIds']) {
    if (m[field] != null && (!Array.isArray(m[field]) || !m[field].every(value=>typeof value==='string'))) return false;
  }
  if (m.article213Checks != null &&
      (!Array.isArray(m.article213Checks) || !m.article213Checks.every(item => typeof item === 'string'))) return false;
  for (const key of [
    'selectedPresets',
    'hazards',
    'measures',
    'ppe',
    'preChecks',
    'notApplicable',
    'photos',
    'signatures',
  ]) {
    if (m[key] == null) m[key] = [];
    if (!Array.isArray(m[key])) return false;
    if (key !== 'signatures' && !m[key].every((i) => typeof i === 'string')) return false;
  }
  return m.signatures.every(
    (s) => s && typeof s.name === 'string' && (!s.contractor || typeof s.contractor === 'string')
  );
}

async function readIdbValue(key) {
  let db;
  try {
    db = await openTbmIndexedDb();
    return await new Promise((resolve) => {
      const req = db.transaction('kv').objectStore('kv').get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

async function storeBundle(bundle,key='tbm_bundle_v5') {
  let db;
  try {
    db = await openTbmIndexedDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('kv', 'readwrite');
      tx.oncomplete = resolve;
      tx.onabort = tx.onerror = reject;
      tx.objectStore('kv').put(bundle, key);
    });
    return true;
  } catch {
    return false;
  } finally {
    db?.close();
  }
}

let livePreviewTimer;
let pendingSave = 0,
  lastSaveTime = 0,
  saveQueue = Promise.resolve(),
  latestSavePromise = Promise.resolve(true),
  lastDoc = '';
function showSaveStatus(label, failed = false) {
  window.__tbmLastSaveFailed = !!failed;
  for (const id of ['autoSaveTimeText', 'formSave']) {
    const el = byId(id);
    if (!el) continue;
    el.textContent = label;
    el.classList.toggle('save-error', failed);
  }
  const failBanner = byId('saveFailure');
  if (failBanner) failBanner.hidden = !failed;
}

function persistAllStateImmediately(triggerCloud = true, workspaceOnly = false, staged = null) {
  const m = window.currentMeeting;
  if (!m) return;
  if (window.__tbmWipingLocalData) return Promise.resolve(false);
  if (window.switchingWorkspace || (rosterOwner!==null && rosterOwner!==getLocalWorkspaceOwnerEmail())) {
    showSaveStatus('帳號已切換，請重整',true);
    return Promise.resolve(false);
  }
  if (!workspaceOnly && m.relayRevision && m.relayBasis && m.relayBasis !== briefingKey(m)) {
    if (m.relayKey && m.relayPublished!==false) {
      const previous=window.savedMeetings.find(x=>x.docNo===m.docNo && x.relayRevision===m.relayRevision && briefingKey(x)===m.relayBasis);
      if (previous) {
        window.currentMeeting=structuredClone(previous);
        syncFormFromCurrentMeeting();
      }
      showToast('掃碼收件中，請先結束收件再修改，或另開新單。','error');
      return Promise.resolve(false);
    }
    showToast('告知內容已變更，請重新發佈並使用新的掃碼連結。', 'info');
    delete m.relayRevision;
    delete m.relayBasis;
    delete m.relayKey;delete m.relayProtocol;delete m.relayOwnerUid;
    delete m.relayExpiresAt;
    m.shareRoster = false;
  }
  if (!workspaceOnly && !m.isDefaultUnmodified) {
    if (triggerCloud) m.updatedAt = Date.now();
    upsertCurrentIntoSavedList();
  }
  const savedAt = (lastSaveTime = Math.max(Date.now(), lastSaveTime + 1));
  const replacement = staged?.currentMeeting && staged.currentMeeting.docNo !== m.docNo;
  const bundle = structuredClone({
    currentMeeting: staged?.currentMeeting ?? m,
    savedMeetings: staged?.savedMeetings ?? window.savedMeetings,
    ...rosterSnapshot(),
    docRemovals:[...(staged?.docRemovals ?? window.docRemovals ?? [])],docRestores:[...(staged?.docRestores || window.docRestores || [])],
    savedAt,
    uiState: replacement ? {
      docNo: staged.currentMeeting.docNo, activeTab:window.activeTab, signerName:'',
      signerContractor:staged.currentMeeting.contractor || '', signerRole:'施工人員',
    } : {
      docNo: m.docNo,
      activeTab: window.activeTab,
      signerName: byId('signerNameInput').value,
      signerContractor: byId('signerContractorInput').value,
      signerRole: byId('signerRoleInput').value,
    },
  });
  // One atomic localStorage write covers reloads while the IndexedDB transaction is pending.
  let localOk = false;
  try {
    localStorage.setItem('tbm_snapshot_v6', JSON.stringify(bundle));
    localOk = true;
  } catch {}
  showSaveStatus('儲存中…');
  const token = ++pendingSave;
  const step = saveQueue.then(async () => {
    if (window.__tbmWipingLocalData || window.switchingWorkspace || bundle.rosterOwner!==getLocalWorkspaceOwnerEmail()) return { done: true, ok: false };
    if (token !== pendingSave) return { done: false, ok: !staged && localOk };
    let committed = false;
    try {
      committed = !!(await storeBundle(bundle));
    } catch {
      committed = false;
    }
    if (token !== pendingSave) return { done: false, ok: !staged && (committed || localOk) };
    const ok = committed || localOk;
    if (ok) showSaveStatus('本機已存 ' + getLocalTimeString());
    else showSaveStatus('未能存檔', true);
    return { done: true, ok };
  });
  saveQueue = step.then(() => false, () => false);
  const saveResult = step.then((r) => (r.done || r.ok || staged ? r.ok : latestSavePromise));
  latestSavePromise = saveResult;
  updateKpiDashboardStrip();
  renderQuickHistoryDropdown();
  renderProgress();
  if (window.activeTab === 3) renderA4Report();
  else if (window.isPcSplitMode) {
    clearTimeout(livePreviewTimer);
    livePreviewTimer = setTimeout(() => {
      if (window.isPcSplitMode) renderA4Report();
    }, 160);
  }
  if (triggerCloud && isPersonalDriveConnected()) {
    clearTimeout(cloudAutoSyncDebounce);
    cloudAutoSyncDebounce = setTimeout(() => syncDatabaseToCloud(true), 1800);
  }
  return saveResult;
}

function computePdfArchiveRevision(m) {
  if (!m) return '';
  const photosSig = (m.photos || []).map((photo) => sha256HexSync(photo));
  const sigsSig = (m.signatures || []).map((s) => ({
    id: s?.id || '',
    name: s?.name || '',
    contractor: s?.contractor || '',
    role: s?.role || '',
    time: s?.time || '',
    ink: sha256HexSync(s?.signatureDataUrl || ''),
  }));
  const bp = window.brandProfile || {};
  const payload = JSON.stringify({
    docNo: m.docNo || '',
    projectName: m.projectName || '',
    location: m.location || '',
    date: m.date || '',
    time: m.time || '',
    weather: m.weather || '',
    weatherTemp: m.weatherTemp ?? '',
    contractor: m.contractor || '',
    host: m.host || '',
    workSummary: m.workSummary || '',
    notes: m.notes || '',
    safetyNotes: m.safetyNotes || '',
    customNotes: m.customNotes || '',
    hazards: m.hazards || [],
    measures: m.measures || [],
    controls: m.controls || [],
    ppe: m.ppe || [],
    customHazards: m.customHazards || '',
    customControls: m.customControls || '',
    customPpe: m.customPpe || '',
    checks: m.checks || m.checklist || m.checkStates || null,
    preChecks: m.preChecks || [],
    ...(m.permitRefs?.length ? {permitRefs:m.permitRefs,permitChecks:m.permitChecks || []} : {}),
    ...(m.article213PresetId ? {
      article213Checks: m.article213Checks || [],
      article213NoticeNo: m.article213NoticeNo || '',
      ...(m.article213PresetIds ? {article213PresetIds:m.article213PresetIds} : {}),
      ...(m.article213AssessmentRef ? {article213AssessmentRef:m.article213AssessmentRef,article213AssessmentWarning:m.article213AssessmentWarning || ''} : {}),
    } : {}),
    notApplicable: m.notApplicable || [],
    naChecks: m.naChecks || [],
    photos: photosSig,
    signatures: sigsSig,
    watermark: !!window.isFreePlanActive?.(),
    brand: { name: bp.name || '', subtitle: bp.subtitle || '', company: bp.companyName || '', title: bp.reportTitle || '', logo: sha256HexSync(bp.logoDataUrl || '') },
  });
  return 'v3-' + sha256HexSync(payload);
}
window.computePdfArchiveRevision = computePdfArchiveRevision;

const basicInfo = {
  projectName: '工程名稱',
  location: '作業地點',
  date: '日期',
  time: '時間',
  weather: '天氣',
  contractor: '承攬廠商',
  host: '主持人',
  workSummary: '作業內容',
};
const fieldId = (key) => 'input' + key.charAt(0).toUpperCase() + key.slice(1);
function checkValue(m, item) {
  if (m.preChecks?.includes(item)) return 'ok';
  if (m.notApplicable?.includes(item)) return 'na';
  return '';
}
function meetingCheckItems(m) {
  return [...DEFAULT_PRE_CHECKS, ...(m.article213Checks || []), ...(m.permitChecks || [])];
}
function meetingAudit(m) {
  const missing = Object.keys(basicInfo).filter((k) => !m[k]?.trim());
  const checks = meetingCheckItems(m);
  const incomplete = checks.filter((c) => !checkValue(m, c));
  const hazardMissing = !m.hazards.some((h) => h.trim()),
    measureMissing = !m.measures.some((h) => h.trim());
  const sigsList = (m.signatures || []).filter(Boolean);
  const {entries:validSigs, people, needsCheck} = meetingAttendance(m);
  const items = [
    {
      key: 'basic',
      title: '會議資料',
      label: '基本資料',
      ok: !missing.length,
      detail: missing.length ? '待填 ' + missing.map((k) => basicInfo[k]).join('、') : '已填寫會議與作業內容',
      target: missing.length ? fieldId(missing[0]) : 'inputProjectName',
    },
    {
      key: 'hazards',
      title: '危害與對策',
      label: '危害 ' + m.hazards.length + ' 項',
      ok: !hazardMissing && !measureMissing,
      detail:
        [hazardMissing && '待補危害', measureMissing && '待補對策'].filter(Boolean).join('、') ||
        `危害 ${m.hazards.length} 項，對策 ${m.measures.length} 項`,
      target: hazardMissing ? 'hazardPresetsGrid' : 'customMeasureInput',
    },
    {
      key: 'checks',
      title: '勤前檢點',
      label: `檢點 ${checks.length - incomplete.length}/${checks.length}`,
      ok: !incomplete.length,
      detail: incomplete.length
        ? `還有 ${incomplete.length} 項待確認`
        : `已確認 ${checks.filter((c) => checkValue(m, c) === 'ok').length} 項，其餘不適用`,
      target: 'preChecksContainer',
    },
    {
      key: 'signatures',
      title: '人員簽名',
      label: needsCheck ? '人數待核對' : `已簽 ${people} 人`,
      ok: validSigs > 0 && validSigs === sigsList.length && !needsCheck,
      detail: needsCheck ? '同名簽名缺少人員識別，請核對名冊與簽名紀錄。' : validSigs !== sigsList.length ? '有簽名資料不完整' : `已有 ${validSigs} 筆簽名`,
    },
    {
      key: 'photos',
      title: '現場照片（選填）',
      detail: `已附 ${m.photos.length} 張`,
      ok: !!m.photos.length,
      optional: true,
      target: 'sitePhotosPreview',
    },
  ];
  const pending = items.filter((item) => !item.ok && !item.optional);
  return {
    items,
    pending,
    first: pending[0],
    needsCheck,
    ready: !pending.length,
    briefing: pending.find((item) => item.key !== 'signatures'),
  };
}

function flashFieldAttention(el) {
  if (!el) return;
  el.classList.remove('field-focus-flash');
  void el.offsetWidth;
  el.classList.add('field-focus-flash');
  setTimeout(() => el.classList.remove('field-focus-flash'), 1350);
}

function jumpToAuditTarget(key) {
  if (key === 'signatures') return switchTab(2);
  const item = meetingAudit(window.currentMeeting).items.find((i) => i.key === key);
  if (!item) return;
  switchTab(1);
  requestAnimationFrame(() => {
    const target = byId(item.target);
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target?.focus({ preventScroll: true });
    flashFieldAttention(target);
  });
}

function nextStep(item) {
  return `<button type="button" onclick="jumpToAuditTarget('${item.key}')">${item.detail} <i class="fa-solid fa-arrow-right"></i></button>`;
}

function updateStorageArchiveBadges() {
  const m = window.currentMeeting || {};
  const saveEl = byId('formSave');
  if (saveEl) {
    if (window.__tbmLastSaveFailed) {
      saveEl.textContent = '本機儲存失敗';
      saveEl.className =
        'text-[0.76rem] font-mono font-semibold bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded-md tabular-nums save-error';
    } else if (m.updatedAt && !m.isDefaultUnmodified) {
      const d = new Date(m.updatedAt);
      const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      saveEl.textContent = `本機已存 ${hhmm}`;
      saveEl.className =
        'text-[0.76rem] font-mono font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-md tabular-nums';
    } else {
      saveEl.textContent = '尚未儲存';
      saveEl.className =
        'text-[0.76rem] font-mono font-semibold bg-slate-100 text-slate-600 border border-slate-200 px-2 py-0.5 rounded-md tabular-nums';
    }
  }
  const cloudEl = byId('cloudArchiveStatus');
  if (cloudEl) {
    const connected = typeof isPersonalDriveConnected === 'function' && isPersonalDriveConnected();
    const docNo = String(m.docNo || '').trim();
    const escapedDoc = docNo.replace(/[.*+?^${}()|[\]\\]/g, '\\\$&');
    const docRe = docNo ? new RegExp(`(?:^|[^A-Za-z0-9-])${escapedDoc}(?:$|[^A-Za-z0-9-])`) : null;
    const curRev = connected ? computePdfArchiveRevision(m) : null;
    const matchedPdfs =
      Array.isArray(window.cloudDrivePdfFiles) && !!docNo
        ? window.cloudDrivePdfFiles.filter((f) => {
            const props = f?.appProperties || {};
            return props.docNo === docNo || (docRe && docRe.test(String(f?.name || '')));
          })
        : [];
    const hasCurrentPdf = matchedPdfs.some((f) => f?.appProperties?.contentRevision === curRev);
    const hasOutdatedPdf = matchedPdfs.some((f) => f?.appProperties?.contentRevision && f.appProperties.contentRevision !== curRev);
    const hasLegacyPdf = matchedPdfs.length > 0 && !hasCurrentPdf && !hasOutdatedPdf;
    if (connected && hasCurrentPdf) {
      cloudEl.textContent = '雲端已同步・最新版本PDF已歸檔';
      cloudEl.className =
        'text-[0.74rem] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-md';
    } else if (connected && hasOutdatedPdf) {
      cloudEl.textContent = '內容已更新・需重新歸檔PDF';
      cloudEl.className =
        'text-[0.74rem] font-semibold bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-md';
    } else if (connected && hasLegacyPdf) {
      cloudEl.textContent = '歷史版本PDF已歸檔・建議重存';
      cloudEl.className =
        'text-[0.74rem] font-semibold bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-md';
    } else if (connected) {
      cloudEl.textContent = '雲端已連線・尚未歸檔';
      cloudEl.className =
        'text-[0.74rem] font-semibold bg-sky-50 text-sky-800 border border-sky-200 px-2 py-0.5 rounded-md';
    } else {
      cloudEl.textContent = '僅本機・未歸檔';
      cloudEl.className =
        'text-[0.74rem] font-semibold bg-slate-50 text-slate-500 border border-slate-200 px-2 py-0.5 rounded-md';
    }
  }
}

function applyMeetingFieldsLockState(locked) {
  const fs = byId('meetingFields');
  if (!fs) return;
  fs.dataset.locked = locked ? '1' : '0';
  fs.querySelectorAll('input, textarea, select, button').forEach((el) => {
    el.disabled = el.dataset.lockExempt === '1' ? false : !!locked;
  });
}

function renderProgress() {
  const m = window.currentMeeting;
  const a = meetingAudit(m);
  const locked = !!m.signatures.length;
  byId('meetingHeadline').textContent = m.projectName || '今日作業危害告知';
  applyMeetingFieldsLockState(locked);
  byId('recordLock').hidden = !locked;
  byId('meetingSteps').innerHTML = a.items
    .slice(0, 4)
    .map((item) => {
      const stateCls = item.ok ? 'done' : item.key === 'signatures' && !m.signatures.length ? 'idle' : 'pending';
      const iconCls = item.ok
        ? 'fa-solid fa-circle-check'
        : stateCls === 'pending'
          ? 'fa-solid fa-circle-exclamation'
          : 'fa-regular fa-circle';
      return `<button type="button" class="${stateCls}" onclick="jumpToAuditTarget('${item.key}')" title="${escapeHtml(item.detail)}"><i class="${iconCls}"></i>${escapeHtml(item.label)}</button>`;
    })
    .join('');
  updateStorageArchiveBadges();
  const prompt = a.briefing ? nextStep(a.briefing) : '請向工班逐項說明現場危害與對策，確認理解後再簽名。';
  byId('briefingPrompt').innerHTML = prompt;
  byId('signWarning').innerHTML = prompt;
  byId('signMeetingTitle').textContent = m.projectName || '尚未填寫工程名稱';
  byId('signMeetingSummary').textContent = [m.date, m.time, m.location, m.host && '主持人 ' + m.host]
    .filter(Boolean)
    .join('　');
  byId('readbackBody').innerHTML = [
    ['作業內容', [m.workSummary]],
    ['危害因素', m.hazards],
    ['防範對策', m.measures],
    ['防護具', m.ppe],
    ['現場叮嚀', [m.notes]],
  ]
    .map(
      ([title, values]) =>
        `<div><b>${title}</b><ol>${
          values
            .filter(Boolean)
            .map((v) => '<li>' + escapeHtml(v) + '</li>')
            .join('') || '尚未填寫'
        }</ol></div>`
    )
    .join('');
  byId('fsContext').textContent = [m.projectName || '未填工程名稱', m.location].filter(Boolean).join(' ｜ ');
}

function renderAuditChecklist() {
  const a = meetingAudit(window.currentMeeting);
  byId('auditOverallBadge').textContent = a.needsCheck ? '簽名人數待核對' : a.ready ? '表單欄位已齊備' : `草稿 · 尚缺 ${a.pending.length} 類資料`;
  byId('auditOverallBadge').className = a.ready ? 'audit-ok' : 'audit-warn';
  byId('auditChecklistItems').innerHTML = a.items
    .map(
      (item) =>
        `<button type="button" class="audit-item ${item.ok ? 'checked' : item.optional ? 'optional' : ''}" onclick="jumpToAuditTarget('${item.key}')"><i class="fa-solid ${item.ok ? 'fa-circle-check' : item.optional ? 'fa-image' : 'fa-circle-exclamation'}"></i><span><b>${item.title}</b><small>${item.detail}</small></span></button>`
    )
    .join('');
}

function renderPreChecksList() {
  const m = window.currentMeeting;
  byId('preChecksContainer').innerHTML = meetingCheckItems(m).map(
    (item, index) =>
      `<label><span>${escapeHtml(item)}</span><select aria-label="${escapeHtml(item)}" data-state="${checkValue(m, item)}" onchange="changeCheck(${index},this)">
        ${[
          ['', '待確認'],
          ['ok', '已確認'],
          ['na', '不適用'],
        ]
          .map(
            ([key, text]) => `<option value="${key}" ${key === checkValue(m, item) ? 'selected' : ''}>${text}</option>`
          )
          .join('')}</select></label>`
  ).join('');
  applyMeetingFieldsLockState(!!m.signatures?.length);
}

function changeCheck(index, select) {
  const m = window.currentMeeting,
    item = meetingCheckItems(m)[index];
  if (!item) return;
  if (typeof canUpdateMeetingFields === 'function' && !canUpdateMeetingFields(m)) {
    select.value = checkValue(m, item);
    select.dataset.state = select.value;
    return;
  }
  m.isDefaultUnmodified = false;
  m.preChecks = m.preChecks.filter((c) => c !== item);
  m.notApplicable = (m.notApplicable || []).filter((c) => c !== item);
  if (select.value === 'ok') m.preChecks.push(item);
  if (select.value === 'na') m.notApplicable.push(item);
  select.dataset.state = select.value;
  persistAllStateImmediately();
}

function initMeetingEvents() {
  for (const [id, fn] of Object.entries({
    customHazardInput: addCustomHazard,
    customMeasureInput: addCustomMeasure,
    customPpeInput: addCustomPpe,
  })) {
    byId(id).addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        fn();
      }
    });
  }
  byId('inputWeather').addEventListener('change', () => {
    if (window.currentMeeting.weatherTemp != null) clearLiveWeatherMeta();
  });
  for (const id of ['guestInputName', 'guestInputContractor', 'guestInputRole']) {
    byId(id).addEventListener('input', hideOfflineCode);
  }
  byId('meetingFields').addEventListener(
    'input',
    (e) => {
      if (e.target.id === 'inputWorkSummary') window.currentMeeting.customSummary = true;
    },
    true
  );
  window.addEventListener('beforeunload', (event) => {
    if (!byId('saveFailure').hidden) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
}
