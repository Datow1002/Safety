function getRosterGroupName(w) {
  return w && w.contractor && w.contractor.trim() ? w.contractor.trim() : '未分類廠商';
}

function getGroupedWorkerRoster() {
  const groups = new Map();
  (window.workerRoster || []).forEach((w, idx) => {
    const gName = getRosterGroupName(w);
    if (!groups.has(gName)) groups.set(gName, []);
    groups.get(gName).push({ w, idx });
  });
  return groups;
}

window.rosterGroupMode = window.rosterGroupMode || 'grouped';

function toggleRosterGroupMode() {
  window.rosterGroupMode = window.rosterGroupMode === 'grouped' ? 'flat' : 'grouped';
  updateRosterGroupModeButton();
  renderRosterChips();
}

function updateRosterGroupModeButton() {
  const btn = document.getElementById('rosterGroupModeBtn');
  const lbl = document.getElementById('rosterGroupModeLabel');
  if (!btn || !lbl) return;
  if (window.rosterGroupMode === 'grouped') {
    lbl.textContent = '廠商分類模式';
    btn.className =
      'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[0.72rem] font-bold bg-amber-100 text-amber-900 border border-amber-300/80 hover:bg-amber-200 transition';
  } else {
    lbl.textContent = '全部平鋪模式';
    btn.className =
      'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[0.72rem] font-semibold bg-slate-100 text-slate-600 border border-slate-200 hover:bg-slate-200 transition';
  }
}

window.hostRosterForceExpandAll = false;

function clearHostRosterSearch() {
  const inp = document.getElementById('hostRosterSearchInput');
  if (inp) inp.value = '';
  renderRosterChips();
}

function setRosterContractorFilter(groupName) {
  window.activeRosterContractorFilter = groupName || '__ALL__';
  if (groupName !== '__ALL__') window.hostRosterForceExpandAll = false;
  renderRosterChips();
}

function toggleHostRosterExpandAll() {
  window.hostRosterForceExpandAll = !window.hostRosterForceExpandAll;
  renderRosterChips();
}

function updateRosterContractorSuggestions() {
  const dl = document.getElementById('rosterContractorSuggestions');
  if (!dl) return;
  const set = new Set();
  if (window.currentMeeting?.contractor) set.add(window.currentMeeting.contractor.trim());
  if (window.brandProfile?.defaultContractor) set.add(window.brandProfile.defaultContractor.trim());
  (window.workerRoster || []).forEach((w) => {
    if (w && w.contractor && w.contractor.trim()) set.add(w.contractor.trim());
  });
  dl.innerHTML = Array.from(set)
    .filter(Boolean)
    .map((c) => `<option value="${escapeHtml(c)}"></option>`)
    .join('');
}

