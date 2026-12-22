let relayAttempt = 0,
  relayReady = false;
function relayEndpoint() {
  return normalizeRemoteRelayUrl(EMBEDDED_REMOTE_RELAY_URL);
}
function setConnection(prefix, text, state) {
  byId(prefix + 'Text').textContent = text;
  byId(prefix === 'guestConn' ? 'guestConnBanner' : 'qrRelayStatusBanner').dataset.state = state;
}
function allowGuestLinks(enabled) {
  relayReady = enabled;
  for (const btn of document.querySelectorAll('#guestQrModal [onclick^="copyGuest"]')) btn.disabled = !enabled;
}
function briefingKey(m) {
  return JSON.stringify([
    m.projectName,
    m.location,
    m.date,
    m.time,
    m.weather,
    m.contractor,
    m.host,
    m.workSummary,
    m.hazards,
    m.measures,
    m.ppe,
    m.notes,
    m.preChecks,
    m.notApplicable || [],
  ]);
}
function openGuestQrModal() {
  const m = window.currentMeeting;
  const issue = meetingAudit(m).briefing;
  if (issue) {
    jumpToAuditTarget(issue.key);
    return showToast(issue.detail, 'error');
  }
  byId('allowGuestRosterPickToggle').checked = !!m.shareRoster;
  renderGuestRosterContractorFilters();
  byId('guestQrModal').classList.remove('hidden');
  byId('guestQrModal').classList.add('flex');
  publishBrief();
}
async function publishBrief() {
  const m = window.currentMeeting;
  const attempt = ++relayAttempt;
  allowGuestLinks(false);
  clearInterval(hostRemotePollTimer);
  byId('qrProjectTitle').textContent = m.projectName;
  byId('qrDocNoTag').textContent = m.docNo;
  renderQrModalSignedChips();
  const box = byId('guestQrCodeBox');
  box.textContent = '正在準備簽名連結…';
  setConnection('qrRelayStatus', '正在確認雲端收件…', 'waiting');
  const unavailable = (message) => {
    box.textContent = message;
    setConnection('qrRelayStatus', '尚未連線，請用本機簽名', 'error');
  };
  if (!/^https?:$/.test(location.protocol)) return unavailable('請從正式網站開啟，才能使用跨裝置掃碼。');
  if (!m.relayRevision || m.relayBasis !== briefingKey(m)) {
    m.relayRevision = generateMeetingKey();
    m.relayBasis = briefingKey(m);
  }
  m.shareRoster = byId('allowGuestRosterPickToggle').checked;
  persistAllStateImmediately(true);
  const rosterSwitch = byId('allowGuestRosterPickToggle');
  rosterSwitch.disabled = true;
  const ok = await pushMeetingBriefToRemote(relayEndpoint());
  rosterSwitch.disabled = false;
  if (attempt !== relayAttempt || m !== window.currentMeeting) return;
  if (!ok) return unavailable('發佈失敗。請檢查網路與資料庫權限，按同步重試。');
  const result = await pullGuestSigsFromRemote(true);
  if (attempt !== relayAttempt || m !== window.currentMeeting) return;
  if (result === null) return unavailable('無法讀取工班簽名，請按同步重試。');
  try {
    renderGuestQrCodeNow();
    allowGuestLinks(true);
    setConnection('qrRelayStatus', '會議已發佈，正在收件', 'ok');
    hostRemotePollTimer = setInterval(() => pullGuestSigsFromRemote(true), 5000);
  } catch {
    unavailable('無法產生 QR Code，請改用現場連簽。');
  }
}
function getAvailableRosterContractors() {
  const m = window.currentMeeting || {};
  const list = (window.workerRoster || [])
    .map((w) => String(w?.contractor || '').trim() || String(m.contractor || '').trim() || '未分類廠商')
    .filter(Boolean);
  return Array.from(new Set(list));
}
function renderGuestRosterContractorFilters() {
  const wrap = byId('guestRosterContractorsWrap');
  const box = byId('guestRosterContractorsList');
  const toggle = byId('allowGuestRosterPickToggle');
  if (!wrap || !box || !toggle) return;
  if (!toggle.checked) {
    wrap.classList.add('hidden');
    return;
  }
  const m = window.currentMeeting || {};
  const contractors = getAvailableRosterContractors();
  wrap.classList.remove('hidden');
  if (!contractors.length) {
    box.innerHTML = '<span class="text-[0.72rem] text-slate-400">目前名冊尚無人員資料</span>';
    return;
  }
  if (!Array.isArray(m.shareRosterContractors)) {
    const curC = String(m.contractor || '').trim();
    m.shareRosterContractors = curC && contractors.includes(curC) ? [curC] : contractors.slice();
  }
  const selectedSet = new Set(m.shareRosterContractors);
  box.innerHTML = contractors
    .map((name) => {
      const checked = selectedSet.has(name);
      const count = (window.workerRoster || []).filter(
        (w) => (String(w?.contractor || '').trim() || String(m.contractor || '').trim() || '未分類廠商') === name
      ).length;
      const safeAttr = typeof eventArg === 'function' ? eventArg(name) : String(name).replace(/'/g, "\\'");
      return `<label class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[0.72rem] font-semibold cursor-pointer transition ${
        checked ? 'bg-teal-50 border-teal-600 text-teal-900' : 'bg-white border-slate-200 text-slate-600'
      }"><input type="checkbox" ${checked ? 'checked' : ''} onchange="toggleGuestRosterContractor('${safeAttr}', this.checked)" class="rounded border-slate-300 text-teal-700 w-3.5 h-3.5"><span>${escapeHtml(name)}</span><span class="text-[0.68rem] opacity-70">(${count})</span></label>`;
    })
    .join('');
}
function toggleGuestRosterContractor(name, checked) {
  const m = window.currentMeeting;
  if (!m) return;
  const contractors = getAvailableRosterContractors();
  const next = new Set(Array.isArray(m.shareRosterContractors) ? m.shareRosterContractors : contractors);
  if (checked) next.add(name);
  else next.delete(name);
  m.shareRosterContractors = Array.from(next);
  renderGuestRosterContractorFilters();
  publishBrief();
}
function setAllGuestRosterContractors(selectAll) {
  const m = window.currentMeeting;
  if (!m) return;
  m.shareRosterContractors = selectAll ? getAvailableRosterContractors() : [];
  renderGuestRosterContractorFilters();
  publishBrief();
}
function onToggleAllowGuestRosterPick() {
  renderGuestRosterContractorFilters();
  publishBrief();
}
function getAllowGuestRosterPick() {
  return byId('allowGuestRosterPickToggle').checked;
}

async function pullGuestSigsFromRemote(silent = false) {
  const m = window.currentMeeting;
  const revision = m?.relayRevision;
  const docNo = m?.docNo;
  const url = relayEndpoint();
  if (!docNo || !url || (m.relayBasis && m.relayBasis !== briefingKey(m))) {
    if (!silent) showToast('本單尚未發佈，請開啟工班掃碼。', 'info');
    return null;
  }
  try {
    const res = await fetch(`${url}/tbm_sigs/${encodeURIComponent(sanitizeRemoteDocKey(docNo))}.json`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) throw Error();
    const data = await res.json();
    if (window.currentMeeting !== m || m.docNo !== docNo || revision !== m.relayRevision) return null;
    let count = 0;
    for (const sig of Object.values(data || {})) {
      if (acceptIncomingGuestSignature(sig, true) === 'added') count++;
    }
    if (count) {
      renderRosterChips();
      renderSignedWorkersList();
      renderQrModalSignedChips();
      persistAllStateImmediately(true);
    }
    if (relayReady) setConnection('qrRelayStatus', '收件正常 · ' + getLocalTimeString(), 'ok');
    if (count || !silent) showToast(`新增 ${count} 筆工班簽名，共 ${m.signatures.length} 筆。`, 'success');
    return count;
  } catch {
    if (relayReady) setConnection('qrRelayStatus', '收件中斷，正在重試', 'error');
    if (!silent) showToast('無法接收簽名，請檢查網路。', 'error');
    return null;
  }
}

function acceptIncomingGuestSignature(sig, silent = false) {
  const m = window.currentMeeting;
  if (
    !m ||
    !sig ||
    sig.docNo !== m.docNo ||
    (sig.revision || '') !== (m.relayRevision || '') ||
    !/^gsig_[a-zA-Z0-9_-]{1,100}$/.test(sig.id) ||
    typeof sig.id !== 'string' ||
    !['name', 'contractor', 'role', 'time'].every(
      (k) => typeof (sig[k] ?? '') === 'string' && (sig[k] || '').length <= 120
    ) ||
    !sig.name?.trim() ||
    !imageSource(sig.signatureDataUrl) ||
    sig.signatureDataUrl.length > 1500000 ||
    (m.relayBasis && m.relayBasis !== briefingKey(m))
  )
    return false;
  if (m.deletedSignatureIds?.includes(sig.id)) return 'deleted';
  if (m.signatures.some((s) => s.id === sig.id)) return 'duplicate';
  const person = {
    name: sig.name.trim(),
    contractor: sig.contractor || m.contractor || '-',
    role: sig.role || '施工人員',
  };
  m.isDefaultUnmodified = false;
  m.signatures.push({
    ...person,
    id: sig.id,
    signatureDataUrl: sig.signatureDataUrl,
    time: sig.time || getLocalTimeString(),
  });
  if (byId('autoSaveWorkerToRoster').checked && !window.workerRoster.some((w) => workerKey(w) === workerKey(person))) {
    window.workerRoster.push(person);
    if (typeof loadDeletedWorkerKeys === 'function' && typeof saveDeletedWorkerKeys === 'function') {
      const dk = workerKey(person);
      const del = loadDeletedWorkerKeys();
      if (del.includes(dk)) saveDeletedWorkerKeys(del.filter((k) => k !== dk));
    }
  }
  if (!silent) {
    renderRosterChips();
    renderSignedWorkersList();
    renderQrModalSignedChips();
    persistAllStateImmediately(true);
    showToast('收到 ' + person.name + ' 的簽名。', 'success');
  }
  return 'added';
}

function validBrief(brief, docNo, revision) {
  return (
    brief &&
    brief.docNo === docNo &&
    (brief.revision || '') === revision &&
    ['projectName', 'location', 'workSummary', 'date', 'time', 'contractor', 'host'].every(
      (k) => typeof brief[k] === 'string' && brief[k].trim()
    ) &&
    ['hazards', 'measures'].every(
      (k) => Array.isArray(brief[k]) && brief[k].length && brief[k].every((i) => typeof i === 'string' && i.trim())
    ) &&
    (!brief.ppe || (Array.isArray(brief.ppe) && brief.ppe.every((i) => typeof i === 'string')))
  );
}
async function startGuestPage() {
  for (const id of ['hostMainHeader', 'mainWorkspace', 'hostMobileBottomNav']) byId(id).style.display = 'none';
  byId('guestSigningPage').classList.remove('hidden');
  byId('guestSigningPage').classList.add('flex');
  const p = new URLSearchParams(location.search);
  const docNo = p.get('d') || p.get('docNo') || '';
  const revision = p.get('r') || '';
  const api = relayEndpoint();
  for (const id of ['guestInputName', 'guestInputContractor', 'guestInputRole', 'guestFsSignerName']) {
    byId(id).addEventListener('input', hideOfflineCode);
  }
  byId('guestHeaderDocNo').textContent = '單號 ' + docNo;
  byId('guestContent').hidden = true;
  document.querySelector('a[href="#guestSignFormCard"]').hidden = true;
  setConnection('guestConn', '正在讀取本次危害告知…', 'waiting');
  try {
    if (!/^[A-Za-z0-9_-]{4,80}$/.test(docNo) || (p.has('api') && normalizeRemoteRelayUrl(p.get('api')) !== api))
      throw Error();
    const brief = await fetchMeetingBriefFromRemote(api, docNo);
    if (!validBrief(brief, docNo, revision)) throw Error();
    guestPageParams = { docNo, api, revision, contractor: brief.contractor, content: briefingKey(brief) };
    applyGuestMeetingBrief(brief);
    setGuestDeclLang('zh');
    byId('guestContent').hidden = false;
    document.querySelector('a[href="#guestSignFormCard"]').hidden = false;
    setConnection('guestConn', '已讀取本次會議，請逐項確認後親筆簽名。', 'ok');
    initGuestCanvas();
    initGuestFullscreenCanvas();
    const refresh = () => {
      if (!byId('guestFullscreenModal').classList.contains('hidden')) syncFullscreenModalViewport();
      else resizeCanvasPreserveInk(guestSigCanvas, guestSigCtx);
    };
    window.visualViewport?.addEventListener('resize', refresh);
    window.visualViewport?.addEventListener('scroll', refresh);
    window.addEventListener('resize', refresh);
  } catch {
    byId('guestContent').hidden = true;
    setConnection('guestConn', '無法核對本次會議，暫停簽名。請重試或向主持人取得最新連結。', 'error');
    byId('guestRetry').hidden = false;
  }
}
