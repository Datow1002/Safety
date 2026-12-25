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
// publishBrief() is implemented with AES-256-GCM E2EE in src/crypto.js.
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
  const availableSet = new Set(contractors);
  if (!Array.isArray(m.shareRosterContractors)) {
    const curC = String(m.contractor || '').trim();
    m.shareRosterContractors = curC && availableSet.has(curC) ? [curC] : contractors.slice();
  } else {
    m.shareRosterContractors = m.shareRosterContractors.filter((c) => availableSet.has(c));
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
  const availableSet = new Set(contractors);
  const base = Array.isArray(m.shareRosterContractors)
    ? m.shareRosterContractors.filter((c) => availableSet.has(c))
    : contractors;
  const next = new Set(base);
  if (checked && availableSet.has(name)) next.add(name);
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

// pullGuestSigsFromRemote() is implemented with AES-256-GCM E2EE in src/crypto.js.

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
  const prior=m.signatures.find(s=>s.id===sig.id);
  if (prior) return prior.name===sig.name.trim() && prior.signatureDataUrl===sig.signatureDataUrl &&
    prior.contractor===(sig.contractor||m.contractor||'-') ? 'duplicate' : false;
  const person = {
    name: sig.name.trim(),
    contractor: sig.contractor || m.contractor || '-',
    role: sig.role || '施工人員',
  };
  m.isDefaultUnmodified = false;
  m.signatures.push({
    ...person,
    workerId:typeof sig.workerId==='string'?sig.workerId:'',
    id: sig.id,
    signatureDataUrl: sig.signatureDataUrl,
    time: sig.time || getLocalTimeString(),
  });
  autoRememberWorker({...person,contractor: person.contractor === '-' ? '' : person.contractor});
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
// startGuestPage() is implemented with AES-256-GCM E2EE in src/crypto.js.