function rosterIdentityLabel(w) {
  if (!window.workerRoster.some(r=>r!==w && workerKey(r)===workerKey(w))) return '';
  return w.contractor?'・指定廠商':'・未指定廠商';
}
function isRosterWorkerSigned(w) {
  const key=workerKey(w);
  return window.currentMeeting.signatures.some(s=>s.workerId ? s.workerId===w.workerId && workerKey(s)===key :
    workerKey(s)===key && window.workerRoster.filter(r=>workerKey(r)===key).length===1);
}
function renderRosterChips() {
  const container = document.getElementById('workerRosterChips');
  const searchWrap = document.getElementById('hostRosterSearchWrap');
  if (!container) return;

  if (window.workerRoster.length === 0) {
    if (searchWrap) searchWrap.classList.add('hidden');
    container.innerHTML =
      '<span class="text-xs text-slate-400">尚無常用人員，點擊「管理名冊」新增，或簽名時自動存入。</span>';
    return;
  }
  if (searchWrap) searchWrap.classList.toggle('hidden', window.workerRoster.length < 6);
  const kw = (document.getElementById('hostRosterSearchInput')?.value || '').trim().toLowerCase();
  const groups = getGroupedWorkerRoster();
  const groupNames = Array.from(groups.keys());
  if (window.activeRosterContractorFilter !== '__ALL__' && !groups.has(window.activeRosterContractorFilter)) {
    window.activeRosterContractorFilter = '__ALL__';
  }

  const filterBarHtml =
    groupNames.length > 1
      ? `
        <div class="w-full flex flex-wrap items-center gap-1.5 pb-2 mb-1 border-b border-slate-100">
            <button type="button" onclick="setRosterContractorFilter('__ALL__')" class="px-2.5 py-1 rounded-full text-[0.72rem] font-bold transition ${
              window.activeRosterContractorFilter === '__ALL__'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }">全部廠商 (${window.workerRoster.length})</button>
            ${groupNames
              .map((g) => {
                const active = window.activeRosterContractorFilter === g;
                const safeG = eventArg(g);
                return `<button type="button" onclick="setRosterContractorFilter('${safeG}')" class="px-2.5 py-1 rounded-full text-[0.72rem] font-semibold transition ${
                  active
                    ? 'bg-amber-400 text-slate-950 font-bold shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }">${escapeHtml(g)} (${groups.get(g).length})</button>`;
              })
              .join('')}
        </div>
    `
      : '';

  const renderChip = ({ w, idx }) => {
    const done = isRosterWorkerSigned(w);
    return `
            <div class="inline-flex items-center rounded-lg border text-xs overflow-hidden transition ${
              done
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-white border-slate-200 text-slate-800 hover:border-slate-400'
            }">
                <button type="button" onclick="selectWorkerForSigning(${idx}, false)" class="px-2.5 py-1.5 font-semibold flex items-center gap-1">
                    ${done ? '<i class="fa-solid fa-check text-emerald-600 text-[0.72rem]"></i>' : ''}
                    <span>${escapeHtml(w.name)}${rosterIdentityLabel(w)}</span>
                    <span class="text-[0.72rem] text-slate-400">(${escapeHtml(w.role || '人員')})</span>
                </button>
                <button type="button" onclick="openEditRosterWorker(${idx})" class="px-2 py-1.5 text-slate-400 hover:bg-amber-50 hover:text-amber-700 border-l border-slate-200/80" title="編輯此人員">
                    <i class="fa-solid fa-pen text-[0.68rem]"></i>
                </button>
                <button type="button" onclick="deleteWorkerFromRoster(${idx})" class="px-2 py-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 border-l border-slate-200/80" title="刪除">✕</button>
            </div>
        `;
  };

  updateRosterGroupModeButton();

  const matchesKw = ({ w }) => {
    if (!kw) return true;
    return (
      (w.name || '').toLowerCase().includes(kw) ||
      (w.contractor || '').toLowerCase().includes(kw) ||
      (w.role || '').toLowerCase().includes(kw)
    );
  };

  if (window.rosterGroupMode === 'flat') {
    const allItems = (window.workerRoster || []).map((w, idx) => ({ w, idx })).filter(matchesKw);
    container.innerHTML =
      allItems.length > 0
        ? `<div class="flex flex-wrap gap-1.5 max-h-60 overflow-y-auto pr-0.5">${allItems.map(renderChip).join('')}</div>`
        : '<div class="text-xs text-slate-400 py-2">找不到符合搜尋關鍵字的人員</div>';
    return;
  }

  if (
    !kw &&
    window.activeRosterContractorFilter === '__ALL__' &&
    groupNames.length > 1 &&
    window.workerRoster.length > 24 &&
    !window.hostRosterForceExpandAll
  ) {
    container.innerHTML = `
            <div class="w-full space-y-2.5">
                ${filterBarHtml}
                <div class="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2 text-xs text-slate-600">
                    <span>名冊共 <strong>${window.workerRoster.length}</strong> 人（${groupNames.length} 家廠商），請點上方廠商展開或輸入關鍵字搜尋。</span>
                    <button type="button" onclick="toggleHostRosterExpandAll()" class="text-slate-900 font-bold hover:underline shrink-0">全部展開</button>
                </div>
            </div>
        `;
    return;
  }

  const visibleGroups = kw
    ? groupNames
    : window.activeRosterContractorFilter === '__ALL__'
      ? groupNames
      : [window.activeRosterContractorFilter];

  const groupedBodyHtml = visibleGroups
    .map((g) => {
      const items = (groups.get(g) || []).filter(matchesKw);
      if (items.length === 0) return '';
      return `
            <div class="w-full space-y-1.5">
                <div class="flex items-center gap-1.5 text-[0.72rem] font-bold text-slate-500">
                    <i class="fa-solid fa-building text-amber-500 text-[0.68rem]"></i>
                    <span>${escapeHtml(g)}</span>
                    <span class="text-slate-400 font-medium">(${items.length} 人)</span>
                </div>
                <div class="flex flex-wrap gap-1.5">
                    ${items.map(renderChip).join('')}
                </div>
            </div>
        `;
    })
    .filter(Boolean)
    .join('');

  const collapseHint =
    !kw &&
    window.hostRosterForceExpandAll &&
    window.workerRoster.length > 24 &&
    window.activeRosterContractorFilter === '__ALL__'
      ? '<div class="text-right"><button type="button" onclick="toggleHostRosterExpandAll()" class="text-[0.72rem] font-bold text-slate-500 hover:text-slate-900">收合名單</button></div>'
      : '';

  container.innerHTML = `<div class="w-full space-y-2.5">${filterBarHtml}${groupedBodyHtml || '<div class="text-xs text-slate-400 py-2">找不到符合搜尋關鍵字的人員</div>'}${collapseHint}</div>`;
}

function renderFullscreenRosterStrip() {
  const strip = document.getElementById('fsRosterStrip');
  if (!strip) return;
  strip.hidden = !window.workerRoster.length;

  const groups = getGroupedWorkerRoster();
  const showGroupTag = groups.size > 1;
  const ordered = [];
  groups.forEach((items, gName) => items.forEach((it) => ordered.push({ ...it, gName })));
  strip.innerHTML =
    '<span class="text-[0.78rem] font-semibold text-slate-400 shrink-0 mr-1">點名：</span>' +
    ordered
      .map(({ w, idx, gName }) => {
        const done = isRosterWorkerSigned(w);
        return `
                <button type="button" onclick="selectWorkerForSigning(${idx}, true)" class="shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                  done
                    ? 'bg-emerald-900/50 border-emerald-500/50 text-emerald-300'
                    : 'bg-slate-800 hover:bg-amber-400 hover:text-slate-950 border-slate-700 text-white'
                }">${done ? '✓ ' : ''}${escapeHtml(w.name)}${rosterIdentityLabel(w)}${showGroupTag ? ` <span class="opacity-65 text-[0.68rem]">[${escapeHtml(gName.slice(0, 4))}]</span>` : ''}</button>
            `;
      })
      .join('');
}

// A roster belongs to the workspace. A blank contractor stays blank across meetings.
const rosterKey = w => JSON.stringify([String(w.name || '').trim(), String(w.contractor || '').trim()]);
const rosterStorageKey = owner => 'tbm_roster_v2_' + encodeURIComponent(owner || 'local');
let rosterOwner = null;
let rosterRemoved = new Map();
function rosterEntry(w) {
  const name = String(w.name || '').trim(), contractor = String(w.contractor || '').trim();
  return {name,contractor,role:String(w.role || '施工人員'),
    workerId:w.workerId || 'legacy-' + sha256HexSync(rosterKey(w)),
    changedAt:Number(w.changedAt) || 0, restoredAt:Number(w.restoredAt) || 0};
}
function rosterSnapshot() {
  return {rosterOwner, workerRoster:window.workerRoster.map(w=>({...w})), rosterRemoved:Object.fromEntries(rosterRemoved)};
}
function saveRosterState() {
  if (rosterOwner === null) rosterOwner = getLocalWorkspaceOwnerEmail();
  if (rosterOwner !== getLocalWorkspaceOwnerEmail()) return;
  try { localStorage.setItem(rosterStorageKey(rosterOwner),JSON.stringify(rosterSnapshot())); } catch {}
}
function mergeRoster(data, persist = true) {
  if (!data || data.meeting || data.docNo || (data.rosterOwner && data.rosterOwner!==rosterOwner)) return;
  const editing = window.workerRoster[window.editingRosterIdx];
  const incoming = new Map(Object.entries(data.rosterRemoved || {}));
  for (const k of Array.isArray(data.deletedWorkerKeys) ? data.deletedWorkerKeys : []) {
    if (typeof k !== 'string') continue;
    if (!incoming.has(k)) incoming.set(k,1);
    // v1 substituted the current meeting contractor for blank entries.
    try {
      const pair=JSON.parse(k);
      if (data.fromLegacyStorage && Array.isArray(pair) && pair[0]) incoming.set('legacy:'+pair[0],1);
    } catch {}
  }
  for (const [key,at] of incoming) {
    if (Number.isSafeInteger(at) && at>0) rosterRemoved.set(key,Math.max(at,rosterRemoved.get(key)||0));
  }
  const byId = new Map(), byKey = new Map();
  const candidates = [...window.workerRoster,...(Array.isArray(data.workerRoster)?data.workerRoster:[])];
  for (const raw of candidates) {
    if (typeof raw?.name !== 'string' || !raw.name.trim()) continue;
    const w=rosterEntry(raw), key=rosterKey(w);
    // Never revive a deleted identity through an offline rename.
    if (rosterRemoved.has('id:'+w.workerId)) continue;
    if (!w.contractor && !w.restoredAt && rosterRemoved.has('legacy:'+w.name)) continue;
    const removed=rosterRemoved.get(key);
    if (removed && removed>=w.restoredAt) continue;
    const prior=byId.get(w.workerId);
    if (!prior || prior.changedAt<w.changedAt) byId.set(w.workerId,w);
  }
  for (const w of byId.values()) {
    const key=rosterKey(w), prior=byKey.get(key);
    if (!prior || prior.changedAt<w.changedAt) byKey.set(key,w);
  }
  window.workerRoster=[...byKey.values()];
  if (editing) {
    const nextIndex=window.workerRoster.findIndex(w=>w.workerId===editing.workerId);
    if (nextIndex<0 || window.workerRoster[nextIndex].changedAt!==editing.changedAt) {
      cancelEditRosterWorker();
      showToast('名冊已在別處變更，請重新選擇人員。','info');
    } else window.editingRosterIdx=nextIndex;
  }
  if (persist) saveRosterState();
}
function initRoster(bundle) {
  rosterOwner=getLocalWorkspaceOwnerEmail();
  rosterRemoved=new Map();
  if (bundle?.rosterOwner && bundle.rosterOwner!==rosterOwner) {
    window.workerRoster=[];
    bundle=null;
  }
  let saved,legacy;
  try {
    saved=JSON.parse(localStorage.getItem(rosterStorageKey(rosterOwner)) || 'null');
    legacy=JSON.parse(localStorage.getItem('tbm_deleted_worker_keys_v1') || '[]');
  } catch {}
  // Read both sources before persisting the combined state, even on first migration.
  mergeRoster({rosterRemoved:bundle?.rosterRemoved,fromLegacyStorage:true,deletedWorkerKeys:legacy},false);
  if (saved) mergeRoster(saved,false);
  saveRosterState();
  try {
    if (localStorage.getItem(rosterStorageKey(rosterOwner))) localStorage.removeItem('tbm_deleted_worker_keys_v1');
  } catch {}
}
function moveRosterOwner(email) {
  const owner=String(email||'').trim().toLowerCase();
  if (rosterOwner===owner) return;
  const initial=rosterOwner==='' ? rosterSnapshot() : null;
  window.workerRoster=[];
  initRoster();
  if (initial) {
    mergeRoster(initial);
    try {localStorage.removeItem(rosterStorageKey(''));} catch {}
  }
}
function resetRosterWorkspace() {
  window.workerRoster=[];
  rosterOwner=null;
  rosterRemoved=new Map();
  window.editingRosterIdx=-1;
  try {
    localStorage.removeItem('tbm_deleted_worker_keys_v1');
    localStorage.removeItem(rosterStorageKey(''));
  } catch {}
}
function rememberRosterRemoval(w) {
  const key=rosterKey(w);
  rosterRemoved.set(key,Math.max(Date.now(),(w.changedAt||0)+1,(w.restoredAt||0)+1,(rosterRemoved.get(key)||0)+1));
}
function writeRosterPerson(person, prior=null) {
  const key=rosterKey(person);
  if (prior && rosterKey(prior)!==key) rememberRosterRemoval(prior);
  const stamp=Math.max(Date.now(),(prior?.changedAt||0)+1,(rosterRemoved.get(key)||0)+1);
  return rosterEntry({...person,workerId:prior?.workerId || crypto.randomUUID?.() || generateMeetingKey(),changedAt:stamp,restoredAt:stamp});
}
function autoRememberWorker(person) {
  if (!byId('autoSaveWorkerToRoster')?.checked) return;
  const key=rosterKey(person);
  if (window.workerRoster.some(w=>rosterKey(w)===key || workerKey(w)===workerKey(person))) return;
  if ((!person.contractor && rosterRemoved.has("legacy:"+person.name)) || rosterRemoved.has(key) || rosterRemoved.has(rosterKey({name:person.name}))) return;
  window.workerRoster.push(rosterEntry({...person,workerId:crypto.randomUUID?.() || generateMeetingKey(),changedAt:Date.now()}));
  saveRosterState();
  if (typeof scheduleRosterCloudSync === 'function') scheduleRosterCloudSync();
}

function deleteWorkerFromRoster(idx) {
  const w = window.workerRoster[idx];
  if (!w) return;
  if (window.editingRosterIdx === idx) cancelEditRosterWorker();
  else if (window.editingRosterIdx > idx) window.editingRosterIdx--;
  rememberRosterRemoval(w);
  if (w.workerId) rosterRemoved.set("id:"+w.workerId,rosterRemoved.get(rosterKey(w)));
  window.workerRoster.splice(idx, 1);
  saveRosterState();
  if (typeof scheduleRosterCloudSync === 'function') scheduleRosterCloudSync();
  renderFullscreenRosterStrip();
  renderRosterChips();
  renderRosterModalList();
  persistAllStateImmediately(true,true);
  showToast(`已移除常用人員：${w.name}`, 'info');
}

function openEditRosterWorker(idx) {
  const w = window.workerRoster[idx];
  if (!w) return;
  window.editingRosterIdx = idx;
  const modal = document.getElementById('rosterModal');
  if (modal.classList.contains('hidden')) {
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }
  updateRosterContractorSuggestions();
  document.getElementById('newRosterName').value = w.name || '';
  document.getElementById('newRosterContractor').value = w.contractor || '';
  document.getElementById('newRosterRole').value = w.role || '施工人員';
  const titleEl = document.getElementById('rosterFormTitle');
  const btnEl = document.getElementById('rosterSubmitBtn');
  const cancelBtn = document.getElementById('cancelEditRosterBtn');
  const boxEl = document.getElementById('rosterFormBox');
  if (titleEl) titleEl.textContent = `編輯常用人員：${w.name}`;
  if (btnEl) {
    btnEl.innerHTML = '<i class="fa-solid fa-check text-slate-950 mr-1"></i>儲存變更';
    btnEl.className =
      'w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2.5 rounded-xl text-xs transition';
  }
  if (cancelBtn) cancelBtn.classList.remove('hidden');
  if (boxEl) boxEl.className = 'bg-amber-50/70 border border-amber-300 rounded-2xl p-3.5 space-y-2.5 transition';
  renderRosterModalList();
  setTimeout(() => document.getElementById('newRosterName')?.focus(), 60);
}

function cancelEditRosterWorker() {
  window.editingRosterIdx = -1;
  const nameEl = document.getElementById('newRosterName');
  const conEl = document.getElementById('newRosterContractor');
  const roleEl = document.getElementById('newRosterRole');
  const titleEl = document.getElementById('rosterFormTitle');
  const btnEl = document.getElementById('rosterSubmitBtn');
  const cancelBtn = document.getElementById('cancelEditRosterBtn');
  const boxEl = document.getElementById('rosterFormBox');
  if (nameEl) nameEl.value = '';
  if (conEl) conEl.value = window.currentMeeting?.contractor || '';
  if (roleEl) roleEl.value = '施工人員';
  if (titleEl) titleEl.textContent = '新增常用人員';
  if (btnEl) {
    btnEl.innerHTML = '<i class="fa-solid fa-user-plus text-amber-400 mr-1"></i>加入常用名冊';
    btnEl.className =
      'w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-2.5 rounded-xl text-xs transition';
  }
  if (cancelBtn) cancelBtn.classList.add('hidden');
  if (boxEl) boxEl.className = 'bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2.5 transition';
  renderRosterModalList();
}

function openRosterModal() {
  cancelEditRosterWorker();
  updateRosterContractorSuggestions();
  renderRosterModalList();
  const m = document.getElementById('rosterModal');
  m.classList.remove('hidden');
  m.classList.add('flex');
  if (typeof pullRosterFromCloud === 'function' && typeof isPersonalDriveConnected === 'function' && isPersonalDriveConnected()) {
    pullRosterFromCloud(true, true).catch(() => {});
  }
}
function closeRosterModal() {
  cancelEditRosterWorker();
  const m = document.getElementById('rosterModal');
  m.classList.add('hidden');
  m.classList.remove('flex');
}
function addWorkerToRosterFromModal() {
  const name = document.getElementById('newRosterName').value.trim();
  const contractor = document.getElementById('newRosterContractor').value.trim();
  const role = document.getElementById('newRosterRole').value.trim() || '施工人員';
  if (!name) {
    showToast('請輸入人員姓名', 'error');
    return;
  }
  if (
    window.workerRoster.some(
      (worker, i) => i !== window.editingRosterIdx && rosterKey(worker) === rosterKey({ name, contractor })
    )
  )
    return showToast('同一廠商已有此姓名。', 'error');
  if (window.editingRosterIdx >= 0 && window.workerRoster[window.editingRosterIdx]) {
    window.workerRoster[window.editingRosterIdx] = writeRosterPerson({name,contractor,role},window.workerRoster[window.editingRosterIdx]);
    saveRosterState();
    if (typeof scheduleRosterCloudSync === 'function') scheduleRosterCloudSync();
    cancelEditRosterWorker();
    updateRosterContractorSuggestions();
    renderRosterChips();
    if (typeof renderFullscreenRosterStrip === 'function') renderFullscreenRosterStrip();
    renderRosterModalList();
    persistAllStateImmediately(true,true);
    showToast(`已更新人員資料：${name}`, 'success');
  } else {
    window.workerRoster.push(writeRosterPerson({name,contractor,role}));
    saveRosterState();
    if (typeof scheduleRosterCloudSync === 'function') scheduleRosterCloudSync();
    document.getElementById('newRosterName').value = '';
    updateRosterContractorSuggestions();
    renderRosterChips();
    if (typeof renderFullscreenRosterStrip === 'function') renderFullscreenRosterStrip();
    renderRosterModalList();
    persistAllStateImmediately(true,true);
    showToast(`已新增 ${name} 至常用名冊`, 'success');
  }
}
function renderRosterModalList() {
  const el = document.getElementById('rosterModalList');
  if (!el) return;
  if (window.workerRoster.length === 0) {
    el.innerHTML = '<div class="text-center py-4 text-xs text-slate-400">目前名冊是空的</div>';
    return;
  }
  const groups = getGroupedWorkerRoster();
  el.innerHTML = Array.from(groups.entries())
    .map(
      ([gName, items]) => `
        <div class="space-y-1.5">
            <div class="flex items-center justify-between px-1">
                <span class="text-[0.75rem] font-bold text-slate-700 flex items-center gap-1.5">
                    <i class="fa-solid fa-building text-amber-500 text-[0.7rem]"></i>
                    <span>${escapeHtml(gName)}</span>
                </span>
                <span class="text-[0.72rem] text-slate-400 tabular-nums">${items.length} 人</span>
            </div>
            <div class="space-y-1.5">
                ${items
                  .map(({ w, idx }) => {
                    const isEditing = window.editingRosterIdx === idx;
                    return `
                        <div class="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs border transition ${
                          isEditing ? 'bg-amber-50 border-amber-300' : 'bg-slate-50 border-slate-200'
                        }">
                            <div class="min-w-0 flex-1">
                                <span class="font-bold text-slate-900">${escapeHtml(w.name)}</span>
                                <span class="text-slate-500 ml-1.5">${escapeHtml(w.role || '施工人員')}</span>
                            </div>
                            <div class="flex items-center gap-1 shrink-0">
                                <button type="button" onclick="openEditRosterWorker(${idx})" class="text-slate-700 hover:bg-amber-100 hover:text-amber-900 font-semibold px-2.5 py-1 rounded-lg transition">編輯</button>
                                <button type="button" onclick="deleteWorkerFromRoster(${idx})" class="text-rose-600 hover:bg-rose-50 font-semibold px-2.5 py-1 rounded-lg transition">刪除</button>
                            </div>
                        </div>
                    `;
                  })
                  .join('')}
            </div>
        </div>
    `
    )
    .join('');
}

function renderSignedWorkersList() {
  const sigs = window.currentMeeting.signatures || [];
  const {people,needsCheck} = meetingAttendance(window.currentMeeting);
  document.getElementById('tabSignedBadge').textContent = people;
  updateKpiDashboardStrip();
  const mobBadge = document.getElementById('mobNavSignedBadge');
  if (mobBadge) {
    mobBadge.textContent = people;
    mobBadge.classList.toggle('hidden', sigs.length === 0);
  }
  document.getElementById('signedCountPill').textContent = `${people} 人・${sigs.length} 筆${needsCheck ? "（同名待核對）" : ""}`;
  const container = document.getElementById('signedWorkersList');
  if (sigs.length === 0) {
    container.innerHTML =
      '<div class="text-center py-10 text-xs text-slate-400">尚無人員簽名。<br>可使用左側簽名板、全螢幕簽名或工班掃碼 QR。</div>';
    return;
  }
  container.innerHTML = sigs
    .map(
      (s, idx) => `
        <div class="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl p-2.5">
            <div class="flex items-center gap-2.5 min-w-0">
                <span class="w-6 h-6 rounded-md bg-slate-900 text-amber-400 font-black text-xs flex items-center justify-center shrink-0 tabular-nums">${idx + 1}</span>
                <div class="min-w-0">
                    <div class="text-xs font-bold text-slate-900 truncate">${escapeHtml(s.name)} <span class="font-normal text-slate-400 tabular-nums">${escapeHtml(s.time || '')}</span></div>
                    <div class="text-[0.78rem] text-slate-500 truncate">${escapeHtml(s.contractor || '')} · ${escapeHtml(s.role || '')}</div>
                </div>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
                <img src="${imageSource(s.signatureDataUrl)}" alt="簽名" class="h-9 max-w-[84px] object-contain bg-white border border-slate-200 rounded-lg px-1">
                <button type="button" onclick="openEditSignedWorkerModal(${idx})" class="w-7 h-7 rounded-lg bg-white hover:bg-amber-50 text-slate-400 hover:text-amber-700 border border-slate-200 text-xs font-bold" title="修正工種">
                    <i class="fa-solid fa-pen text-[0.68rem]"></i>
                </button>
                <button type="button" onclick="deleteSignatureRecord(${idx})" class="w-7 h-7 rounded-lg bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-slate-200 text-xs font-bold" title="刪除">✕</button>
            </div>
        </div>
    `
    )
    .join('');
}

function deleteSignatureRecord(idx) {
  const sig = window.currentMeeting.signatures[idx];
  if (!sig) return;
  const docNo=window.currentMeeting.docNo;
  const deletedId=signatureSyncId(sig);
  openConfirmDialog('刪除簽名紀錄', `確定要刪除「${sig.name}」的簽名嗎？（將同步從遠端後台移除）`, async () => {
    const pos=window.currentMeeting.signatures.findIndex(s=>signatureSyncId(s)===deletedId);
    if (window.currentMeeting.docNo!==docNo || pos<0) return showToast('會議或簽名已更新，請重新選擇。','info');
    const meeting = window.currentMeeting;
    const deleted = [...new Set([...(meeting.deletedSignatureIds || []), deletedId])];
    const signatures = meeting.signatures.filter((_, i) => i !== pos);
    if (!await saveSignatureChange(meeting, signatures, deleted, () => {
      meeting.deletedSignatureIds = [...new Set([...(meeting.deletedSignatureIds || []), ...deleted])];
      const currentIndex = meeting.signatures.findIndex(s => signatureSyncId(s) === deletedId);
      if (currentIndex >= 0) meeting.signatures.splice(currentIndex, 1);
    })) return;
    if (deletedId && deletedId.startsWith('gsig_') && !(await deleteGuestSigFromRemote(docNo, deletedId))) {
      showToast('本機已移除，遠端刪除失敗。請確認連線及資料庫權限。', 'error');
      return;
    }
    showToast(`已刪除 ${sig.name} 的簽名`, 'info');
  });
}

// Keep the live record and relay intact until the edited snapshot is durable.
const savingSignatureChanges = new WeakSet();
async function saveSignatureChange(meeting, signatures, deletedSignatureIds, apply) {
  if (savingSignatureChanges.has(meeting)) return false;
  savingSignatureChanges.add(meeting);
  try {
    const next = {...meeting, signatures, deletedSignatureIds, updatedAt:Date.now(), isDefaultUnmodified:false};
    const key = meetingDedupeKey(next);
    const savedMeetings = dedupeSavedMeetings([next, ...window.savedMeetings.filter(item =>
      item.docNo !== next.docNo && meetingDedupeKey(item) !== key)]);
    let saved = false;
    try {
      saved = await persistAllStateImmediately(false, true, {currentMeeting:next, savedMeetings});
    } catch {}
    if (window.currentMeeting !== meeting || window.switchingWorkspace || window.__tbmWipingLocalData) return false;
    if (!saved) {
      showToast('簽名變更存檔未確認，請核對紀錄後重試。', 'error');
      return false;
    }
    if (apply() === false) {
      showToast('簽名已在其他裝置變更，請重新核對。', 'error');
      return false;
    }
    meeting.updatedAt = Math.max(meeting.updatedAt || 0, next.updatedAt);
    meeting.isDefaultUnmodified = false;
    upsertCurrentIntoSavedList();
    renderProgress();
    renderQuickHistoryDropdown();
    renderSignedWorkersList();
    renderRosterChips();
    if (typeof renderQrModalSignedChips === 'function') renderQrModalSignedChips();
    if (window.activeTab === 3 || window.isPcSplitMode) renderA4Report();
    if (isPersonalDriveConnected()) {
      clearTimeout(cloudAutoSyncDebounce);
      cloudAutoSyncDebounce = setTimeout(() => syncDatabaseToCloud(true), 1800);
    }
    return true;
  } finally {
    savingSignatureChanges.delete(meeting);
  }
}

let signedEditTarget=null;

function openEditSignedWorkerModal(idx) {
  const sig = window.currentMeeting?.signatures?.[idx];
  if (!sig) return;
  signedEditTarget={doc:window.currentMeeting.docNo,id:signatureSyncId(sig),role:sig.role,revision:sig.roleRevision ?? 0};
  updateRosterContractorSuggestions();
  document.getElementById('editSignedNameInput').value = sig.name || '';
  document.getElementById('editSignedContractorInput').value =
    sig.contractor && sig.contractor !== '-' ? sig.contractor : '';
  document.getElementById('editSignedRoleInput').value = sig.role || '施工人員';
  const modal = document.getElementById('editSignedWorkerModal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  setTimeout(() => document.getElementById('editSignedRoleInput')?.focus(), 60);
}

function closeEditSignedWorkerModal() {
  signedEditTarget=null;
  const modal = document.getElementById('editSignedWorkerModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }
}

async function saveEditedSignedWorker() {
  const sig=window.currentMeeting?.signatures?.find(s=>signatureSyncId(s)===signedEditTarget?.id);
  if (!sig || signedEditTarget.doc!==window.currentMeeting.docNo || signedEditTarget.role!==sig.role || signedEditTarget.revision!==(sig.roleRevision ?? 0)) {
    showToast('會議或簽名已更新，請重新選擇。','info');
    closeEditSignedWorkerModal();
    return;
  }
  const name = document.getElementById('editSignedNameInput').value.trim();
  const contractor = document.getElementById('editSignedContractorInput').value.trim() || '-';
  const role = document.getElementById('editSignedRoleInput').value.trim() || '施工人員';
  if (!name) {
    showToast('請輸入人員姓名', 'error');
    return;
  }
  if (name !== sig.name || contractor !== (sig.contractor || '-'))
    return showToast('更換姓名或廠商請先刪除紀錄，再由本人重簽。', 'error');
  const target = signedEditTarget;
  const meeting = window.currentMeeting;
  if (role === sig.role) return closeEditSignedWorkerModal();
  if (!Number.isSafeInteger(target.revision) || target.revision < 0 || target.revision >= Number.MAX_SAFE_INTEGER)
    return showToast('職務版本異常，請核對簽名紀錄。', 'error');
  const changes = {role, roleRevision:target.revision + 1};
  const signatures = meeting.signatures.map(item => item === sig ? {...item, ...changes} : item);
  if (!await saveSignatureChange(meeting, signatures, meeting.deletedSignatureIds, () => {
    const live = meeting.signatures.find(item => signatureSyncId(item) === target.id);
    if (!live || live.role !== target.role || (live.roleRevision ?? 0) !== target.revision ||
        live.signatureDataUrl !== sig.signatureDataUrl || live.name !== sig.name || live.contractor !== sig.contractor) return false;
    Object.assign(live, changes);
  })) return;
  if (signedEditTarget === target) closeEditSignedWorkerModal();
  showToast(`已更新「${name}」簽到資料（保留原簽名）`, 'success');
}
