let guestSigCanvas = null,
  guestSigCtx = null,
  guestHasInk = false;
let guestFsCanvas = null,
  guestFsCtx = null,
  guestFsHasInk = false,
  guestFsInkColor = '#0f172a';
let guestPageParams = null,
  hostRemotePollTimer = null;

function normalizeRemoteRelayUrl(raw) {
  return String(raw || '')
    .trim()
    .replace(/\/+$/, '');
}

function getConfiguredRemoteRelayUrl() {
  return relayEndpoint();
}
function detectRemoteRelayType(url) {
  const u = normalizeRemoteRelayUrl(url).toLowerCase();
  if (!u) return 'none';
  if (u.includes('.firebasedatabase.app') || u.includes('.firebaseio.com')) return 'firebase';
  if (u.startsWith('https://')) return 'gas';
  return 'invalid';
}
function sanitizeRemoteDocKey(docNo) {
  return String(docNo || 'TBM_DEFAULT').replace(/[^A-Za-z0-9_-]/g, '_');
}

async function pushMeetingBriefToRemote(relayUrl) {
  const url = normalizeRemoteRelayUrl(relayUrl || getConfiguredRemoteRelayUrl());
  if (detectRemoteRelayType(url) !== 'firebase') return false;
  const brief = getCurrentMeetingBriefObject();
  try {
    const res = await fetch(`${url}/tbm_briefs/${encodeURIComponent(sanitizeRemoteDocKey(brief.docNo))}.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...brief, updatedAt: Date.now() }),
      signal: AbortSignal.timeout(9000),
    });
    return res.ok;
  } catch (e) {
    return false;
  }
}

async function fetchMeetingBriefFromRemote(relayUrl, docNo) {
  const url = normalizeRemoteRelayUrl(relayUrl);
  if (detectRemoteRelayType(url) !== 'firebase' || !docNo) return null;
  try {
    const res = await fetch(`${url}/tbm_briefs/${encodeURIComponent(sanitizeRemoteDocKey(docNo))}.json`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data && typeof data === 'object' && data.docNo ? data : null;
  } catch (e) {
    return null;
  }
}

async function uploadGuestSigToRemote(relayUrl, sigRecord) {
  const url = normalizeRemoteRelayUrl(relayUrl);
  if (detectRemoteRelayType(url) !== 'firebase') return { ok: false, reason: '未設定有效後台' };
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;
  try {
    const res = await fetch(
      `${url}/tbm_sigs/${encodeURIComponent(sanitizeRemoteDocKey(sigRecord.docNo))}/${encodeURIComponent(sanitizeRemoteDocKey(sigRecord.id))}.json`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...sigRecord, uploadedAt: Date.now() }),
        signal: ctrl ? ctrl.signal : undefined,
      }
    );
    return res.ok ? { ok: true } : { ok: false, reason: `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, reason: e && e.name === 'AbortError' ? '連線逾時' : e.message || '連線失敗' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function deleteGuestSigFromRemote(docNo, sigId) {
  const url = getConfiguredRemoteRelayUrl();
  if (!docNo || !sigId || detectRemoteRelayType(url) !== 'firebase') return false;
  try {
    const res = await fetch(
      `${url}/tbm_sigs/${encodeURIComponent(sanitizeRemoteDocKey(docNo))}/${encodeURIComponent(sanitizeRemoteDocKey(sigId))}.json`,
      { method: 'DELETE' }
    );
    return res.ok;
  } catch (e) {
    return false;
  }
}

function getCurrentMeetingBriefObject() {
  const m = window.currentMeeting || {};
  const allowRoster = getAllowGuestRosterPick();
  const allowedContractors = Array.isArray(m.shareRosterContractors) ? new Set(m.shareRosterContractors) : null;
  const rosterLimit =
    typeof window.isFreePlanActive === 'function' && window.isFreePlanActive()
      ? (window.FREE_PLAN_LIMITS?.maxQrRosterCount || 20)
      : 500;
  const roster = allowRoster
    ? (window.workerRoster || [])
        .slice(0, 500)
        .map((w) => ({
          workerId:w.workerId || '',
          unassigned:!w.contractor,
          name: String(w?.name || '').trim(),
          contractor: String(w?.contractor || '').trim() || String(m.contractor || '').trim() || '未分類廠商',
          role: String(w?.role || '施工人員').trim(),
        }))
        .filter((w) => w.name && (!allowedContractors || allowedContractors.has(w.contractor)))
        .slice(0, rosterLimit)
    : [];
  for (const w of roster) w.ambiguous=roster.some(r=>r!==w && r.name===w.name && r.contractor===w.contractor);
  const signed=roster.filter(w=>(m.signatures||[]).some(s=>
    s.name===w.name && (s.contractor||m.contractor||'未分類廠商')===w.contractor &&
    (s.workerId ? s.workerId===w.workerId : !w.ambiguous)));
  const signedWorkerKeys=[...new Set(signed.map(guestWorkerKey))];
  // Older clients can only represent unambiguous names.
  const signedNames = [...new Set(signed.filter(s=>roster.filter(w=>w.name===s.name).length===1).map(s=>s.name))];
  return {
    revision: m.relayRevision || '',
    docNo: m.docNo || '',
    projectName: m.projectName || '',
    location: m.location || '',
    date: m.date || '',
    time: m.time || '',
    weather: m.weather || '晴天',
    host: m.host || '',
    workSummary: m.workSummary || '',
    contractor: m.contractor || '',
    targetContractor:
      allowRoster && Array.isArray(m.shareRosterContractors) && m.shareRosterContractors.length === 1
        ? m.shareRosterContractors[0]
        : '',
    selectedPresets: m.selectedPresets || [],
    hazards: m.hazards || [],
    measures: m.measures || [],
    ppe: m.ppe || [],
    notes: m.notes || '',
    roster,
    signedNames, signedWorkerKeys,
  };
}

function buildGuestSigningUrl() {
  const m = window.currentMeeting;
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  const params = new URLSearchParams();
  params.set('g', '1');
  params.set('d', m.docNo || '');
  params.set('r', m.relayRevision || '');
  return `${url.toString()}?${params.toString()}`;
}

function renderGuestQrCodeNow() {
  const m = window.currentMeeting;
  document.getElementById('qrProjectTitle').textContent = m.projectName || '（未填寫工程名稱）';
  document.getElementById('qrDocNoTag').textContent = m.docNo;
  const box = document.getElementById('guestQrCodeBox');
  if (box) {
    box.innerHTML = '';
    if (typeof QRCode !== 'undefined') {
      new QRCode(box, {
        text: buildGuestSigningUrl(),
        width: 200,
        height: 200,
        colorDark: '#0f172a',
        colorLight: '#ffffff',
        correctLevel: QRCode.CorrectLevel.M,
      });
    } else {
      box.innerHTML = '<div class="text-xs text-slate-400 p-4">QR 產生中...</div>';
    }
  }
  renderQrModalSignedChips();
}

function renderQrModalSignedChips() {
  const sigs = window.currentMeeting?.signatures || [];
  document.getElementById('qrModalSignedCount').textContent = `${sigs.length} 人`;
  document.getElementById('qrModalSignedChips').innerHTML =
    sigs.length === 0
      ? '<span class="text-slate-400">等待施工人員掃碼簽名...</span>'
      : sigs
          .map(
            (s) =>
              `<span class="inline-flex items-center gap-1 bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold px-2.5 py-1 rounded-lg"><i class="fa-solid fa-check text-emerald-600 text-[0.72rem]"></i><span>${escapeHtml(s.name)}</span></span>`
          )
          .join('');
}

function closeGuestQrModal() {
  relayAttempt++;
  allowGuestLinks(false);
  if (hostRemotePollTimer) {
    clearInterval(hostRemotePollTimer);
    hostRemotePollTimer = null;
  }
  const modal = document.getElementById('guestQrModal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

async function copyGuestSignLink() {
  if (!relayReady) return;

  if (!(await copyTextSafe(buildGuestSigningUrl()))) return;
  showToast('✅ 已複製工班專屬短網址，可直接傳至 LINE 群組！', 'success');
}

async function copyGuestLineNotice() {
  if (!relayReady) return;
  const m = window.currentMeeting || {};

  const signUrl = buildGuestSigningUrl();
  const rawHazards = (m.hazards || []).filter(Boolean);
  const hazardLines = rawHazards.slice(0, 6).map((h, i) => `${i + 1}. ${h}`);
  if (rawHazards.length > 6) hazardLines.push(`（以上共 ${rawHazards.length} 項，其餘請於簽到頁面詳閱）`);
  const ppe = Array.from(new Set((m.ppe || []).filter(Boolean))).join('、');
  const noticeContractor =
    getAllowGuestRosterPick() && Array.isArray(m.shareRosterContractors) && m.shareRosterContractors.length === 1
      ? m.shareRosterContractors[0]
      : (m.contractor || '');
  const lines = [
    '【施工前工安危害告知暨簽到通知】',
    `工程名稱：${m.projectName || '現場作業（未命名）'}`,
    noticeContractor ? `承攬廠商：${noticeContractor}` : '',
    `作業時間：${m.date || ''} ${m.time || ''}｜地點：${m.location || '現場'}`,
    ...(hazardLines.length > 0 ? ['重點危害提醒：', ...hazardLines] : []),
    ppe ? `應穿戴防護具：${ppe}` : '',
    '',
    '請承攬廠商代表／現場人員於開工前點開下方連結詳閱危害內容並親筆簽名（收到請回覆「已知悉」）：',
    signUrl,
  ].filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''));
  if (!(await copyTextSafe(lines.join('\n')))) return;
  showToast('✅ 已複製 LINE 危害告知通知與簽名連結，可直接貼到群組！', 'success');
}

function previewGuestModeInModal() {
  closeGuestQrModal();
  window._isInModalGuestPreview = true;
  byId('guestContent').hidden = false;
  byId('guestRead').checked = false;
  clearGuestCanvas();
  byId('guestInputName').value = '';
  byId('guestInputContractor').value = '';
  byId('guestInputRole').value = '施工人員';
  setConnection('guestConn', '預覽模式，簽名不會寫入會議。', 'waiting');
  guestPageParams = {
    docNo: window.currentMeeting.docNo,
    api: getConfiguredRemoteRelayUrl(),
    contractor: window.currentMeeting.contractor || '',
  };
  document.getElementById('hostMainHeader').style.display = 'none';
  document.getElementById('mainWorkspace').style.display = 'none';
  document.getElementById('hostMobileBottomNav').style.display = 'none';
  const gp = document.getElementById('guestSigningPage');
  gp.classList.remove('hidden');
  gp.classList.add('flex');
  gp.style.display = 'flex';
  document.getElementById('btnExitGuestPreview').classList.remove('hidden');
  document.getElementById('guestHeaderDocNo').textContent = `單號：${window.currentMeeting.docNo}`;
  applyGuestMeetingBrief(getCurrentMeetingBriefObject());
  setGuestDeclLang('zh');
  document.getElementById('guestSuccessCard').classList.add('hidden');
  document.getElementById('guestSignFormCard').classList.remove('hidden');
  requestAnimationFrame(() => {
    initGuestCanvas();
    initGuestFullscreenCanvas();
  });
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function exitGuestPreviewMode() {
  window._isInModalGuestPreview = false;
  const gp = document.getElementById('guestSigningPage');
  gp.classList.add('hidden');
  gp.classList.remove('flex');
  gp.style.display = 'none';
  document.getElementById('hostMainHeader').style.display = '';
  document.getElementById('mainWorkspace').style.display = '';
  document.getElementById('hostMobileBottomNav').style.display = '';
  document.getElementById('btnExitGuestPreview').classList.add('hidden');
  switchTab(2);
}

function importOfflineGuestCode() {
  const inp = document.getElementById('offlineGuestCodeInput');
  const raw = (inp?.value || '').trim();
  if (!raw) {
    showToast('請貼上簽名回傳碼', 'error');
    return;
  }
  try {
    if (raw.length > 2200000) throw new Error();
    const cleaned = raw.startsWith('TBM_SIG:') ? raw.slice(8) : raw;
    const sig = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(cleaned), (ch) => ch.charCodeAt(0))));
    const result = acceptIncomingGuestSignature(sig);
    if (result !== 'added') return showToast('回傳碼與本次會議不符、資料不完整或已收過。', 'error');
    inp.value = '';
  } catch (e) {
    showToast('回傳碼格式無效', 'error');
  }
}

// ---- GUEST PAGE HANDLERS ----
function isGuestModeUrl() {
  const p = new URLSearchParams(window.location.search);

  const flag = p.get('g') === '1' || p.get('guest') === '1';
  const docNo = p.get('d') || p.get('docNo');
  return flag;
}

const GUEST_SELF_PROFILES_KEY = 'tbm_guest_self_profiles_v1';
let guestRemoteRoster = [];
let selectedGuestWorkerId='';
function guestSigningIdentity(name,contractor) {
  const matches=guestRemoteRoster.filter(w=>w.name===name && w.contractor===contractor);
  if (matches.length<2) return matches[0] || {name,contractor};
  return matches.find(w=>w.workerId && w.workerId===selectedGuestWorkerId);
}
function guestWorkerKey(w) {
  if (w.ambiguous && w.workerId) return JSON.stringify(['id',w.workerId]);
  return JSON.stringify([String(w.name || '').trim(), String(w.contractor || '').trim()]);
}
function signedGuestKeys(brief, roster) {
  if (Array.isArray(brief.signedWorkerKeys)) return new Set(brief.signedWorkerKeys);
  const names = new Set(Array.isArray(brief.signedNames) ? brief.signedNames : []);
  return new Set(roster.filter(w=>names.has(w.name) && roster.filter(r=>r.name===w.name).length===1).map(guestWorkerKey));
}
let guestSignedNamesSet = new Set();
let guestActiveContractorFilter = '__ALL__';

function loadGuestSelfProfiles() {
  try {
    const raw = JSON.parse(localStorage.getItem(GUEST_SELF_PROFILES_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((p) => p && p.name) : [];
  } catch (e) {
    return [];
  }
}

function saveGuestSelfProfile(name, contractor, role) {
  if (!name) return;
  const cleanCon = contractor && contractor !== '-' ? contractor.trim() : '';
  const cleanRole = (role || '施工人員').trim();
  let list = loadGuestSelfProfiles().filter((p) => !(p.name === name && (p.contractor || '') === cleanCon));
  list.unshift({ name, contractor: cleanCon, role: cleanRole, lastUsedAt: Date.now() });
  list = list.slice(0, 12);
  try {
    localStorage.setItem(GUEST_SELF_PROFILES_KEY, JSON.stringify(list));
  } catch (e) {}
  renderGuestSelfProfiles();
}

function removeGuestSelfProfile(idx) {
  const list = loadGuestSelfProfiles();
  list.splice(idx, 1);
  try {
    localStorage.setItem(GUEST_SELF_PROFILES_KEY, JSON.stringify(list));
  } catch (e) {}
  renderGuestSelfProfiles();
}

function applyGuestWorkerSelection(name, contractor, role, sourceLabel = '', workerId='') {
  const target=guestPageParams?.targetContractor;
  if (sourceLabel==='local' && target && contractor!==target) {
    if (!confirm('這筆記憶資料的廠商與本次指定的「'+target+'」不同。確認本人本次代表「'+target+'」簽名，僅帶入姓名與工種？')) return;
    contractor=target;
  }
  selectedGuestWorkerId=workerId;
  clearGuestCanvas();
  byId('guestRead').checked = false;
  hideOfflineCode();
  document.getElementById('guestInputName').value = name || '';
  if (contractor && contractor !== '-') {
    document.getElementById('guestInputContractor').value = contractor;
  }
  if (role) {
    document.getElementById('guestInputRole').value = role;
  }
  const fsName = document.getElementById('guestFsSignerName');
  if (fsName) fsName.value = name || '';
  renderGuestRosterPicker();
  renderGuestSelfProfiles();
  if (sourceLabel) showToast(`已帶入「${name}」資料，請直接簽名`, 'success');
}

function renderGuestSelfProfiles() {
  const box = document.getElementById('guestSelfProfilesBox');
  const chipsEl = document.getElementById('guestSelfProfilesChips');
  if (!box || !chipsEl) return;
  const list = loadGuestSelfProfiles();
  if (list.length === 0) {
    box.classList.add('hidden');
    return;
  }
  box.classList.remove('hidden');
  const curName = (document.getElementById('guestInputName')?.value || '').trim();
  chipsEl.innerHTML = list
    .map((p, idx) => {
      const active = curName === p.name && byId('guestInputContractor').value.trim() === (p.contractor || '');
      const safeName = eventArg(p.name);
      const safeCon = eventArg(p.contractor || '');
      const safeRole = eventArg(p.role || '施工人員');
      return `
            <div class="inline-flex items-center rounded-lg border text-xs overflow-hidden transition ${
              active
                ? 'bg-slate-900 border-slate-900 text-white'
                : 'bg-white border-amber-300 text-slate-800 hover:border-slate-500'
            }">
                <button type="button" onclick="applyGuestWorkerSelection('${safeName}','${safeCon}','${safeRole}','local')" class="px-2.5 py-1.5 font-bold flex items-center gap-1">
                    <span>${escapeHtml(p.name)}</span>
                    ${p.contractor ? `<span class="text-[0.7rem] opacity-70 font-medium">${escapeHtml(p.contractor)}</span>` : ''}
                </button>
                <button type="button" onclick="removeGuestSelfProfile(${idx})" class="px-1.5 py-1.5 opacity-60 hover:opacity-100 border-l ${active ? 'border-slate-700' : 'border-amber-200'}" title="從此手機移除">✕</button>
            </div>
        `;
    })
    .join('');
}

let guestRosterForceExpandAll = false;

function clearGuestRosterSearch() {
  const inp = document.getElementById('guestRosterSearchInput');
  if (inp) inp.value = '';
  renderGuestRosterPicker();
}

function setGuestRosterContractorFilter(gName) {
  guestActiveContractorFilter = gName || '__ALL__';
  if (gName !== '__ALL__') guestRosterForceExpandAll = false;
  renderGuestRosterPicker();
}

function toggleGuestRosterExpandAll() {
  guestRosterForceExpandAll = !guestRosterForceExpandAll;
  renderGuestRosterPicker();
}

function renderGuestRosterPicker() {
  const box = document.getElementById('guestRosterPickerBox');
  const tabsEl = document.getElementById('guestRosterContractorTabs');
  const listEl = document.getElementById('guestRosterChipsContainer');
  if (!box || !tabsEl || !listEl) return;
  if (!Array.isArray(guestRemoteRoster) || guestRemoteRoster.length === 0) {
    box.classList.add('hidden');
    return;
  }
  box.classList.remove('hidden');

  const groups = new Map();
  guestRemoteRoster.forEach((w) => {
    const gName = w.contractor && w.contractor.trim() ? w.contractor.trim() : '未分類廠商';
    if (!groups.has(gName)) groups.set(gName, []);
    groups.get(gName).push(w);
  });
  const groupNames = Array.from(groups.keys());
  if (guestActiveContractorFilter !== '__ALL__' && !groups.has(guestActiveContractorFilter)) {
    guestActiveContractorFilter = '__ALL__';
  }

  if (groupNames.length > 1) {
    tabsEl.classList.remove('hidden');
    tabsEl.innerHTML = `
            <button type="button" onclick="setGuestRosterContractorFilter('__ALL__')" class="px-2.5 py-1 rounded-full text-[0.72rem] font-bold transition ${
              guestActiveContractorFilter === '__ALL__'
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-600'
            }">全部 (${guestRemoteRoster.length})</button>
            ${groupNames
              .map((g) => {
                const safeG = eventArg(g);
                const active = guestActiveContractorFilter === g;
                return `<button type="button" onclick="setGuestRosterContractorFilter('${safeG}')" class="px-2.5 py-1 rounded-full text-[0.72rem] font-semibold transition ${
                  active ? 'bg-amber-400 text-slate-950 font-bold' : 'bg-white border border-slate-200 text-slate-600'
                }">${escapeHtml(g)} (${groups.get(g).length})</button>`;
              })
              .join('')}
        `;
  } else {
    tabsEl.classList.add('hidden');
    tabsEl.innerHTML = '';
  }

  const kw = (document.getElementById('guestRosterSearchInput')?.value || '').trim().toLowerCase();
  if (
    !kw &&
    guestActiveContractorFilter === '__ALL__' &&
    groupNames.length > 1 &&
    guestRemoteRoster.length > 24 &&
    !guestRosterForceExpandAll
  ) {
    listEl.innerHTML = `
            <div class="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-600">
                <span>名單共 <strong>${guestRemoteRoster.length}</strong> 人，請先點上方廠商或輸入關鍵字搜尋。</span>
                <button type="button" onclick="toggleGuestRosterExpandAll()" class="text-slate-900 font-bold hover:underline shrink-0">展開全部</button>
            </div>
        `;
    return;
  }

  const curName = (document.getElementById('guestInputName')?.value || '').trim();
  const visibleGroups = kw
    ? groupNames
    : guestActiveContractorFilter === '__ALL__'
      ? groupNames
      : [guestActiveContractorFilter];

  const renderedGroups = visibleGroups
    .map((g) => {
      const items = (groups.get(g) || []).filter((w) => {
        if (!kw) return true;
        return (
          (w.name || '').toLowerCase().includes(kw) ||
          (w.contractor || '').toLowerCase().includes(kw) ||
          (w.role || '').toLowerCase().includes(kw)
        );
      });
      if (items.length === 0) return '';
      return `
            <div class="space-y-1">
                <div class="text-[0.72rem] font-bold text-slate-500 flex items-center gap-1">
                    <i class="fa-solid fa-building text-amber-500 text-[0.68rem]"></i>
                    <span>${escapeHtml(g)}</span>
                    <span class="text-slate-400 font-medium">(${items.length})</span>
                </div>
                <div class="flex flex-wrap gap-1.5">
                    ${items
                      .map((w) => {
                        const done = guestSignedNamesSet.has(guestWorkerKey(w));
                        const selected = curName === w.name && byId('guestInputContractor').value.trim() === w.contractor && (!w.ambiguous || selectedGuestWorkerId===w.workerId);
                        const safeName = eventArg(w.name);
                        const safeCon = eventArg(w.contractor || '');
                        const safeRole = eventArg(w.role || '施工人員');
                        let cls = 'bg-white border-slate-200 text-slate-800 hover:border-slate-500';
                        if (selected) cls = 'bg-slate-900 border-slate-900 text-white shadow-sm';
                        else if (done) cls = 'bg-emerald-50 border-emerald-200 text-emerald-800';
                        return `
                            <button type="button" onclick="applyGuestWorkerSelection('${safeName}','${safeCon}','${safeRole}','roster','${eventArg(w.workerId||'')}')" class="px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 transition ${cls}">
                                ${done ? '<i class="fa-solid fa-check text-emerald-600 text-[0.7rem]"></i>' : ''}
                                <span>${escapeHtml(w.name)}${w.ambiguous?(w.unassigned?'・未指定廠商':'・指定廠商'):''}</span>
                                <span class="text-[0.7rem] opacity-65">(${escapeHtml(w.role || '人員')})</span>
                            </button>
                        `;
                      })
                      .join('')}
                </div>
            </div>
        `;
    })
    .filter(Boolean)
    .join('');

  listEl.innerHTML =
    renderedGroups || '<div class="text-xs text-slate-400 py-2 text-center">找不到符合條件的人員</div>';
}

function applyGuestMeetingBrief(b) {
  byId('guestSummary').textContent = b.workSummary || '';
  if (!b) return;
  document.getElementById('guestProjectName').textContent = b.projectName || '現場工安危害告知';
  document.getElementById('guestLocation').textContent = b.location || '-';
  document.getElementById('guestMeetingDate').textContent = `${b.date || ''}${b.time ? ' ' + b.time : ''}`;
  const target=String(b.targetContractor || '').trim();
  const defaultCon=target || String(b.contractor || '').trim();
  if (guestPageParams) {
    guestPageParams.targetContractor=target;
    guestPageParams.contractor=defaultCon;
  }
  document.getElementById('guestDefaultContractor').textContent = defaultCon || '-';
  document.getElementById('guestInputContractor').value = defaultCon;
  document.getElementById('guestHostWeather').textContent = [b.host, b.weather].filter(Boolean).join(' ｜ ') || '-';
  const hazards = b.hazards || [],
    measures = b.measures || [],
    ppe = b.ppe || [];
  document.getElementById('guestHazardCount').textContent = hazards.length;
  document.getElementById('guestMeasureCount').textContent = measures.length;
  document.getElementById('guestHazardsList').innerHTML = hazards
    .map((h, i) => `<li><strong class="text-rose-600 mr-1">${i + 1}.</strong>${escapeHtml(h)}</li>`)
    .join('');
  document.getElementById('guestMeasuresList').innerHTML = measures
    .map((ms, i) => `<li><strong class="text-emerald-600 mr-1">${i + 1}.</strong>${escapeHtml(ms)}</li>`)
    .join('');
  document.getElementById('guestPpeList').innerHTML = ppe
    .map(
      (item) =>
        `<span class="inline-flex items-center gap-1 bg-white border border-slate-200 px-2 py-0.5 rounded-md text-[0.78rem] font-semibold text-slate-800">✓ ${escapeHtml(item)}</span>`
    )
    .join('');
  document.getElementById('guestNotesBox').innerHTML =
    `<strong>現場叮嚀：</strong>${escapeHtml(b.notes || '請全員確實遵守工地安全規定。')}`;

  selectedGuestWorkerId="";
  guestRemoteRoster = Array.isArray(b.roster)
    ? b.roster.filter(
        (w) => typeof w?.name === 'string' && typeof w?.contractor === 'string' && typeof w?.role === 'string'
      )
    : [];
  guestSignedNamesSet = signedGuestKeys(b,guestRemoteRoster);
  guestRosterForceExpandAll = false;
  const meetingCon = defaultCon;
  const hasMatchingCon = meetingCon && guestRemoteRoster.some((w) => (w.contractor || '').trim() === meetingCon);
  guestActiveContractorFilter = hasMatchingCon ? meetingCon : '__ALL__';

  const selfList = loadGuestSelfProfiles();
  if (
    selfList.length > 0 &&
    !document.getElementById('guestInputName').value.trim() &&
    !window._isInModalGuestPreview
  ) {
    const last=selfList[0];
    if (!target || String(last.contractor||'').trim()===target) {
      document.getElementById('guestInputName').value = last.name || '';
      if (!target && last.contractor) document.getElementById('guestInputContractor').value = last.contractor;
      if (last.role) document.getElementById('guestInputRole').value = last.role;
    } else showToast('上次記住的廠商與本次指定廠商不同，請重新選擇人員。','info');
  }
  renderGuestRosterPicker();
  renderGuestSelfProfiles();
}

function setGuestDeclLang(lang) {
  byId('acknowledgement').textContent = {
    zh: '我已了解本次作業的危害與防範對策',
    en: 'I understand the hazards and precautions for this work.',
    vi: 'Tôi đã hiểu các mối nguy và biện pháp phòng ngừa cho công việc này.',
    id: 'Saya memahami bahaya dan tindakan pencegahan untuk pekerjaan ini.',
  }[lang];
  ['zh', 'vi', 'id', 'en'].forEach((l) => {
    const btn = document.getElementById(`gLang-${l}`);
    if (btn)
      btn.className =
        l === lang
          ? 'py-1.5 rounded-lg text-[0.78rem] font-bold bg-slate-900 text-white'
          : 'py-1.5 rounded-lg text-[0.78rem] font-semibold bg-white text-slate-700 border border-amber-200';
  });
  document.getElementById('guestDeclBody').textContent = (
    PASS_AROUND_DECLARATIONS[lang] || PASS_AROUND_DECLARATIONS.zh
  ).body;
}

const GUEST_SIGNED_DOCS_KEY = 'tbm_guest_signed_docs_v2';
function guestSignScope(docNo) {
  return JSON.stringify([docNo,guestPageParams?.revision || '']);
}

function hasGuestSignedDocLocally(docNo, name) {
  if (!docNo || !name) return false;
  try {
    const map = JSON.parse(localStorage.getItem(GUEST_SIGNED_DOCS_KEY) || '{}');
    const list = Array.isArray(map[guestSignScope(docNo)]) ? map[guestSignScope(docNo)] : [];
    return list.includes(name);
  } catch (e) {
    return false;
  }
}

function markGuestSignedDocLocally(docNo, name) {
  if (!docNo || !name) return;
  try {
    const map = JSON.parse(localStorage.getItem(GUEST_SIGNED_DOCS_KEY) || '{}');
    const list = Array.isArray(map[guestSignScope(docNo)]) ? map[guestSignScope(docNo)] : [];
    if (!list.includes(name)) list.push(name);
    map[guestSignScope(docNo)] = list.slice(-80);
    const keys = Object.keys(map);
    if (keys.length > 20) delete map[keys[0]];
    localStorage.setItem(GUEST_SIGNED_DOCS_KEY, JSON.stringify(map));
  } catch (e) {}
}

async function submitGuestSignature(sourceCanvas = null, bypassDuplicateCheck = false) {
  if (!guestPageParams || byId('guestContent').hidden || byId('btnGuestSubmitSig').disabled) return;
  if (!byId('guestRead').checked) {
    showToast('請先確認已了解本次危害與防範對策。', 'error');
    return;
  }
  const targetCanvas = sourceCanvas || guestSigCanvas;
  const hasInk = targetCanvas === guestFsCanvas ? guestFsHasInk : guestHasInk;
  const name = document.getElementById('guestInputName').value.trim();
  const contractor = document.getElementById('guestInputContractor').value.trim() || guestPageParams?.contractor || '-';
  const role = document.getElementById('guestInputRole').value.trim() || '施工人員';
  if (!name) {
    showToast('請先輸入您的姓名！', 'error');
    return;
  }
  if ([name, contractor, role].some((v) => v.length > 120)) return showToast('姓名、廠商或工種過長。', 'error');
  if (!hasInk) {
    showToast('請先親筆簽名！', 'error');
    return;
  }

  const target=guestPageParams.targetContractor;
  if (target && contractor!==target && !confirm('本次指定「'+target+'」，確定代表「'+contractor+'」簽名？')) return;
  const identity=guestSigningIdentity(name,contractor);
  if (!identity) return showToast('有同名人員，請先點選正確的名冊項目再簽名。','error');
  const docNo = guestPageParams?.docNo || '';
  if (
    !bypassDuplicateCheck &&
    !window._isInModalGuestPreview &&
    (hasGuestSignedDocLocally(docNo, guestWorkerKey(identity)) || guestSignedNamesSet.has(guestWorkerKey(identity)))
  ) {
    openConfirmDialog('偵測到重複簽到', `「${name}」在本場次（${docNo}）已經簽過名了，確定要再補簽一次嗎？`, () =>
      submitGuestSignature(sourceCanvas, true)
    );
    return;
  }

  const cropped = cropSignatureCanvasToDataUrl(targetCanvas);

  if (!cropped) return showToast('請清楚簽名後再送出。', 'error');
  const sigRecord = {
    workerId:identity.workerId || '',
    id: retryGuestId || 'gsig_' + Date.now() + '_' + generateMeetingKey(),
    revision: guestPageParams.revision || '',
    docNo: guestPageParams.docNo,
    name,
    contractor,
    role,
    time: getLocalTimeString(),
    signatureDataUrl: cropped,
  };

  const fsBtn = document.getElementById('btnGuestFsSubmitDirect');
  const mainBtn = document.getElementById('btnGuestSubmitSig');
  if (fsBtn) {
    fsBtn.disabled = true;
    fsBtn.textContent = '上傳中...';
  }
  if (mainBtn) mainBtn.disabled = true;
  try {
    if (!window._isInModalGuestPreview) {
      const fresh = await fetchMeetingBriefFromRemote(guestPageParams.api, docNo);
      if (!validBrief(fresh, docNo, guestPageParams.revision) || guestPageParams.content !== briefingKey(fresh) || (target||'')!==String(fresh.targetContractor||'').trim()) {
        if (fresh) {
          hideOfflineCode();
          showToast('會議已更新，請向主持人取得最新連結。', 'error');
        } else showOfflineCode(sigRecord, targetCanvas);
        return;
      }
      const up = await uploadGuestSigToRemote(guestPageParams.api, sigRecord);
      if (!up.ok) {
        showOfflineCode(sigRecord, targetCanvas);
        return;
      }
    }
  } finally {
    if (fsBtn) {
      fsBtn.disabled = false;
      fsBtn.textContent = '直接上傳';
    }
    if (mainBtn) mainBtn.disabled = false;
  }

  hideOfflineCode();
  guestSignedNamesSet.add(guestWorkerKey(identity));
  if (!window._isInModalGuestPreview) {
    markGuestSignedDocLocally(docNo, guestWorkerKey(identity));
    if (document.getElementById('guestRememberMeToggle')?.checked) {
      saveGuestSelfProfile(name, contractor, role);
    }
  }

  renderGuestRosterPicker();
  renderGuestSelfProfiles();
  closeGuestFullscreenSignature();
  document.getElementById('guestSignFormCard').classList.add('hidden');
  document.getElementById('guestSuccessCard').classList.remove('hidden');

  byId('guestSuccessTitle').textContent = window._isInModalGuestPreview
    ? '預覽結束，未寫入簽名'
    : name + '，簽名已送出';
  byId('guestSuccessDesc').textContent = window._isInModalGuestPreview
    ? '本次僅模擬工班畫面。'
    : '請向會議主持人確認已收到本次簽名。';
  document.getElementById('guestReceiptMeta').innerHTML = `
    <div class="flex justify-between"><span class="text-slate-400">簽到單號</span><span class="font-mono font-bold">${escapeHtml(sigRecord.docNo)}</span></div>
    <div class="flex justify-between"><span class="text-slate-400">簽名人員</span><span class="font-bold">${escapeHtml(name)}（${escapeHtml(role)}）</span></div>
    <div class="flex justify-between"><span class="text-slate-400">所屬廠商</span><span class="font-semibold">${escapeHtml(contractor)}</span></div>
    <div class="flex justify-between"><span class="text-slate-400">簽到時間</span><span class="font-mono font-bold tabular-nums">${getLocalDateString()} ${sigRecord.time}</span></div>
`;

  byId('guestSuccessCard').scrollIntoView({ block: 'center' });
}
function resetGuestForNextWorker() {
  selectedGuestWorkerId='';
  hideOfflineCode();
  byId('guestInputContractor').value = guestPageParams?.contractor || '';
  byId('guestInputRole').value = '施工人員';
  byId('guestRememberMeToggle').checked = false;
  document.getElementById('guestInputName').value = '';
  byId('guestRead').checked = false;
  clearGuestCanvas();
  renderGuestRosterPicker();
  renderGuestSelfProfiles();
  document.getElementById('guestSuccessCard').classList.add('hidden');
  document.getElementById('guestSignFormCard').classList.remove('hidden');
  requestAnimationFrame(() => resizeCanvasPreserveInk(guestSigCanvas, guestSigCtx));
}

// Only available after the guest has received and acknowledged the actual briefing.
let retryGuestId = null;
function hideOfflineCode() {
  retryGuestId = null;
  byId('guestOfflineCodeBox').classList.add('hidden');
  byId('guestOfflineCodeText').value = '';
}
function showOfflineCode(signature, canvas) {
  if (canvas === guestFsCanvas) confirmGuestFullscreenToPreview();
  const bytes = new TextEncoder().encode(JSON.stringify(signature));
  let raw = '';
  for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  byId('guestOfflineCodeText').value = 'TBM_SIG:' + btoa(raw);
  retryGuestId = signature.id;
  byId('guestOfflineCodeBox').classList.remove('hidden');
  byId('guestOfflineCodeBox').scrollIntoView({ block: 'center' });
  showToast('無法確認送達。請重試或交由主持人匯入回傳碼。', 'error');
}
async function copyGuestOfflineCode() {
  if (await copyTextSafe(byId('guestOfflineCodeText').value))
    showToast('已複製回傳碼。請只交給本場主持人。', 'success');
}
