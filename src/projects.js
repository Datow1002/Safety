// Enterprise Project Teams, Archive Room & PM Handover (Firebase Auth + Firestore)
(function () {
  const FB_CFG = {
    apiKey: 'AIzaSyAlZDIvaHPHB13ur74Nc7andPlary4-WUM',
    authDomain: 'safety-22a43.firebaseapp.com',
    databaseURL: 'https://safety-22a43-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: 'safety-22a43',
    storageBucket: 'safety-22a43.firebasestorage.app',
    messagingSenderId: '38909292930',
    appId: '1:38909292930:web:06fef1fc1456bb9bdddf9b',
  };
  const ACTIVE_KEY = 'tbm_enterprise_active_project_v1';
  const ent = (window.enterpriseState = {
    sdkReady: false, sdkLoading: false, user: null, projects: [],
    selectedProjectId: '', activeSubTab: 'archive', archiveFilter: 'all',
    records: [], handoverLogs: [], pendingJoinCode: '',
  });
  try { ent.selectedProjectId = localStorage.getItem(ACTIVE_KEY) || ''; } catch (_) {}

  const isGuest = () => { const s = new URLSearchParams(location.search); return s.has('g') || s.has('guest'); };
  const getDb = () => (window.firebase && window.firebase.apps.length ? window.firebase.firestore() : null);
  const getProj = () => ent.projects.find((p) => p.id === ent.selectedProjectId) || ent.projects[0] || null;
  const isPmOrAdmin = (p) => !!(p && ent.user && (ent.user.email === (p.pmEmail || '').toLowerCase() || (p.adminEmails || []).some((x) => x.toLowerCase() === ent.user.email)));
  const nowStr = () => {
    const d = new Date(), z = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`;
  };

  function loadJs(src) {
    return new Promise((res, rej) => {
      if (document.querySelector(`script[src="${src}"]`)) return res();
      const s = document.createElement('script');
      s.src = src; s.async = false; s.onload = res; s.onerror = () => rej(new Error('Firebase SDK 載入失敗'));
      document.head.appendChild(s);
    });
  }

  async function ensureFb() {
    if (ent.sdkReady) return true;
    if (ent.sdkLoading || !/^https?:$/.test(location.protocol)) return false;
    ent.sdkLoading = true;
    try {
      const b = 'https://www.gstatic.com/firebasejs/10.12.5/';
      await loadJs(b + 'firebase-app-compat.js');
      await loadJs(b + 'firebase-auth-compat.js');
      await loadJs(b + 'firebase-firestore-compat.js');
      if (!window.firebase.apps.length) window.firebase.initializeApp(FB_CFG);
      ent.sdkReady = true;
      window.firebase.auth().onAuthStateChanged(async (u) => {
        ent.user = u ? { uid: u.uid, email: (u.email || '').toLowerCase(), name: u.displayName || u.email || '使用者' } : null;
        if (ent.user) {
          if (ent.pendingJoinCode) { const c = ent.pendingJoinCode; ent.pendingJoinCode = ''; await window.joinEnterpriseProjectByCode(c); }
          else await window.refreshEnterpriseProjects();
        } else { ent.projects = []; ent.records = []; ent.handoverLogs = []; renderEnterpriseWorkspace(); }
      });
      return true;
    } catch (e) { console.warn('Firebase skip:', e); return false; }
    finally { ent.sdkLoading = false; }
  }

  window.signInEnterpriseAccount = async function () {
    if (!(await ensureFb())) return showToast('目前為離線環境，無法連線企業雲端檔案室。', 'error');
    try {
      const p = new window.firebase.auth.GoogleAuthProvider();
      p.setCustomParameters({ prompt: 'select_account' });
      await window.firebase.auth().signInWithPopup(p);
      showToast('已登入企業專案檔案室！', 'success');
    } catch (e) {
      if (e?.code === 'auth/popup-blocked') await window.firebase.auth().signInWithRedirect(new window.firebase.auth.GoogleAuthProvider());
      else if (e?.code !== 'auth/popup-closed-by-user') showToast('登入失敗：' + (e.message || e.code), 'error');
    }
  };

  window.signOutEnterpriseAccount = async function () {
    if (window.firebase?.apps.length) { await window.firebase.auth().signOut(); showToast('已登出企業專案檔案室', 'info'); }
  };

  async function loadDetails() {
    const db = getDb(), p = getProj();
    if (!db || !p) { ent.records = []; ent.handoverLogs = []; return; }
    try {
      const [rS, lS] = await Promise.all([
        db.collection('projects').doc(p.id).collection('records').orderBy('submittedAt', 'desc').limit(50).get(),
        db.collection('projects').doc(p.id).collection('handoverLogs').orderBy('at', 'desc').limit(30).get(),
      ]);
      ent.records = rS.docs.map((d) => ({ id: d.id, ...d.data() }));
      ent.handoverLogs = lS.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (e) { console.warn(e); }
  }

  window.refreshEnterpriseProjects = async function () {
    const db = getDb();
    if (!db || !ent.user) return renderEnterpriseWorkspace();
    try {
      const em = ent.user.email;
      const snaps = await Promise.all([
        db.collection('projects').where('memberEmails', 'array-contains', em).get(),
        db.collection('projects').where('pmEmail', '==', em).get(),
        db.collection('projects').where('adminEmails', 'array-contains', em).get(),
      ]);
      const m = new Map();
      snaps.forEach((s) => s.forEach((d) => m.set(d.id, { id: d.id, ...d.data() })));
      ent.projects = [...m.values()].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      if (!ent.projects.some((p) => p.id === ent.selectedProjectId)) ent.selectedProjectId = ent.projects[0]?.id || '';
      try { localStorage.setItem(ACTIVE_KEY, ent.selectedProjectId); } catch (_) {}
      await loadDetails();
    } catch (e) { showToast('讀取企業專案失敗：' + (e.message || e), 'error'); }
    renderEnterpriseWorkspace();
  };

  window.selectEnterpriseProject = async (id) => { ent.selectedProjectId = id; try { localStorage.setItem(ACTIVE_KEY, id); } catch (_) {} await loadDetails(); renderEnterpriseWorkspace(); };
  window.setEnterpriseSubTab = (t) => { ent.activeSubTab = t; renderEnterpriseWorkspace(); };
  window.setEnterpriseArchiveFilter = (f) => { ent.archiveFilter = f; renderEnterpriseWorkspace(); };

  window.applyEnterpriseProjectToMeeting = function () {
    const p = getProj();
    if (!p || !window.currentMeeting) return;
    window.currentMeeting.projectName = p.name || window.currentMeeting.projectName;
    if (p.contractors?.[0]) window.currentMeeting.contractor = p.contractors[0];
    if (typeof syncFormFromMeeting === 'function') syncFormFromMeeting();
    if (typeof saveMeetingState === 'function') saveMeetingState();
    showToast(`已套用專案「${p.name}」`, 'success');
    if (typeof switchTab === 'function') switchTab(1);
  };

  window.createEnterpriseProjectPrompt = async function () {
    const db = getDb();
    if (!db || !ent.user) return showToast('請先登入企業專案帳號', 'error');
    const name = (byId('entNewProjName')?.value || '').trim();
    if (!name) return showToast('請輸入工程專案名稱', 'error');
    const code = (byId('entNewProjCode')?.value || '').trim() || `PRJ-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const client = (byId('entNewProjClient')?.value || '').trim() || '業主單位';
    const contractor = (byId('entNewProjContractor')?.value || '').trim() || '主要承攬商';
    const inviteCode = 'TBM-' + Math.random().toString(36).slice(2, 8).toUpperCase();
    const ts = nowStr();
    try {
      const ref = await db.collection('projects').add({
        code, name, client, contractors: [contractor], pmEmail: ent.user.email, pmName: ent.user.name,
        adminEmails: [ent.user.email], memberEmails: [ent.user.email], inviteCode, createdAt: ts,
        members: [{ email: ent.user.email, name: ent.user.name, title: '專案負責人 (PM)', role: 'pm', joinedAt: ts }],
      });
      await db.collection('inviteCodes').doc(inviteCode).set({ projectId: ref.id, projectName: name, createdAt: ts });
      await ref.collection('handoverLogs').add({ at: ts, fromName: '系統建檔', fromEmail: '', toName: ent.user.name, toEmail: ent.user.email, operator: ent.user.name, note: '建立工程專案與專屬檔案室。' });
      ent.selectedProjectId = ref.id;
      await window.refreshEnterpriseProjects();
      showToast(`已建立專案「${name}」！`, 'success');
    } catch (e) { showToast('建立失敗：' + (e.message || e), 'error'); }
  };

  window.joinEnterpriseProjectByCode = async function (raw) {
    const db = getDb();
    const code = String(raw || byId('entJoinCodeInput')?.value || '').trim().toUpperCase();
    if (!db || !ent.user) { ent.pendingJoinCode = code; return window.signInEnterpriseAccount(); }
    if (!code) return showToast('請輸入專案邀請碼', 'error');
    try {
      const inv = await db.collection('inviteCodes').doc(code).get();
      if (!inv.exists) return showToast('查無此邀請碼', 'error');
      const { projectId, projectName } = inv.data();
      await db.collection('projects').doc(projectId).update({
        memberEmails: window.firebase.firestore.FieldValue.arrayUnion(ent.user.email),
        members: window.firebase.firestore.FieldValue.arrayUnion({ email: ent.user.email, name: ent.user.name, title: '現場工程師', role: 'member', joinedAt: nowStr() }),
      });
      ent.selectedProjectId = projectId;
      await window.refreshEnterpriseProjects();
      showToast(`已加入專案「${projectName || code}」！`, 'success');
    } catch (e) { showToast('加入失敗：' + (e.message || e), 'error'); }
  };

  window.copyEnterpriseInviteLink = function () {
    const p = getProj();
    if (!p) return;
    const url = `${location.origin}${location.pathname}?join=${encodeURIComponent(p.inviteCode)}`;
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).then(() => showToast('已複製小組邀請連結！', 'success'));
    else showToast(`邀請碼：${p.inviteCode}`, 'info');
  };

  window.submitCurrentMeetingToProjectArchive = async function () {
    const db = getDb(), p = getProj(), m = window.currentMeeting;
    if (!ent.user || !p) { showToast('請先至「專案紀錄」登入並選擇專案', 'info'); if (typeof switchTab === 'function') switchTab(4); return; }
    if (!m?.docNo) return showToast('目前沒有可送交的會議紀錄', 'error');
    try {
      const snap = JSON.parse(JSON.stringify(m));
      if (JSON.stringify(snap).length > 750000) snap.photos = [];
      await db.collection('projects').doc(p.id).collection('records').doc(m.docNo).set({
        docNo: m.docNo, displayDocNo: typeof formatDisplayDocNo === 'function' ? formatDisplayDocNo(m.docNo) : m.docNo,
        date: m.date || '', time: m.time || '', projectName: m.projectName || p.name, contractor: m.contractor || '',
        workSummary: m.workSummary || '工具箱會議紀錄', signersCount: (m.signatures || []).length,
        sha256: typeof computeMeetingIntegrityCode === 'function' ? computeMeetingIntegrityCode(m) : '',
        submittedBy: ent.user.name, submittedByEmail: ent.user.email, submittedAt: nowStr(),
        status: 'pending', approvedBy: '', approvedAt: '', payload: snap,
      });
      await loadDetails(); renderEnterpriseWorkspace();
      showToast(`已送交「${p.name}」檔案室，待 ${p.pmName} 覆核！`, 'success');
    } catch (e) { showToast('送交失敗：' + (e.message || e), 'error'); }
  };

  window.openEnterpriseRecordInViewer = function (recId) {
    const r = ent.records.find((x) => x.id === recId);
    if (!r?.payload) return showToast('此筆紀錄缺少完整內容', 'error');
    window.currentMeeting = JSON.parse(JSON.stringify(r.payload));
    if (typeof syncFormFromMeeting === 'function') syncFormFromMeeting();
    if (typeof switchTab === 'function') switchTab(3);
    showToast(`已載入 ${r.displayDocNo || r.docNo}`, 'success');
  };

  window.approveEnterpriseRecord = async function (recId) {
    const db = getDb(), p = getProj();
    if (!db || !p || !isPmOrAdmin(p)) return showToast('僅現任專案負責人或管理員可核備', 'error');
    try {
      await db.collection('projects').doc(p.id).collection('records').doc(recId).update({
        status: 'approved', approvedBy: ent.user.name, approvedByEmail: ent.user.email, approvedAt: nowStr(),
      });
      await loadDetails(); renderEnterpriseWorkspace();
      showToast('已完成核備簽認！', 'success');
    } catch (e) { showToast('核備失敗：' + (e.message || e), 'error'); }
  };

  window.executeEnterpriseHandover = async function () {
    const db = getDb(), p = getProj();
    if (!db || !p || !isPmOrAdmin(p)) return showToast('僅現任專案負責人或管理員可移交', 'error');
    const newEmail = (byId('entHandoverNewEmail')?.value || '').trim().toLowerCase();
    const newName = (byId('entHandoverNewName')?.value || '').trim() || newEmail;
    const oldAction = byId('entHandoverOldAction')?.value || 'keep';
    const note = (byId('entHandoverNote')?.value || '').trim() || '專案負責人交接移轉，檔案室與權限已完整移植。';
    if (!newEmail.includes('@')) return showToast('請填寫新任負責人的 Google 信箱', 'error');
    if (newEmail === (p.pmEmail || '').toLowerCase()) return showToast('新任負責人信箱與現任相同', 'error');
    try {
      const oldEm = (p.pmEmail || '').toLowerCase(), oldName = p.pmName || oldEm;
      let members = (p.members || []).map((m) => (m.email.toLowerCase() === oldEm ? { ...m, role: 'member' } : m));
      let emails = [...(p.memberEmails || [])];
      if (oldAction === 'remove') { members = members.filter((m) => m.email.toLowerCase() !== oldEm); emails = emails.filter((x) => x.toLowerCase() !== oldEm); }
      const ex = members.find((m) => m.email.toLowerCase() === newEmail);
      if (ex) { ex.role = 'pm'; ex.title = '專案負責人 (PM)'; if (newName !== newEmail) ex.name = newName; }
      else members.push({ email: newEmail, name: newName, title: '專案負責人 (PM)', role: 'pm', joinedAt: nowStr() });
      if (!emails.some((x) => x.toLowerCase() === newEmail)) emails.push(newEmail);
      const ref = db.collection('projects').doc(p.id);
      await ref.update({ pmEmail: newEmail, pmName: newName, members, memberEmails: emails });
      await ref.collection('handoverLogs').add({ at: nowStr(), fromName: oldName, fromEmail: oldEm, toName: newName, toEmail: newEmail, operator: ent.user.name, note });
      await window.refreshEnterpriseProjects();
      showToast(`已將專案完整移交給 ${newName}！`, 'success');
    } catch (e) { showToast('移交失敗：' + (e.message || e), 'error'); }
  };

  window.exportEnterpriseHandoverPack = function () {
    const p = getProj();
    if (!p) return;
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), project: p, records: ent.records, handoverLogs: ent.handoverLogs }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'), u = URL.createObjectURL(blob);
    a.href = u; a.download = `${p.code || 'project'}-archive-pack.json`; document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(u);
    showToast('已匯出專案交接清冊（JSON）', 'success');
  };

  function renderEnterpriseWorkspace() {
    const mount = byId('enterpriseProjectsMount');
    if (!mount) return;
    if (!ent.user) {
      mount.innerHTML = `<div class="saas-card overflow-hidden border border-teal-200"><div class="px-5 py-4 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3"><div><h2 class="text-sm font-bold flex items-center gap-2"><i class="fa-solid fa-building-shield text-teal-400"></i><span>企業專案工程小組＆檔案室</span></h2><p class="text-[0.78rem] text-slate-300 mt-0.5">現場結案自動歸檔給專案負責人，人員調動可一鍵移交整案紀錄</p></div><button type="button" onclick="signInEnterpriseAccount()" class="bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs"><i class="fa-brands fa-google mr-1"></i>Google 登入企業專案</button></div></div>`;
      return;
    }
    const p = getProj(), isPm = isPmOrAdmin(p), pend = ent.records.filter((r) => r.status === 'pending').length;
    const opts = ent.projects.map((x) => `<option value="${escapeHtml(x.id)}" ${p && x.id === p.id ? 'selected' : ''}>${escapeHtml(x.code)} ｜ ${escapeHtml(x.name)}</option>`).join('');
    let body = '';
    if (!p) {
      body = `<div class="p-5 grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50/60"><div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2"><h3 class="text-xs font-extrabold">建立第一個工程專案（成為負責人）</h3><input id="entNewProjName" placeholder="工程專案名稱" class="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"><div class="grid grid-cols-2 gap-2"><input id="entNewProjCode" placeholder="專案代碼（選填）" class="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"><input id="entNewProjClient" placeholder="業主單位（選填）" class="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"></div><input id="entNewProjContractor" placeholder="主要承攬商（選填）" class="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"><button type="button" onclick="createEnterpriseProjectPrompt()" class="w-full bg-slate-900 text-white font-bold py-2 rounded-lg text-xs">建立專案與檔案室</button></div><div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2"><h3 class="text-xs font-extrabold">輸入邀請碼加入工程小組</h3><input id="entJoinCodeInput" placeholder="輸入邀請碼（例 TBM-XXXXXX）" class="w-full h-9 px-3 text-xs font-mono uppercase border border-slate-300 rounded-lg"><button type="button" onclick="joinEnterpriseProjectByCode()" class="w-full bg-teal-600 text-white font-bold py-2 rounded-lg text-xs">加入工程專案</button></div></div>`;
    } else if (ent.activeSubTab === 'archive') {
      const list = ent.records.filter((r) => ent.archiveFilter === 'all' || r.status === ent.archiveFilter);
      const rows = list.length ? list.map((r) => `<div class="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2"><div class="min-w-0 flex-1"><div class="flex flex-wrap items-center gap-1.5 mb-0.5"><span class="font-mono text-[0.72rem] font-bold px-2 py-0.5 rounded bg-slate-100">${escapeHtml(r.displayDocNo || r.docNo)}</span><span class="text-[0.72rem] text-slate-500">${escapeHtml(r.date)} ${escapeHtml(r.time)}</span>${r.status === 'approved' ? '<span class="text-[0.7rem] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">已核備歸檔</span>' : `<span class="text-[0.7rem] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">待 ${escapeHtml(p.pmName)} 覆核</span>`}</div><div class="text-xs font-bold text-slate-900 truncate">${escapeHtml(r.workSummary || r.projectName)}</div><div class="text-[0.72rem] text-slate-500">送件：${escapeHtml(r.submittedBy)} ｜ 承攬商：${escapeHtml(r.contractor || '-')} ｜ 簽名 ${r.signersCount || 0} 人</div></div><div class="flex gap-1.5"><button type="button" onclick="openEnterpriseRecordInViewer('${escapeHtml(r.id)}')" class="px-2.5 py-1.5 rounded-lg text-xs font-bold border border-slate-300">開啟 A4</button>${r.status !== 'approved' && isPm ? `<button type="button" onclick="approveEnterpriseRecord('${escapeHtml(r.id)}')" class="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-teal-600 text-white">核備簽認</button>` : ''}</div></div>`).join('') : '<div class="text-center py-6 text-xs text-slate-500 bg-white rounded-xl border border-dashed border-slate-300">尚無紀錄，完成會議後可於「報表歸檔」按「送交專案檔案室」。</div>';
      body = `<div class="p-4 space-y-3 bg-slate-50/50"><div class="flex flex-wrap items-center justify-between gap-2"><div class="flex gap-1.5"><button type="button" onclick="setEnterpriseArchiveFilter('all')" class="px-2.5 py-1 rounded-lg text-xs font-bold ${ent.archiveFilter === 'all' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200'}">全部 (${ent.records.length})</button><button type="button" onclick="setEnterpriseArchiveFilter('pending')" class="px-2.5 py-1 rounded-lg text-xs font-bold ${ent.archiveFilter === 'pending' ? 'bg-amber-600 text-white' : 'bg-white border border-slate-200'}">待覆核 (${pend})</button><button type="button" onclick="setEnterpriseArchiveFilter('approved')" class="px-2.5 py-1 rounded-lg text-xs font-bold ${ent.archiveFilter === 'approved' ? 'bg-emerald-600 text-white' : 'bg-white border border-slate-200'}">已核備 (${ent.records.length - pend})</button></div><div class="flex gap-1.5"><button type="button" onclick="applyEnterpriseProjectToMeeting()" class="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-white border border-slate-300">套用至表單</button><button type="button" onclick="exportEnterpriseHandoverPack()" class="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-white border border-slate-300">匯出交接清冊</button></div></div><div class="space-y-2">${rows}</div></div>`;
    } else if (ent.activeSubTab === 'team') {
      const mHtml = (p.members || []).map((m) => `<div class="bg-white rounded-xl border ${(m.email || '').toLowerCase() === (p.pmEmail || '').toLowerCase() ? 'border-teal-400' : 'border-slate-200'} px-3 py-2 flex items-center justify-between"><div><div class="text-xs font-bold">${escapeHtml(m.name)} ${(m.email || '').toLowerCase() === (p.pmEmail || '').toLowerCase() ? '<span class="ml-1 px-1.5 py-0.5 rounded bg-teal-600 text-white text-[0.65rem]">負責人</span>' : ''}</div><div class="text-[0.72rem] text-slate-500">${escapeHtml(m.title || '成員')} ・ ${escapeHtml(m.email)}</div></div></div>`).join('');
      body = `<div class="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50/50"><div class="space-y-2"><div class="text-xs font-extrabold">工程小組成員（${(p.members || []).length} 人）</div>${mHtml}</div><div class="space-y-3"><div class="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2"><div class="text-xs font-extrabold">邀請碼：${escapeHtml(p.inviteCode)}</div><button type="button" onclick="copyEnterpriseInviteLink()" class="w-full bg-slate-900 text-white font-bold py-2 rounded-lg text-xs">複製邀請連結（貼到 LINE）</button></div><div class="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2"><div class="flex gap-2"><input id="entJoinCodeInput" placeholder="邀請碼" class="flex-1 h-9 px-2.5 text-xs font-mono uppercase border border-slate-300 rounded-lg"><button type="button" onclick="joinEnterpriseProjectByCode()" class="px-3 bg-teal-600 text-white font-bold rounded-lg text-xs">加入</button></div><input id="entNewProjName" placeholder="或輸入新專案名稱" class="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg"><button type="button" onclick="createEnterpriseProjectPrompt()" class="w-full bg-slate-100 font-bold py-2 rounded-lg text-xs">＋ 建立新專案</button></div></div></div>`;
    } else {
      const lHtml = ent.handoverLogs.map((l) => `<div class="text-xs bg-white rounded-lg border border-slate-200 p-2.5"><div class="font-mono text-[0.7rem] text-slate-400">${escapeHtml(l.at)} ・ ${escapeHtml(l.operator)}</div><div class="font-bold">${escapeHtml(l.fromName)} → ${escapeHtml(l.toName)}</div><div class="text-slate-600">${escapeHtml(l.note)}</div></div>`).join('') || '<div class="text-xs text-slate-400">尚無移交紀錄</div>';
      body = `<div class="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50/50"><div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2"><div class="text-xs font-extrabold">專案負責人移交（完整移植）</div><div class="text-[0.75rem] text-slate-500">現任：<strong>${escapeHtml(p.pmName)}</strong>（${escapeHtml(p.pmEmail)}）</div>${isPm ? '<input id="entHandoverNewEmail" type="email" placeholder="新任負責人 Google 信箱" class="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"><input id="entHandoverNewName" placeholder="新任負責人姓名（選填）" class="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"><select id="entHandoverOldAction" class="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white"><option value="keep">原負責人保留為一般成員</option><option value="remove">原負責人移除本專案權限</option></select><input id="entHandoverNote" placeholder="交接備註" class="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"><button type="button" onclick="executeEnterpriseHandover()" class="w-full bg-slate-900 text-white font-bold py-2.5 rounded-lg text-xs">確認移交專案負責人</button>' : '<div class="text-xs text-slate-500 bg-slate-50 p-3 rounded-lg">僅現任專案負責人或管理員可移交。</div>'}</div><div class="space-y-2"><div class="text-xs font-extrabold">移交稽核軌跡</div>${lHtml}</div></div>`;
    }
    mount.innerHTML = `<div class="saas-card overflow-hidden border border-teal-200"><div class="px-5 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2"><div><h2 class="text-sm font-bold flex items-center gap-2"><i class="fa-solid fa-building-shield text-teal-400"></i><span>企業專案工程小組＆檔案室</span></h2><p class="text-[0.72rem] text-slate-300">${escapeHtml(ent.user.name)}（${escapeHtml(ent.user.email)}）</p></div><div class="flex gap-1.5"><button type="button" onclick="refreshEnterpriseProjects()" class="bg-white/10 px-2.5 py-1.5 rounded-lg text-xs">重新整理</button><button type="button" onclick="signOutEnterpriseAccount()" class="bg-white/10 px-2.5 py-1.5 rounded-lg text-xs">登出</button></div></div>${p ? `<div class="px-4 py-2 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2"><select onchange="selectEnterpriseProject(this.value)" class="h-9 px-2.5 text-xs font-bold bg-slate-50 border border-slate-300 rounded-lg max-w-full sm:max-w-xs">${opts}</select><div class="flex gap-1"><button type="button" onclick="setEnterpriseSubTab('archive')" class="px-2.5 py-1.5 rounded-lg text-xs font-bold ${ent.activeSubTab === 'archive' ? 'bg-slate-900 text-white' : 'text-slate-600'}">檔案室${pend ? ` (${pend})` : ''}</button><button type="button" onclick="setEnterpriseSubTab('team')" class="px-2.5 py-1.5 rounded-lg text-xs font-bold ${ent.activeSubTab === 'team' ? 'bg-slate-900 text-white' : 'text-slate-600'}">工程小組</button><button type="button" onclick="setEnterpriseSubTab('handover')" class="px-2.5 py-1.5 rounded-lg text-xs font-bold ${ent.activeSubTab === 'handover' ? 'bg-slate-900 text-white' : 'text-slate-600'}">負責人移交</button></div></div>` : ''}${body}</div>`;
  }
  window.renderEnterpriseWorkspace = renderEnterpriseWorkspace;

  window.addEventListener('DOMContentLoaded', () => {
    if (isGuest()) return;
    const j = new URLSearchParams(location.search).get('join');
    if (j) ent.pendingJoinCode = j.trim().toUpperCase();
    renderEnterpriseWorkspace();
    ensureFb();
  });
})();
