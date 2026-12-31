// Enterprise Project Teams, Archive Room, PM Handover & Project Management (Firebase Auth + Firestore)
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
    sdkReady: false, sdkLoading: false, authChecking: true, signingIn: false, busy: false,
    user: null, projects: [],
    selectedProjectId: '', activeSubTab: 'archive', workbenchView: 'home', workbenchProjectForm:false, archiveFilter: 'all',
    records: [], plans: [], qualifications: [], formLibrary: [], ownerSubmissions: [], permits: [], handoverLogs: [], inspections: [], inspectionFilter: 'all', inspDraftPhoto: '', inspDraft: null, dailyLogs: [], dailyLogDate: '', dailyLogPhotos: [], dailyLogDrafts: {}, pendingJoinCode: '',
  });
  // --- Plan & Entitlements Skeleton (Scheme A) ---
  // Flip PLAN_LIMITS_ENFORCED to true after seeding your own UID in Firestore `entitlements/{uid}`.
  const PLAN_LIMITS_ENFORCED = true;
  window.FREE_PLAN_LIMITS = {
    maxLocalRetentionDays: 30,
    maxQrRosterCount: 20,
    watermarkText: '工安簽TBM 免費版',
  };

  function getPlanOverride() {
    try {
      const isLocal = /^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname || '');
      if (!isLocal) return '';
      const qs = new URLSearchParams(window.location.search || '');
      const qp = String(qs.get('plan') || '').trim().toLowerCase();
      if (qp === 'reset') {
        localStorage.removeItem('tbm_plan_override_v1');
        return '';
      }
      if (qp === 'free' || qp === 'pro' || qp === 'enterprise') {
        localStorage.setItem('tbm_plan_override_v1', qp);
        return qp;
      }
      const v = String(localStorage.getItem('tbm_plan_override_v1') || '').trim().toLowerCase();
      return v === 'free' || v === 'pro' || v === 'enterprise' ? v : '';
    } catch (_) {
      return '';
    }
  }

  window.getAccountPlan = function () {
    const ov = getPlanOverride();
    if (ov) return ov;
    const p = String(ent.plan || '').toLowerCase();
    return p === 'pro' || p === 'enterprise' ? p : 'free';
  };

  window.isFreePlanActive = function () {
    const ov = getPlanOverride();
    if (ov === 'free') return true;
    if (ov === 'pro' || ov === 'enterprise') return false;
    return PLAN_LIMITS_ENFORCED && window.getAccountPlan() === 'free';
  };

  window.isEnterprisePlanActive = function () {
    const ov = getPlanOverride();
    if (ov === 'enterprise') return true;
    if (ov === 'free' || ov === 'pro') return false;
    if (!PLAN_LIMITS_ENFORCED) return true;
    return window.getAccountPlan() === 'enterprise';
  };

  window.isMeetingExpiredForFree = function (m) {
    if (!m || !window.isFreePlanActive()) return false;
    const raw = m.date || m.updatedAt || m.createdAt || '';
    let t = NaN;
    const s = String(raw).trim();
    const ymd = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);
    if (ymd) {
      t = new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]), 23, 59, 59, 999).getTime();
    } else if (typeof raw === 'number' && Number.isFinite(raw)) {
      t = raw;
    } else {
      t = Date.parse(s.replace(/\//g, '-'));
    }
    if (!Number.isFinite(t)) return false;
    const ageDays = (Date.now() - t) / 86400000;
    return ageDays > window.FREE_PLAN_LIMITS.maxLocalRetentionDays;
  };

  async function loadUserEntitlement(uid) {
    if (!uid || !window.firebase?.apps?.length) {
      if (!uid) ent.plan = 'free';
      return 'free';
    }
    try {
      const snap = await window.firebase.firestore().collection('entitlements').doc(uid).get();
      if (ent.user?.uid !== uid) return ent.plan || 'free';
      if (!snap.exists) { ent.plan = 'free'; return 'free'; }
      const data = snap.data() || {};
      const rawPlan = String(data.plan || 'free').toLowerCase();
      const exp =
        data.expiresAt == null
          ? 0
          : typeof data.expiresAt === 'number'
            ? data.expiresAt
            : typeof data.expiresAt.toMillis === 'function'
              ? data.expiresAt.toMillis()
              : Date.parse(data.expiresAt);
      if (data.expiresAt != null && data.expiresAt!==0 && (!Number.isFinite(exp) || exp <= Date.now())) { ent.plan = 'free'; return 'free'; }
      ent.plan = rawPlan === 'pro' || rawPlan === 'enterprise' ? rawPlan : 'free';
      return ent.plan;
    } catch (_) {
      if (ent.user?.uid === uid) ent.plan = 'free';
      return 'free';
    }
  }

  function getPlanMeta(plan) {
    if (plan === 'enterprise') {
      return {
        label: '企業版',
        cls: 'bg-amber-100 text-amber-900 border border-amber-300',
        desc: '目前方案：企業版（無浮水印、無限歷史紀錄、企業專案檔案室與完整雲端歸檔）',
      };
    }
    if (plan === 'pro') {
      return {
        label: '專業版 Pro',
        cls: 'bg-teal-50 text-teal-800 border border-teal-200',
        desc: '目前方案：專業版 Pro（無浮水印、無限歷史紀錄、自訂抬頭與雲端備份）',
      };
    }
    return {
      label: '免費版',
      cls: 'bg-slate-100 text-slate-600 border border-slate-300',
      desc: '目前方案：免費版（本機紀錄超過 30 天仍可查閱及逐筆匯出、QR 掃碼名冊上限 20 人、A4 匯出含低調浮水印）',
    };
  }

  window.showCurrentPlanInfo = function () {
    const meta = getPlanMeta(window.getAccountPlan());
    const isPreview = Boolean(getPlanOverride());
    showToast(isPreview ? `${meta.desc}［預覽模式］` : meta.desc, 'info');
  };

  window.renderAccountPlanBadges = function () {
    const plan = window.getAccountPlan();
    const meta = getPlanMeta(plan);
    const isPreview = Boolean(getPlanOverride());
    document.querySelectorAll('[data-plan-badge]').forEach((el) => {
      el.className = `inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[0.68rem] font-bold cursor-pointer select-none whitespace-nowrap ${meta.cls}`;
      el.textContent = isPreview ? `${meta.label}・預覽` : meta.label;
      el.title = meta.desc;
      el.onclick = () => window.showCurrentPlanInfo();
    });
    const isFree = window.isFreePlanActive();
    const isEnt = window.isEnterprisePlanActive();
    window.renderProfessionalWorkbench?.();
    const btnEnt = byId('btnSubmitProjectArchive');
    const btnDrive = byId('btnUploadDrivePdf');
    const btnPcSplitDrive = byId('btnPcSplitUploadDrivePdf');
    const quickLogin = byId('exportQuickLoginBtn');
    const cloudDesc = byId('exportCloudStatusDesc');
    if (btnEnt) btnEnt.classList.toggle('hidden', !isEnt);
    if (btnDrive) btnDrive.classList.toggle('hidden', isFree);
    if (btnPcSplitDrive) btnPcSplitDrive.classList.toggle('hidden', isFree);
    if (quickLogin && isFree) quickLogin.classList.add('hidden');
    if (cloudDesc && isFree) {
      cloudDesc.textContent = '免費版僅提供本機匯出與分享（含浮水印）；升級 Pro／企業版解鎖雲端歸檔與檔案室。';
    }
    const grid = btnDrive?.parentElement;
    if (grid) {
      grid.classList.remove('lg:grid-cols-5', 'lg:grid-cols-6', 'lg:grid-cols-7');
      grid.classList.add(isEnt ? 'lg:grid-cols-7' : isFree ? 'lg:grid-cols-5' : 'lg:grid-cols-6');
    }
  };
  let fbReadyPromise = null;
  try { ent.selectedProjectId = localStorage.getItem(ACTIVE_KEY) || ''; } catch (_) {}

  const isGuest = () => { const s = new URLSearchParams(location.search); return s.has('g') || s.has('guest') || (typeof noticeQrMode==='function'&&noticeQrMode()); };
  const getDb = () => (window.firebase && window.firebase.apps.length ? window.firebase.firestore() : null);
  const getProj = () => ent.projects.find((p) => p.id === ent.selectedProjectId) || ent.projects[0] || null;
  const roleEmail = value => String(value || '').trim().toLowerCase();
  const normalizedEmails = values => [...new Set((values || []).map(roleEmail).filter(Boolean))];
  const isAdmin = p => !!(p && ent.user && normalizedEmails(p.adminEmails).includes(ent.user.email));
  const isPmOrAdmin = (p) => !!(p && ent.user && (ent.user.email === String(p.pmEmail || '').toLowerCase() || isAdmin(p)));
  const isArchived = (p) => !!(p && p.status === 'archived');
  const nowStr = () => {
    const d = new Date(), z = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`;
  };

  const sdkScripts=new Map();
  function loadJs(src) {
    if (sdkScripts.has(src)) return sdkScripts.get(src);
    const job=new Promise((res,rej)=>{
      const s=document.createElement('script');s.src=src;s.async=false;s.onload=res;s.onerror=()=>{s.remove();rej(Error('Firebase SDK 載入失敗'))};document.head.appendChild(s);
    }).catch(e=>{sdkScripts.delete(src);throw e});
    sdkScripts.set(src,job);return job;
  }
  let relayAuthJob=null;
  // A separate anonymous identity preserves the no-login worker experience without
  // making it an enterprise account. A signed-in Google host uses their stable UID.
  window.relayIdentity=async function(host=false,expectedUid=''){
    const b='https://www.gstatic.com/firebasejs/10.12.5/';
    await loadJs(b+'firebase-app-compat.js');await loadJs(b+'firebase-auth-compat.js');
    if(host){
      const ready=await ensureFb();
      if(ready){
        const auth=window.firebase.auth();
        const user=await new Promise((resolve,reject)=>{const unsub=auth.onAuthStateChanged(u=>{unsub();resolve(u)},reject)});
        if(user && !user.isAnonymous && (!expectedUid || user.uid===expectedUid))return {uid:user.uid,token:await user.getIdToken()};
      }
    }
    if(!relayAuthJob)relayAuthJob=(async()=>{
      const fb=window.firebase;
      const app=fb.apps.find(a=>a.name==='tbm-relay') || fb.initializeApp(FB_CFG,'tbm-relay');
      const auth=app.auth();
      await auth.setPersistence(fb.auth.Auth.Persistence.LOCAL);
      const user=await new Promise((resolve,reject)=>{const unsub=auth.onAuthStateChanged(u=>{unsub();resolve(u)},reject)});
      return user || (await auth.signInAnonymously()).user;
    })().finally(()=>{relayAuthJob=null});
    const user=await relayAuthJob;
    if(!user || (expectedUid && user.uid!==expectedUid))throw Error('請使用原主持帳號或裝置');
    return {uid:user.uid,token:await user.getIdToken()};
  };

  async function ensureFb() {
    if (ent.sdkReady) return true;
    if (!/^https?:$/.test(location.protocol)) {
      ent.authChecking = false;
      renderEnterpriseWorkspace();
      return false;
    }
    if (fbReadyPromise) return fbReadyPromise;
    ent.sdkLoading = true;
    fbReadyPromise = (async () => {
      try {
        const b = 'https://www.gstatic.com/firebasejs/10.12.5/';
        await loadJs(b + 'firebase-app-compat.js');
        await Promise.all([
          loadJs(b + 'firebase-auth-compat.js'),
          loadJs(b + 'firebase-firestore-compat.js'),
        ]);
        if (!window.firebase.apps.some(a=>a.name==='[DEFAULT]')) window.firebase.initializeApp(FB_CFG);
        const auth = window.firebase.auth();
        try { await auth.setPersistence(window.firebase.auth.Auth.Persistence.LOCAL); } catch (_) {}
        auth.getRedirectResult().then((res) => {
          if (res?.credential?.accessToken && typeof window.syncGoogleDriveFromFirebaseResult === 'function') {
            window.syncGoogleDriveFromFirebaseResult(res);
          }
        }).catch((e) => console.warn('Firebase redirect result:', e));
        ent.sdkReady = true;
        auth.onAuthStateChanged(async (u) => {
          ent.authChecking = false;
          const hadUser = !!ent.user;
          if (ent.user?.uid !== u?.uid) {
            projectRequest++;
            clearProjectDetails();
            ent.projects = [];
            if(ent.user?.uid) purgeFieldDrafts(ent.user.uid);
            ent.dailyLogDrafts = {};
            ent.inspectionDrafts = {};
            ent.fieldDraftErrors = {};
            ent.fieldCloudDraftState = {};
            ent.fieldCloudDraftBusy = {};
            ent.inspDraft = null;
          }
          ent.user = u ? { uid: u.uid, email: (u.email || '').toLowerCase(), name: u.displayName || u.email || '使用者' } : null;
          forgetForeignNoticeQrTickets(u?.uid || '');
          if (ent.user) {
            const uid = ent.user.uid;
            suppressAutoFirebaseSync = false;
            await loadUserEntitlement(uid);
            if (ent.user?.uid !== uid) return;
            window.renderAccountPlanBadges();
            if (typeof updateGoogleAccountUi === 'function') updateGoogleAccountUi();
            if (typeof renderA4Report === 'function') renderA4Report();
            if (typeof renderSavedRecordsList === 'function') renderSavedRecordsList();
            await window.refreshEnterpriseProjects();
            if (ent.user?.uid !== uid) return;
            // Default to the additive workspace on the first enterprise entry,
            // but never interrupt an active draft, a guest or an invitation flow.
            if(window.isEnterprisePlanActive()&&!ent.pendingJoinCode&&[1,4].includes(window.activeTab)){
              const key='tbm_workbench_seen_'+uid;
              let seen=false;try{seen=!!sessionStorage.getItem(key);}catch{}
              if(window.restoreProfessionalWorkbench||(!hadUser&&!seen&&window.currentMeeting?.isDefaultUnmodified)){
                window.restoreProfessionalWorkbench=false;
                switchTab(5);
              }
              try{sessionStorage.setItem(key,'1');}catch{}
            }
            if (ent.pendingJoinCode) {
              const c = ent.pendingJoinCode;
              ent.pendingJoinCode = '';
              await window.joinEnterpriseProjectByCode(c);
            }
          } else {
            ent.plan = 'free';
            window.renderAccountPlanBadges();
            if (typeof updateGoogleAccountUi === 'function') updateGoogleAccountUi();
            if (typeof renderA4Report === 'function') renderA4Report();
            if (typeof renderSavedRecordsList === 'function') renderSavedRecordsList();
            ent.projects = []; ent.records = []; ent.handoverLogs = [];
            renderEnterpriseWorkspace();
            const tok = window.googleAuthState?.accessToken;
            const exp = window.googleAuthState?.expiresAt || 0;
            if (!hadUser && !window.__tbmWipingLocalData && !deletingAccount && !suppressAutoFirebaseSync && tok && Date.now() < exp - 15000) {
              window.syncEnterpriseAuthFromGoogleToken(tok, window.googleAuthState?.user?.email).catch(() => {});
            } else if (ent.pendingJoinCode) {
              showToast(`偵測到專案邀請碼 ${ent.pendingJoinCode}，請先登入企業帳號以加入專案。`, 'info');
              if (typeof switchTab === 'function') switchTab(4);
            }
          }
        });
        return true;
      } catch (e) {
        console.warn('Firebase skip:', e);
        ent.authChecking = false;
        renderEnterpriseWorkspace();
        fbReadyPromise = null;
        return false;
      } finally {
        ent.sdkLoading = false;
      }
    })();
    return fbReadyPromise;
  }

  window.syncEnterpriseAuthFromGoogleToken = async function (accessToken, expectedEmail) {
    if (!accessToken) return false;
    if (!(await ensureFb())) return false;
    try {
      const auth = window.firebase.auth();
      const curEmail = (auth.currentUser?.email || '').toLowerCase();
      if (curEmail && (!expectedEmail || curEmail === String(expectedEmail).toLowerCase())) return true;
      const cred = window.firebase.auth.GoogleAuthProvider.credential(null, accessToken);
      await auth.signInWithCredential(cred);
      return true;
    } catch (e) {
      console.warn('Silent Firebase sync skipped:', e?.code || e);
      return false;
    }
  };

  window.signInEnterpriseAccount = async function (forceSelectAccount = false) {
    if (ent.signingIn) return;
    ent.signingIn = true;
    renderEnterpriseWorkspace();
    try {
      if (!(await ensureFb())) {
        showToast('目前為離線環境，無法連線企業雲端檔案室。', 'error');
        return;
      }
      if (!forceSelectAccount && window.googleAuthState?.accessToken && Date.now() < (window.googleAuthState.expiresAt || 0) - 15000) {
        const synced = await window.syncEnterpriseAuthFromGoogleToken(window.googleAuthState.accessToken, window.googleAuthState.user?.email);
        if (synced) {
          showToast('已自動沿用 Google 帳號登入企業專案！', 'success');
          return;
        }
      }
      const p = new window.firebase.auth.GoogleAuthProvider();
      p.addScope('https://www.googleapis.com/auth/drive.file');
      const params = {};
      if (forceSelectAccount) {
        params.prompt = 'select_account';
      } else {
        const rem = typeof getRememberedGoogleProfile === 'function' ? getRememberedGoogleProfile() : null;
        if (rem?.email) params.login_hint = rem.email;
      }
      if (Object.keys(params).length) p.setCustomParameters(params);
      const res = await window.firebase.auth().signInWithPopup(p);
      let driveSynced = false;
      if (res?.credential?.accessToken && typeof window.syncGoogleDriveFromFirebaseResult === 'function') {
        driveSynced = !!(await window.syncGoogleDriveFromFirebaseResult(res));
      }
      showToast(
        driveSynced
          ? '已登入企業專案檔案室（並同步雲端硬碟）！'
          : '已登入企業專案檔案室！（本機雲端硬碟保留原帳號，未覆寫）',
        'success'
      );
    } catch (e) {
      if (e?.code === 'auth/popup-blocked') {
        try {
          const p2 = new window.firebase.auth.GoogleAuthProvider();
          p2.addScope('https://www.googleapis.com/auth/drive.file');
          await window.firebase.auth().signInWithRedirect(p2);
        } catch (re) {
          showToast('導向登入失敗：' + (re?.message || re?.code || re), 'error');
        }
      } else if (e?.code !== 'auth/popup-closed-by-user' && e?.code !== 'auth/cancelled-popup-request') {
        showToast('登入失敗：' + (e.message || e.code), 'error');
      }
    } finally {
      ent.signingIn = false;
      renderEnterpriseWorkspace();
    }
  };

  window.signInEnterpriseWithApple = async function () {
    if (ent.signingIn) return;
    ent.signingIn = true;
    renderEnterpriseWorkspace();
    try {
      if (!(await ensureFb())) {
        showToast('目前為離線環境，無法連線企業雲端檔案室。', 'error');
        return;
      }
      const p = new window.firebase.auth.OAuthProvider('apple.com');
      p.addScope('email');
      p.addScope('name');
      await window.firebase.auth().signInWithPopup(p);
      showToast('已透過 Apple 帳號登入企業專案檔案室！', 'success');
    } catch (e) {
      if (e?.code === 'auth/popup-blocked') {
        try {
          const p2 = new window.firebase.auth.OAuthProvider('apple.com');
          p2.addScope('email');
          p2.addScope('name');
          await window.firebase.auth().signInWithRedirect(p2);
        } catch (re) {
          showToast('Apple 導向登入失敗：' + (re?.message || re?.code || re), 'error');
        }
      } else if (e?.code === 'auth/operation-not-allowed') {
        showToast('後台尚未啟用 Apple 登入，請先使用 Google 登入，或改用「分享／存到檔案」保存至 iCloud。', 'info');
      } else if (e?.code !== 'auth/popup-closed-by-user' && e?.code !== 'auth/cancelled-popup-request') {
        showToast('Apple 登入失敗：' + (e.message || e.code), 'error');
      }
    } finally {
      ent.signingIn = false;
      renderEnterpriseWorkspace();
    }
  };

  window.signOutEnterpriseAccount = async function () {
    if(window.hasFieldDrafts?.()&&!confirm('登出將清除本帳號未歸檔的本機施工日誌、稽查、計畫書草稿及應變底稿；已明確儲存雲端的個人草稿可於重新登入後取回。未同步的本機變更會遺失。確定登出？'))return;
    suppressAutoFirebaseSync = true;
    if (window.firebase?.apps.length) { await window.firebase.auth().signOut(); showToast('已登出企業專案檔案室', 'info'); }
  };

  let deletingAccount = false;
  let suppressAutoFirebaseSync = false;
  async function checkAccountProjects(user) {
    const email = roleEmail(user.email), db = getDb();
    if (!db || !email || !user.uid || ent.user?.uid !== user.uid || ent.user?.email !== email)
      throw Error('無法確認登入身分，請重新登入');
    const projects = db.collection('projects');
    const snapshots = await Promise.all([
      projects.where('adminEmails','array-contains',email).get({source:'server'}),
      projects.where('pmEmail','==',email).get({source:'server'})
    ]);
    const blockers = new Map();
    for (const snap of snapshots) {
      if (snap.metadata?.fromCache || snap.metadata?.hasPendingWrites) throw Error('請等候專案權限同步完成');
      for (const doc of snap.docs) {
        const p = doc.data(), admins = normalizedEmails(p.adminEmails);
        if (p.status === 'purged') continue;
        const role = admins.includes(email) ? (admins.length===1 ? '唯一管理員' : '管理員') : '負責人';
        blockers.set(doc.id, (p.name || doc.id) + '（' + role + (isArchived(p)?'，已封存':'') + '）');
      }
    }
    return [...blockers.values()];
  }
  window.deleteEnterpriseAccount = function () {
    if (deletingAccount || handoverBusy) return;
    const auth = window.firebase?.apps?.length ? window.firebase.auth() : null;
    const user = auth?.currentUser;
    if (!user) {
      showToast('目前尚未登入企業專案帳號，若需清除本機資料請使用「清除本機資料」功能。', 'info');
      return;
    }
    const email = user.email || '';
    askEnterpriseConfirm(
      '永久刪除登入帳號',
      `確定要永久刪除帳號「${email}」嗎？\n\n此操作會立即移除您的 Firebase 登入帳號並清除本機暫存登入憑證，且無法復原。\n（註：個人 Google 雲端硬碟檔案不會被刪除；已核備的企業專案歷史紀錄仍歸屬所屬專案團隊保存；您自己的施工日誌及稽查雲端草稿會先嘗試清除，如無法確認清除則停止刪帳。）`,
      async () => {
        if (deletingAccount || handoverBusy) return;
        deletingAccount = true;
        beginEntBusy();
        renderEnterpriseWorkspace();
        try {
          const blockers = await checkAccountProjects(user);
          if (auth.currentUser?.uid !== user.uid || ent.user?.uid !== user.uid)
            throw Error('登入身分已變更，已取消刪除');
          if (blockers.length) {
            askEnterpriseConfirm('已停止刪帳，請先移交專案',
              `您仍負責或管理 ${blockers.length} 個專案。請至「負責人移交」處理後再刪帳，封存專案也需交接。
${blockers.slice(0,5).join('\n')}${blockers.length>5?'\n…':''}`,
              () => window.setEnterpriseSubTab('handover'));
            return;
          }
          await clearOwnCloudFieldDrafts(user.uid);
          if(auth.currentUser?.uid!==user.uid || ent.user?.uid!==user.uid)throw Error('登入身分已變更，已取消刪除');
          suppressAutoFirebaseSync = true;
          await user.delete();
          try { await clearSubmissionDrafts(user.uid); } catch (_) { showToast('請手動清除本機送審草稿', 'warning'); }
          try {
            localStorage.removeItem('tbm_enterprise_active_project_v1');
            purgeFieldDrafts(user.uid);purgeBackupReceipt(user.uid);
            if (typeof getLocalWorkspaceOwnerEmail === 'function' && getLocalWorkspaceOwnerEmail() === roleEmail(email)) {
              if (typeof setLocalWorkspaceOwnerEmail === 'function') setLocalWorkspaceOwnerEmail('');
              else localStorage.removeItem('tbm_local_owner_email_v5');
            }
          } catch (_) {}
          if (typeof window.signOutGoogleAccount === 'function') {
            try { await window.signOutGoogleAccount(true); } catch (_) {}
          }
          showToast('已永久刪除您的帳號並登出。', 'success');
        } catch (err) {
          const code = err?.code || '';
          if (code === 'auth/requires-recent-login') {
            showToast('基於安全考量，請先登出並重新登入後，再執行一次「刪除帳號」。', 'warning');
          } else {
            showToast('刪除帳號失敗：' + (err?.message || err), 'error');
          }
        } finally {
          deletingAccount = false;
          endEntBusy();
          renderEnterpriseWorkspace();
        }
      }
    );
  };

  const getEnterpriseMeetingData = (r) => r?.payload || r?.meetingData || {};
  function recordAttendance(record) {
    const data = getEnterpriseMeetingData(record);
    const rows = data.signatures?.filter(Boolean) || [];
    const entries = rows.length || Number(record.signersCount) || 0;
    if (!rows.length) return {people:entries ? '' : 0, entries, needsCheck:entries > 0};
    const count = meetingAttendance(data);
    return {people:count.people, entries, needsCheck:count.needsCheck || count.entries !== entries};
  }
  function recordAttendanceLabel(record) {
    const {people, entries, needsCheck} = recordAttendance(record);
    return `${people === '' ? '' : '實到 ' + people + ' 人｜'}簽名 ${entries} 筆${needsCheck ? '（待核對）' : ''}`;
  }
  let detailRequest = 0;
  let projectRequest = 0;
  let busyCount = 0;
  function beginEntBusy() { busyCount++; ent.busy = true; }
  function endEntBusy() { busyCount = Math.max(0, busyCount - 1); ent.busy = busyCount > 0; }
  let photoEpoch = 0;
  let detailOwner = '';
  let loadedAllDetails = false;
  const detailSources = [
    ['records', 'submittedAt', 50], ['handoverLogs', 'at', 30],
    ['inspections', 'createdAtMs', 80], ['dailyLogs', 'date', 60], ['permits', 'updatedAt', 30], ['plans','updatedAt',15], ['qualifications','revisedAt',100,'plans'], ['formLibrary','formAt',50,'plans'], ['ownerSubmissions','trackingAt',50,'plans'],
  ];
  function clearProjectDetails() {
    window.closeArchiveViewer?.();
    if(typeof document!=='undefined')document.querySelector('[data-field-cloud-index]')?.close();
    detailRequest++;
    photoEpoch++;
    for (const [key] of detailSources) ent[key] = [];
    ent.dailyLogPhotos = [];
    ent.inspDraftPhoto = '';
    ent.dailyDraftScope = ''; ent.inspectionDraftScope = ''; ent.inspDraft = null;
    ent.detailErrors = [];
    ent.partialDetails = [];
    ent.loadingDetails = false;
    detailOwner = '';
    loadedAllDetails = false;
  }
  async function loadDetails(all = false) {
    const db = getDb(), p = getProj();
    if (!db || !p || !ent.user) { clearProjectDetails(); return; }
    if (ent.selectedProjectId !== p.id) ent.selectedProjectId = p.id;
    const owner = ent.user.uid + ':' + p.id;
    if (owner !== detailOwner) clearProjectDetails();
    detailOwner = owner;
    const request = ++detailRequest;
    const current = () => request === detailRequest && ent.selectedProjectId === p.id &&
      ent.user?.uid + ':' + p.id === owner;
    ent.loadingDetails = true;
    try {
      const results = await Promise.all(detailSources.map(async ([key, field, size, collection=key]) => {
        try {
          const query = db.collection('projects').doc(p.id).collection(collection).orderBy(field, 'desc');
          const rows = [];
          let cursor;
          do {
            const page = await (cursor ? query.startAfter(cursor) : query).limit(size + 1).get();
            if (!current()) return;
            if (page.metadata?.fromCache) throw new Error('尚未取得伺服器資料');
            rows.push(...page.docs.slice(0, size).map(d => ({ ...d.data(), id: d.id })));
            cursor = page.docs.length > size ? page.docs[size - 1] : null;
          } while (all && cursor);
          return { key, rows:key==='qualifications'?rows.filter(isQualificationDoc):key==='formLibrary'?rows.filter(row=>isFieldTemplate(row)||isFieldRecord(row)):key==='ownerSubmissions'?rows.filter(isOwnerSubmission):rows, partial: !!cursor };
        } catch (e) {
          console.warn(key + ' load failed', e);
          return { key, rows: [], failed: true };
        }
      }));
      if (!current()) return;
      for (const result of results) ent[result.key] = result.rows;
      ent.detailErrors = results.filter(r => r.failed).map(r => r.key);
      ent.partialDetails = results.filter(r => r.partial).map(r => r.key);
      if (all && ent.detailErrors.length === 0) loadedAllDetails = true;
    } finally {
      if (request === detailRequest) ent.loadingDetails = false;
    }
  }

  window.loadAllProjectDetails = async function () {
    if (!window.isEnterprisePlanActive() || ent.loadingDetails) return;
    const pending = loadDetails(true);
    renderEnterpriseWorkspace();
    await pending;
    renderEnterpriseWorkspace();
  };
  function todayRecordLabel(count) {
    if (ent.loadingDetails) return '載入中';
    if (ent.detailErrors?.includes('records')) return '待同步';
    if (ent.partialDetails?.includes('records')) return count ? `至少 ${count} 筆` : '待確認';
    return count ? `${count} 筆` : '尚無紀錄';
  }
  async function withProject(db, p, write, allowArchived = false, prepareReads = null) {
    const ref = db.collection('projects').doc(p.id);
    return db.runTransaction(async tx => {
      const projectRead=tx.get(ref);
      // Independent document reads can share one network wait. Project state is
      // still verified on the same transaction before any write is issued.
      const [projectSnap,prepared]=prepareReads?await Promise.all([projectRead,prepareReads(tx,ref)]):[await projectRead,undefined];
      const live=projectSnap.data();
      if (!live || live.deleting || live.status === 'purged' || (!allowArchived && (isArchived(live) || live.restoreInProgress))) throw new Error('專案已封存或正在清除');
      return write(tx, ref, live, prepared);
    });
  }
  function requireDetails(...keys) {
    if (ent.loadingDetails || keys.some(k => ent.detailErrors?.includes(k) || ent.partialDetails?.includes(k))) {
      showToast('資料尚未齊全，請先載入完整紀錄再試。', 'warning');
      return false;
    }
    return true;
  }

  window.refreshEnterpriseProjects = async function () {
    const db = getDb();
    if (!db || !ent.user) return renderEnterpriseWorkspace();
    beginEntBusy();
    renderEnterpriseWorkspace();
    try {
      const request = ++projectRequest;
      const em = ent.user.email;
      const snaps = await Promise.all([
        db.collection('projects').where('memberEmails', 'array-contains', em).get(),
        db.collection('projects').where('pmEmail', '==', em).get(),
        db.collection('projects').where('adminEmails', 'array-contains', em).get(),
      ]);
      if (request !== projectRequest) return;
      const m = new Map();
      snaps.forEach((s) => s.forEach((d) => m.set(d.id, { id: d.id, ...d.data() })));
      ent.projects = [...m.values()].filter(p=>p.status!=='purged').sort((a, b) => {
        const aArch = a.status === 'archived' ? 1 : 0;
        const bArch = b.status === 'archived' ? 1 : 0;
        if (aArch !== bArch) return aArch - bArch;
        return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
      });
      if (!ent.projects.some((p) => p.id === ent.selectedProjectId)) ent.selectedProjectId = ent.projects[0]?.id || '';
      try { localStorage.setItem(ACTIVE_KEY, ent.selectedProjectId); } catch (_) {}
      await loadDetails(loadedAllDetails);
    } catch (e) { showToast('讀取企業專案失敗：' + (e.message || e), 'error'); }
    finally { endEntBusy(); renderEnterpriseWorkspace(); }
  };

  window.selectEnterpriseProject = async (id) => {
    if (!ent.projects.some(p => p.id === id) || id === ent.selectedProjectId) return;
    if ((ent.fieldDraftErrors?.[ent.dailyDraftScope] || ent.fieldDraftErrors?.[ent.inspectionDraftScope]) && !confirm('目前草稿未能寫入本機，切換後仍僅暫存於本頁。請勿關閉網頁。確定切換？')) {
      renderEnterpriseWorkspace();
      return;
    }
    ent.selectedProjectId = id;
    try { localStorage.setItem(ACTIVE_KEY, id); } catch (_) {}
    clearProjectDetails();
    const pending = loadDetails();
    renderEnterpriseWorkspace();
    await pending;
    renderEnterpriseWorkspace();
  };
  window.setEnterpriseSubTab = (t) => {
    fieldCloudEpoch++;
    ent.workbenchProjectForm=t==='projectForm';
    ent.activeSubTab = ent.workbenchProjectForm?'archive':t;
    if(ent.user&&window.isEnterprisePlanActive()){ent.workbenchView='module';if(window.activeTab!==5)switchTab(5);}
    renderEnterpriseWorkspace();
  };
  window.setEnterpriseArchiveFilter = (f) => { ent.archiveFilter = f; renderEnterpriseWorkspace(); };

  let applyingProjectToMeeting = false;
  window.applyEnterpriseProjectToMeeting = function () {
    const p = getProj(), original = window.currentMeeting, uid = ent.user?.uid;
    if (!p || !original || !uid || applyingProjectToMeeting) return;
    const same = () => ent.user?.uid === uid && getProj()?.id === p.id &&
      window.currentMeeting === original && !window.switchingWorkspace && !window.__tbmWipingLocalData;
    const doApply = async (createNew) => {
      if (applyingProjectToMeeting || !same()) return showToast('帳號、專案或會議已切換，請重新操作。','warning');
      applyingProjectToMeeting = true;
      try {
        // A signed or published briefing is immutable. Preserve it before moving
        // to another meeting, even when local storage is full or unavailable.
        if (createNew && !await persistAllStateImmediately(false))
          return showToast('原單尚未存妥，已取消開新單。請先完成儲存。','error');
        if (!same()) return showToast('帳號、專案或會議已切換，請重新操作。','warning');
        if (!createNew && (original.signatures?.length || (original.relayKey && original.relayPublished !== false)))
          return showToast('原單已簽名或正在收件，請重新操作並另開新單。','warning');
        const meeting = createNew ? createDefaultMeeting(true) : original;
        meeting.enterpriseProjectId = p.id;
        meeting.projectName = p.name || meeting.projectName;
        meeting.isDefaultUnmodified = false;
        if (p.contractors?.[0]) meeting.contractor = p.contractors[0];
        window.currentMeeting = meeting;
        syncFormFromCurrentMeeting();
        switchTab(1);
        const saved = await persistAllStateImmediately(true);
        if (window.currentMeeting !== meeting || ent.user?.uid !== uid) return;
        if (!saved) return showToast('新資料尚未存妥，請勿關閉頁面，請重新儲存。','error');
        showToast(createNew ? `已開新單並套用專案「${p.name}」` : `已套用專案「${p.name}」`, 'success');
      } catch (e) { showToast('套用專案未完成：' + (e.message || e), 'error'); }
      finally { applyingProjectToMeeting = false; }
    };
    if (original.enterpriseProjectId && original.enterpriseProjectId !== p.id) {
      return askEnterpriseConfirm('切換工程專案', '另開空白新單，避免將原專案缺失帶到其他工程？', () => doApply(true));
    }
    const sigCount = (original.signatures || []).length;
    if (sigCount > 0 || (original.relayKey && original.relayPublished !== false)) {
      return askEnterpriseConfirm(
        sigCount ? '目前已有人員簽名' : '目前正在掃碼收件',
        `目前會議（${original.docNo || ''}）${sigCount ? `已有 ${sigCount} 筆簽名` : '已發布 QR 簽名連結'}。為避免變更已告知的內容，是否保留原紀錄並另開新單套用「${p.name}」？`,
        () => doApply(true)
      );
    }
    return doApply(false);
  };

  const pendingProjectCreates = new Map();
  window.createEnterpriseProjectPrompt = async function () {
    if (typeof window.isEnterprisePlanActive === 'function' && !window.isEnterprisePlanActive()) {
      return showToast('此功能為企業版專屬。', 'warning');
    }
    const db = getDb(); if (ent.creatingProject || ent.busy) return;
    if (!db || !ent.user) return showToast('請先登入企業專案帳號', 'error');
    const name = (byId('entNewProjName')?.value || '').trim();
    if (!name) return showToast('請輸入工程專案名稱', 'error');
    const code = (byId('entNewProjCode')?.value || '').trim() || `PRJ-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const client = (byId('entNewProjClient')?.value || '').trim() || '業主單位';
    const contractor = (byId('entNewProjContractor')?.value || '').trim() || '主要承攬商';
    const user = ent.user;
    const key = JSON.stringify([user.uid,name,byId('entNewProjCode')?.value?.trim() || '',client,contractor]);
    const slot = 'tbm_pending_create_' + sha256HexSync(key);
    const button = byId('entCreateProject');
    const label = button?.textContent;
    ent.creatingProject = true;
    if (button) { button.disabled=true; button.textContent='建立中…'; }
    try {
      const projects=db.collection('projects');
      let pending=pendingProjectCreates.get(key);
      if (!pending) {
        try { pending=JSON.parse(sessionStorage.getItem(slot)); } catch {}
      }
      if (!pending && ent.projects.some(p=>p.name?.trim()===name) &&
          !window.confirm('已有相同名稱的工程專案。仍要建立另一個專案嗎？取消可返回專案清單。')) return;
      let completed=false;
      if (pending) {
        const owned=await projects.where('adminEmails','array-contains',user.email).get({source:'server'});
        if (owned.metadata?.fromCache || owned.metadata?.hasPendingWrites) throw Error('請等候伺服器同步完成');
        completed=owned.docs.some(d=>d.id===pending.id);
      } else {
        pending={id:projects.doc().id,code,inviteCode:'TBM-'+crypto.randomUUID().replaceAll('-','').toUpperCase(),ts:nowStr()};
        pendingProjectCreates.set(key,pending);
        try {sessionStorage.setItem(slot,JSON.stringify(pending));} catch {}
      }
      if (user.uid!==ent.user?.uid) return;
      const {id,inviteCode,ts}=pending;
      if (!completed) {
        const ref=projects.doc(id);
        const batch=db.batch();
        batch.set(ref, {
          code:pending.code, name, client, contractors:[contractor], status:'active',
          pmEmail:user.email, pmName:user.name, adminEmails:[user.email], memberEmails:[user.email],
          inviteCode, createdAt:ts, updatedAt:ts,
          members:[{email:user.email,name:user.name,title:'專案負責人 (PM)',role:'pm',joinedAt:ts}]
        });
        batch.set(db.collection('inviteCodes').doc(inviteCode),{projectId:id,projectName:name,createdAt:ts});
        batch.set(ref.collection('handoverLogs').doc('created'),{at:ts,fromName:'系統建檔',fromEmail:'',toName:user.name,
          toEmail:user.email,operator:user.name,note:'建立工程專案與專屬檔案室。'});
        await batch.commit();
      }
      if (user.uid!==ent.user?.uid) return;
      ent.selectedProjectId=id;
      ent.activeSubTab='archive';
      await window.refreshEnterpriseProjects();
      if (user.uid!==ent.user?.uid) return;
      if (!ent.projects.some(x=>x.id===id)) return showToast('建案已送出，請重新整理確認。重試會核對原建案。','warning');
      ent.workbenchProjectForm=false;renderEnterpriseWorkspace();
      pendingProjectCreates.delete(key);
      try {sessionStorage.removeItem(slot);} catch {}
      showToast(`已建立專案「${name}」！`,'success');
    } catch (e) {
      showToast('未確認建案成功，請使用原資料重試。' + (e.message || e),'error');
    } finally {
      ent.creatingProject=false;
      const current=byId('entCreateProject');
      if (current) { current.disabled=!!ent.busy; if(current===button) current.textContent=label; }
    }
  };

  function stripJoinParamFromUrl() {
    try {
      const u = new URL(window.location.href);
      if (u.searchParams.has('join')) {
        u.searchParams.delete('join');
        window.history.replaceState({}, '', u.pathname + u.search + u.hash);
      }
    } catch (_) {}
  }

  let joiningProject = false;
  window.joinEnterpriseProjectByCode = async function (raw) {
    const db = getDb(), user = ent.user;
    const code = String(raw || byId('entJoinCodeInput')?.value || '').trim().toUpperCase();
    if (!db || !user) { ent.pendingJoinCode = code; return window.signInEnterpriseAccount(); }
    if (!window.isEnterprisePlanActive()) {
      stripJoinParamFromUrl();
      return showToast('加入企業工程專案為企業版專屬功能。', 'warning');
    }
    if (!code) return showToast('請輸入專案邀請碼', 'error');
    if (joiningProject) return;
    const same = () => ent.user?.uid === user.uid && ent.user?.email === user.email &&
      window.firebase.auth().currentUser?.uid === user.uid && window.isEnterprisePlanActive();
    const checkAccount = () => { if (!same()) throw Error('帳號或方案已切換，請重新確認邀請。'); };
    joiningProject = true;
    try {
      checkAccount();
      const inv = await db.collection('inviteCodes').doc(code).get({source:'server'});
      checkAccount();
      if (!inv.exists) { stripJoinParamFromUrl(); return showToast('查無此邀請碼', 'error'); }
      const { projectId, projectName } = inv.data();
      const projRef = db.collection('projects').doc(projectId);
      let alreadyMember = false;
      // Non-members cannot read the project before joining. Existing members must
      // be confirmed from the server rather than from a stale local project list.
      let snap;
      try { snap = await projRef.get({source:'server'}); } catch (_) {}
      checkAccount();
      if (snap?.exists) {
        const data = snap.data() || {};
        if (data.deleting) { stripJoinParamFromUrl(); return showToast('此專案正在清除中，無法加入。', 'error'); }
        alreadyMember = normalizedEmails(data.memberEmails).includes(user.email) || isPmOrAdmin(data);
        if (!alreadyMember && isArchived(data)) { stripJoinParamFromUrl(); return showToast('此專案已結案封存，無法加入新成員。', 'warning'); }
      }
      if (!alreadyMember) {
        await projRef.update({
          joinProof: code,
          memberEmails: window.firebase.firestore.FieldValue.arrayUnion(user.email),
          members: window.firebase.firestore.FieldValue.arrayUnion({ email: user.email, name: user.name, title: '現場工程師', role: 'member', joinedAt: nowStr() }),
        });
      }
      checkAccount();
      ent.selectedProjectId = projectId;
      await window.refreshEnterpriseProjects();
      checkAccount();
      if (!ent.projects.some(p => p.id === projectId))
        return showToast('邀請已處理，但尚無法確認成員資料，請重新整理後再核對。','warning');
      stripJoinParamFromUrl();
      ent.workbenchProjectForm=false;renderEnterpriseWorkspace();
      showToast(alreadyMember ? `您已是專案「${projectName || code}」的成員，已切換至此專案！` : `已加入專案「${projectName || code}」！`, alreadyMember ? 'info' : 'success');
    } catch (e) { showToast('加入未完成：' + (e.message || e), 'error'); }
    finally { joiningProject = false; }
  };

  window.copyEnterpriseInviteLink = function () {
    const p = getProj();
    if (!p) return;
    if (isArchived(p)) return showToast('此專案已結案封存，如需邀請新成員請先重新啟用。', 'info');
    const url = `${location.origin}${location.pathname}?join=${encodeURIComponent(p.inviteCode)}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(url)
        .then(() => showToast('已複製小組邀請連結！', 'success'))
        .catch(() => showToast(`邀請碼：${p.inviteCode}`, 'info'));
    } else showToast(`邀請碼：${p.inviteCode}`, 'info');
  };

  window.submitCurrentMeetingToProjectArchive = async function () {
    if (!window.isEnterprisePlanActive()) {
      showToast('「送交專案檔案室」為企業版專屬功能，請升級企業版。', 'warning');
      return;
    }
    const db = getDb(), p = getProj(), m = window.currentMeeting;
    if (!ent.user || !p) { showToast('請先登入企業帳號並選擇專案', 'info'); if (typeof switchTab === 'function') switchTab(ent.user&&window.isEnterprisePlanActive()?5:4); return; }
    if (isArchived(p)) return showToast('此專案已結案封存，無法送交新紀錄；如需補件請由負責人重新啟用專案。', 'error');
    if (!m?.docNo) return showToast('目前沒有可送交的會議紀錄', 'error');
    if (m.enterpriseProjectId && m.enterpriseProjectId !== p.id) return showToast('會議來自其他專案，請先切回原專案。','warning');
    try {
      const recRef = db.collection('projects').doc(p.id).collection('records').doc(m.docNo);
      const snap = JSON.parse(JSON.stringify(m));
      for (const k of ['relayKey', 'relayRevision', 'relayBasis', 'relayExpiresAt', 'relayIssuedAt', 'relayPublished', 'relayCleaned', 'relayProtocol', 'relayOwnerUid']) {
        delete snap[k];
      }
      const byteSize = (obj) => new TextEncoder().encode(JSON.stringify(obj)).byteLength;
      const buildRecPayload = (payloadSnap) => ({
        docNo: m.docNo, displayDocNo: typeof formatDisplayDocNo === 'function' ? formatDisplayDocNo(m.docNo) : m.docNo,
        date: m.date || '', time: m.time || '', projectName: m.projectName || p.name, contractor: m.contractor || '',
        workSummary: m.workSummary || '工具箱會議紀錄', signersCount: (payloadSnap.signatures || []).length,
        sha256: typeof computeMeetingIntegrityCode === 'function' ? computeMeetingIntegrityCode(payloadSnap) : '',
        submittedBy: ent.user.name, submittedByEmail: ent.user.email, submittedAt: nowStr(),
        status: 'pending', approvedBy: '', approvedAt: '', payload: payloadSnap,
      });
      let photosOmitted = false;
      let recPayload = buildRecPayload(snap);
      if (byteSize(recPayload) > 900 * 1024 && Array.isArray(snap.photos) && snap.photos.length) {
        snap.photos = [];
        snap.photoIds = [];
        photosOmitted = true;
        recPayload = buildRecPayload(snap);
      }
      if (byteSize(recPayload) > 950 * 1024) {
        return showToast('此筆紀錄資料量超過雲端單檔上限（1MB），請改以 PDF 匯出歸檔。', 'error');
      }
      await withProject(db, p, async tx => {
        const existingRec = await tx.get(recRef);
        if (existingRec.exists && existingRec.data()?.status === 'approved') {
          throw new Error('APPROVED_LOCKED');
        }
        tx.set(recRef, recPayload);
      });
      await loadDetails(loadedAllDetails); renderEnterpriseWorkspace();
      showToast(photosOmitted ? `已送交「${p.name}」檔案室（因容量上限未附照片，建議同步匯出 PDF 歸檔）` : `已送交「${p.name}」檔案室，待 ${p.pmName} 覆核！`, photosOmitted ? 'info' : 'success');
    } catch (e) {
      if (e?.message === 'APPROVED_LOCKED') showToast('此單號已完成核備歸檔，不可覆蓋原紀錄；如需補件請使用「複製為今日」另開新單。', 'error');
      else showToast('送交失敗：' + (e.message || e), 'error');
    }
  };

  window.openEnterpriseRecordInViewer = function (recId) {
    const record = ent.records.find(row => row.id === recId);
    const snapshot = structuredClone(getEnterpriseMeetingData(record));
    if (!record || !validMeeting(snapshot)) return showToast('此筆紀錄缺少完整內容', 'error');
    openArchiveViewer(snapshot);
  };

  const approvingRecords = new Set();
  window.approveEnterpriseRecord = async function (recId) {
    if (typeof window.isEnterprisePlanActive === 'function' && !window.isEnterprisePlanActive()) {
      return showToast('此功能為企業版專屬。', 'warning');
    }
    const db = getDb(), p = getProj(), uid = ent.user?.uid;
    if (!db || !p || !uid || !isPmOrAdmin(p)) return showToast('僅現任專案負責人或管理員可核備', 'error');
    const lockKey = `${p.id}::${recId}`;
    if (approvingRecords.has(lockKey)) return;
    approvingRecords.add(lockKey);
    try {
      await withProject(db, p, async (tx, ref) => {
        const recRef = ref.collection('records').doc(recId);
        const snap = await tx.get(recRef);
        if (!snap.exists) throw Error('找不到此筆紀錄');
        if (snap.data()?.status === 'approved') throw Error('ALREADY_APPROVED');
        tx.update(recRef, {
          status: 'approved', approvedBy: ent.user.name, approvedByEmail: ent.user.email, approvedAt: nowStr(),
        });
      });
      if (ent.user?.uid !== uid || ent.selectedProjectId !== p.id) return;
      await loadDetails(loadedAllDetails); renderEnterpriseWorkspace();
      showToast('已完成核備簽認！', 'success');
    } catch (e) {
      if (e?.message === 'ALREADY_APPROVED') showToast('此筆紀錄已完成核備簽認。', 'info');
      else showToast('核備失敗：' + (e.message || e), 'error');
    } finally {
      approvingRecords.delete(lockKey);
    }
  };

  let handoverBusy = false;
  function transferPatch(live, oldEmail, next, newName, action, adminOnly) {
    const before = normalizedEmails(live.adminEmails);
    const transferring = before.includes(oldEmail) && action !== 'retain';
    const emails = normalizedEmails(live.memberEmails);
    const members = (live.members || []).map(m => ({...m,email:roleEmail(m.email)}));
    if (transferring && !emails.includes(next))
      throw Error('管理權只能交給已加入專案的成員，請先邀請對方加入。');
    if (transferring && !isAdmin(live)) throw Error('只有管理員可以移交管理權');
    const patch = {};
    if (transferring) {
      patch.adminEmails = normalizedEmails([...before.filter(e=>e!==oldEmail),next]);
    }
    if (action === 'remove') {
      patch.memberEmails = emails.filter(e=>e!==oldEmail);
      patch.members = members.filter(m=>m.email!==oldEmail);
    } else {
      patch.memberEmails = emails;
      patch.members = members.map(m=>m.email===oldEmail
        ? {...m,role:'member',title:action==='retain'?'專案管理員':'專案成員'} : m);
    }
    if (!adminOnly) {
      const ex = patch.members.find(m=>m.email===next);
      const name = newName || ex?.name || next;
      patch.pmEmail=next;
      patch.pmName=name;
      if (!patch.memberEmails.includes(next)) patch.memberEmails.push(next);
      patch.members = patch.members.filter(m=>m.email!==next);
      patch.members.push({...ex,email:next,name,role:'pm',title:'專案負責人 (PM)',joinedAt:ex?.joinedAt || nowStr()});
    }
    return patch;
  }

  window.executeEnterpriseHandover = async function (adminOnly = false) {
    const db = getDb(), p = getProj(), actor = ent.user;
    if (handoverBusy || deletingAccount) return;
    if (!db || !p || !actor || !isPmOrAdmin(p)) return showToast('僅現任專案負責人或管理員可移交', 'error');
    const pm = roleEmail(p.pmEmail), old = adminOnly ? actor.email : pm;
    const next = adminOnly ? pm : roleEmail(byId('entHandoverNewEmail')?.value);
    const newName = adminOnly ? p.pmName : (byId('entHandoverNewName')?.value || '').trim();
    const action = adminOnly ? 'remove' : byId('entHandoverOldAction')?.value;
    const note = adminOnly ? '' : (byId('entHandoverNote')?.value || '').trim();
    const oldAdmin = normalizedEmails(p.adminEmails).includes(old);
    if (adminOnly && !isAdmin(p)) return showToast('僅管理員可移交管理權','error');
    if (!old || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next) || next===old)
      return showToast('請確認接任者信箱正確，且與原負責人不同。','error');
    if (!['keep','remove','retain'].includes(action) || (action==='retain' && !oldAdmin)) return;
    const transfer = oldAdmin && action!=='retain';
    if (!normalizedEmails(p.memberEmails).includes(next))
      return showToast('管理權只能交給已加入專案的成員。請先邀請對方加入並重新整理。','warning');
    const result = action==='retain' ? '保留管理權' : action==='remove' ? '移除全部專案權限' : '保留為一般成員';
    const summary = (adminOnly ? '移交管理權並退出' : transfer ? '移交負責人及管理權' : '移交負責人') + '，原任' + result;
    askEnterpriseConfirm('確認專案移交', `「${p.name}」\n${old} → ${next}\n${summary}。\n請確認接任者信箱。`, async () => {
      if (handoverBusy || deletingAccount) return;
      const same = () => ent.user?.uid===actor.uid && db && window.firebase.auth().currentUser?.uid===actor.uid &&
        ent.selectedProjectId===p.id;
      if (!same()) return showToast('帳號或專案已變更，已取消移交。','warning');
      handoverBusy=true;
      try {
        await withProject(db, p, (tx,ref,live)=>{
          if (!same() || !isPmOrAdmin(live) || (adminOnly && !isAdmin(live)) ||
              roleEmail(live.pmEmail)!==pm || normalizedEmails(live.adminEmails).includes(old)!==oldAdmin)
            throw Error('負責人或權限已變更，請重新整理');
          const patch = transferPatch(live,old,next,newName,action,adminOnly);
          const at=nowStr();
          tx.update(ref,{...patch,updatedAt:at});
          tx.set(ref.collection('handoverLogs').doc(),{
            at,fromName:adminOnly?actor.name:live.pmName||old,fromEmail:old,
            toName:patch.pmName||live.pmName||next,toEmail:next,operator:actor.name,
            note:[summary,note].filter(Boolean).join('。')
          });
        },true);
        if (ent.user?.uid!==actor.uid) return;
        if (action==='remove' && old===actor.email) {
          ent.projects=ent.projects.filter(x=>x.id!==p.id);
          if (ent.selectedProjectId===p.id) {
            clearProjectDetails();
            ent.selectedProjectId='';
          }
        }
        await window.refreshEnterpriseProjects();
        showToast(`已完成移交給 ${next}。原任${result}。`,'success');
      } catch(e) {showToast('移交失敗：'+(e.message||e),'error');}
      finally {handoverBusy=false;}
    });
  };

  window.saveEnterpriseProjectSettings = async function () {
    if (typeof window.isEnterprisePlanActive === 'function' && !window.isEnterprisePlanActive()) {
      return showToast('此功能為企業版專屬。', 'warning');
    }
    const db = getDb(), p = getProj();
    if (!db || !p || !isPmOrAdmin(p)) return showToast('僅現任專案負責人或管理員可編輯專案資料', 'error');
    const name = (byId('entEditProjName')?.value || '').trim();
    const code = (byId('entEditProjCode')?.value || '').trim();
    const client = (byId('entEditProjClient')?.value || '').trim() || '業主單位';
    const rawContractors = (byId('entEditProjContractors')?.value || '').trim();
    const article213NoticeNo = normalizeArticle213NoticeNo(byId('entEditArticle213NoticeNo')?.value);
    if (!name) return showToast('工程專案名稱不可為空', 'error');
    if (!code) return showToast('專案代碼不可為空', 'error');
    const contractors = rawContractors ? rawContractors.split(/[,，、\n]+/).map((s) => s.trim()).filter(Boolean) : ['主要承攬商'];
    const ts = nowStr();
    try {
      const ref = db.collection('projects').doc(p.id);
      await withProject(db, p, tx => tx.update(ref, { name, code, client, contractors, article213NoticeNo, updatedAt: ts }), true);
      if (p.inviteCode && name !== p.name) {
        try { await db.collection('inviteCodes').doc(p.inviteCode).update({ projectName: name }); } catch (_) {}
      }
      try {
        await withProject(db, p, tx => tx.set(ref.collection('handoverLogs').doc(), {
          at: ts, fromName: ent.user.name, fromEmail: ent.user.email,
          toName: p.pmName || ent.user.name, toEmail: p.pmEmail || ent.user.email,
          operator: ent.user.name,
          note: `編輯專案資料：${code}｜${name}（業主：${client}）。`,
        }), true);
      } catch (_) {}
      await window.refreshEnterpriseProjects();
      showToast('已更新專案資料！', 'success');
    } catch (e) { showToast('更新專案資料失敗：' + (e.message || e), 'error'); }
  };

  function askEnterpriseConfirm(title, message, onConfirm) {
    if (typeof openConfirmDialog === 'function') openConfirmDialog(title, message, onConfirm);
    else if (window.confirm(message)) onConfirm();
  }

  let togglingArchive = false;
  window.toggleEnterpriseProjectArchive = function () {
    if (typeof window.isEnterprisePlanActive === 'function' && !window.isEnterprisePlanActive()) {
      return showToast('此功能為企業版專屬。', 'warning');
    }
    if (togglingArchive) return;
    const db = getDb(), p = getProj(), uid = ent.user?.uid;
    if (!db || !p || !uid || !isPmOrAdmin(p)) return showToast('僅現任專案負責人或管理員可調整專案狀態', 'error');
    const nextArchived = !isArchived(p);
    const title = nextArchived ? '確認結案封存專案' : '確認重新啟用專案';
    const msg = nextArchived
      ? `確定要將「${p.name}」設為結案封存嗎？封存後歷史會議紀錄與交接軌跡皆會完整保留並可匯出，但現場將無法再送交新單據（隨時可重新啟用）。`
      : `確定要重新啟用已封存的專案「${p.name}」嗎？重新啟用後，小組成員將可繼續送交會議紀錄。`;
    askEnterpriseConfirm(title, msg, async () => {
      if (togglingArchive || ent.user?.uid !== uid || ent.selectedProjectId !== p.id) return;
      togglingArchive = true;
      const ts = nowStr();
      try {
        const ref = db.collection('projects').doc(p.id);
        await withProject(db, p, (tx, _ref, live) => {
          if (isArchived(live) === nextArchived) throw Error('ALREADY_IN_STATE');
          tx.update(ref, {
            status: nextArchived ? 'archived' : 'active',
            archivedAt: nextArchived ? ts : '',
            archivedBy: nextArchived ? ent.user.name : '',
            updatedAt: ts,
          });
          tx.set(ref.collection('handoverLogs').doc(), {
            at: ts, fromName: ent.user.name, fromEmail: ent.user.email,
            toName: p.pmName || ent.user.name, toEmail: p.pmEmail || ent.user.email,
            operator: ent.user.name,
            note: nextArchived ? '專案設為結案封存（歷史紀錄保留唯讀）。' : '專案由結案封存狀態重新啟用。',
          });
        }, true);
        if (ent.user?.uid !== uid) return;
        await window.refreshEnterpriseProjects();
        showToast(nextArchived ? `專案「${p.name}」已結案封存` : `專案「${p.name}」已重新啟用`, 'success');
      } catch (e) {
        if (e?.message === 'ALREADY_IN_STATE') showToast('專案狀態已是最新，請重新整理確認。', 'info');
        else showToast('狀態變更失敗：' + (e.message || e), 'error');
      } finally {
        togglingArchive = false;
      }
    });
  };

  // Keep each document ID outside its original data, including any embedded id field.
  const packKeys = [...new Set(detailSources.map(([key,, ,collection])=>collection||key))];
  const packJson = data => JSON.stringify(data, (_, v) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      return Object.fromEntries(Object.keys(v).sort().map(k => [k,v[k]]));
    }
    return v;
  });
  async function packDigest(data) {
    const bytes = new TextEncoder().encode(packJson(data));
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
  }
  function packCounts(rows) {
    const counts = Object.fromEntries(packKeys.map(k => [k, rows[k].length]));
    const pdfParts=rows.plans.filter(row=>row.data?.kind==='work-plan-pdf-chunk-v1').length;
    const pdfFiles=new Set(rows.plans.flatMap(row=>Array.isArray(row.data?.attachments)?
      row.data.attachments.filter(file=>file?.kind==='work-plan-pdf-v1').map(file=>file.fileId):[])).size;
    if(pdfParts||pdfFiles){
      counts.plans-=pdfParts;counts.pdfFiles=pdfFiles;counts.pdfParts=pdfParts;
    }
    counts.photos = rows.records.reduce((n,r) => n + (getEnterpriseMeetingData(r.data).photos?.length || 0), 0)
      + rows.dailyLogs.reduce((n,r) => n + (r.data.photos?.length || 0), 0)
      + rows.inspections.reduce((n,r) => n + Number(!!r.data.beforePhoto) + Number(!!r.data.afterPhoto), 0);
    return counts;
  }
  const countLabel = (c,rows) => { const quals=rows?.plans?.filter(row=>isQualificationDoc(row.data)).length||0; const coords=rows?.plans?.filter(row=>isCoordinationDoc(row.data)).length||0; const forms=rows?.plans?.filter(row=>typeof isFieldRecord==='function'&&(isFieldRecord(row.data)||isFieldTemplate(row.data))).length||0; const trackers=rows?.plans?.filter(row=>isOwnerSubmission(row.data)).length||0; const draftPlans=rows?.plans?.filter(row=>Object.hasOwn(WORK_PLANS,row.data?.type)&&row.data.status==='draft').length||0; const purgedNotices=rows?.plans?.filter(row=>isContractorNotice(row.data)&&row.data.status==='purged').length||0; const draftPermits=rows?.permits?.filter(row=>isPermitDraft(row.data)).length||0; return `計畫／行前告知 ${(c.plans || 0)-quals-coords-draftPlans-forms-trackers-purgedNotices}（另計畫草稿 ${draftPlans}${purgedNotices?'、告知刪除稽核 '+purgedNotices:''}）、共同作業協調 ${coords}、範本庫／表單 ${forms}、送審追蹤歷程 ${trackers}、資格台帳 ${quals}、許可 ${(c.permits || 0)-draftPermits}（另許可草稿 ${draftPermits}）、會議 ${c.records}、移交 ${c.handoverLogs}、稽查 ${c.inspections}、日誌 ${c.dailyLogs}、照片 ${c.photos}${c.pdfFiles?'、PDF 附件 '+c.pdfFiles:''}`; };
  async function readPackRows(ref) {
    const rows = {};
    for (const key of packKeys) {
      const result = await ref.collection(key).get({source:'server'});
      if (result.metadata?.fromCache || result.metadata?.hasPendingWrites) throw Error('請等候同步完成');
      rows[key] = result.docs.map(doc => ({id:doc.id, data:doc.data()}));
    }
    return rows;
  }
  async function verifyPack(file) {
    if (!file) throw Error('請先選取完整專案備份檔');
    const {checksum, ...pack} = JSON.parse(await file.text());
    const rows = {...pack.rows};
    const counts = {...pack.counts};
    const added = pack.version === 2 ? ['plans','permits'] : pack.version === 3 ? ['plans'] : [];
    for (const key of added) {
      if (Object.hasOwn(rows,key) || Object.hasOwn(counts,key)) throw Error('備份版本與資料不符');
      rows[key] = [];
      counts[key] = 0;
    }
    if (![2,3,4,5].includes(pack.version) || pack.partial !== false || !pack.project?.id || !pack.project.name ||
        !packKeys.every(k => Array.isArray(rows?.[k])) ||
        checksum !== await packDigest(pack) || packJson(counts) !== packJson(packCounts(rows)))
      throw Error('備份不完整、版本不符或檢查碼錯誤，請重新匯出');
    for (const key of packKeys) {
      const seen = new Set();
      for (const row of rows[key]) {
        if (typeof row.id !== 'string' || !row.id || /[\/\x00-\x1f]/.test(row.id) || seen.has(row.id) ||
            !row.data || typeof row.data !== 'object' || Array.isArray(row.data)) throw Error('紀錄格式不符');
        seen.add(row.id);
      }
    }
    if (counts.pdfParts || counts.pdfFiles) {
      if(pack.version!==5)throw Error('PDF 附件需使用新版 v5 完整備份。');
      await validateWorkPlanPdfRows(rows.plans);
    }
    return pack;
  }
  // A device-local receipt records the last successful operation, not proof of
  // ongoing retention, a server-side scheduled backup, or a restored copy.
  function backupReceiptKey(uid, projectId) {
    return 'tbm_backup_receipt_v1:'+encodeURIComponent(uid)+':'+encodeURIComponent(projectId);
  }
  function purgeBackupReceipt(uid,projectId='') {
    const prefix='tbm_backup_receipt_v1:'+encodeURIComponent(uid)+':';
    try {for(let index=localStorage.length-1;index>=0;index--){const key=localStorage.key(index);if(key&&(projectId?key===backupReceiptKey(uid,projectId):key.startsWith(prefix)))localStorage.removeItem(key);}}catch{}
  }
  function readBackupReceipt(uid,projectId) {
    try { const value=JSON.parse(localStorage.getItem(backupReceiptKey(uid,projectId))||'{}');return value&&typeof value==='object'&&!Array.isArray(value)?value:{}; } catch { return {}; }
  }
  function backupReceiptText(uid,projectId) {
    const receipt=readBackupReceipt(uid,projectId);
    const date=value=>typeof value==='number'&&Number.isFinite(value)&&value>0&&value<=Date.now()+60000?new Date(value).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false}):'本機無紀錄';
    return '最近產檔：'+date(receipt.generatedAt)+'｜最近 Drive 儲存確認：'+date(receipt.driveAt)+'｜最近備份檔檢查：'+date(receipt.checkedAt);
  }
  function autoBackupStatus(uid,projectId) {
    const receipt=readBackupReceipt(uid,projectId);
    if(![1,7].includes(receipt.intervalDays))return '關閉自動備份（仍可手動匯出）。';
    const label='每 '+receipt.intervalDays+' 天；本裝置開啟此專案時檢查。';
    if(!navigator.locks?.request)return label+' 此瀏覽器不支援安全多分頁鎖定，請改用手動備份。';
    if(!isPersonalDriveConnected() || roleEmail(window.googleAuthState.user?.email)!==roleEmail(ent.user?.email) || getLocalWorkspaceOwnerEmail()!==roleEmail(ent.user?.email))return label+' 等候相同 Google Drive 帳號連線。';
    if(receipt.driveAt&&Date.now()-receipt.driveAt<receipt.intervalDays*86400000)return label+' 目前不需重複備份。';
    if(receipt.autoResult==='failed')return label+' 上次自動備份未確認成功，可手動重試。';
    if(receipt.autoResult==='running')return label+' 上次開始備份，待確認結果。';
    return label+' 到期待執行。';
  }
  function writeBackupReceipt(uid,projectId,patch) {
    if(ent.user?.uid!==uid||getProj()?.id!==projectId)return false;
    const receipt={...readBackupReceipt(uid,projectId),...patch};
    try {localStorage.setItem(backupReceiptKey(uid,projectId),JSON.stringify(receipt));} catch {return false;}
    const status=byId('entBackupReceipt');if(status)status.textContent=backupReceiptText(uid,projectId);
    const auto=byId('entAutoBackupStatus');if(auto)auto.textContent=autoBackupStatus(uid,projectId);
    return true;
  }
  const markBackupReceipt=(uid,projectId,field)=>writeBackupReceipt(uid,projectId,{[field]:Date.now()});
  function autoBackupReady(p,u) {
    if(!p||!u||ent.user?.uid!==u.uid||ent.user?.email!==u.email||getProj()?.id!==p.id||!window.isEnterprisePlanActive()||window.switchingWorkspace||window.__tbmWipingLocalData||p.deleting||p.restoreInProgress||!isPmOrAdmin(p)||!isPersonalDriveConnected()||roleEmail(window.googleAuthState.user?.email)!==roleEmail(u.email)||getLocalWorkspaceOwnerEmail()!==roleEmail(u.email))return false;
    return [1,7].includes(readBackupReceipt(u.uid,p.id).intervalDays);
  }
  function autoBackupDue(p,u) {
    if(!autoBackupReady(p,u)||window.activeTab!==5||ent.busy||ent.loadingDetails||document.visibilityState!=='visible'||exportingEnterprisePack||!navigator.locks?.request)return false;
    const r=readBackupReceipt(u.uid,p.id),now=Date.now();
    return (!r.driveAt||now-r.driveAt>=r.intervalDays*86400000)&&(!r.autoAttemptAt||now-r.autoAttemptAt>=86400000);
  }
  let autoBackupTimer=0;
  function queueAutoBackup(p){
    clearTimeout(autoBackupTimer);autoBackupTimer=0;
    const u=ent.user;if(!autoBackupDue(p,u))return;
    autoBackupTimer=setTimeout(()=>{
      autoBackupTimer=0;if(!autoBackupDue(p,u))return;
      // A browser-wide exclusive lease prevents two tabs from both scheduling this project.
      // No lock support means fall back to manual rather than risking duplicate cloud uploads.
      navigator.locks.request('tbm-auto-backup:'+u.uid+':'+p.id,{ifAvailable:true},async lock=>{
        if(!lock||!autoBackupDue(p,u))return;
        if(!writeBackupReceipt(u.uid,p.id,{autoAttemptAt:Date.now(),autoResult:'running'}))return;
        await window.exportEnterpriseHandoverPack(true,true);
      }).catch(()=>{});
    },700);
  }
  window.setEnterpriseAutoBackup=function(select){
    const p=getProj(),u=ent.user,days=Number(select.value);if(!p||!u||!isPmOrAdmin(p)||![0,1,7].includes(days))return;
    const previous=readBackupReceipt(u.uid,p.id).intervalDays||0;
    if(days&&!confirm('啟用本裝置的開啟專案自動備份？每 '+days+' 天，僅在此專案開啟、相同帳號的個人 Google Drive 已連線時，另存完整 JSON 至本人私有資料夾。含簽名與附件，會使用 Firestore 讀取額度及 Drive 空間。關閉頁面時不會執行，也不會自動刪除舊備份。確定？')){select.value=String(previous);return;}
    if(!writeBackupReceipt(u.uid,p.id,{intervalDays:days})){select.value=String(previous);showToast('無法儲存本機備份偏好，未啟用自動備份。','warning');return;}
    queueAutoBackup(p);
  };
  let checkingEnterprisePack=false;
  window.checkEnterpriseBackupFile=async function(input) {
    const user=ent.user,p=getProj(),file=input.files?.[0];input.value='';
    if(!user||!p||!file||!window.isEnterprisePlanActive()||checkingEnterprisePack)return;
    const current=()=>ent.user?.uid===user.uid&&ent.user?.email===user.email&&getProj()?.id===p.id;
    const tell=(message,error=false)=>{if(!current())return;const node=byId('entBackupCheckResult');if(node)node.textContent=message;showToast(message,error?'error':'success');};
    checkingEnterprisePack=true;
    const status=byId('entBackupCheckResult');if(status)status.textContent='正在檢查備份格式、筆數、檢查碼及 PDF 附件…';
    try {
      const pack=await verifyPack(file);
      if(pack.project.id!==p.id)throw Error('不是目前專案的備份，請切換正確專案。');
      if(!current())return;
      markBackupReceipt(user.uid,p.id,'checkedAt');
      tell('檔案檢查通過（v'+pack.version+'）：'+countLabel(pack.counts,pack.rows)+'。未執行還原；不代表已與最新雲端比對或來源身分驗證。');
    } catch(e) {tell('備份檔檢查失敗：'+(e.message||e),true);}
    finally {checkingEnterprisePack=false;}
  };
  let exportingEnterprisePack = false;
  function enterprisePackFilename(project, timestamp, version=4) {
    const clean = (value, maxBytes) => {
      let name = '';
      for (const ch of String(value || '').replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').trim()) {
        if (new TextEncoder().encode(name + ch).length > maxBytes) break;
        name += ch;
      }
      return name.replace(/[. ]+$/g,'');
    };
    const prefix = [clean(project.code, 40),clean(project.name, 120)].filter(Boolean).join('-') || '專案';
    return prefix + '-' + timestamp.replace(/[:.]/g,'-') + '-完整備份-v'+version+'.json';
  }
  window.exportEnterpriseHandoverPack = async function (toDrive = false, automatic = false) {
    if (typeof window.isEnterprisePlanActive === 'function' && !window.isEnterprisePlanActive()) {
      return showToast('此功能為企業版專屬。', 'warning');
    }
    const p = getProj(), db = getDb();
    if (!db || !p || exportingEnterprisePack) return;
    const user = ent.user, owner = user?.email?.trim().toLowerCase();
    if(automatic&&(!toDrive||!autoBackupReady(p,user)))return;
    const current = () => ent.user?.uid === user?.uid && ent.user?.email === user?.email && getProj()?.id === p.id&&(!automatic||autoBackupReady(p,user));
    let downloaded = false;
    exportingEnterprisePack = true;
    try {
      if(!automatic)showToast('正在從伺服器讀取六類紀錄，請稍候…','info');
      const ref = db.collection('projects').doc(p.id);
      const live = (await ref.get({source:'server'})).data();
      if (!live || live.deleting || (automatic&&(!isPmOrAdmin(live)||live.restoreInProgress||!current()))) throw Error('專案不存在、清除中或管理權限變更');
      const rows = await readPackRows(ref);
      const after = (await ref.get({source:'server'})).data();
      if (packJson(live) !== packJson(after)) throw Error('專案狀態已變更，請重新匯出');
      const counts=packCounts(rows);
      const version=counts.pdfParts||counts.pdfFiles?5:4;
      if(version===5)await validateWorkPlanPdfRows(rows.plans);
      const pack = {version, partial:false, exportedAt:new Date().toISOString(), project:{...live,id:p.id}, rows, counts};
      const checksum = await packDigest(pack);
      const blob = new Blob([JSON.stringify({...pack,checksum})], {type:'application/json'});
      if (!current()) throw Error('帳號或專案已切換，請重新匯出。');
      const filename = enterprisePackFilename(live, pack.exportedAt,pack.version);
      if(!automatic){triggerBlobDownload(blob, filename);downloaded=true;markBackupReceipt(user.uid,p.id,'generatedAt');}
      if (toDrive) {
        if (!owner || !isPmOrAdmin(live)) throw Error('僅專案負責人或管理員可將完整備份儲存至個人雲端。');
        if(!automatic)showToast('已產生本機備份，正在上傳個人 Google Drive…','info');
        await uploadEnterpriseBackupToDrive(blob, filename, owner, current);
        if(automatic)writeBackupReceipt(user.uid,p.id,{driveAt:Date.now(),autoResult:'success'});
        else {markBackupReceipt(user.uid,p.id,'driveAt');showToast('本機備份已產生，Google Drive 已確認儲存。' + countLabel(pack.counts,pack.rows),'success');}
      } else showToast('備份已產生，請妥善保管。' + countLabel(pack.counts,pack.rows),'success');
    } catch (e) {
      if(automatic)writeBackupReceipt(user.uid,p.id,{autoResult:'failed'});
      else showToast((downloaded ? '本機備份已產生；Google Drive 未確認儲存。' : '完整備份失敗，未產生檔案。') + e.message,'error');
    } finally { exportingEnterprisePack = false; }
  };

  async function restoreCopy(db, user, pack) {
    const ts = nowStr(), {project} = pack;
    const rows = {plans:[], permits:[], ...pack.rows};
    // Historical backup rows used nested arrays, which Firestore cannot import.
    // Preserve every original risk value; only change the representation in the new isolated copy.
    rows.plans=rows.plans.map(row=>{
      const risks=row.data?.risks;
      if(!Object.hasOwn(WORK_PLANS,row.data?.type)||!Array.isArray(risks)||!risks.some(Array.isArray))return row;
      const decoded=workPlanRiskRows(row.data);
      if(decoded.length!==risks.length)throw Error('舊版風險評估列格式不完整，原備份未變更。');
      return {...row,data:{...row.data,risks:encodeWorkPlanRiskRows(decoded)}};
    });
    const name = '【還原副本】' + project.name;
    const ref = db.collection('projects').doc();
    const inviteCode = 'TBM-' + crypto.randomUUID().replaceAll('-','').toUpperCase();
    const email = user.email;
    // A backup is not authority to grant anyone access or reuse an invitation.
    await ref.set({
      name:'【還原未完成】' + project.name, status:'active', restoreInProgress:true, code:project.code || '', client:project.client || '',
      contractors:project.contractors || [], createdAt:ts, updatedAt:ts, inviteCode,
      ...(project.article213NoticeNo ? { article213NoticeNo: normalizeArticle213NoticeNo(project.article213NoticeNo) } : {}),
      adminEmails:[email], memberEmails:[email], pmEmail:email, pmName:user.name,
      members:[{email,name:user.name,title:'專案負責人 (PM)',role:'pm',joinedAt:ts}]
    });
    for (const key of packKeys) {
      for (let i=0; i<rows[key].length; i+=6) {
        const batch = db.batch();
        for (const row of rows[key].slice(i,i+6)) batch.set(ref.collection(key).doc(row.id), row.data);
        await batch.commit();
      }
    }
    const copy = await readPackRows(ref);
    for (const key of packKeys) {
      const original = new Map(rows[key].map(r=>[r.id,r.data]));
      if (copy[key].length !== original.size || copy[key].some(r=>packJson(r.data)!==packJson(original.get(r.id))))
        throw Error('還原資料比對不符');
    }
    const finish = db.batch();
    finish.update(ref, {name,restoreInProgress:false,updatedAt:nowStr()});
    finish.set(db.collection('inviteCodes').doc(inviteCode), {projectId:ref.id,projectName:name,createdAt:ts});
    await finish.commit();
    return ref.id;
  }
  let restoring = false;
  window.restoreEnterpriseCopy = async function (input) {
    const db = getDb(), user = ent.user, file = input.files?.[0];
    input.value = '';
    if (!db || !user || !file || restoring || !window.isEnterprisePlanActive()) return;
    restoring = true;
    try {
      const pack = await verifyPack(file);
      if (!isAdmin(pack.project)) throw Error('請由原專案管理員還原');
      if (!confirm(`只應還原來源可信的備份。\n${pack.project.name}\n${countLabel(pack.counts,pack.rows)}\n建立獨立副本，只開放給自己，保留歷史紀錄。確定還原？`)) return;
      if (ent.user?.uid !== user.uid) return;
      showToast('正在建立副本與核對內容…','info');
      const id = await restoreCopy(db, user, pack);
      if (ent.user?.uid !== user.uid) return;
      ent.selectedProjectId = id;
      await window.refreshEnterpriseProjects();
      showToast('已還原並核對六類紀錄。舊成員與邀請碼未沿用。','success');
    } catch (e) {
      showToast('還原未完成，原專案未變更。請檢查是否有未完成副本。' + e.message,'error');
    } finally { restoring = false; }
  };

  // Preserve a separate durable copy before any optional cloud purge.
  // Known 3-year categories are only a preflight reminder, not a universal
  // retention calculator or proof that a file was retained away from this app.
  function siteRetentionReview(pack, now = new Date()) {
    const records=(pack?.rows?.plans||[]).map(row=>row.data||{});
    const identified=records.filter(row=>row.status!=='draft'&&
      (row.type==='article213'||(row.kind==='field-form-record-v1'&&row.templateId==='builtin-site-inspection-result')));
    let unknown=0, latest=null, outstanding=0;
    const asDate=v=>{
      if(typeof v==='number'&&Number.isFinite(v)&&v>0)return new Date(v);
      if(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(v))return new Date(v.length===10?v+'T23:59:59+08:00':v);
      return null;
    };
    for(const row of identified){
      const dates=[row.date,row.formAt,row.updatedAt,row.submittedAt].map(asDate).filter(d=>d&&Number.isFinite(d.getTime()));
      if(!dates.length){unknown++;continue;}
      const end=new Date(Math.max(...dates.map(d=>d.getTime())));end.setUTCFullYear(end.getUTCFullYear()+3);
      if(end>now)outstanding++;
      if(!latest||end>latest)latest=end;
    }
    const last=latest?latest.toLocaleDateString('zh-TW',{timeZone:'Asia/Taipei'}):'無法判定';
    return {identified:identified.length,unknown,outstanding,latest:last};
  }
  function siteRetentionReviewText(pack){
    const {identified,unknown,outstanding,latest}=siteRetentionReview(pack);
    return '三年保存參考：辨識 '+identified+' 筆非草稿列管風險評估／定期重點檢查紀錄（其中 '+outstanding+' 筆參考期間尚未屆滿、'+unknown+' 筆日期待人工核對），已辨識日期最晚參考 '+latest+'。此提示採可辨識紀錄的最新日期估列，不是法定期限判定；其他文件、事故調查、業主或契約要求可能須保存更久。完整備份須另存至可持續取得及驗證的安全位置。';
  }
  const deletingDrafts=new Set();
  function canDeleteProjectDraft(kind,row,u){
    if(!row||row.author!==u?.uid||row.submittedBy!==u?.email)return false;
    if(kind==='notice')return isContractorNotice(row)&&['draft','waiting-recipient'].includes(row.status)&&!row.confirmed&&!row.recipientInk&&(row.status==='waiting-recipient'||!row.issuerInk);
    if(row.status!=='draft')return false;
    if(kind==='permit')return isPermitDraft(row)&&row.kind==='work-permit-draft-v1'&&!row.applicantInk&&!row.watchInk;
    if(kind==='plan')return Object.hasOwn(WORK_PLANS,row.type)&&!row.plannerInk&&!row.reviewInk;
    if(kind==='coordination')return isCoordinationDoc(row)&&!row.confirmed&&!row.organizerInk;
    if(kind==='form')return isFieldRecord(row)&&!row.confirmed&&!row.ink&&!row.reviewInk;
    return false;
  }
  function projectDraftRevision(kind,row){
    return kind==='permit'?row.version:kind==='form'?row.formAt:row.updatedAt;
  }
  // Only a PM/admin may erase a voided issuer-only TEST/incorrectly created
  // notice, following an explicit non-delivery attestation. Retain an immutable
  // minimal marker (no signatures, names or contents) at the original path.
  async function purgeVoidedNotice(id){
    const p=getProj(),u=ent.user,db=getDb();
    const local=ent.plans.find(row=>row.id===id);
    if(!p||!u||!db||!window.isEnterprisePlanActive()||!isPmOrAdmin(p)||isArchived(p)||p.deleting||p.restoreInProgress||!isPurgeableVoidedNotice(local))
      return showToast('僅專案負責人／管理員可永久刪除已作廢的未回簽誤建單。','warning');
    const same=()=>ent.user?.uid===u.uid&&ent.user?.email===u.email&&getProj()?.id===p.id&&window.isEnterprisePlanActive()&&!window.switchingWorkspace&&isPmOrAdmin(getProj())&&!isArchived(getProj())&&!getProj()?.deleting&&!getProj()?.restoreInProgress;
    const lock=u.uid+'|'+p.id+'|'+id;
    if(deletingDrafts.has(lock))return;deletingDrafts.add(lock);
    try{
      const doc=db.collection('projects').doc(p.id).collection('plans').doc(id);
      const snap=await doc.get({source:'server'}),row=snap.data();
      if(!same()||!snap.exists||snap.metadata?.fromCache||snap.metadata?.hasPendingWrites||!isPurgeableVoidedNotice(row)||packJson(row)!==packJson(local))
        throw Error('作廢單已異動或無法確認最新狀態，請重新整理。');
      const qrActive=()=>[row.author,u.uid].some(uid=>sessionStorage.getItem('safesite-cn-qr-v1:'+uid+':'+p.id+':'+id));
      if(qrActive())throw Error('本瀏覽器尚有 QR 收件暫存，請先確認並依原正常程序結束收件。');
      const code=noticeDisplayCode(id);
      if(!confirm('第 1／2 階段｜永久刪除作廢測試單\n專案：'+p.name+'\n承攬商：'+row.contractor+'\n告知單號：'+code+'\n僅限誤建或測試：請先向原告知人確認從未實際告知、交付文件或傳送回簽連結，從未取得回簽且不涉及紙本、事故調查、法規或契約保存義務；所有 QR 連結均已作廢或到期且沒有待核對回簽。系統無法自動確認其他裝置或紙本。是否確定上述條件都成立？'))return;
      const entered=prompt('第 2／2 階段｜最後確認\n原始資料及簽名將永久清除，僅保留單號、刪除者與刪除時間等最少稽核資料。此操作不可復原；先前已匯出的副本不會一併刪除。\n若確定僅為從未實際告知／交付／回簽的誤建或測試單，請輸入單號 '+code+'：');
      if(entered===null)return;
      if(entered.trim().toUpperCase()!==code)return showToast('單號不符，未刪除。','warning');
      if(!same()||qrActive())throw Error('帳號、專案或 QR 收件狀態異動，未刪除。');
      await withProject(db,p,async(tx,ref,live)=>{
        const fresh=await tx.get(doc),latest=fresh.data();
        if(!same()||!isPmOrAdmin(live)||!fresh.exists||!isPurgeableVoidedNotice(latest)||packJson(latest)!==packJson(row)||qrActive())
          throw Error('作廢單、權限或收件狀態已異動，未刪除。');
        tx.set(doc,{id,kind:CONTRACTOR_NOTICE_KIND,type:CONTRACTOR_NOTICE_TYPE,status:'purged',
          purgedBy:u.uid,purgedByEmail:u.email,purgedAt:window.firebase.firestore.FieldValue.serverTimestamp(),
          purgeReason:'unused-test-or-error',attestation:'never-delivered-no-receipt-no-retention-qr-closed'});
      });
      if(same()){
        ent.plans=ent.plans.filter(x=>x.id!==id);
        renderEnterpriseWorkspace();
        showToast('作廢測試單內容已永久清除，僅保留最少稽核資訊。','success');
      }
    }catch(e){if(same())showToast('未完成永久刪除：'+e.message,'error');}
    finally{deletingDrafts.delete(lock);}
  }
  window.deleteProjectDraft=async function(kind,id){
    if(kind==='voided-notice')return purgeVoidedNotice(id);
    const p=getProj(),u=ent.user,db=getDb();
    if(!p||!u||!db||!window.isEnterprisePlanActive()||isArchived(p)||p.deleting||p.restoreInProgress||typeof id!=='string'||id.includes('/')||!id)return;
    const same=()=>ent.user?.uid===u.uid&&ent.user?.email===u.email&&getProj()?.id===p.id&&window.isEnterprisePlanActive()&&!window.switchingWorkspace&&!isArchived(getProj())&&!getProj()?.deleting&&!getProj()?.restoreInProgress;
    const category=kind==='permit'?'permits':kind==='form'?'formLibrary':'plans';
    const local=(ent[category]||[]).find(row=>row.id===id);
    if(!canDeleteProjectDraft(kind,local,u))return showToast('僅原建立者可刪除尚未送審的草稿。','warning');
    const lock=u.uid+'|'+p.id+'|'+id;
    if(deletingDrafts.has(lock))return;deletingDrafts.add(lock);
    const collection=kind==='permit'?'permits':'plans';
    try{
      const base=db.collection('projects').doc(p.id),col=base.collection(collection),ref=col.doc(id);
      const snap=await ref.get({source:'server'}),row=snap.data();
      if(!same()||!snap.exists||snap.metadata?.fromCache||snap.metadata?.hasPendingWrites||!canDeleteProjectDraft(kind,row,u)||projectDraftRevision(kind,row)!==projectDraftRevision(kind,local))throw Error('草稿已變更或已送審，請重新整理；未刪除。');
      const isNotice=kind==='notice',voidOnly=isNotice&&row.status==='waiting-recipient';
      const qrKey='safesite-cn-qr-v1:'+u.uid+':'+p.id+':'+id;
      if(isNotice){
        // Earlier tickets may be on another tab/device. Never silently invalidate one.
        if(sessionStorage.getItem(qrKey))throw Error('請先進入此單 QR 遠端回簽，結束收件並確認暫存已清理，再執行刪除。');
      }
      const title=(voidOnly?'作廢待簽單':'刪除草稿')+'｜'+String(row.title||row.task||row.contractor||id);
      const first='專案：'+p.name+'\n單號：'+(isNotice?noticeDisplayCode(id):id)+(isNotice?'\n若曾傳送 QR，必須先確認所有有效連結已作廢或到期、無待核對回簽；本系統無法自動查到其他裝置的私人連結。':'');
      const second=isNotice?'我已核對沒有未結束的遠端回簽或待保存紙本證據。'+(voidOnly?'作廢會保留告知人簽名及原內容，移出待簽草稿，不能續簽。':'此未簽認草稿及其內容將刪除，正式紀錄不受影響。'):'刪除本份未送審草稿及其專屬附件，無法復原，不影響其他單據及原正式文件。';
      if(!confirmDraftDeletion(title,first,second)||!same())return;
      if(isNotice&&sessionStorage.getItem(qrKey))throw Error('已有正在收件的連結，未刪除。');
      let chunks=[];
      if(kind==='form'||kind==='plan'){
        // Only attachments whose storage owner is this exact draft; inherited files
        // remain with the original document. Limit oversized atomic cleanup, never
        // partial-delete a draft whose attachments cannot be verified.
        const result=await col.where('planId','==',id).limit(41).get({source:'server'});
        if(result.metadata?.fromCache||result.metadata?.hasPendingWrites||result.docs.length>40)throw Error('附件清單過多或未同步，未刪除，請先核對備份及附件。');
        chunks=result.docs.map(doc=>({id:doc.id,data:doc.data()}));
        if(chunks.some(x=>x.data.kind!==WORK_PLAN_PDF_CHUNK_KIND||x.data.planId!==id||x.data.submittedBy!==u.email||!/^PDF-[a-f0-9]{32}-0[0-9]$/.test(x.id)))throw Error('附件歸屬不明，未刪除。');
      }
      let next=null;
      await withProject(db,p,async(tx,projectRef)=>{
        const actual=await tx.get(ref),latest=actual.data();
        if(!same()||!actual.exists||!canDeleteProjectDraft(kind,latest,u)||packJson(latest)!==packJson(row))throw Error('草稿已在其他裝置變更或送審，未刪除。');
        if(isNotice&&sessionStorage.getItem(qrKey))throw Error('QR 收件尚未結束。');
        const chunkRefs=chunks.map(x=>col.doc(x.id)),fresh=await Promise.all(chunkRefs.map(doc=>tx.get(doc)));
        if(fresh.some((doc,i)=>!doc.exists||packJson(doc.data())!==packJson(chunks[i].data)))throw Error('附件已變更，未刪除。');
        if(voidOnly){next={...latest,status:'voided',updatedAt:Math.max(Date.now(),latest.updatedAt+1)};tx.update(ref,{status:'voided',updatedAt:next.updatedAt});}
        else {for(const chunk of chunkRefs)tx.delete(chunk);tx.delete(ref);}
      });
      if(same()){ent[category]=(ent[category]||[]).filter(x=>x.id!==id);if(next)ent[category]=[next,...ent[category]];renderEnterpriseWorkspace();showToast(voidOnly?'待簽單已作廢，原簽名保留唯讀。':'草稿及專屬附件已刪除；原正式紀錄不受影響。','success');}
    }catch(e){if(same())showToast('未完成刪除／作廢：'+e.message,'error');}
    finally{deletingDrafts.delete(lock);}
  };
  let deletingProject = false;
  async function removeArchivedProject(db, p, pack) {
    const ref = db.collection('projects').doc(p.id);
    if (pack.project.id !== p.id || !isArchived(pack.project)) throw Error('請選取本專案封存後的備份');
    function check(snapshot) {
      const live = snapshot.data();
      if (!isArchived(live) || !isAdmin(live) || live.name !== p.name || live.inviteCode !== p.inviteCode)
        throw Error('專案資料已變更，請重新整理');
      const {deleting, ...fields} = live;
      if (packJson({...fields,id:p.id}) !== packJson(pack.project)) throw Error('專案已更新，請重新備份');
      return deleting;
    }
    const retry = check(await ref.get({source:'server'}));
    const current = await readPackRows(ref);
    const pending = [];
    for (const key of packKeys) {
      const backup = new Map((pack.rows[key] || []).map(r=>[r.id,r.data]));
      if (!retry && current[key].length !== backup.size) throw Error('備份筆數不符');
      for (const row of current[key]) {
        if (packJson(backup.get(row.id)) !== packJson(row.data)) throw Error('紀錄已變更，請重新備份');
        pending.push({ref:ref.collection(key).doc(row.id),data:row.data});
      }
    }
    const token = await packDigest(pack);
    if (retry && retry !== token) throw Error('請選取先前清除時使用的同一份備份');
    // The first transaction locks the archived project. An interrupted run can resume with the same file.
    for (let i=0; i<pending.length; i+=6) {
      const group = pending.slice(i,i+6);
      await db.runTransaction(async tx => {
        const lock = check(await tx.get(ref));
        if (lock && lock !== token) throw Error('其他清除工作正在執行');
        for (const row of group) {
          if (packJson((await tx.get(row.ref)).data()) !== packJson(row.data)) throw Error('資料已變更');
        }
        if (!lock) tx.update(ref, {deleting:token});
        for (const row of group) tx.delete(row.ref);
      });
    }
    for (const key of packKeys) {
      if (!(await ref.collection(key).limit(1).get({source:'server'})).empty) throw Error('仍有未清除資料');
    }
    await db.runTransaction(async tx => {
      const lock = check(await tx.get(ref));
      if (lock && lock !== token) throw Error('清除狀態已變更');
      if (p.inviteCode) {
        const invite = db.collection('inviteCodes').doc(p.inviteCode);
        const snap = await tx.get(invite);
        if (snap.exists && snap.data().projectId === p.id) tx.delete(invite);
      }
      // Keep a minimal tombstone so this project ID cannot be reused to expose orphaned data.
      const email = ent.user?.email || p.pmEmail || 'deleted';
      tx.set(ref,{status:'purged',purgedAt:nowStr(),pmEmail:email,adminEmails:[email],memberEmails:[email]});
    });
  }

  window.deleteEnterpriseProject = async function () {
    if (typeof window.isEnterprisePlanActive === 'function' && !window.isEnterprisePlanActive()) {
      return showToast('此功能為企業版專屬。', 'warning');
    }
    const db = getDb(), p = getProj();
    if (!db || !p) return;
    if (!isAdmin(p)) return showToast('僅專案管理員可永久刪除專案；負責人可使用「結案封存」保留紀錄。', 'error');
    if (!isArchived(p)) return showToast('請先結案封存', 'warning');
    const uid = ent.user.uid;
    const typed = (byId('entDeleteConfirmName')?.value || '').trim();
    if (typed !== String(p.name || '').trim()) {
      return showToast(`請完整輸入專案名稱「${p.name}」以確認永久刪除`, 'error');
    }
    if (!byId('entRetentionConfirmed')?.checked) return showToast('請先確認法定保存與外部安全備份；若尚未確認，請維持封存。','warning');
    const file = byId('entDeleteBackup')?.files?.[0];
    if (!file) return showToast('請選取封存後的完整備份 JSON', 'warning');
    let pack;
    try { pack=await verifyPack(file); }
    catch(e){return showToast('備份檢查未通過：'+e.message,'error');}
    if(ent.user?.uid!==uid||ent.selectedProjectId!==p.id||getProj()?.id!==p.id||byId('entDeleteBackup')?.files?.[0]!==file||!byId('entRetentionConfirmed')?.checked)return showToast('帳號、專案、備份或確認狀態已變更，請重新確認。','warning');
    if(pack.project.id!==p.id||!isArchived(pack.project))return showToast('請選取本專案封存後的完整備份。','error');
    const msg = `永久刪除「${p.name}」的會議、移交、稽查、日誌、作業計畫、行前危害告知、作業許可、照片及邀請碼？請先另存所需文件。分批刪除後無法復原，中斷時須重試。個人私有雲端草稿不屬於專案正式備份，刪除專案後將停止讀取；各原建立者可透過「我的雲端草稿清理」刪除，專案管理員不能查看或代刪。`;
    askEnterpriseConfirm('最後確認：永久刪除專案', siteRetentionReviewText(pack)+'\n\n'+msg, async () => {
      if (deletingProject || ent.user?.uid !== uid || ent.selectedProjectId !== p.id || byId('entDeleteBackup')?.files?.[0]!==file || !byId('entRetentionConfirmed')?.checked) return;
      deletingProject = true;
      try {
        await removeArchivedProject(db, p, pack);
      } catch (e) {
        showToast('刪除未完成，若已分批清除請用原備份重試。' + e.message, 'error');
        return;
      } finally { deletingProject = false; }
      try { await clearSubmissionDrafts(uid,p.id); } catch (_) { showToast('請手動清除本機送審草稿', 'warning'); }
      purgeFieldDrafts(uid,p.id);purgeBackupReceipt(uid,p.id);
      if (ent.user?.uid !== uid) return;
      if (ent.selectedProjectId === p.id) {
        clearProjectDetails();
        ent.selectedProjectId = '';
        ent.activeSubTab = 'archive';
        try { localStorage.removeItem(ACTIVE_KEY); } catch (_) {}
      }
      await window.refreshEnterpriseProjects();
      showToast(`已永久刪除專案正式紀錄「${p.name}」。個人雲端草稿已停止讀取，由原建立者清理。`, 'info');
    });
  };

  // Carry only planning fields into a newly numbered meeting.
  function previousDay(today) {
    const d = new Date(today + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0,10);
  }
  function yesterdaySources(rows, today) {
    const date = previousDay(today);
    return rows.filter(m => m?.date === date && m.docNo)
      .sort((a,b) => String(b.time || '').localeCompare(String(a.time || '')));
  }
  function openFindings(items) {
    return items.filter(i => i.status !== 'closed').sort((a,b) =>
      Number(b.severity === 'critical') - Number(a.severity === 'critical') ||
      (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
  }
  function newWorkDay(src, p, findings, preset) {
    const m = createDefaultMeeting(false);
    if (src) {
      for (const field of ['projectName','location','contractor','host','workSummary']) m[field] = src[field] || '';
      m.customSummary = !!src.customSummary;
      for (const field of ['selectedPresets','hazards','measures','ppe']) {
        m[field] = (src[field] || []).filter(value => typeof value === 'string' && !value.startsWith('【稽查追蹤】'));
      }
      m.previousDocNo = src.docNo;
    }
    if (p) {
      m.projectName = p.name;
      m.enterpriseProjectId = p.id;
      if (!src) m.contractor = p.contractors?.[0] || m.contractor;
      if (preset) {
        m.workSummary = preset.name;
        m.customSummary = true;
        m.hazards = [...preset.hazards];
        m.measures = [...preset.measures];
        m.ppe = [...preset.ppe];
        m.article213PresetId = preset.id;
        m.article213PresetIds = preset.ids || [preset.id];
        m.article213Checks = [...preset.checks];
      } else if (src?.article213PresetId) {
        m.article213PresetId = src.article213PresetId;
        if (src.article213PresetIds) m.article213PresetIds = [...src.article213PresetIds];
        m.article213Checks = [...(src.article213Checks || [])];
      }
      // A project reference must not be silently treated as the receipt for a new job.
      if (m.article213PresetId) m.article213NoticeNo = '';
      m.inspectionIds = [];
      for (const item of openFindings(findings)) {
        const place = [item.location,item.contractor].filter(Boolean).join('／');
        const label = item.severity === 'critical' ? '重大停工' : '待改善';
        const hazard = `【稽查追蹤】${label} · ${place} ${item.description || '請核對稽查單'}${item.dueDate ? '（期限 ' + item.dueDate + '）' : ''}`;
        const measure = item.severity === 'critical'
          ? '【稽查追蹤】相關作業維持停工，完成改善並經複查合格後才可復工。'
          : '【稽查追蹤】確認責任廠商、隔離危險區域並逐項核對改善結果，補充現場防範措施。';
        m.inspectionIds.push(item.id);
        if (!m.hazards.includes(hazard)) m.hazards.push(hazard);
        if (!m.measures.includes(measure)) m.measures.push(measure);
      }
    }
    return m;
  }
  const dayLabel = m => [m.time,m.projectName,m.contractor,m.workSummary,m.docNo].filter(Boolean).join(' · ');
  function dailyStartPanel(p, rows, inspections) {
    const today = getTodayLocalIso();
    const items = yesterdaySources(rows, today);
    const issues = openFindings(inspections);
    if (!items.length && !issues.length) return '';
    const scope = p ? 'project' : 'local';
    const critical = issues.some(i => i.severity === 'critical');
    return `<div class="rounded-xl border border-teal-200 bg-teal-50 p-3 text-xs space-y-2">
      ${items.length ? `<label class="block font-bold text-teal-900">${p ? '專案' : '本機'}昨日作業 · ${previousDay(today)}
        <select id="daySource-${scope}" class="mt-1 block w-full min-w-0 rounded-lg border border-teal-200 bg-white h-10 px-2">
        ${items.map(m=>`<option value="${escapeHtml(m.docNo)}">${escapeHtml(dayLabel(m))}</option>`).join('')}
        ${p ? '<option value="">僅帶入專案及待改善缺失</option>' : ''}</select></label>` : ''}
      ${issues.length ? `<details ${critical?'open':''}><summary class="cursor-pointer font-bold text-rose-800">待改善 ${issues.length} 件${critical?' · 含重大停工，複查合格前不得復工':''}</summary>
        ${issues.map(i=>`<p class="mt-1 break-words">${i.severity==='critical'?'【重大】':''}${escapeHtml([i.location,i.contractor,i.description,i.dueDate].filter(Boolean).join(' · '))}</p>`).join('')}
        <button type="button" class="underline py-2" onclick="setEnterpriseSubTab('inspections')">查看稽查與改善照片</button></details>` : ''}
      <button type="button" class="rounded-lg bg-teal-700 text-white px-3 py-2 font-bold" onclick="startWorkDay('${scope}')">${items.length?'延續昨日作業':'帶入待改善缺失'}，開今日新單</button>
      ${!p && ent.user && window.isEnterprisePlanActive() ? '<p>本機單不含雲端稽查。請至專業工作台的檔案室連動缺失。</p>':''}
    </div>`;
  }
  window.renderYesterdayShortcut = function () {
    const box = byId('yesterdayShortcut');
    if (!box) return;
    const local = (window.savedMeetings || []).filter(m=>!m.enterpriseProjectId);
    const html = dailyStartPanel(null,local,[]);
    const p = getProj();
    const linked = p && ent.user && window.isEnterprisePlanActive() && !isArchived(p) &&
      (!window.currentMeeting?.enterpriseProjectId || window.currentMeeting.enterpriseProjectId===p.id);
    const pending = linked ? openFindings(ent.inspections) : [];
    const yesterday = previousDay(getTodayLocalIso());
    const hasPrevious = linked && ent.records.some(r => getEnterpriseMeetingData(r).date===yesterday);
    const button = pending.length || hasPrevious ? `<button type="button" class="w-full text-left rounded-lg p-2 text-xs font-bold ${pending.length?'bg-amber-50 text-amber-900':'bg-teal-50 text-teal-900'}" onclick="openProjectWorkDay()">
      ${escapeHtml(p.name)} · ${hasPrevious?'延續昨日作業 ':''}${pending.length?'待改善 '+pending.length+' 件 ':''}${pending.some(i=>i.severity==='critical')?'含重大停工 ':''}› 查看專案</button>` : '';
    box.hidden = !html && !button;
    box.innerHTML = button + html;
  };
  window.openProjectWorkDay = function () {
    window.setEnterpriseSubTab('archive');
    switchTab(ent.user&&window.isEnterprisePlanActive()?5:4);
    byId('enterpriseProjectsMount')?.scrollIntoView({block:'start'});
  };
  let openingDay = false;
  window.startWorkDay = async function (scope, presetId = '', permitIds = [], assessmentId = '', blankSource = false, noticeId = '') {
    if (openingDay) return;
    const linked = scope === 'project', p = linked ? getProj() : null;
    const uid = ent.user?.uid, today = getTodayLocalIso(), current = window.currentMeeting;
    const ids = Array.isArray(presetId) ? presetId : presetId ? [presetId] : [];
    const preset = ids.length ? combineArticle213Presets(ids) : null;
    if (ids.length && (!linked || !preset)) return;
    if (assessmentId && (!linked || !preset || permitIds.length)) return;
    if (permitIds.length && (!linked || preset)) return;
    if(noticeId && (!linked || preset || permitIds.length || assessmentId))return;
    const id = preset || permitIds.length || noticeId || blankSource ? '' : (byId('daySource-' + scope)?.value || '');
    if (linked && (!p || !uid || !window.isEnterprisePlanActive() || isArchived(p))) return;
    openingDay = true;
    try {
      const permits = [];
      let src, issues = [], liveProject = p, assessment = null, notice=null;
      if (linked) {
        const ref = getDb().collection('projects').doc(p.id);
        const [project, open, record] = await Promise.all([
          ref.get({source:'server'}), ref.collection('inspections').where('status','==','open').get({source:'server'}),
          id ? ref.collection('records').doc(id).get({source:'server'}) : null
        ]);
        const live = project.data();
        if (!project.exists || live.deleting || isArchived(live) || live.name !== p.name)
          throw Error('專案狀態已變更，請重新整理');
        liveProject = { ...p, ...live, id: p.id };
        if (id) src = getEnterpriseMeetingData(record.data());
        if (assessmentId) {
          const doc = await ref.collection('plans').doc(assessmentId).get({source:'server'});
          assessment = doc.data();
          if (!doc.exists || assessment?.type!=='article213' || assessment.status!=='approved' ||
              JSON.stringify(assessment.article213PresetIds)!==JSON.stringify(preset.ids) ||
              !workPlanRiskRows(assessment).length)
            throw Error('關聯評估版本已變更，請重新整理');
        }
        if(noticeId){
          const doc=await ref.collection('plans').doc(noticeId).get({source:'server'});
          notice={...doc.data(),id:noticeId};
          if(!doc.exists||doc.metadata?.fromCache||doc.metadata?.hasPendingWrites||!isContractorNotice(notice)||notice.status!=='signed'||
            !['task','location','contractor','hazards','controls'].every(key=>typeof notice[key]==='string'&&notice[key].trim()))
            throw Error('行前告知紀錄已變更，請重新整理。');
        }
        if (permitIds.length) {
          const docs = await Promise.all(permitIds.map(key => ref.collection('permits').doc(key).get({source:'server'})));
          for (const doc of docs) {
            if (!doc.exists || !permitUsable(doc.data())) throw Error('許可已失效，請重新整理');
            permits.push({...doc.data(),id:doc.id});
          }
        }
        issues = openFindings(open.docs.map(d=>({...d.data(),id:d.id})));
      } else {
        src = (window.savedMeetings || []).find(m=>m.docNo === id && !m.enterpriseProjectId);
      }
      if ((id || !linked) && (!src || src.docNo !== id || src.date !== previousDay(today)))
        throw Error('昨日紀錄已變更，請重新整理');
      const same = () => window.currentMeeting === current && today === getTodayLocalIso() &&
        (!linked || (ent.user?.uid === uid && ent.selectedProjectId === p.id));
      if (!same()) return;
      const critical = issues.filter(i=>i.severity==='critical').length;
      const prompt = [preset ? `${p.name} · ${preset.name}` : src ? dayLabel(src) : p.name, linked ? `同步待改善缺失 ${issues.length} 件，重大停工 ${critical} 件。` : '本機延續，不含雲端稽查。',
        permits.map(row=>row.task+' · '+row.start+'–'+row.end).join('\n'),
        assessment ? '關聯核備風險評估：'+assessmentId+'。請核對實際作業條件及措施執行情形；核備不是作業許可。' : '',
        notice?'從行前告知 '+noticeDisplayCode(noticeId)+' 帶入文字；不代表工班已告知、簽名或可開工，請依今日現場重新評估及確認。':'',
        critical?'相關作業須維持停工，待複查合格。':'',
        (preset || (linked && src?.article213PresetId)) ? ARTICLE_21_3_REMINDER : '',
        '原單保留。請重新確認作業、天氣、現場防護、勤前檢點並重新簽名。確定開新單？'].filter(Boolean).join('\n');
      if (!confirm(prompt)) return;
      if (current && !current.isDefaultUnmodified && !await persistAllStateImmediately(false)) throw Error('原單儲存失敗，已取消開單');
      if (!same()) return;
      if (permits.length) {
        const ref = getDb().collection('projects').doc(p.id);
        await withProject(getDb(), p, async tx => {
          for (const row of permits) {
            const fresh = (await tx.get(ref.collection('permits').doc(row.id))).data();
            if (fresh?.planId) await requireCurrentPlan(tx,ref,fresh.planId,fresh.type);
            if (!fresh || fresh.version !== row.version || !permitUsable(fresh))
              throw Error('許可已變更，請重新整理');
          }
        });
        if (!same()) return;
      }
      if (assessment) {
        const ref = getDb().collection('projects').doc(p.id);
        await withProject(getDb(),p,async tx=>{
          const fresh=(await tx.get(ref.collection('plans').doc(assessmentId))).data();
          if (!fresh || fresh.status!=='approved' || fresh.type!=='article213' ||
              fresh.updatedAt!==assessment.updatedAt) throw Error('關聯風險評估已變更');
        });
        if (!same()) return;
      }
      if(notice){
        const ref=getDb().collection('projects').doc(p.id);
        await withProject(getDb(),p,async tx=>{
          const doc=await tx.get(ref.collection('plans').doc(noticeId));
          const fresh={...doc.data(),id:noticeId};
          if(!doc.exists||doc.metadata?.fromCache||doc.metadata?.hasPendingWrites||!isContractorNotice(fresh)||fresh.status!=='signed'||workSourceSignature(fresh)!==workSourceSignature(notice))
            throw Error('行前告知紀錄已變更，請重新整理。');
        });
        if(!same())return;
      }
      const meeting = newWorkDay(src, liveProject, issues, preset);
      if (assessment) {
        meeting.article213AssessmentRef=assessmentId;
        const pending = workPlanRiskRows(assessment).filter((row,i)=>/^[中高]/.test(row[4])||assessment.riskChecks?.[i]!=='已查核').length;
        meeting.article213AssessmentWarning=pending ? '評估有 '+pending+' 項中高殘餘風險或措施未查核通過；開工前須改善、複核並完成必要通報。' : '仍須於開工前確認現場條件、防護與必要通報。';
        meeting.location=assessment.location;
        meeting.contractor=assessment.contractor;
        meeting.workSummary=assessment.task;
        // Use approved project-specific pairs, not only generic examples; retain tracked findings.
        const tracked=meeting.hazards.map((h,i)=>[h,meeting.measures[i]]).filter(([h])=>h.startsWith('【稽查追蹤】'));
        const risks=workPlanRiskRows(assessment).map(row=>[row[1],row[3]]);
        meeting.hazards=[...risks,...tracked].map(pair=>pair[0]);
        meeting.measures=[...risks,...tracked].map(pair=>pair[1]);
      }
      if(notice){
        meeting.location=notice.location;
        meeting.contractor=notice.contractor;
        meeting.workSummary=notice.task;
        meeting.customSummary=true;
        const pairs=noticeRiskPairs(notice);
        meeting.hazards=[...pairs.map(pair=>pair[0]),...meeting.hazards];
        meeting.measures=[...pairs.map(pair=>pair[1]),...meeting.measures];
        meeting.notes='參考行前告知單：'+noticeId+'（僅帶入資料）\n請確認今日作業、現場條件、風險及必要通報，重新向工班告知與親簽。此單不取代作業許可。';
      }
      if (permits.length) applyMeetingPermits(meeting, permits);
      window.currentMeeting = meeting;
      syncFormFromCurrentMeeting();
      switchTab(1);
      if (!await persistAllStateImmediately(false)) return showToast('新單尚未存妥，請勿關閉頁面。','error');
      showToast(`已開新單，帶入 ${issues.length} 件缺失，請重新檢點。`, 'success');
    } catch(e) { showToast('開單未完成。' + e.message, 'error'); }
    finally { openingDay = false; }
  };

  function monthBounds(month) {
    if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) throw Error('請選擇有效月份');
    const [year, n] = month.split('-').map(Number);
    return {start:month+'-01',end:new Date(Date.UTC(year,n,1)).toISOString().slice(0,10)};
  }
  function monthReport(month, records, logs, inspections) {
    const {start,end} = monthBounds(month);
    const days = new Map();
    function row(date) {
      if (!days.has(date)) days.set(date,{date,state:'無日誌',meetings:0,visits:0,workers:null,opened:0,closed:0,work:'',notes:''});
      return days.get(date);
    }
    const inMonth = date => date >= start && date < end;
    for (const record of records) {
      if (!inMonth(record.date)) continue;
      const day = row(record.date);
      day.meetings++;
      const sigs = getEnterpriseMeetingData(record).signatures;
      const count = Number(record.signersCount);
      day.visits += (Array.isArray(sigs) && sigs.filter(Boolean).length) || (Number.isSafeInteger(count) && count>0 ? count : 0);
    }
    let missing=0, logged=0, active=0, stopped=0;
    for (const log of logs) {
      if (!inMonth(log.date)) continue;
      const day = row(log.date);
      day.state = log.workState || '狀態未記錄';
      day.work = log.workItems || '';
      day.notes = log.notes || '';
      logged++;
      if (['正常施工','部分施工'].includes(day.state)) active++;
      if (['業主停工','天候停工'].includes(day.state)) stopped++;
      const workers = log.summary?.actualWorkers;
      if (Number.isSafeInteger(workers) && workers>=0) day.workers=workers;
      else missing++;
    }
    let pending=0, critical=0, unknown=0;
    for (const i of inspections) {
      const created = String(i.createdAt || '').slice(0,10);
      const closed = i.status==='closed' ? String(i.closedAt || '').slice(0,10) : '';
      if (!created || created>=end) continue;
      if (inMonth(created)) row(created).opened++;
      if (i.status==='closed' && !closed) { unknown++; continue; }
      if (inMonth(closed)) row(closed).closed++;
      if (!closed || closed>=end) { pending++; if(i.severity==='critical') critical++; }
    }
    const rows = [...days.values()].sort((a,b)=>a.date.localeCompare(b.date));
    const sum = k => rows.reduce((total,r)=>total+(r[k] ?? 0),0);
    const stats = [['日誌天數',logged],['施工天數',active],['停工天數',stopped],['會議場次',sum('meetings')],
      ['簽到人次',sum('visits')],['已確認出工人日',logged>missing?sum('workers'):'—'],['人數未填日誌',missing],['新增缺失',sum('opened')],
      ['複查結案',sum('closed')],['期末待改含前期',pending],['其中重大',critical],['結案日期不明',unknown]];
    return {month,rows,stats,hasData:!!(rows.length || pending || unknown)};
  }
  const monthHead = ['日期','施工狀態','會議','簽到人次','實際出工','新增缺失','複查結案'];
  const monthCells = d => [d.date,d.state,d.meetings,d.visits,d.workers ?? '—',d.opened,d.closed];
  function monthCsv(name, report) {
    const escape = value => {
      let s=String(value ?? '');
      if (/^\s*[=+@-]/.test(s)) s="'"+s;
      return '"' + s.replaceAll('"','""') + '"';
    };
    const lines=[['專案',name],['月份',report.month],...report.stats,[],
      [...monthHead,'工項','備註'],...report.rows.map(d=>[...monthCells(d),d.work,d.notes])];
    return new Blob(['\uFEFF'+lines.map(line=>line.map(escape).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
  }
  function monthPdf(name, report,preview=false) {
    const sheet=document.createElement('canvas');
    sheet.width=1588; sheet.height=2246;
    const ctx=sheet.getContext('2d');
    ctx.scale(2,2);
    const fill=(color,x,y,w,h)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
    const label=(text,x,y,width,size=13,color='#153049',bold=false)=>{
      ctx.fillStyle=color;
      ctx.font=(bold?'bold ':'')+size+'px "Noto Sans TC","Microsoft JhengHei",sans-serif';
      ctx.fillText(String(text),x,y,width);
    };
    fill('#fff',0,0,794,1123);fill('#153049',0,0,794,98);
    label('工安簽 TBM    /    施工與職安月報',36,37,520,21,'#fff',true);
    label(report.month,646,37,115,21,'#ffd577',true);
    label(name,36,75,720,17,'#fff');
    report.stats.forEach(([key,value],i)=>{
      const x=36+(i%4)*181,y=114+Math.floor(i/4)*37;
      fill('#eff7f6',x,y,177,33);
      label(key,x+7,y+22,112,12);
      label(value,x+123,y+23,49,16,'#00685f',true);
    });
    const xs=[44,171,310,390,490,590,682,757];
    function printRow(cells,y,head=false) {
      cells.forEach((v,i)=>label(v,xs[i],y,Math.max(24,xs[i+1]-xs[i]-8),12,head?'#fff':'#153049',head));
    }
    fill('#10655f',36,236,721,27); printRow(monthHead,255,true);
    report.rows.forEach((r,i)=>{
      if (i%2===0) fill('#f2f6f9',36,264+i*24,721,24);
      printRow(monthCells(r),281+i*24);
    });
    label('僅列有紀錄日期。— 表示未確認或無日誌。施工及停工天數依日誌狀態計算，待料與未排工另列。',36,1037,721,12);
    label('期末待改含前期未結案，當月以產出時為準。缺少結案日期者另計。簽到人次可能重複。',36,1061,721,12);
    label('產出時間  '+nowStr(),36,1091,410,12,'#516577');
    label('專案負責人 ____________________',523,1091,230,13);
    if(preview)return ['<img class="work-live-paper" alt="施工與職安月報 A4 預覽" style="width:794px;height:1123px;max-width:none;background:white" src="'+sheet.toDataURL('image/jpeg',.94)+'">'];
    if (!window.jspdf?.jsPDF) throw Error('PDF 元件尚未就緒，請稍後再試');
    const pdf=new window.jspdf.jsPDF({orientation:'portrait',unit:'mm',format:'a4'});
    pdf.addImage(sheet.toDataURL('image/jpeg',.94),'JPEG',0,0,210,297);
    return pdf.output('blob');
  }
  // Read from the server, independently of the archive's display page limit.
  async function monthPages(query, pick) {
    const rows=[];
    let cursor;
    do {
      const snap=await (cursor ? query.startAfter(cursor) : query).limit(40).get({source:'server'});
      if (snap.metadata?.fromCache || snap.metadata?.hasPendingWrites) throw Error('請等候同步完成');
      for (const d of snap.docs) rows.push(pick(d.data()));
      cursor=snap.docs.length===40 ? snap.docs[39] : null;
    } while (cursor);
    return rows;
  }
  let exportingMonth=false;
  window.exportWorkMonth = async function (format) {
    const p=getProj(), db=getDb(), uid=ent.user?.uid, month=byId('entReportMonth')?.value;
    if (exportingMonth || !uid || !db || !p || !window.isEnterprisePlanActive()) return;
    exportingMonth=true;
    try {
      const {start,end}=monthBounds(month);
      if (month>getTodayLocalIso().slice(0,7)) throw Error('請選擇本月或過去月份');
      const ref=db.collection('projects').doc(p.id);
      const byDate=key=>ref.collection(key).where('date','>=',start).where('date','<',end).orderBy('date');
      showToast('正在彙整雲端會議、日誌與巡檢…','info');
      const [records,logs,inspections]=await Promise.all([
        monthPages(byDate('records'),r=>({date:r.date,signersCount:getEnterpriseMeetingData(r).signatures?.filter(Boolean).length || r.signersCount})),
        monthPages(byDate('dailyLogs'),({date,workState,workItems,notes,summary})=>({date,workState,workItems,notes,summary:{actualWorkers:summary?.actualWorkers}})),
        monthPages(ref.collection('inspections').where('createdAt','<',end).orderBy('createdAt'),
          ({createdAt,closedAt,status,severity})=>({createdAt,closedAt,status,severity}))
      ]);
      if (uid!==ent.user?.uid || p.id!==ent.selectedProjectId) return;
      const report=monthReport(month,records,logs,inspections);
      if (!report.hasData) throw Error('本月沒有紀錄或前期待改缺失');
      if(format==='preview'){
        const current=()=>uid===ent.user?.uid&&p.id===ent.selectedProjectId&&window.isEnterprisePlanActive()&&!window.switchingWorkspace&&byId('entReportMonth')?.value===month;
        return openWorkPaperPreview('施工與職安月報｜'+month,()=>monthPdf(p.name,report,true),current,()=>window.exportWorkMonth('pdf'));
      }
      const file=format==='csv' ? monthCsv(p.name,report) : monthPdf(p.name,report);
      triggerBlobDownload(file,`${p.code||'TBM'}_${month}_施工與職安月報.${format}`);
      showToast('月報已產生。' + report.stats.slice(3,7).map(([k,v])=>k+' '+v).join('、'),'success');
    } catch(e) { showToast('未匯出月報。'+e.message,'error'); }
    finally { exportingMonth=false; }
  };

  function projectDayPanel(p) {
    if (!p || isArchived(p) || ent.loadingDetails || ent.detailErrors?.some(k=>['records','inspections'].includes(k))) return '';
    const partial = ent.partialDetails?.some(k=>['records','inspections'].includes(k));
    if (partial) return '<button type="button" class="text-xs font-bold text-teal-800 underline" onclick="loadAllProjectDetails()">載入完整紀錄以延續昨日作業與查看待改缺失</button>';
    return dailyStartPanel(p,ent.records.map(getEnterpriseMeetingData),ent.inspections);
  }
  window.startSelectedArticle213 = function () {
    const ids = [...document.querySelectorAll('input[name="article213Choice"]:checked')].map(el=>el.value);
    if (!ids.length) return showToast('請先勾選適用工項','info');
    return window.startWorkDay('project',ids);
  };
  function article213ProjectPanel(p) {
    if (isArchived(p)) return '';
    const noticeNo = normalizeArticle213NoticeNo(p.article213NoticeNo);
    return `<section class="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2">
      <h3 class="text-sm font-extrabold text-slate-900">第 21-3 條法定危險作業題庫</h3>
      <p class="text-xs text-slate-700">${ARTICLE_21_3_REMINDER}</p>
      <button type="button" onclick="setEnterpriseSubTab('plans')" class="px-3 py-2 rounded-lg text-xs font-bold bg-teal-700 text-white">先做自主風險評估</button>
      ${noticeNo ? `<p class="text-xs text-slate-700">專案通報參考編號（不自動沿用）：${escapeHtml(noticeNo)}</p>` : ''}
      ${Object.entries(ARTICLE_21_3_GROUPS).map(([group,label])=>`<details class="rounded-lg bg-white border border-amber-200 p-2">
         <summary class="cursor-pointer text-xs font-bold">${escapeHtml(label)}</summary>
         ${ENTERPRISE_PRESETS_21_3.filter(preset=>preset.group===group).map(preset=>
           `<div class="border-b border-amber-100 py-2"><label class="block text-xs font-bold"><input type="checkbox" name="article213Choice" value="${preset.id}"> ${escapeHtml(preset.name)}</label>
            <p class="text-xs text-slate-600 mt-1">${escapeHtml(preset.scope)}</p>
            <button type="button" onclick="startWorkDay('project', '${preset.id}')" class="mt-1 px-3 py-2 rounded-lg text-xs font-bold bg-white border border-amber-300 text-slate-900 hover:bg-amber-100">${escapeHtml(preset.name)}・開新單</button></div>`
         ).join('')}</details>`).join('')}
      <button type="button" onclick="startSelectedArticle213()" class="px-3 py-2 rounded-lg text-xs font-bold bg-amber-800 text-white">合併已勾選工項・開 TBM 新單</button>
      <p class="text-xs">其他中央主管機關新增指定作業：請先查明現行公告，再依實際條件自訂評估，勿自行認定。</p>
    </section>`;
  }

  // Read-only, enterprise-only shortcut page. All writes still use the original
  // project, plan, permit, log and TBM flows and their existing authorization checks.
  window.openProfessionalShortcut = function (target) {
    if (!ent.user || !window.isEnterprisePlanActive()) return;
    if(target==='prepare')return window.professionalWorkflowGuide?.focus();
    if(target==='privateCloudDrafts')return window.manageOwnCloudFieldDrafts();
    if(target==='submissionDraft'){
      const p=getProj();if(!p||isArchived(p)||p.deleting)return;
      window.setEnterpriseSubTab('plans');switchTab(5);
      return window.workPermits?.submission?.open(true);
    }
    if(target==='drafts'||target==='pending'){
      window.openProfessionalWorkbenchHome();
      requestAnimationFrame(()=>{
        const section=byId(target==='drafts'?'workbenchDrafts':'workbenchPending');
        if(!section)return;
        if(section.tagName==='DETAILS')section.open=true;
        section.scrollIntoView({block:'start',behavior:'auto'});
        section.querySelector('summary,h3')?.focus({preventScroll:true});
      });
      return;
    }
    if(target==='continue'){
      const p=getProj(),m=window.currentMeeting;
      if(p&&m?.enterpriseProjectId===p.id&&m.date===getLocalDateString())return switchTab(1);
      return window.openProjectWorkDay();
    }
    if(target==='newDay'){
      const p=getProj();
      if(!p||isArchived(p)||p.deleting)return showToast('此專案不可建立新單','warning');
      return window.startWorkDay('project','',[],'',true);
    }
    if(!['archive','plans','permits','notices','coordination','qualifications','formLibrary','ownerSubmissions','inspections','dailylog','team','handover','settings','create','join'].includes(target))return;
    window.setEnterpriseSubTab(['create','join'].includes(target)?'projectForm':target);
    switchTab(5);
    requestAnimationFrame(()=>{
      if(target==='create')byId('entNewProjName')?.focus();
      if(target==='join')byId('entJoinCodeInput')?.focus();
    });
  };
  // Device-only navigation preference. Familiar users can keep all original
  // shortcuts visible; no membership, project data or permissions are changed.
  let workbenchAllActions=false;
  try{workbenchAllActions=localStorage.getItem('tbm_workbench_all_actions')==='1';}catch{}
  window.setWorkbenchAllActions=function(open){
    workbenchAllActions=!!open;
    try{localStorage.setItem('tbm_workbench_all_actions',workbenchAllActions?'1':'0');}catch{}
    const button=byId('workbenchAllActionsToggle');
    if(button){button.textContent=workbenchAllActions?'收合全部功能':'展開全部功能';button.setAttribute('aria-expanded',String(workbenchAllActions));}
  };
  window.toggleWorkbenchAllActions=function(){
    const details=byId('workbenchAllActions');if(!details)return;
    details.open=!details.open;window.setWorkbenchAllActions(details.open);
    if(details.open)details.scrollIntoView({block:'nearest',behavior:'auto'});
  };
  window.resumeWorkbenchDailyDraft=function(date){
    if(!ent.user||!window.isEnterprisePlanActive()||!getProj()||isArchived(getProj())||!/^\d{4}-\d{2}-\d{2}$/.test(date))return;
    window.setDailyLogDate(date);
    window.openProfessionalShortcut('dailylog');
  };
  const WORKBENCH_GROUPS = [
    ['home','工作台',[]],['plans','計畫與許可',[['plans','作業計畫書'],['permits','作業許可'],['notices','承攬商行前危害告知'],['ownerSubmissions','業主送審追蹤']]],
    ['field','現場作業',[['dailylog','施工日誌'],['inspections','稽查缺失'],['coordination','共同作業協調'],['formLibrary','工安表單範本庫']]],
    ['records','文件檔案室',[['archive','檔案室']]],['settings','團隊與設定',[['team','工程小組'],['qualifications','資格台帳'],['handover','負責人移交'],['settings','專案設定']]]
  ];
  window.openProfessionalWorkbenchHome = function () {
    ent.workbenchView='home';ent.workbenchProjectForm=false;switchTab(5);
  };
  window.openProfessionalGroup = function (group) {
    if(group==='home')return window.openProfessionalWorkbenchHome();
    const entry=WORKBENCH_GROUPS.find(x=>x[0]===group);if(entry?.[2]?.length)window.openProfessionalShortcut(entry[2][0][0]);
  };
  window.renderProfessionalWorkbench = function () {
    window.professionalWorkflowGuide ??= createProfessionalWorkflowGuide({ent,getProj,isArchived,hasModule:target=>WORKBENCH_GROUPS.some(group=>group[2].some(item=>item[0]===target))});
    const guide=window.professionalWorkflowGuide;
    guide.syncExternalBars();
    const allowed=!!ent.user&&window.isEnterprisePlanActive();
    // Move the original, single enterprise editor into the first tab on login.
    // Unauthenticated or non-enterprise users keep their existing login route.
    const workspace=byId('enterpriseProjectsMount');
    const slot=byId(allowed?'enterpriseWorkbenchSlot':'enterpriseArchiveSlot');
    if(workspace&&slot&&workspace.parentElement!==slot)slot.appendChild(workspace);
    const archiveSlot=byId('enterpriseArchiveSlot');
    if(archiveSlot)archiveSlot.hidden=allowed;
    const moduleSlot=byId('enterpriseWorkbenchSlot');
    if(moduleSlot)moduleSlot.hidden=!allowed||ent.workbenchView!=='module';
    for(const id of ['tabBtn-5','mobNav-5']){const el=byId(id);if(el)el.hidden=!allowed;}
    for(const id of ['hostDesktopTabGrid','hostMobileTabGrid'])byId(id)?.classList.toggle('has-professional-workbench',allowed);
    const mount=byId('professionalWorkbenchMount');
    if(!mount)return;
    if(!allowed){
      ent.workbenchView='home';ent.workbenchProjectForm=false;
      mount.replaceChildren();
      if(window.activeTab===5)switchTab(1);
      return;
    }
    if(window.activeTab!==5){mount.replaceChildren();return;}
    const esc=escapeHtml,p=getProj();
    const button=(label,target,primary=false,disabled=false)=>'<button type="button" class="workbench-action'+(primary?' primary':'')+'" data-workbench-target="'+esc(target)+'" onclick="openProfessionalShortcut(\''+target+'\')" '+(disabled?'disabled':'')+'>'+esc(label)+'</button>';
    const account='<details class="workbench-account"><summary>帳號與同步</summary><p>'+esc(ent.user.name||'')+'（'+esc(ent.user.email||'')+'）　企業版</p><div class="workbench-account-actions"><button type="button" class="workbench-action" onclick="refreshEnterpriseProjects()" '+(ent.busy?'disabled':'')+'>重新整理</button><button type="button" class="workbench-action" onclick="manageOwnCloudFieldDrafts()">我的雲端草稿</button><button type="button" class="workbench-action" onclick="signOutEnterpriseAccount()">登出</button><button type="button" class="workbench-action workbench-danger" onclick="deleteEnterpriseAccount()">刪除帳號</button></div></details>';
    if(!p){
      mount.innerHTML='<section class="saas-card workbench-start"><h2>專業工作台</h2><p class="text-sm text-slate-600">'+(ent.busy?'正在載入企業專案…':'第一次使用？先建立工程專案或加入既有小組。')+'</p>'+(ent.workbenchView==='module'?'<button type="button" class="workbench-action" onclick="openProfessionalWorkbenchHome()">‹ 返回工作台</button>':'<div class="workbench-quick">'+button('建立第一個工程專案','create',true,ent.busy)+button('輸入邀請碼加入工程','join',false,ent.busy)+'</div>')+account+'</section>';
      return;
    }
    queueAutoBackup(p);
    const today=getLocalDateString(),m=window.currentMeeting,linked=m?.enterpriseProjectId===p.id&&m.date===today;
    const restricted=isArchived(p)||!!p.deleting,loading=!!(ent.loadingDetails||ent.busy);
    const displayCount=(key,count)=>{
      const keys=Array.isArray(key)?key:[key];
      if(loading||keys.some(k=>ent.detailErrors?.includes(k)))return '待確認';
      if(keys.some(k=>ent.partialDetails?.includes(k)))return '至少 '+count;
      return String(count);
    };
    const metricCount=(key,count,unit)=>{const value=displayCount(key,count);return value==='待確認'?value:value+' '+unit;};
    const signed=linked?String(meetingAttendance(m).people)+' 人':'尚未開單';
    const records=ent.records.filter(x=>x.status==='pending').length,
      plans=ent.plans.filter(x=>x.status==='pending'&&x.kind!=='work-plan-pdf-chunk-v1'&&!isFieldRecord(x)).length,
      permits=ent.permits.filter(x=>x.status==='pending'&&!isPermitDraft(x)).length,
      forms=(ent.formLibrary||[]).filter(x=>isFieldRecord(x)&&x.status==='pending').length,
      findings=ent.inspections.filter(x=>x.status!=='closed').length;
    const ownDraft=row=>row.author===ent.user.uid&&row.submittedBy===ent.user.email;
    // Draft badges remain scoped to this user/project and keep the legacy
    // draft/waiting count separate from the additional document-flow summary.
    // Some historical, directly submitted plans contain the email but not an
    // author UID; accept those only for non-draft plan history.
    const ownPlanHistory=row=>ownDraft(row)||(row.status!=='draft'&&!row.author&&row.submittedBy===ent.user.email);
    const draftGroups=[
      ['plans','計畫／評估',ent.plans.filter(row=>Object.hasOwn(WORK_PLANS,row.type)&&ownPlanHistory(row)),'plans'],
      ['permits','作業許可',ent.permits.filter(row=>ownDraft(row)&&Object.hasOwn(PERMIT_TYPES,row.type)),'permits'],
      ['plans','承攬商告知',ent.plans.filter(row=>ownDraft(row)&&isContractorNotice(row)&&row.status!=='purged'),'notices'],
      ['plans','共同作業協調',ent.plans.filter(row=>ownDraft(row)&&isCoordinationDoc(row)),'coordination'],
      ['formLibrary','工安表單',(ent.formLibrary||[]).filter(row=>ownDraft(row)&&isFieldRecord(row)),'formLibrary']
    ];
    const draftCount=rows=>rows.filter(row=>['draft','waiting-recipient'].includes(row.status)).length;
    const draftTotal=draftGroups.reduce((sum,g)=>sum+draftCount(g[2]),0);
    const draftValue=displayCount(['plans','permits','formLibrary'],draftTotal);
    const docState=(target,row)=>{
      if(row.status==='draft')return 'editing';
      if(['superseded','voided'].includes(row.status)||(target==='plans'&&row.status==='rejected'&&row.successor))return 'history';
      if(target==='permits'&&isPermitDraft(row))return 'unknown';
      if((['plans','formLibrary'].includes(target)&&row.status==='approved')||
          (target==='permits'&&row.status==='closed')||
          (['notices','coordination'].includes(target)&&row.status==='signed'))return 'complete';
      if(['pending','waiting-recipient','rejected'].includes(row.status)||(target==='permits'&&row.status==='approved'))return 'incomplete';
      return 'unknown';
    };
    const docLabels={complete:'已完成',incomplete:'未完成',editing:'編輯中',history:'歷史／作廢',unknown:'待確認',none:'無文件'};
    const docBadge=(state,label=docLabels[state],id='')=>'<span class="workbench-doc-state state-'+state+'"'+(id?' id="'+esc(id)+'"':'')+'>'+esc(label)+'</span>';
    const groupSummary=(key,rows,target)=>{
      if(loading||ent.detailErrors?.includes(key))return docBadge('unknown','資料待確認');
      const partial=ent.partialDetails?.includes(key);
      const counts={complete:0,incomplete:0,editing:0,history:0,unknown:0};
      for(const row of rows)counts[docState(target,row)]++;
      const positive=Object.keys(counts).filter(state=>counts[state]>0);
      const summary=positive.map(state=>docBadge(state,docLabels[state]+' '+(partial?'至少 ':'')+counts[state])).join('');
      return summary||docBadge(partial?'unknown':'none',partial?'資料尚未完整':'無文件');
    };
    const draftGroupButton=([key,label,rows,target])=>{
      const title=label+' '+displayCount(key,draftCount(rows)),desc='workbench-doc-summary-'+target;
      return '<button type="button" class="workbench-action workbench-doc-button" data-workbench-target="'+esc(target)+'" aria-label="'+esc(title)+'" aria-describedby="'+desc+'" onclick="openProfessionalShortcut(this.dataset.workbenchTarget)" '+(restricted?'disabled':'')+'><span>'+esc(title)+'</span><span id="'+desc+'" class="workbench-doc-badges">'+groupSummary(key,rows,target)+'</span></button>';
    };
    const draftStateButton=(label,target,state,stateLabel,disabled=false,descId='workbench-doc-summary-'+target)=>'<button type="button" class="workbench-action workbench-doc-button" data-workbench-target="'+esc(target)+'" aria-label="'+esc(label)+'" aria-describedby="'+descId+'" onclick="openProfessionalShortcut(this.dataset.workbenchTarget)" '+(disabled?'disabled':'')+'><span>'+esc(label)+'</span><span class="workbench-doc-badges">'+docBadge(state,stateLabel,descId)+'</span></button>';
    // Only current user's current project's local draft keys; no reading the contents or other projects.
    const localPrefix=ent.user.uid+'::'+p.id+'::';
    const dates=new Set();let hasInspection=false;
    try{
      for(let i=0;i<localStorage.length;i++){
        const key=localStorage.key(i)||'',daily='tbm_dl_draft_'+localPrefix;
        if(key.startsWith(daily)&&/^\d{4}-\d{2}-\d{2}$/.test(key.slice(daily.length)))dates.add(key.slice(daily.length));
        if(key==='tbm_insp_draft_'+localPrefix+'inspection')hasInspection=true;
      }
    }catch{}
    const localDraftLinks=[...dates].sort().reverse().map(date=>'<div class="permit-row draft-delete-card"><button type="button" class="workbench-action workbench-doc-button" data-draft-date="'+esc(date)+'" aria-label="施工日誌｜'+esc(date)+'" aria-describedby="workbench-daily-state-'+esc(date)+'" onclick="resumeWorkbenchDailyDraft(this.dataset.draftDate)" '+(restricted?'disabled':'')+'><span>施工日誌｜'+esc(date)+'</span><span class="workbench-doc-badges">'+docBadge('editing','編輯中・本機草稿','workbench-daily-state-'+date)+'</span></button><button type="button" class="draft-delete-btn" title="刪除本機草稿" aria-label="刪除本機施工日誌草稿 '+esc(date)+'" data-local-draft-date="'+esc(date)+'" onclick="deleteLocalWorkDraft(&quot;daily&quot;,this.dataset.localDraftDate)">×</button></div>').join('')+(hasInspection?'<div class="permit-row draft-delete-card">'+draftStateButton('稽查缺失（本機草稿）','inspections','editing','編輯中・本機草稿',restricted)+'<button type="button" class="draft-delete-btn" title="刪除本機草稿" aria-label="刪除本機稽查草稿" onclick="deleteLocalWorkDraft(&quot;inspection&quot;,&quot;&quot;)">×</button></div>':'');
    // Only count versions already known from this session; do not broaden
    // cloud reads or treat an unqueried list as empty.
    const knownCloudDrafts=Object.entries(ent.fieldCloudDraftState||{}).filter(([key,state])=>key.startsWith(localPrefix)&&/^(?:inspection|\d{4}-\d{2}-\d{2})$/.test(key.slice(localPrefix.length))&&Number.isSafeInteger(state?.version)&&state.version>0&&!state.error).length;
    const draftSummary='<details id="workbenchDrafts" class="saas-card workbench-first-guide workbench-drafts"><summary>我的草稿／待簽認（'+esc(draftValue)+' 筆雲端'+(localDraftLinks?'・另有本機草稿':'')+'）</summary><p>各項名稱旁的數字仍為草稿／待簽認件數；下方色標為自己的文件狀態。完成僅指系統核准計畫／表單、已簽認告知／協調、已結案許可，不代表現場或法規已確認。</p><div class="workbench-doc-legend" aria-label="文件狀態圖例">'+docBadge('complete')+docBadge('incomplete')+docBadge('editing')+docBadge('none','無文件／待確認')+'</div><div class="workbench-quick">'+draftGroups.map(draftGroupButton).join('')+'</div>'+(localDraftLinks?'<p>日誌／稽查本機草稿（僅本裝置，登出將清除）</p><div class="workbench-quick">'+localDraftLinks+'</div>':'')+'<p>施工日誌／稽查個人雲端草稿（獨立於上方專案文件統計）</p><div class="workbench-quick">'+draftStateButton('查看個人雲端草稿','privateCloudDrafts',knownCloudDrafts?'editing':'unknown',knownCloudDrafts?'編輯中・已知 '+knownCloudDrafts+' 筆':'雲端清單待確認')+'</div><p>整合送審文件包（僅本裝置、同帳號與專案；未送審）</p><div class="workbench-quick">'+draftStateButton('續填整合送審包','submissionDraft','unknown','本機草稿待確認',restricted)+'</div></details>';
    const updateLocalSubmissionDraftBadge=async()=>{
      const badge=byId('workbench-doc-summary-submissionDraft'),uid=ent.user.uid,projectId=p.id;
      const current=()=>badge?.isConnected&&ent.user?.uid===uid&&getProj()?.id===projectId;
      if(!current())return;
      // The submission package is stored in IndexedDB, not localStorage.
      // Read the exact scoped key's existence only, without opening contents.
      let db;
      try{
        db=await openTbmIndexedDb();
        if(!current())return;
        const found=await new Promise((resolve,reject)=>{
          const tx=db.transaction('kv','readonly'),store=tx.objectStore('kv');
          const key='tbm_submission_draft_v1:'+encodeURIComponent(uid)+':'+encodeURIComponent(projectId);
          const req=store.getKey(key);req.onsuccess=()=>resolve(req.result!==undefined);req.onerror=()=>reject(req.error);
        });
        if(current()){badge.className='workbench-doc-state state-'+(found?'editing':'none');badge.textContent=found?'編輯中・本機草稿':'無本機草稿';}
      }catch{}finally{db?.close();}
    };
    const role=roleEmail(p.pmEmail)===roleEmail(ent.user.email)?'專案負責人':isAdmin(p)?'專案管理員':'工程小組成員';
    const options=ent.projects.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===p.id?'selected':'')+'>'+esc([x.status==='archived'?'[已封存]':'',x.code,x.name].filter(Boolean).join(' ｜ '))+'</option>').join('');
    const metric=(label,value,sub,target)=>'<button class="workbench-metric saas-card'+(['continue','plans','pending'].includes(target)&&label!=='列管風險評估'?' workbench-alert':'')+'" type="button" onclick="openProfessionalShortcut(\''+target+'\')"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong><small>'+esc(sub)+'</small></button>';
    const currentGroup=ent.workbenchView==='home'?WORKBENCH_GROUPS[0]:WORKBENCH_GROUPS.find(x=>x[2].some(y=>y[0]===ent.activeSubTab))||WORKBENCH_GROUPS[3];
    const revealSelectedGroup=()=>requestAnimationFrame(()=>{
      const nav=mount.querySelector('.workbench-subnav'),active=nav?.querySelector('[aria-current=page]');
      if(!active)return;const r=nav.getBoundingClientRect(),a=active.getBoundingClientRect();
      if(a.right>r.right)nav.scrollLeft+=a.right-r.right+5;
      else if(a.left<r.left)nav.scrollLeft-=r.left-a.left+5;
    });
    const subnav='<nav class="workbench-subnav" aria-label="專案功能">'+WORKBENCH_GROUPS.map(x=>'<button type="button" aria-current="'+(x[0]===currentGroup[0]?'page':'false')+'" onclick="openProfessionalGroup(\''+x[0]+'\')">'+esc(x[1])+'</button>').join('')+'</nav>';
    const head='<section class="saas-card workbench-project"><div class="workbench-project-info"><p class="workbench-muted">目前專案</p><div class="workbench-project-title"><h2>'+esc([p.code,p.name].filter(Boolean).join(' ｜ '))+'</h2><span class="workbench-status'+(restricted?' archived':'')+'">'+(restricted?'已封存／清除中':'進行中')+'</span></div><p class="workbench-muted">'+esc([p.client?'業主：'+p.client:'','我的角色：'+role].filter(Boolean).join('　｜　'))+'</p></div><div class="workbench-project-tools"><label><span class="sr-only">切換專案</span><select onchange="selectEnterpriseProject(this.value)" '+(loading?'disabled':'')+'>'+options+'</select></label>'+button('＋ 建立專案','create',false,loading)+'</div>'+(currentGroup[0]==='settings'?account:'')+'</section>'+subnav;
    if(ent.workbenchView==='module'){
      if(ent.workbenchProjectForm){mount.innerHTML=head+'<section class="workbench-section-head"><div class="workbench-title"><h2>建立或加入工程專案</h2><button type="button" class="workbench-link" onclick="openProfessionalWorkbenchHome()">‹ 返回工作台</button></div>'+guide.moduleBar('projectForm')+'</section>';revealSelectedGroup();return;}
      mount.innerHTML=head+'<section class="workbench-section-head"><div class="workbench-title"><h2>'+esc(currentGroup[1])+'</h2><button class="workbench-link" type="button" onclick="openProfessionalWorkbenchHome()">‹ 返回工作台</button></div><div class="workbench-module-links">'+currentGroup[2].map(x=>'<button type="button" aria-current="'+(x[0]===ent.activeSubTab?'page':'false')+'" class="workbench-action" onclick="setEnterpriseSubTab(\''+x[0]+'\')">'+esc(x[1])+'</button>').join('')+'</div>'+guide.moduleBar(ent.activeSubTab)+'</section>';
      revealSelectedGroup();return;
    }
    const workflowPrimary=linked?'繼續今日工具箱會議':'開始今日工具箱會議';
    const hasDraft=!!(draftTotal||localDraftLinks);
    const draftAction=button(hasDraft?'繼續未完成文件':'查看我的草稿','drafts',hasDraft,restricted);
    const todayAction=button(workflowPrimary,linked?'continue':'newDay',!hasDraft,restricted);
    const secondary=button('開工前準備','prepare',false,restricted)+button('現場檢查／檢點表','formLibrary',false,restricted);
    const primaryTasks='<section class="saas-card workbench-card workbench-start-actions"><div class="workbench-start-heading"><h3>開始作業</h3><button type="button" id="workbenchAllActionsToggle" class="workbench-action" aria-controls="workbenchAllActions" aria-expanded="'+workbenchAllActions+'" onclick="toggleWorkbenchAllActions()">'+(workbenchAllActions?'收合全部功能':'展開全部功能')+'</button></div><div class="workbench-quick workbench-key-actions">'+
      (hasDraft?draftAction+todayAction+secondary:todayAction+secondary+draftAction)+'</div>'+
      '<details id="workbenchAllActions" class="workbench-first-guide workbench-more" '+(workbenchAllActions?'open':'')+' ontoggle="if(this.isConnected)setWorkbenchAllActions(this.open)"><summary>其他常用功能</summary><p class="workbench-more-hint">計畫書、作業許可、施工日誌、稽查及其他原有入口。展開後下次仍會保留。</p><div class="workbench-quick">'+
      button('建立作業計畫書','plans',false,restricted)+button('申請作業許可','permits',false,restricted)+
      button('填寫施工日誌','dailylog',false,restricted)+button('新增工安缺失','inspections',false,restricted)+
      button('承攬商行前危害告知','notices',false,restricted)+button('共同作業協調','coordination',false,restricted)+button('人員及機具資格台帳','qualifications')+button('工安表單範本庫','formLibrary')+button('業主送審追蹤','ownerSubmissions')+button('查詢歷史紀錄','archive')+'</div></details></section>';
    mount.innerHTML=head+
      '<div class="workbench-title"><div><h2>今天要做什麼？</h2><p class="text-xs text-slate-600">選擇要做的事，未完成的文件可以繼續填。</p></div><span>'+esc(today)+'</span></div>'+
      (loading||ent.detailErrors?.length||ent.partialDetails?.length?'<p class="workbench-caution">部分資料尚未完整確認，統計可能不完整。'+button('查看完整專案資料','archive')+'</p>':'')+
      primaryTasks+draftSummary+guide.render()+
      '<div class="workbench-metrics">'+metric('今日已簽到',signed,'僅本機目前單據','continue')+
      metric('待主管審核',metricCount(['records','plans','permits','formLibrary'],records+plans+permits+forms,'件'),'會議、計畫、許可、表單','pending')+
      metric('未改善缺失',metricCount('inspections',findings,'件'),'查看改善與查核','inspections')+
      metric('列管風險評估','依工項確認','通報需另至指定平台','plans')+'</div>'+
      '<section id="workbenchPending" class="saas-card workbench-card"><h3 tabindex="-1">我的待辦</h3><div class="workbench-task"><div><strong>會議待覆核</strong><small>'+esc(displayCount('records',records))+' 筆</small></div>'+button('查看','archive')+'</div>'+
      '<div class="workbench-task"><div><strong>計畫書待審核</strong><small>'+esc(displayCount('plans',plans))+' 筆</small></div>'+button('查看','plans')+'</div>'+
      '<div class="workbench-task"><div><strong>作業許可待審核</strong><small>'+esc(displayCount('permits',permits))+' 筆</small></div>'+button('查看','permits')+'</div>'+
      '<div class="workbench-task"><div><strong>工安表單待審核</strong><small>'+esc(displayCount('formLibrary',forms))+' 筆</small></div>'+button('查看','formLibrary')+'</div>'+
      '<div class="workbench-task"><div><strong>送審補件／期限提醒</strong><small>'+esc(displayCount('ownerSubmissions',ownerSubmissionReminders(ent.ownerSubmissions).length))+' 筆</small></div>'+button('查看','ownerSubmissions')+'</div>'+
      '<div class="workbench-task"><div><strong>待改善缺失</strong><small>'+esc(displayCount('inspections',findings))+' 件</small></div>'+button('查看','inspections')+'</div>'+
      '<div class="workbench-task"><div><strong>資格效期及資料提醒</strong><small>'+esc(displayCount('qualifications',(ent.qualifications||[]).filter(row=>isQualificationDoc(row)&&qualificationStatus(row).needsAttention).length))+' 筆</small></div>'+button('查看','qualifications')+'</div></section>'+
      '<section class="saas-card workbench-card"><h3>第 21-3 條作業提醒</h3><p class="text-xs text-slate-600">'+esc(ARTICLE_21_3_REMINDER)+'</p>'+button('查看自主風險評估','plans',false,restricted)+'</section>';
    revealSelectedGroup();
    void updateLocalSubmissionDraftBadge();
  };

  function renderEnterpriseWorkspace() {
    window.workOwnerSubmissions?.syncScope();
    window.renderProfessionalWorkbench?.();
    window.renderYesterdayShortcut();
    const mount = byId('enterpriseProjectsMount');
    if (!mount) return;
    if (!ent.user) {
      const btnHtml = ent.authChecking
        ? `<span class="inline-flex items-center gap-1.5 bg-white/10 text-slate-200 font-semibold px-4 py-2 rounded-xl text-xs"><i class="fa-solid fa-spinner fa-spin text-teal-400"></i>正在恢復登入狀態...</span>`
        : `<button type="button" onclick="signInEnterpriseAccount(false)" ${ent.signingIn ? 'disabled' : ''} class="bg-teal-500 hover:bg-teal-400 disabled:opacity-60 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs">${ent.signingIn ? '<i class="fa-solid fa-spinner fa-spin mr-1"></i>登入中...' : '<i class="fa-brands fa-google mr-1"></i>Google 一鍵登入（同步雲端硬碟）'}</button>`;
      mount.innerHTML = `<div class="saas-card overflow-hidden border border-teal-200"><div class="px-5 py-4 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3"><div><h2 class="text-sm font-bold flex items-center gap-2"><i class="fa-solid fa-building-shield text-teal-400"></i><span>企業專案工程小組＆檔案室</span></h2><p class="text-[0.78rem] text-slate-300 mt-0.5">現場結案自動歸檔給專案負責人，人員調動可一鍵移交整案紀錄</p></div>${btnHtml}</div></div>`;
      return;
    }
    if (!window.isEnterprisePlanActive()) {
      const desc = window.isFreePlanActive()
        ? '免費版提供本機離線簽到（超過 30 天仍可查閱及逐筆匯出）、基本 QR 掃碼點名（上限 20 人）與含浮水印 A4 PDF 匯出。升級企業版即可解鎖多人協作、PM 審核鎖定、負責人移交與雲端永久封存。'
        : '您目前為專業版 Pro，已享有去浮水印、無限歷史紀錄與個人 Google 雲端硬碟歸檔。升級企業版即可解鎖多人協作專案室、PM 審核鎖定與負責人移交。';
      mount.innerHTML = `<div class="saas-card overflow-hidden border border-slate-200"><div class="px-5 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2"><div><h2 class="text-sm font-bold flex items-center gap-2"><i class="fa-solid fa-building-shield text-slate-400"></i><span>企業專案工程小組＆檔案室</span></h2><p class="text-[0.72rem] text-slate-300 flex items-center gap-1.5 flex-wrap">${escapeHtml(ent.user.name)}（${escapeHtml(ent.user.email)}）<span data-plan-badge class="ml-1"></span></p></div><div class="flex flex-wrap gap-1.5"><button type="button" onclick="manageOwnCloudFieldDrafts()" class="bg-white/10 px-2.5 py-1.5 rounded-lg text-xs">我的雲端草稿</button><button type="button" onclick="signOutEnterpriseAccount()" class="bg-white/10 px-2.5 py-1.5 rounded-lg text-xs">登出</button><button type="button" onclick="deleteEnterpriseAccount()" class="bg-rose-500/20 hover:bg-rose-500/35 text-rose-100 border border-rose-400/30 px-2.5 py-1.5 rounded-lg text-xs">刪除帳號</button></div></div><div class="p-6 text-center bg-slate-50/80 space-y-2"><div class="inline-flex items-center justify-center w-10 h-10 rounded-full bg-amber-100 text-amber-700"><i class="fa-solid fa-lock"></i></div><h3 class="text-sm font-bold text-slate-900">此功能為企業版專屬</h3><p class="text-xs text-slate-600 max-w-md mx-auto">${desc}</p></div></div>`;
      window.renderAccountPlanBadges();
      return;
    }
    const p = getProj(), isPm = isPmOrAdmin(p), isAdm = isAdmin(p), arch = isArchived(p);
    const pend = ent.records.filter((r) => r.status === 'pending').length;
    const openInsp = (ent.inspections || []).filter((x) => x.status !== 'closed').length;
    const opts = ent.projects.map((x) => `<option value="${escapeHtml(x.id)}" ${p && x.id === p.id ? 'selected' : ''}>${x.status === 'archived' ? '[已封存] ' : ''}${escapeHtml(x.code)} ｜ ${escapeHtml(x.name)}</option>`).join('');
    let body = '';
    if (!p || ent.workbenchProjectForm) {
      body = `<div class="p-5 grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50/60"><div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2"><h3 class="text-xs font-extrabold">${p?'建立新工程專案':'建立第一個工程專案'}（成為負責人）</h3><input id="entNewProjName" placeholder="工程專案名稱" class="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"><div class="grid grid-cols-2 gap-2"><input id="entNewProjCode" placeholder="專案代碼（選填）" class="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"><input id="entNewProjClient" placeholder="業主單位（選填）" class="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"></div><input id="entNewProjContractor" placeholder="主要承攬商（選填）" class="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"><button type="button" id="entCreateProject" onclick="createEnterpriseProjectPrompt()" ${ent.busy || ent.creatingProject ? 'disabled' : ''} class="w-full bg-slate-900 text-white font-bold py-2 rounded-lg text-xs disabled:opacity-60">建立專案與檔案室</button></div><div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2"><h3 class="text-xs font-extrabold">輸入邀請碼加入工程小組</h3><input id="entJoinCodeInput" placeholder="輸入邀請碼（例 TBM-XXXXXX）" class="w-full h-9 px-3 text-xs font-mono uppercase border border-slate-300 rounded-lg"><button type="button" onclick="joinEnterpriseProjectByCode()" class="w-full bg-teal-600 text-white font-bold py-2 rounded-lg text-xs">加入工程專案</button></div></div>`;
    } else if (ent.activeSubTab === 'permits' || ent.activeSubTab === 'plans' || ent.activeSubTab === 'notices' || ent.activeSubTab === 'coordination') {
      window.workPermits ??= createWorkPermits({ent, getProj, getDb, withProject, isPmOrAdmin, isArchived,
        compressInspectionPhoto, renderEnterpriseWorkspace, addCanvasPaginatedToPdf});
      body = ent.activeSubTab === 'plans' ? (window.workPermits.submission.panel(p)+window.workPermits.plans.panel(p)) : ent.activeSubTab === 'notices' ? window.workPermits.notices.panel(p) : ent.activeSubTab === 'coordination' ? window.workPermits.coordination.panel(p) : window.workPermits.panel(p);
    } else if(ent.activeSubTab==='ownerSubmissions') {
      window.workOwnerSubmissions??=createOwnerSubmissions({ent,getProj,getDb,withProject,isPmOrAdmin,isArchived,renderEnterpriseWorkspace});
      body=window.workOwnerSubmissions.panel(p);
    } else if(ent.activeSubTab==='formLibrary') {
      window.workFieldForms??=createFieldFormLibrary({ent,getProj,getDb,withProject,isPmOrAdmin,isArchived,compressInspectionPhoto,renderEnterpriseWorkspace});
      body=window.workFieldForms.panel(p);
    } else if(ent.activeSubTab==='qualifications') {
      window.workQualification ??= createQualificationLedger({ent,getProj,getDb,withProject,isPmOrAdmin,isArchived,renderEnterpriseWorkspace});
      body=window.workQualification.panel(p);
    } else if (ent.activeSubTab === 'archive') {
      const article213Records = ent.records.filter(r => {
        const meeting = getEnterpriseMeetingData(r);
        return meeting.article213PresetId || meeting.article213NoticeNo;
      });
      const list = ent.archiveFilter === 'article213' ? article213Records :
        ent.records.filter(r => ent.archiveFilter === 'all' || r.status === ent.archiveFilter);
      const nowD = new Date(), z2 = (n) => String(n).padStart(2, '0');
      const todayStr = `${nowD.getFullYear()}-${z2(nowD.getMonth() + 1)}-${z2(nowD.getDate())}`;
      const todayCnt = ent.records.filter((r) => String(r.date || '') === todayStr).length;
      const approvedCnt = ent.records.length - pend;
      const missingPhotoCnt = ent.records.filter((r) => {
        const photos = getEnterpriseMeetingData(r).photos;
        const cnt = Array.isArray(photos) ? photos.length : (typeof r.photosCount === 'number' ? r.photosCount : 0);
        return cnt === 0;
      }).length;
      const kpiHtml = `<div class="grid grid-cols-2 sm:grid-cols-4 gap-2"><div class="rounded-xl border px-3 py-2 ${ent.detailErrors?.includes('records') ? 'bg-amber-50 border-amber-300 text-amber-900' : 'bg-white border-slate-200 text-slate-900'}"><div class="text-[0.68rem] opacity-75">今日紀錄</div><div class="text-sm font-black tabular-nums">${todayRecordLabel(todayCnt)}</div></div><div class="rounded-xl border px-3 py-2 ${pend > 0 ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-white border-slate-200 text-slate-900'}"><div class="text-[0.68rem] opacity-75">待覆核</div><div class="text-sm font-black tabular-nums">${pend} 筆</div></div><div class="rounded-xl border bg-white border-slate-200 text-emerald-700 px-3 py-2"><div class="text-[0.68rem] text-slate-500">已核備歸檔</div><div class="text-sm font-black tabular-nums">${approvedCnt} 筆</div></div><div class="rounded-xl border px-3 py-2 ${missingPhotoCnt > 0 ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-white border-slate-200 text-slate-900'}"><div class="text-[0.68rem] opacity-75">缺現場照片</div><div class="text-sm font-black tabular-nums">${missingPhotoCnt} 筆</div></div></div>`;
      const archBanner = arch ? `<div class="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2"><div><i class="fa-solid fa-box-archive mr-1.5 text-amber-600"></i><strong>此專案已結案封存</strong>（${escapeHtml(p.archivedAt || '')}），歷史紀錄保留唯讀，無法再送交新單據。</div>${isPm ? '<button type="button" onclick="setEnterpriseSubTab(\'settings\')" class="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-bold text-[0.72rem]">前往專案設定</button>' : ''}</div>` : '';
      const rows = list.length ? list.map((r) => `<div class="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2"><div class="min-w-0 record-card-copy"><div class="flex flex-wrap items-center gap-1.5 mb-0.5"><span class="font-mono text-[0.72rem] font-bold px-2 py-0.5 rounded bg-slate-100">${escapeHtml(r.displayDocNo || r.docNo)}</span><span class="text-[0.72rem] text-slate-500">${escapeHtml(r.date)} ${escapeHtml(r.time)}</span>${r.status === 'approved' ? '<span class="text-[0.7rem] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">已核備歸檔</span>' : `<span class="text-[0.7rem] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">待 ${escapeHtml(p.pmName)} 覆核</span>`}</div><div class="text-xs font-bold text-slate-900 record-card-title">${escapeHtml(r.workSummary || r.projectName)}</div><div class="text-[0.72rem] text-slate-500">送件：${escapeHtml(r.submittedBy)} ｜ 承攬商：${escapeHtml(r.contractor || '-')} ｜ ${recordAttendanceLabel(r)}</div></div><div class="flex gap-1.5 record-card-actions"><button type="button" onclick="openEnterpriseRecordInViewer('${typeof eventArg === 'function' ? eventArg(r.id) : escapeHtml(r.id)}')" class="px-2.5 py-1.5 rounded-lg text-xs font-bold border border-slate-300">開啟 A4</button>${r.status !== 'approved' && isPm ? `<button type="button" onclick="approveEnterpriseRecord('${typeof eventArg === 'function' ? eventArg(r.id) : escapeHtml(r.id)}')" class="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-teal-600 text-white">核備簽認</button>` : ''}</div></div>`).join('') : `<div class="text-center py-6 text-xs text-slate-500 bg-white rounded-xl border border-dashed border-slate-300">${ent.archiveFilter === 'article213' ? '目前載入的紀錄中沒有第 21-3 條會議。' : '尚無紀錄，完成會議後可於「報表歸檔」按「送交專案檔案室」。'}</div>`;
      body = `<div class="p-4 space-y-3 bg-slate-50/50">${archBanner}${kpiHtml}${article213ProjectPanel(p)}${projectDayPanel(p)}<div class="flex flex-wrap items-center justify-between gap-2"><div class="flex flex-wrap gap-1.5"><button type="button" onclick="setEnterpriseArchiveFilter('all')" class="px-2.5 py-1 rounded-lg text-xs font-bold ${ent.archiveFilter === 'all' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200'}">全部 (${ent.records.length})</button><button type="button" onclick="setEnterpriseArchiveFilter('pending')" class="px-2.5 py-1 rounded-lg text-xs font-bold ${ent.archiveFilter === 'pending' ? 'bg-amber-600 text-white' : 'bg-white border border-slate-200'}">待覆核 (${pend})</button><button type="button" onclick="setEnterpriseArchiveFilter('approved')" class="px-2.5 py-1 rounded-lg text-xs font-bold ${ent.archiveFilter === 'approved' ? 'bg-emerald-600 text-white' : 'bg-white border border-slate-200'}">已核備 (${ent.records.length - pend})</button><button type="button" onclick="setEnterpriseArchiveFilter('article213')" aria-pressed="${ent.archiveFilter === 'article213'}" class="px-2.5 py-1 rounded-lg text-xs font-bold ${ent.archiveFilter === 'article213' ? 'bg-amber-800 text-white' : 'bg-white border border-slate-200'}">第 21-3 條 (${article213Records.length})</button></div><div class="flex flex-wrap gap-1.5"><button type="button" onclick="applyEnterpriseProjectToMeeting()" class="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-white border border-slate-300">套用至表單</button><button type="button" onclick="exportEnterpriseHandoverPack()" class="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-white border border-slate-300">匯出完整備份</button> ${isPmOrAdmin(p) ? '<button type="button" onclick="exportEnterpriseHandoverPack(true)" class="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-teal-700 text-white">本機＋Drive 備份</button>' : ''}<button type="button" onclick="exportEnterpriseRecordsCsv()" class="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-900 text-white hover:bg-slate-800">匯出 CSV 總表</button></div></div><div class="space-y-2">${rows}</div></div>`;
    } else if (ent.activeSubTab === 'inspections') {
      const f = ent.inspectionFilter || 'all';
      const inspList = (ent.inspections || []).filter((x) => f === 'all' || (f === 'open' ? x.status !== 'closed' : x.status === 'closed'));
      const presetBtns = INSPECTION_PRESETS.map((it, idx) => it.top ? `<button type="button" onclick="applyInspectionPreset(${idx})" class="px-2 py-1 rounded-lg text-[0.7rem] font-bold bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200">${escapeHtml(it.label)}</button>` : '').join('');
      const d0 = new Date(), z0 = (n) => String(n).padStart(2, '0');
      const defDue = `${d0.getFullYear()}-${z0(d0.getMonth() + 1)}-${z0(d0.getDate())}`;
      const idraft = loadInspectionDraft(p,defDue);
      const inspPhotoSrc = typeof imageSource === 'function' ? imageSource(ent.inspDraftPhoto) : (ent.inspDraftPhoto || '');
      const formCard = arch
        ? `<div class="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-3 text-xs">此專案已結案封存，無法再新增稽查缺失。<div class="mt-2">${cloudDraftControls('inspection',ent.inspectionDraftScope,idraft,true)}</div></div>`
        : `<div class="bg-white rounded-xl border border-rose-200 p-4 space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <h3 class="text-xs font-extrabold text-rose-900 flex items-center gap-1.5"><i class="fa-solid fa-camera text-rose-600"></i><span>新增工安稽查缺失單</span></h3>
              <span class="text-[0.68rem] text-slate-500">拍照自動壓縮</span>
            </div>
            <div class="flex flex-wrap gap-1.5">${presetBtns}</div>
            <textarea id="entInspDesc" rows="2" oninput="saveInspectionDraftField('desc', this.value); updateInspectionRegSuggestions()" placeholder="輸入缺失內容，或點上方常見缺失快速帶入..." class="w-full p-2.5 text-xs border border-slate-300 rounded-lg">${escapeHtml(idraft.desc || '')}</textarea>
            <input id="entInspReg" value="${escapeHtml(idraft.reg || '')}" oninput="saveInspectionDraftField('reg', this.value); updateInspectionRegSuggestions()" placeholder="違反職安法規條文（例：營造安全衛生設施標準 §19）" class="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg">
            <div id="entInspRegSuggest" class="flex flex-wrap items-center gap-1.5 empty:hidden"></div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input id="entInspContractor" value="${escapeHtml(idraft.contractor ?? (p.contractors?.[0] || p.contractor || ''))}" oninput="saveInspectionDraftField('contractor', this.value)" placeholder="責任承攬商" class="h-9 px-3 text-xs border border-slate-300 rounded-lg">
              <input id="entInspLocation" value="${escapeHtml(idraft.location || '')}" oninput="saveInspectionDraftField('location', this.value)" placeholder="稽查位置／樓層" class="h-9 px-3 text-xs border border-slate-300 rounded-lg">
              <select id="entInspSeverity" onchange="saveInspectionDraftField('severity', this.value)" class="h-9 px-2.5 text-xs font-bold border border-slate-300 rounded-lg bg-white">
                <option value="normal" ${idraft.severity === 'normal' ? 'selected' : ''}>一般（限期改善）</option>
                <option value="critical" ${idraft.severity === 'critical' ? 'selected' : ''}>重大（立即停工）</option>
                <option value="minor" ${idraft.severity === 'minor' ? 'selected' : ''}>輕微（勸導改善）</option>
              </select>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <label class="text-[0.72rem] text-slate-600 flex items-center gap-1.5 enterprise-date-field">限期改善日：<input id="entInspDueDate" type="date" value="${escapeHtml(idraft.dueDate || defDue)}" onchange="saveInspectionDraftField('dueDate', this.value)" class="h-8 px-2 text-xs border border-slate-300 rounded-lg"></label>
              <label class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 cursor-pointer"><i class="fa-solid fa-camera"></i><span>拍攝／上傳缺失照</span><input id="entInspPhotoInput" type="file" accept="image/*" capture="environment" class="hidden" onchange="onInspectionPhotoSelected(this)"></label>
              <button type="button" onclick="previewInspectionDraftA4()" class="px-3 py-2 rounded-lg text-xs font-bold border border-slate-300">預覽 A4</button><button type="button" onclick="saveInspectionDraft()" class="px-3 py-2 rounded-lg text-xs font-bold border border-slate-300">儲存草稿</button><button type="button" onclick="createInspectionRecord()" ${ent.busy ? 'disabled' : ''} class="ml-auto px-4 py-2 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-60">建立缺失單並歸檔</button>
            </div>
            <p id="entInspectionDraftStatus" role="status" class="text-xs text-slate-600">${fieldDraftStatus('inspection',ent.inspectionDraftScope,idraft)}</p>
            ${cloudDraftControls('inspection',ent.inspectionDraftScope,idraft)}
            <div id="entInspPhotoPreview">${inspPhotoSrc ? `<img src="${inspPhotoSrc}" alt="缺失照片" class="max-h-40 rounded-lg border border-slate-200 object-contain"><button type="button" onclick="clearInspectionDraftPhoto()" class="mt-1 text-[0.7rem] text-rose-600 underline block">移除照片</button>` : ''}</div>
          </div>`;
      const sevBadge = (s) => s === 'critical' ? '<span class="px-2 py-0.5 rounded-full text-[0.68rem] font-bold bg-rose-600 text-white">重大・停工</span>' : s === 'minor' ? '<span class="px-2 py-0.5 rounded-full text-[0.68rem] font-bold bg-slate-100 text-slate-700">輕微</span>' : '<span class="px-2 py-0.5 rounded-full text-[0.68rem] font-bold bg-amber-100 text-amber-800">一般・限改</span>';
      const inspRows = inspList.length ? inspList.map((it) => {
        const closed = it.status === 'closed';
        const safeId = typeof eventArg === 'function' ? eventArg(it.id) : escapeHtml(it.id);
        return `<div class="bg-white rounded-xl border ${closed ? 'border-emerald-200' : 'border-rose-200'} p-3.5 space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-1.5">
              ${sevBadge(it.severity)}
              ${closed ? '<span class="px-2 py-0.5 rounded-full text-[0.68rem] font-bold bg-emerald-100 text-emerald-800">已複查結案</span>' : '<span class="px-2 py-0.5 rounded-full text-[0.68rem] font-bold bg-rose-50 text-rose-700 border border-rose-200">待改善</span>'}
              <span class="text-[0.72rem] text-slate-500">${escapeHtml(it.createdAt || '')}</span>
            </div>
            <div class="flex flex-wrap items-center gap-1.5"><button type="button" onclick="downloadInspectionA4Pdf('${safeId}',true)" class="px-2.5 py-1.5 rounded-lg text-xs font-bold border border-slate-300">預覽 A4</button><button type="button" onclick="downloadInspectionA4Pdf('${safeId}')" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[0.72rem] font-bold bg-white hover:bg-slate-50 text-rose-700 border border-rose-300"><i class="fa-solid fa-file-pdf"></i><span>A4 通知單</span></button>${!closed && !arch ? `<label class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[0.72rem] font-bold bg-teal-600 hover:bg-teal-700 text-white cursor-pointer"><i class="fa-solid fa-check"></i><span>補改善照並結案</span><input type="file" accept="image/*" capture="environment" class="hidden" onchange="closeInspectionRecord('${safeId}', this)"></label><button type="button" onclick="closeInspectionRecord('${safeId}', null)" class="px-2.5 py-1 rounded-lg text-[0.72rem] font-bold border border-slate-300 text-slate-700">直接結案</button>` : ''}</div>
          </div>
          <div class="text-xs font-bold text-slate-900">${escapeHtml(it.description || '')}</div>
          <div class="text-[0.72rem] text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5">
            ${it.regulation ? `<span><strong>法規：</strong>${escapeHtml(it.regulation)}</span>` : ''}
            <span><strong>廠商：</strong>${escapeHtml(it.contractor || '-')}</span>
            ${it.location ? `<span><strong>位置：</strong>${escapeHtml(it.location)}</span>` : ''}
            ${it.dueDate ? `<span><strong>限期：</strong>${escapeHtml(it.dueDate)}</span>` : ''}
            <span><strong>稽查：</strong>${escapeHtml(it.createdBy || '')}</span>
            ${closed ? `<span class="text-emerald-700"><strong>結案：</strong>${escapeHtml(it.closedBy || '')}（${escapeHtml(it.closedAt || '')}）</span>` : ''}
          </div>
          ${(it.beforePhoto || it.afterPhoto) ? `<div class="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">${it.beforePhoto ? `<div><div class="text-[0.68rem] font-bold text-rose-700 mb-1">改善前</div><img src="${imageSource(it.beforePhoto)}" alt="改善前" class="w-full max-h-48 object-contain rounded-lg border border-slate-200 bg-slate-50"></div>` : ''}${it.afterPhoto ? `<div><div class="text-[0.68rem] font-bold text-emerald-700 mb-1">改善後</div><img src="${imageSource(it.afterPhoto)}" alt="改善後" class="w-full max-h-48 object-contain rounded-lg border border-slate-200 bg-slate-50"></div>` : ''}</div>` : ''}
        </div>`;
      }).join('') : '<div class="text-center py-6 text-xs text-slate-500 bg-white rounded-xl border border-dashed border-slate-300">尚無工安稽查缺失紀錄。</div>';
      body = `<div class="p-4 space-y-3 bg-slate-50/50">${formCard}<div class="flex flex-wrap items-center justify-between gap-2"><div class="flex gap-1.5"><button type="button" onclick="setInspectionFilter('all')" class="px-2.5 py-1 rounded-lg text-xs font-bold ${f === 'all' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200'}">全部 (${(ent.inspections || []).length})</button><button type="button" onclick="setInspectionFilter('open')" class="px-2.5 py-1 rounded-lg text-xs font-bold ${f === 'open' ? 'bg-rose-600 text-white' : 'bg-white border border-slate-200'}">待改善 (${openInsp})</button><button type="button" onclick="setInspectionFilter('closed')" class="px-2.5 py-1 rounded-lg text-xs font-bold ${f === 'closed' ? 'bg-emerald-600 text-white' : 'bg-white border border-slate-200'}">已結案 (${(ent.inspections || []).length - openInsp})</button></div><button type="button" onclick="exportEnterpriseInspectionsCsv()" class="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-900 text-white hover:bg-slate-800">匯出缺失 CSV</button></div><div class="space-y-2">${inspRows}</div></div>`;
    } else if (ent.activeSubTab === 'dailylog') {
      const dateStr = ent.dailyLogDate || getTodayLocalIso();
      const summary = buildDailyLogSummary(dateStr);
      const draft = getDailyLogDraft(p.id, dateStr, summary.weather);
      const scope = draftKey(p.id,dateStr);
      if(ent.dailyDraftScope!==scope){ent.dailyDraftScope=scope;ent.dailyLogPhotos=(draft.photos||[]).map(ph=>({...ph}));}
      const attBadge = summary.contractors.length
        ? summary.contractors.map((c) => `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[0.7rem] font-bold bg-teal-50 text-teal-800 border border-teal-200">${escapeHtml(c.name)} ${Number(c.visits) || 0} 人次</span>`).join('')
        : '<span class="text-[0.72rem] text-slate-400">當日尚無 TBM 簽到紀錄</span>';
      const phHtml = (ent.dailyLogPhotos || []).map((ph, idx) => `<div class="border border-slate-200 rounded-lg p-1.5 bg-white space-y-1"><img src="${imageSource(ph.dataUrl)}" alt="" class="w-full h-24 object-cover rounded"><div class="flex gap-1"><input value="${escapeHtml(ph.caption || '')}" oninput="updateDailyLogPhotoCaption(${idx}, this.value)" placeholder="圖說（選填）" class="flex-1 min-w-0 h-7 px-2 text-[0.68rem] border border-slate-200 rounded"><button type="button" onclick="removeDailyLogPhoto(${idx})" class="px-2 h-7 text-[0.68rem] text-rose-600 bg-rose-50 rounded">刪</button></div></div>`).join('');
      const savedRows = (ent.dailyLogs || []).length
        ? ent.dailyLogs.map((dl) => `<div class="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2"><div class="min-w-0 record-card-copy"><div class="text-xs font-bold text-slate-900">${escapeHtml(dl.date)} ｜ ${escapeHtml(dl.workState || '狀態未記錄')} ｜ 天氣：${escapeHtml(dl.weather || '-')} ｜ 簽到 ${Number(dl.summary?.totalHeadcount) || 0} 人次 ｜ 實際出工 ${attendanceText(dl.summary)}</div><div class="text-[0.72rem] text-slate-500 record-card-title">${escapeHtml(dl.workItems || '（未填寫施工項目）')}</div></div><div class="flex gap-1"><button type="button" onclick="downloadDailyLogA4Pdf('${typeof eventArg === 'function' ? eventArg(dl.date) : escapeHtml(dl.date)}',true)" class="px-2.5 py-1.5 rounded-lg text-xs font-bold border border-slate-300">預覽 A4</button><button type="button" onclick="downloadDailyLogA4Pdf('${typeof eventArg === 'function' ? eventArg(dl.date) : escapeHtml(dl.date)}')" class="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-white hover:bg-slate-50 text-teal-800 border border-teal-300"><i class="fa-solid fa-file-pdf mr-1"></i>A4 PDF</button></div></div>`).join('')
        : '<div class="text-center py-5 text-xs text-slate-500 bg-white rounded-xl border border-dashed border-slate-300">尚無已歸檔施工日誌（上方仍可直接產生當日 A4 PDF）。</div>';
      body = `<div class="p-4 space-y-3 bg-slate-50/50">
        <div class="bg-white rounded-xl border border-teal-200 p-4 space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="text-xs font-extrabold text-teal-900 flex items-center gap-1.5"><i class="fa-solid fa-clipboard-list text-teal-600"></i><span>每日施工日誌（自動帶入簽到與稽查）</span></h3>
            <label class="text-[0.72rem] text-slate-600 flex items-center gap-1.5 enterprise-date-field">日期：<input id="entDailyDate" type="date" value="${escapeHtml(dateStr)}" onchange="setDailyLogDate(this.value)" class="h-8 px-2 text-xs border border-slate-300 rounded-lg"></label>
          </div>
          <div class="bg-slate-50 rounded-lg border border-slate-200 p-2.5 space-y-1.5">
            <div class="text-[0.7rem] font-bold text-slate-600">${summary.permitRefs.length ? '關聯許可：'+escapeHtml(summary.permitRefs.join('、'))+'<br>' : ''}自動彙整：當日簽到 ${summary.totalHeadcount} 人次 ｜ TBM ${summary.tbmCount} 場（已核備 ${summary.tbmApproved}）｜ 稽查缺失 ${summary.inspTotal} 件（待改 ${summary.inspOpen}）</div>
            <div class="flex flex-wrap gap-1.5">${attBadge}</div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label class="flex items-center gap-2 text-xs">施工狀態<select id="entWorkState" onchange="saveDailyLogDraftField('workState',this.value)" class="h-9 flex-1 bg-white rounded-lg border border-slate-300">${workStates.map(state => `<option ${state === draft.workState ? 'selected' : ''}>${state}</option>`).join('')}</select></label>
            <label class="flex items-center gap-2 text-xs">實際出工人數<input type="text" inputmode="numeric" maxlength="5" id="entActualWorkers" value="${escapeHtml(draft.actualWorkers ?? '')}" oninput="saveDailyLogDraftField('actualWorkers', this.value)" placeholder="未確認可留白" class="min-w-0 flex-1 h-9 px-3 border border-slate-300 rounded-lg"></label>
            <input id="entDailyWeather"  value="${escapeHtml(draft.weather ?? summary.weather ?? '')}" oninput="saveDailyLogDraftField('weather', this.value)" placeholder="天氣（例：晴、陰、陣雨）" class="h-9 px-3 text-xs border border-slate-300 rounded-lg">
            <input id="entDailyEquipment" value="${escapeHtml(draft.equipment || '')}" oninput="saveDailyLogDraftField('equipment', this.value)" placeholder="使用機具／主要材料（選填）" class="h-9 px-3 text-xs border border-slate-300 rounded-lg">
          </div>
          ${!ent.loadingDetails && !ent.detailErrors?.includes('dailyLogs') && !ent.partialDetails?.includes('dailyLogs') ? dayConflict(draft, dayRow(dateStr)) : ''}
          <textarea id="entDailyWorkItems"  rows="3" oninput="saveDailyLogDraftField('workItems', this.value)" placeholder="今日主要施工項目與進度說明..." class="w-full p-2.5 text-xs border border-slate-300 rounded-lg">${escapeHtml(draft.workItems || '')}</textarea>
          <textarea id="entDailyNotes" rows="2" oninput="saveDailyLogDraftField('notes', this.value)" placeholder="備註／停工、待料或部分施工原因" class="w-full p-2.5 text-xs border border-slate-300 rounded-lg">${escapeHtml(draft.notes || '')}</textarea>
          <div class="flex flex-wrap items-center gap-2">
            <label class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 cursor-pointer"><i class="fa-solid fa-camera"></i><span>拍照／加入施工照（${(ent.dailyLogPhotos || []).length}/4）</span><input type="file" accept="image/*" multiple class="hidden" onchange="onDailyLogPhotosSelected(this)"></label>
            <div class="ml-auto flex flex-wrap gap-1.5">
              <button type="button" onclick="downloadDailyLogA4Pdf(undefined,true)" class="px-3 py-2 rounded-lg text-xs font-bold border border-slate-300">預覽 A4 日誌</button><button type="button" onclick="downloadDailyLogA4Pdf()" class="px-3.5 py-2 rounded-lg text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white"><i class="fa-solid fa-file-pdf mr-1"></i>輸出 A4 日誌 PDF</button>
              <button type="button" onclick="saveDailyLogDraft()" ${arch?'disabled':''} class="px-3.5 py-2 rounded-lg text-xs font-bold border border-slate-300 disabled:opacity-60">儲存草稿</button><button type="button" onclick="saveDailyLogRecord()" ${ent.busy || arch ? 'disabled' : ''} class="px-3.5 py-2 rounded-lg text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white disabled:opacity-60">儲存歸檔</button>
            </div>
          </div>
          <p id="entDailyDraftStatus" role="status" class="text-xs text-slate-600">${fieldDraftStatus('daily',scope,draft)}</p>
          ${cloudDraftControls('daily',scope,draft,arch)}
          ${phHtml ? `<div class="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">${phHtml}</div>` : ''}
        </div>
        <div class="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
          <div class="flex flex-wrap gap-2 items-center text-xs font-bold">
            <label class="enterprise-date-field">施工與職安月報 <input type="month" id="entReportMonth" max="${getTodayLocalIso().slice(0,7)}" value="${escapeHtml(dateStr.slice(0,7))}" class="p-2 rounded-lg border border-slate-300"></label>
            <button type="button" class="border border-teal-700 text-teal-800 rounded-lg px-3 py-2" onclick="exportWorkMonth('preview')">預覽 A4 月報</button><button type="button" class="bg-teal-700 text-white rounded-lg px-3 py-2" onclick="exportWorkMonth('pdf')">A4 月報 PDF</button>
            <button type="button" class="border border-teal-700 text-teal-800 rounded-lg px-3 py-2" onclick="exportWorkMonth('csv')">明細 CSV</button>
          </div>
          <p class="text-xs text-slate-600">按月自動彙整雲端已送交會議、已歸檔日誌及巡檢，未儲存草稿不計入。</p>
        </div>
        <div class="space-y-2"><div class="text-xs font-bold text-slate-700">已歸檔日誌</div>${savedRows}</div>
      </div>`;
    } else if (ent.activeSubTab === 'team') {
      const mHtml = (p.members || []).map((m) => `<div class="bg-white rounded-xl border ${(m.email || '').toLowerCase() === (p.pmEmail || '').toLowerCase() ? 'border-teal-400' : 'border-slate-200'} px-3 py-2 flex items-center justify-between"><div><div class="text-xs font-bold">${escapeHtml(m.name)} ${(m.email || '').toLowerCase() === (p.pmEmail || '').toLowerCase() ? '<span class="ml-1 px-1.5 py-0.5 rounded bg-teal-600 text-white text-[0.65rem]">負責人</span>' : ''}</div><div class="text-[0.72rem] text-slate-500">${escapeHtml(m.title || '成員')} ・ ${escapeHtml(m.email)}</div></div></div>`).join('');
      body = `<div class="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50/50"><div class="space-y-2"><div class="text-xs font-extrabold">工程小組成員（${(p.members || []).length} 人）</div>${mHtml}</div><div class="space-y-3"><div class="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2"><div class="text-xs font-extrabold">邀請碼：${escapeHtml(p.inviteCode)}</div><button type="button" onclick="copyEnterpriseInviteLink()" class="w-full bg-slate-900 text-white font-bold py-2 rounded-lg text-xs">複製邀請連結（貼到 LINE）</button></div><div class="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2"><div class="flex gap-2"><input id="entJoinCodeInput" placeholder="邀請碼" class="flex-1 h-9 px-2.5 text-xs font-mono uppercase border border-slate-300 rounded-lg"><button type="button" onclick="joinEnterpriseProjectByCode()" class="px-3 bg-teal-600 text-white font-bold rounded-lg text-xs">加入</button></div><input id="entNewProjName" placeholder="或輸入新專案名稱" class="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg"><button type="button" id="entCreateProject" onclick="createEnterpriseProjectPrompt()" ${ent.busy || ent.creatingProject ? 'disabled' : ''} class="w-full bg-slate-100 font-bold py-2 rounded-lg text-xs disabled:opacity-60">＋ 建立新專案</button></div></div></div>`;
    } else if (ent.activeSubTab === 'handover') {
      const pmAdmin = normalizedEmails(p.adminEmails).includes(roleEmail(p.pmEmail));
      const choices = pmAdmin
        ? '<option value="retain">原負責人保留管理權，僅移交負責人</option><option value="keep">移交管理權，原負責人改為一般成員</option><option value="remove">移交管理權，原負責人退出專案</option>'
        : '<option value="keep">原負責人保留為一般成員</option><option value="remove">原負責人移除本專案權限</option>';
      const release = isAdm && roleEmail(p.pmEmail)!==ent.user.email
        ? '<button type="button" onclick="executeEnterpriseHandover(true)" class="w-full py-2 border rounded-lg text-xs text-rose-800">將我的管理權交給現任負責人並退出專案</button>' : '';
      const lHtml = ent.handoverLogs.map((l) => `<div class="text-xs bg-white rounded-lg border border-slate-200 p-2.5"><div class="font-mono text-[0.7rem] text-slate-400">${escapeHtml(l.at)} ・ ${escapeHtml(l.operator)}</div><div class="font-bold">${escapeHtml(l.fromName)} → ${escapeHtml(l.toName)}</div><div class="text-slate-600">${escapeHtml(l.note)}</div></div>`).join('') || '<div class="text-xs text-slate-400">尚無移交紀錄</div>';
      body = `<div class="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50/50"><div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2"><div class="text-xs font-extrabold">專案負責人與管理權移交</div><div class="text-[0.75rem] text-slate-500">現任：<strong>${escapeHtml(p.pmName)}</strong>（${escapeHtml(p.pmEmail)}）</div><p class="text-xs text-slate-600">管理員：${escapeHtml(normalizedEmails(p.adminEmails).join('、') || '未設定')}。移交管理權前，請先邀請接任者加入。</p>${release}${isPm ? '<input id="entHandoverNewEmail"  type="email" placeholder="新任負責人 Google 信箱" class="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"><input id="entHandoverNewName" placeholder="新任負責人姓名（選填）" class="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"><select id="entHandoverOldAction" class="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white">' + choices + '</select><input id="entHandoverNote" placeholder="交接備註" class="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"><button type="button" onclick="executeEnterpriseHandover()" class="w-full bg-slate-900 text-white font-bold py-2.5 rounded-lg text-xs">確認移交專案負責人</button>' : '<div class="text-xs text-slate-500 bg-slate-50 p-3 rounded-lg">僅現任專案負責人或管理員可移交。</div>'}</div><div class="space-y-2"><div class="text-xs font-extrabold">移交稽核軌跡</div>${lHtml}</div></div>`;
    } else {
      const contractorsStr = (p.contractors || []).join('、');
      const editCard = isPm
        ? `<div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5"><div class="text-xs font-extrabold flex items-center gap-1.5"><i class="fa-solid fa-pen-to-square text-teal-600"></i><span>編輯專案基本資料</span></div><div class="space-y-2"><div><label class="block text-[0.7rem] font-bold text-slate-500 mb-0.5">工程專案名稱</label><input id="entEditProjName" value="${escapeHtml(p.name || '')}" class="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"></div><div class="grid grid-cols-1 sm:grid-cols-2 gap-2"><div><label class="block text-[0.7rem] font-bold text-slate-500 mb-0.5">專案代碼</label><input id="entEditProjCode" value="${escapeHtml(p.code || '')}" class="w-full h-9 px-3 text-xs font-mono border border-slate-300 rounded-lg"></div><div><label class="block text-[0.7rem] font-bold text-slate-500 mb-0.5">業主單位</label><input id="entEditProjClient" value="${escapeHtml(p.client || '')}" class="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"></div></div><div><label class="block text-[0.7rem] font-bold text-slate-500 mb-0.5">主要承攬商（多筆請以頓號或逗號分隔）</label><input id="entEditProjContractors" value="${escapeHtml(contractorsStr)}" class="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"></div><div><label for="entEditArticle213NoticeNo" class="block text-[0.7rem] font-bold text-slate-500 mb-0.5">第 21-3 條通報編號（選填）</label><input id="entEditArticle213NoticeNo" maxlength="100" value="${escapeHtml(normalizeArticle213NoticeNo(p.article213NoticeNo))}" class="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"><p class="mt-1 text-xs text-slate-600">僅供專案參考，不直接沿用至新單。開工前請核對本次作業之實際通報紀錄。</p></div><button type="button" onclick="saveEnterpriseProjectSettings()" class="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-2.5 rounded-lg text-xs">儲存專案資料</button></div></div>`
        : `<div class="bg-white rounded-xl border border-slate-200 p-4 space-y-1.5 text-xs text-slate-600"><div class="font-extrabold text-slate-900">專案基本資料（唯讀）</div><div>名稱：${escapeHtml(p.name || '-')}</div><div>代碼：${escapeHtml(p.code || '-')}</div><div>業主：${escapeHtml(p.client || '-')}</div><div>承攬商：${escapeHtml(contractorsStr || '-')}</div><div class="text-[0.72rem] text-slate-400 pt-1">僅現任專案負責人或管理員可修改專案設定。</div></div>`;
      const archiveCard = `<div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5"><div class="flex items-center justify-between gap-2"><div class="text-xs font-extrabold flex items-center gap-1.5"><i class="fa-solid fa-box-archive text-amber-600"></i><span>專案狀態與結案封存</span></div>${arch ? '<span class="px-2 py-0.5 rounded-full text-[0.7rem] font-bold bg-amber-100 text-amber-800">已結案封存</span>' : '<span class="px-2 py-0.5 rounded-full text-[0.7rem] font-bold bg-emerald-100 text-emerald-800">進行中</span>'}</div><p class="text-[0.74rem] text-slate-500 leading-relaxed">完工結案建議使用「結案封存」，系統會鎖定不再收件，但完整保留所有 A4 紀錄、稽核軌跡與交接清冊供日後查核。</p><div class="flex flex-wrap gap-2">${isPm ? `<button type="button" onclick="toggleEnterpriseProjectArchive()" class="flex-1 ${arch ? 'bg-emerald-600 hover:bg-emerald-500 text-white' : 'bg-amber-600 hover:bg-amber-500 text-white'} font-bold py-2 px-3 rounded-lg text-xs">${arch ? '重新啟用專案' : '設為結案封存'}</button>` : ''}<button type="button" onclick="exportEnterpriseHandoverPack()" class="px-3 py-2 rounded-lg text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800">匯出完整備份</button> ${isPmOrAdmin(p) ? '<button type="button" onclick="exportEnterpriseHandoverPack(true)" class="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-teal-700 text-white">本機＋Drive 備份</button>' : ''}</div></div>`;
      const backupCard = `<div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5"><h3 class="text-sm font-extrabold">資料保全與備份檢查</h3><button type="button" onclick="manageOwnCloudFieldDrafts()" class="px-3 py-2 rounded-lg text-xs font-bold border border-slate-300">我的雲端草稿清理</button><p class="text-xs text-slate-600">建議定期另存完整 JSON，並抽查可還原性。法定保存年限須依文件種類及適用規定確認；封存不等於另有備份，永久刪除前請核對期限。</p><p id="entBackupReceipt" class="text-xs text-slate-600" role="status">${escapeHtml(backupReceiptText(ent.user.uid,p.id))}</p><p class="text-xs text-slate-500">紀錄僅本機；產檔不保證已下載，Drive 紀錄為當次上傳確認。</p>${isPmOrAdmin(p)?'<label class="block text-xs font-bold">開啟專案時自動備份<select id="entAutoBackupInterval" onchange="setEnterpriseAutoBackup(this)" class="block w-full mt-2 border rounded-lg p-2">'+[[0,'關閉（預設）'],[1,'每 1 天'],[7,'每 7 天']].map(([value,label])=>'<option value="'+value+'" '+((readBackupReceipt(ent.user.uid,p.id).intervalDays||0)===value?'selected':'')+'>'+label+'</option>').join('')+'</select></label><p id="entAutoBackupStatus" role="status" class="text-xs text-slate-600">'+escapeHtml(autoBackupStatus(ent.user.uid,p.id))+'</p><p class="text-xs text-slate-500">僅此瀏覽器開啟專案且同帳號 Drive 連線時執行，非伺服器排程。關閉瀏覽器不備份，不自動刪除舊檔。</p>':''}<label class="block text-xs font-bold">選擇 JSON 檔檢查（不執行還原）<input id="entBackupCheckFile" type="file" accept=".json,application/json" class="block w-full mt-2" onchange="checkEnterpriseBackupFile(this)"></label><p id="entBackupCheckResult" role="status" class="text-xs text-slate-600">檢查格式、檢查碼、紀錄筆數與 PDF 附件；不會寫入雲端或變更專案。</p></div>`;
      const deleteCard = isAdm && !arch ? `<p class="text-xs text-slate-600">永久刪除前請先結案封存，並另存所需文件。</p>` : isAdm
        ? `<div class="bg-rose-50/70 rounded-xl border border-rose-200 p-4 space-y-2.5"><div class="text-xs font-extrabold text-rose-800 flex items-center gap-1.5"><i class="fa-solid fa-triangle-exclamation"></i><span>危險區域：永久刪除專案</span></div><p class="text-[0.74rem] text-rose-700 leading-relaxed">將一併清除此專案的會議、移交、稽查、日誌、作業計畫、行前危害告知、資格台帳、送審追蹤歷程、佐證附件、作業許可、照片與邀請碼，刪除後無法復原。個人私有雲端草稿不含於專案備份；專案刪除後不可讀取，僅原建立者可清理。請先選取封存後的完整備份，並輸入完整專案名稱「<strong>${escapeHtml(p.name)}</strong>」確認：</p><input type="file" aria-label="核對完整備份" accept=".json,application/json" class="w-full text-xs" id="entDeleteBackup"><label class="permit-check text-xs"><input type="checkbox" id="entRetentionConfirmed">我已確認適用保存義務，並將可驗證完整備份及其他必要原始佐證另行安全保存至應留存的期限；若不能確認，保留封存。</label><div class="flex flex-col sm:flex-row gap-2"><input id="entDeleteConfirmName" placeholder="輸入專案名稱以確認刪除" class="flex-1 h-9 px-3 text-xs border border-rose-300 bg-white rounded-lg"><button type="button" onclick="deleteEnterpriseProject()" class="px-4 py-2 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shrink-0">永久刪除專案</button></div></div>`
        : `<div class="bg-slate-100/80 rounded-xl border border-slate-200 p-3.5 text-[0.74rem] text-slate-500"><i class="fa-solid fa-lock mr-1.5"></i>永久刪除權限僅限專案管理員；如需結束本案，請使用上方「結案封存」功能保留歷史紀錄。</div>`;
      body = `<div class="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50/50"><div>${editCard}</div><div class="space-y-3">${archiveCard}${backupCard}${deleteCard}</div></div>`;
    }
    const info = p?.deleting ? '專案清除尚未完成。請由管理員至專案設定，使用原備份繼續清除。' : ent.loadingDetails ? '正在載入專案紀錄…' :
      ent.detailErrors?.length ? '部分紀錄讀取失敗，統計可能不完整。' :
      ent.partialDetails?.length ? '目前只顯示近期紀錄，統計未涵蓋全期。' : '';
    if (!p || ent.activeSubTab === 'settings') body += `<div class="p-4 text-xs space-y-2"><label class="font-bold">從 v2 / v3 / v4 / v5 備份還原為獨立副本<input type="file" accept=".json,application/json" class="block w-full mt-2" onchange="restoreEnterpriseCopy(this)"></label><p>僅限原管理員。備份含個資與已上傳照片，請妥善保存。還原時不沿用舊權限。</p></div>`;
    if (p && info) body = `<div class="p-3 text-xs bg-amber-50" role="status">${info}
      ${ent.loadingDetails ? '' : '<button type="button" class="font-bold underline" onclick="loadAllProjectDetails()">載入完整紀錄</button>'}</div>` + body;
    mount.innerHTML = '<section class="saas-card workbench-module-body" data-workbench-module="'+escapeHtml(ent.activeSubTab)+'">'+body+'</section>';
    if(ent.activeSubTab==='qualifications')window.workQualification?.bindPanel();
    window.renderAccountPlanBadges();
    window.refreshAllLiveWorkPreviews?.();
  }
  const INSPECTION_PRESETS = [
    { top: true, label: '未繫安全帶', desc: '高處作業人員未確實佩帶安全帶或未確實掛鉤於安全母索。', reg: '營造安全衛生設施標準 §19', kw: '高處 安全帶 母索 墜落 屋頂 鋼梁 掛鉤' },
    { top: true, label: '開口無護欄', desc: '高度二公尺以上開口部分、邊緣未設置護欄、護蓋或安全網。', reg: '營造安全衛生設施標準 §19、§20', kw: '開口 護欄 護蓋 安全網 邊緣 樓板 腳趾板 墜落' },
    { top: true, label: '施工架缺失', desc: '高度二公尺以上施工架工作臺寬度不足、踏板未舖滿或未綁結固定。', reg: '營造安全衛生設施標準 §48', kw: '施工架 鷹架 踏板 工作台 護欄 固定 縫隙' },
    { top: true, label: '未戴防護具', desc: '進入作業區人員未依規定佩戴安全帽或必要個人防護具。', reg: '營造安全衛生設施標準 §11-1（進場安全帽）／職業安全衛生設施規則 §281（高處作業）', kw: '安全帽 防護具 護目鏡 耳塞 手套 防塵口罩' },
    { top: true, label: '臨時用電風險', desc: '臨時用電設備未設置高敏感度高速型漏電斷路器或電線破損。', reg: '職業安全衛生設施規則 §243', kw: '用電 漏電 斷路器 感電 電線 配電盤 臨時' },
    { top: true, label: '動火無滅火器', desc: '動火／焊接作業周邊未配置滅火器或未隔離易燃物。', reg: '職業安全衛生設施規則 §171（火災爆炸危險場所適用）／營造安全衛生設施標準 §8（防火管理）', kw: '動火 焊接 電焊 切割 滅火器 防火 易燃' },
    { label: '施工架用合梯', desc: '於施工架上使用梯子、合梯或踏凳從事作業。', reg: '營造安全衛生設施標準 §47', kw: '施工架 鷹架 合梯 梯子 踏凳' },
    { label: '合梯規定不符', desc: '合梯角度超過75度、未以金屬硬質繫材扣牢或站立於頂板作業。', reg: '職業安全衛生設施規則 §230', kw: '合梯 A字梯 頂板 繫材 梯腳 防滑 75度' },
    { label: '移動梯規定不符', desc: '移動梯構造損傷、寬度未達30公分或無防止滑溜／轉動措施。', reg: '職業安全衛生設施規則 §229', kw: '移動梯 單梯 伸縮梯 滑溜 梯子 30公分 沒人扶' },
    { label: '未設工作臺', desc: '高度二公尺以上作業勞工有墜落之虞，未架設施工架或設置工作臺。', reg: '職業安全衛生設施規則 §225', kw: '2公尺 二公尺 高處 工作台 高空車 墜落' },
    { label: '缺圍籬警示', desc: '工作場所周圍未設置適當圍籬、警示帶或警告標示。', reg: '營造安全衛生設施標準 §8', kw: '圍籬 警示 警告 標示 警示帶 非工作人員' },
    { label: '物料堆放過高', desc: '磚瓦鋼筋管料堆放超過1.8公尺，或距離開口不足2公尺。', reg: '營造安全衛生設施標準 §35', kw: '物料 堆放 鋼筋 管料 1.8 開口 倒塌' },
    { label: '移動電線壓損', desc: '移動電線未架高或絕緣被破壞、遭梯腳／機具壓踩有感電之虞。', reg: '職業安全衛生設施規則 §246', kw: '電線 延長線 壓線 絕緣 破損 拖地 感電' },
    { label: '設備未接地', desc: '電氣設備非帶電金屬部分未施行接地。', reg: '職業安全衛生設施規則 §239-1', kw: '接地 電氣 金屬 漏電 感電' },
    { label: '未斷電檢修', desc: '電氣設備或線路修繕調整有感電之虞，未先停止送電。', reg: '職業安全衛生設施規則 §276', kw: '活線 斷電 送電 停電 檢修 上鎖 感電' },
    { label: '高壓鋼瓶未固定', desc: '氧氣／乙炔等高壓氣體容器使用時未加固定或標示不明。', reg: '職業安全衛生設施規則 §106', kw: '氧氣 乙炔 鋼瓶 高壓氣體 固定 倒塌 氣瓶' },
    { label: '氧乙炔導管缺失', desc: '氧乙炔熔接裝置導管破損、未設防回火／背壓防護設施。', reg: '職業安全衛生設施規則 §203', kw: '氧乙炔 導管 回火 熔接 壓力表 管線' },
    { label: '吊掛物下方進入', desc: '起重機具運轉時吊掛物通過人員上方或人員進入吊掛物下方。', reg: '職業安全衛生設施規則 §92', kw: '吊掛 吊車 起重 下方 禁止進入 飛落' },
    { label: '吊掛缺指揮人員', desc: '吊掛作業未設置指揮人員或未依荷重形狀選用適當吊具。', reg: '起重升降機具安全規則 §63', kw: '吊掛 指揮 手勢 吊具 起重機 吊帶' },
    { label: '鋼索損傷變形', desc: '吊掛鋼索一撚間素線截斷逾10%、直徑減少逾7%、變形或扭結。', reg: '起重升降機具安全規則 §68', kw: '鋼索 斷絲 扭結 變形 腐蝕 吊索' },
    { label: '迴轉體缺護罩', desc: '砂輪機、圓鋸機等高速迴轉機械未裝設護罩或護蓋。', reg: '職業安全衛生設施規則 §63', kw: '砂輪機 圓鋸 切割 護罩 護蓋 迴轉 捲夾' },
    { label: '缺氧未測濃度', desc: '局限空間作業前未測定氧氣及危害物質濃度，或作業中未連續測定。', reg: '職業安全衛生設施規則 §29-4', kw: '局限空間 缺氧 氣體 濃度 測定 地下室 人孔' },
    { label: '局限未通風換氣', desc: '局限空間未設置適當通風換氣設備或未連續有效運轉。', reg: '職業安全衛生設施規則 §29-5', kw: '局限空間 通風 換氣 抽風 送風 缺氧 中毒' },
    { label: '鄰路缺交管設施', desc: '使用或鄰接道路作業未設置交通管制器具、警示標誌或交管人員。', reg: '職業安全衛生設施規則 §21-1', kw: '道路 交管 交通錐 連桿 義交 警示燈 路面' },
    { label: '危險機械無合格證', desc: '危險性機械或設備未經檢查合格即擅自使用。', reg: '職業安全衛生法 §16', kw: '合格證 起重機 吊車 檢查 危險機械' },
    { label: '操作員無資格證', desc: '危險性機械／設備未僱用合格訓練或技能檢定人員操作。', reg: '職業安全衛生法 §24', kw: '證照 執照 操作員 資格 吊車 堆高機' },
  ];

  function compressInspectionPhoto(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('無法讀取照片'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('無法解析圖片'));
        img.onload = () => {
          try {
            const c = document.createElement('canvas');
            for (const [edge, quality] of [[900, .68], [800, .6], [700, .55], [600, .5]]) {
              const scale = Math.min(1, edge / Math.max(img.width, img.height));
              c.width = Math.max(1, Math.round(img.width * scale));
              c.height = Math.max(1, Math.round(img.height * scale));
              c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
              const url = c.toDataURL('image/jpeg', quality);
              if (url.startsWith('data:image/jpeg;base64,') && url.length <= 210 * 1024) return resolve(url);
            }
            reject(new Error('照片過大，請裁切後重試'));
          } catch (e) { reject(e); }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  window.setInspectionFilter = function (f) {
    ent.inspectionFilter = f || 'all';
    renderEnterpriseWorkspace();
  };

  function loadInspectionDraft(p,defDue=getTodayLocalIso()) {
    const scope=draftKey(p.id,'inspection');
    ent.inspectionDrafts ||= {};
    let d=ent.inspectionDrafts[scope];
    if(!d){d=readFieldDraft('inspection',scope);if(d)ent.inspectionDrafts[scope]=d;}
    const value=d||{projectId:p.id,desc:'',reg:'',contractor:p.contractors?.[0]||p.contractor||'',location:'',severity:'normal',dueDate:defDue,photo:''};
    if(ent.inspectionDraftScope!==scope){ent.inspectionDraftScope=scope;ent.inspDraftPhoto=value.photo||'';}
    ent.inspDraft=value;return value;
  }
  function captureInspectionDraft(p){
    const d=loadInspectionDraft(p);
    for(const [field,id] of Object.entries({desc:'entInspDesc',reg:'entInspReg',contractor:'entInspContractor',location:'entInspLocation',severity:'entInspSeverity',dueDate:'entInspDueDate'})){
      const node=byId(id);if(node)d[field]=String(node.value??'');
    }
    d.photo=ent.inspDraftPhoto||'';
    ent.inspectionDrafts[ent.inspectionDraftScope]=d;
    return d;
  }
  function persistInspectionDraft(p,explicit=false){
    if(!p||!ent.user||isArchived(p))return false;
    const d=captureInspectionDraft(p);
    return writeFieldDraft('inspection',ent.inspectionDraftScope,d,explicit);
  }
  window.saveInspectionDraftField = function(field,val){
    const p=getProj();if(!p||!ent.user||isArchived(p))return;
    const d=captureInspectionDraft(p);d[field]=String(val??'');
    writeFieldDraft('inspection',ent.inspectionDraftScope,d,false);
  };
  window.saveInspectionDraft=()=>persistInspectionDraft(getProj(),true);

  window.applyInspectionPreset = function (idx, keepDesc = false) {
    const item = INSPECTION_PRESETS[idx];
    if (!item) return;
    const dEl = byId('entInspDesc'), rEl = byId('entInspReg');
    if (dEl && (!keepDesc || !dEl.value.trim())) {
      dEl.value = item.desc;
      window.saveInspectionDraftField('desc', item.desc);
    }
    if (rEl) {
      rEl.value = item.reg;
      window.saveInspectionDraftField('reg', item.reg);
    }
    showToast(`已帶入法規：${item.reg}`, 'info');
    window.refreshWorkbenchDocumentPreview?.();
  };

  window.updateInspectionRegSuggestions = function () {
    const box = byId('entInspRegSuggest');
    if (!box) return;
    const raw = `${byId('entInspDesc')?.value || ''} ${byId('entInspReg')?.value || ''}`.trim().toLowerCase();
    if (!raw) { box.innerHTML = ''; return; }
    const tokens = raw.split(/[\s、，。；,./]+/).filter((t) => t.length >= 1);
    const scored = INSPECTION_PRESETS.map((it, idx) => {
      const hay = `${it.label} ${it.desc} ${it.reg} ${it.kw || ''}`.toLowerCase();
      let score = 0;
      if (hay.includes(raw)) score += 6;
      tokens.forEach((tk) => { if (hay.includes(tk)) score += tk.length >= 2 ? 3 : 1; });
      return { it, idx, score };
    }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 4);
    if (!scored.length) {
      box.innerHTML = '<span class="text-[0.68rem] text-slate-400">未找到完全符合的內建法規，可直接手動輸入條號。</span>';
      return;
    }
    box.innerHTML = `<span class="text-[0.68rem] text-slate-500 mr-1">建議法規：</span>` + scored.map(({ it, idx }) =>
      `<button type="button" onclick="applyInspectionPreset(${idx}, true)" class="px-2 py-0.5 rounded-full text-[0.68rem] font-bold bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200">${escapeHtml(it.label)}・${escapeHtml(it.reg)}</button>`
    ).join('');
  };

  window.onInspectionPhotoSelected = async function (input) {
    const file = input?.files?.[0];
    if (!file) return;
    try {
      const epoch = photoEpoch;
      const project = ent.selectedProjectId,uid=ent.user?.uid;
      const photo = await compressInspectionPhoto(file);
      if (epoch !== photoEpoch || project !== ent.selectedProjectId || uid!==ent.user?.uid) return;
      ent.inspDraftPhoto = photo;
      const saved=persistInspectionDraft(getProj());
      const pv = byId('entInspPhotoPreview');
      if (pv) {
        pv.innerHTML = `<img src="${ent.inspDraftPhoto}" alt="缺失照片" class="max-h-40 rounded-lg border border-slate-200 object-contain"><button type="button" onclick="clearInspectionDraftPhoto()" class="mt-1 text-[0.7rem] text-rose-600 underline block">移除照片</button>`;
      }
      window.refreshWorkbenchDocumentPreview?.();
      showToast(saved?'照片已壓縮並儲存本機草稿':'照片已壓縮，但本機草稿未保存，請勿關閉網頁。', saved?'success':'warning');
    } catch (e) {
      input.value = '';
      showToast('照片處理失敗：' + (e.message || e), 'error');
    }
  };

  window.clearInspectionDraftPhoto = function () {
    ent.inspDraftPhoto = '';
    const pv = byId('entInspPhotoPreview');
    if (pv) pv.innerHTML = '';
    const inp = byId('entInspPhotoInput');
    if (inp) inp.value = '';
    persistInspectionDraft(getProj());
    window.refreshWorkbenchDocumentPreview?.();
  };

  window.createInspectionRecord = async function () {
    if (!window.isEnterprisePlanActive()) { showToast('此功能為企業版專屬。', 'warning'); return; }
    if (ent.busy) return;
    const db = getDb(), p = getProj();
    if (!db || !p || !ent.user) return;
    if (isArchived(p)) { showToast('此專案已封存，無法新增稽查缺失。', 'warning'); return; }
    const desc = (byId('entInspDesc')?.value || '').trim();
    const reg = (byId('entInspReg')?.value || '').trim();
    const contractor = (byId('entInspContractor')?.value || '').trim() || p.contractors?.[0] || p.contractor || '';
    const location = (byId('entInspLocation')?.value || '').trim();
    const severity = byId('entInspSeverity')?.value || 'normal';
    const dueDate = byId('entInspDueDate')?.value || '';
    persistInspectionDraft(p);
    const scope=ent.inspectionDraftScope,uid=ent.user.uid,submitted=JSON.stringify(ent.inspectionDrafts[scope]),stored=readFieldDraftRaw('inspection',scope),photo=ent.inspDraftPhoto||'';
    if (!desc) { showToast('請填寫缺失內容或點選上方常見法條。', 'warning'); return; }
    beginEntBusy();
    renderEnterpriseWorkspace();
    try {
      const data = {
        status: 'open',
        severity,
        contractor,
        location,
        description: desc,
        regulation: reg,
        dueDate,
        beforePhoto: photo,
        afterPhoto: '',
        createdBy: ent.user.name,
        createdByEmail: ent.user.email,
        createdAt: nowStr(),
        createdAtMs: Date.now(),
        closedBy: '',
        closedAt: '',
      };
      await withProject(db, p, (tx, ref) => tx.set(ref.collection('inspections').doc(), data));
      const cloudCleanup=await finishCloudFieldDraft('inspection',scope,uid,p.id,JSON.parse(submitted));
      if(JSON.stringify(ent.inspectionDrafts?.[scope])===submitted){delete ent.inspectionDrafts[scope];removeFieldDraft('inspection',scope,stored);if(ent.inspectionDraftScope===scope){ent.inspDraftPhoto='';ent.inspDraft=null;ent.inspectionDraftScope='';}}
      if (uid!==ent.user?.uid || p.id !== ent.selectedProjectId) return;
      await loadDetails(loadedAllDetails);
      showToast('已建立工安稽查缺失單並歸檔！'+cloudCleanup, cloudCleanup?'warning':'success');
    } catch (e) {
      showToast('建立失敗（請確認 Firestore 已發布 inspections 規則）：' + (e.message || e), 'error');
    } finally {
      endEntBusy();
      renderEnterpriseWorkspace();
    }
  };

  const closingInspections = new Set();
  window.closeInspectionRecord = async function (inspId, fileInput) {
    if (!window.isEnterprisePlanActive()) return;
    const db = getDb(), p = getProj(), uid = ent.user?.uid;
    if (!db || !p || !uid || isArchived(p)) return;
    const lockKey = `${p.id}::${inspId}`;
    if (closingInspections.has(lockKey)) return;
    closingInspections.add(lockKey);
    try {
      let afterPhoto = '';
      const file = fileInput?.files?.[0];
      if (file) {
        afterPhoto = await compressInspectionPhoto(file);
      }
      if (fileInput) fileInput.value = '';
      if (ent.user?.uid !== uid || ent.selectedProjectId !== p.id) return;
      const patch = {
        status: 'closed',
        closedBy: ent.user.name,
        closedByEmail: ent.user.email,
        closedAt: nowStr(),
      };
      if (afterPhoto) patch.afterPhoto = afterPhoto;
      await withProject(db, p, async (tx, ref) => {
        const docRef = ref.collection('inspections').doc(inspId);
        const snap = await tx.get(docRef);
        if (!snap.exists) throw Error('找不到此筆稽查紀錄');
        if (snap.data()?.status === 'closed') throw Error('ALREADY_CLOSED');
        tx.update(docRef, patch);
      });
      if (ent.user?.uid !== uid || ent.selectedProjectId !== p.id) return;
      await loadDetails(loadedAllDetails);
      showToast(afterPhoto ? '已上傳改善後照片並複查結案！' : '已標記複查結案！', 'success');
      renderEnterpriseWorkspace();
    } catch (e) {
      if (fileInput) fileInput.value = '';
      if (e?.message === 'ALREADY_CLOSED') showToast('此筆缺失已完成複查結案。', 'info');
      else showToast('結案失敗：' + (e.message || e), 'error');
    } finally {
      closingInspections.delete(lockKey);
    }
  };

  window.exportEnterpriseInspectionsCsv = function () {
    if (!requireDetails('inspections')) return;
    if (!window.isEnterprisePlanActive()) { showToast('此功能為企業版專屬。', 'warning'); return; }
    const p = getProj();
    if (!p || !ent.inspections.length) { showToast('目前尚無稽查缺失可匯出。', 'info'); return; }
    const esc = (v) => {
      let s = String(v ?? '');
      if (/^[\t\r ]*[=+\-@]/.test(s) || /^[\t\r]/.test(s)) s = "'" + s;
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const sevMap = { critical: '重大（立即停工）', normal: '一般（限期改善）', minor: '輕微（勸導）' };
    const header = ['建立時間', '嚴重度', '狀態', '責任承攬商', '位置', '缺失內容', '違反法規條文', '限期改善日', '稽查人員', '結案人員', '結案時間'];
    const lines = [header.map(esc).join(',')];
    ent.inspections.forEach((it) => {
      lines.push([
        it.createdAt || '',
        sevMap[it.severity] || '一般',
        it.status === 'closed' ? '已複查結案' : '待改善',
        it.contractor || '',
        it.location || '',
        it.description || '',
        it.regulation || '',
        it.dueDate || '',
        it.createdBy || '',
        it.closedBy || '',
        it.closedAt || '',
      ].map(esc).join(','));
    });
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const d = new Date(), z = (n) => String(n).padStart(2, '0');
    const today = `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
    const safeName = String(p.name || '專案').replace(/[\/:*?"<>|]/g, '').slice(0, 24);
    const filename = `${safeName}_工安稽查缺失清單_${today}.csv`;
    if (typeof triggerBlobDownload === 'function') triggerBlobDownload(blob, filename);
    else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    }
    showToast(`已匯出 ${ent.inspections.length} 筆稽查缺失 CSV`, 'success');
  };
  const workStates = ['正常施工', '部分施工', '業主停工', '天候停工', '待料', '未排工'];
  const dayVersion = row => row ? JSON.stringify([row.revision || 0, row.updatedAtMs || row.updatedAt || '']) : 'new';
  const dayRow = date => ent.dailyLogs?.find(row => (row.id || row.date) === date);
  function dayConflict(draft, row) {
    if ((draft.baseVersion ?? 'new') === dayVersion(row)) {
      return row ? '<button type="button" class="text-xs underline font-bold text-teal-700" onclick="resolveDayVersion(true)">載入當日已存內容與照片</button>' : '';
    }
    const fields = row ? [
      ['施工狀態', row.workState || '未記錄'], ['實際出工', attendanceText(row.summary)], ['天氣', row.weather],
      ['機具', row.equipment], ['施工項目', row.workItems], ['備註', row.notes], ['照片', (row.photos || []).length + ' 張']
    ] : [];
    return `<div role="alert" class="rounded-lg bg-amber-50 p-3 text-xs space-y-2">
      <strong>雲端版本已變更，草稿已保留。請先比對下方表單。</strong>
      ${fields.map(([k,v]) => `<p class="break-words">${k} · ${escapeHtml(String(v || '—'))}</p>`).join('')}
      <button type="button" class="underline" onclick="resolveDayVersion(false)">保留草稿，確認以新版為基準</button>
      ${row ? '<button type="button" class="underline ml-2" onclick="resolveDayVersion(true)">捨棄草稿，載入雲端版</button>' : ''}
    </div>`;
  }
  window.resolveDayVersion = function (replace) {
    const p = getProj(), date = byId('entDailyDate')?.value || ent.dailyLogDate || getTodayLocalIso(), row = dayRow(date);
    if (!p || !requireDetails('dailyLogs') || (replace && !row)) return;
    if (!confirm(replace ? '捨棄目前表單及未存照片，載入雲端版本？' : '已比對內容？保留現有草稿，稍後儲存將取代雲端內容與照片。')) return;
    const k = draftKey(p.id, date);
    if (replace) {
      ent.dailyLogDrafts[k] = { weather: row.weather, workItems: row.workItems, equipment: row.equipment,
        notes: row.notes, workState: row.workState, actualWorkers: String(row.summary?.actualWorkers ?? '') };
      ent.dailyLogPhotos = (row.photos || []).map(ph => ({...ph}));ent.dailyDraftScope=k;
    }
    window.saveDailyLogDraftField('baseVersion', dayVersion(row));
    renderEnterpriseWorkspace();
  };
  function getTodayLocalIso() {
    const d = new Date(), z = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  }

  function buildDailyLogSummary(dateStr) {
    const recs = (ent.records || []).filter((r) => String(r.date || '') === dateStr);
    const insps = (ent.inspections || []).filter((it) => String(it.createdAt || '').startsWith(dateStr));
    const byContractor = new Map(), visits = new Map();
    let totalHeadcount = 0;
    let weather = '';
    recs.forEach((r) => {
      const md = getEnterpriseMeetingData(r);
      if (!weather && md.weather) weather = md.weather;
      const sigs = Array.isArray(md.signatures) ? md.signatures.filter(Boolean) : [];
      if (sigs.length) {
        sigs.forEach((s) => {
          const c = String(s.contractor || r.contractor || '未分類廠商').trim();
          const n = String(s.name || '').trim();
          if (!byContractor.has(c)) byContractor.set(c, new Set());
          if (n) byContractor.get(c).add(n);
          visits.set(c, (visits.get(c) || 0) + 1);
          totalHeadcount += 1;
        });
      } else {
        const c = String(r.contractor || '未分類廠商').trim();
        const cnt = Number.isSafeInteger(Number(r.signersCount)) && r.signersCount > 0 ? Number(r.signersCount) : 0;
        visits.set(c, (visits.get(c) || 0) + cnt);
        if (!byContractor.has(c)) byContractor.set(c, new Set());
        totalHeadcount += cnt;
      }
    });
    const contractors = Array.from(byContractor.entries()).map(([name, set]) => ({
      name,
      visits: visits.get(name) || 0,
      uniqueCount: set.size,
      names: Array.from(set),
    }));
    const uniqueTotal = contractors.reduce((acc, x) => acc + x.uniqueCount, 0);
    return {
      date: dateStr,
      weather,
      permitRefs: [...new Set(recs.flatMap(r => getEnterpriseMeetingData(r).permitRefs || []))],
      tbmCount: recs.length,
      tbmApproved: recs.filter((r) => r.status === 'approved').length,
      inspTotal: insps.length,
      inspOpen: insps.filter((x) => x.status !== 'closed').length,
      inspClosed: insps.filter((x) => x.status === 'closed').length,
      totalHeadcount: Math.max(totalHeadcount, uniqueTotal),
      uniqueTotal,
      contractors,
    };
  }

  let fieldCloudEpoch=0;
  const draftKey = (project, date) => [ent.user?.uid, project, date].join('::');
  const fieldDraftKey=(kind,key)=>(kind==='daily'?'tbm_dl_draft_':'tbm_insp_draft_')+key;
  function readFieldDraftRaw(kind,key){try{return localStorage.getItem(fieldDraftKey(kind,key));}catch{return null;}}
  function readFieldDraft(kind,key){
    try{const raw=readFieldDraftRaw(kind,key);const d=raw&&JSON.parse(raw);return d&&typeof d==='object'&&!Array.isArray(d)?d:null;}catch{ return null; }
  }
  function fieldDraftStatus(kind,key,d){
    if(ent.fieldDraftErrors?.[key])return '本機草稿未能儲存，僅暫存本頁；勿關閉網頁，請清理空間後重試。';
    return d?.savedAt?'已載入／儲存本機草稿，可繼續編輯（未歸檔；未同步變更登出將清除）。':'本機草稿：輸入自動保存；可按儲存草稿確認。未歸檔；需要跨裝置請明確儲存雲端草稿。';
  }
  function writeFieldDraft(kind,key,d,explicit=false){
    ent.fieldDraftErrors ||= {};d.savedAt=Date.now();
    let ok=false;
    try{localStorage.setItem(fieldDraftKey(kind,key),JSON.stringify(d));delete ent.fieldDraftErrors[key];ok=true;}
    catch{ent.fieldDraftErrors[key]=true;}
    const node=byId(kind==='daily'?'entDailyDraftStatus':'entInspectionDraftStatus');
    if(node)node.textContent=fieldDraftStatus(kind,key,d);
    updateCloudDraftStatus(kind,key,d);
    if(explicit)showToast(ok?'已儲存本機草稿（未歸檔；未同步變更登出將清除）。':'本機容量不足或儲存受限，草稿尚未保存，請勿關閉網頁。',ok?'success':'warning');
    return ok;
  }
  function removeFieldDraft(kind,key,submitted){
    try{const k=fieldDraftKey(kind,key),raw=localStorage.getItem(k);if(raw===submitted)localStorage.removeItem(k);}
    catch{showToast('正式紀錄已歸檔，但本機草稿清除失敗，請手動清理。','warning');}
    if(ent.fieldDraftErrors)delete ent.fieldDraftErrors[key];
  }
  function ownLocalPlanKey(key,uid,project=''){
    if(!key||!uid)return false;
    const prefix=['safesite_plan_autosave_v1:','safesite_plan_emergency_preset_v1:'].find(p=>key.startsWith(p));
    if(!prefix)return false;
    const [pid,owner]=key.slice(prefix.length).split('|');
    return owner===uid&&(!project||pid===project);
  }
  window.hasFieldDrafts=()=>{
    const uid=ent.user?.uid;if(!uid)return false;const prefix=uid+'::';
    if([ent.dailyLogDrafts,ent.inspectionDrafts].some(map=>Object.keys(map||{}).some(k=>k.startsWith(prefix))))return true;
    try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&(k.startsWith('tbm_dl_draft_'+prefix)||k.startsWith('tbm_insp_draft_'+prefix)||ownLocalPlanKey(k,ent.user?.uid)))return true;}}catch{}return false;
  };
  window.deleteLocalWorkDraft=function(kind,date){
    const p=getProj(),uid=ent.user?.uid;
    if(!p||!uid||!['daily','inspection'].includes(kind)||(kind==='daily'&&!/^\d{4}-\d{2}-\d{2}$/.test(date)))return;
    const key=draftKey(p.id,kind==='daily'?date:'inspection'),mapName=kind==='daily'?'dailyLogDrafts':'inspectionDrafts',map=ent[mapName]||{};
    if(ent.fieldCloudDraftBusy?.[key])return showToast('草稿正在同步，請稍候。','warning');
    const raw=readFieldDraftRaw(kind,key),mem=map[key],snapshot=mem?JSON.stringify(mem):'';
    if(!raw&&!mem)return showToast('找不到此本機草稿。','info');
    if(!confirmDraftDeletion('刪除本機'+(kind==='daily'?'施工日誌 '+date:'稽查缺失')+'草稿','僅刪除本裝置未歸檔草稿及其中照片。','確定永久清除本機草稿？雲端草稿及正式紀錄均不受影響。'))return;
    if(ent.user?.uid!==uid||getProj()?.id!==p.id||readFieldDraftRaw(kind,key)!==raw||(ent[mapName]?.[key]?JSON.stringify(ent[mapName][key]):'')!==snapshot||ent.fieldCloudDraftBusy?.[key])return showToast('本機草稿已變更或同步中，未刪除。','warning');
    try{localStorage.removeItem(fieldDraftKey(kind,key));if(readFieldDraftRaw(kind,key)!==null)throw Error('本機儲存未確認清除。');
      if(ent[mapName])delete ent[mapName][key];if(ent.fieldDraftErrors)delete ent.fieldDraftErrors[key];
      if(kind==='daily'&&ent.dailyDraftScope===key){ent.dailyLogPhotos=[];ent.dailyDraftScope='';}
      if(kind==='inspection'&&ent.inspectionDraftScope===key){ent.inspDraftPhoto='';ent.inspDraft=null;ent.inspectionDraftScope='';}
      renderEnterpriseWorkspace();showToast('本機草稿已清除；雲端及正式紀錄保留。','success');
    }catch(e){showToast('本機草稿未能清除：'+e.message,'warning');}
  };
  function purgeFieldDrafts(uid,project=''){
    window.dispatchEvent(new CustomEvent('safesite-clear-plan-drafts',{detail:{uid,project}}));
    const prefix=uid+'::'+(project?project+'::':'');
    for(const map of [ent.dailyLogDrafts,ent.inspectionDrafts,ent.fieldDraftErrors,ent.fieldCloudDraftState,ent.fieldCloudDraftBusy])for(const k of Object.keys(map||{}))if(k.startsWith(prefix))delete map[k];
    try{const keys=[];for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&(k.startsWith('tbm_dl_draft_'+prefix)||k.startsWith('tbm_insp_draft_'+prefix)||ownLocalPlanKey(k,uid,project)))keys.push(k);}keys.forEach(k=>localStorage.removeItem(k));}
    catch{showToast('本機草稿清除失敗，請手動清理。','warning');}
  }
  // Explicit, owner-private cross-device drafts. These are not official records or project backup rows.
  const cloudDraftState=()=>ent.fieldCloudDraftState ||= {};
  const cloudDraftBusy=()=>ent.fieldCloudDraftBusy ||= {};
  function fieldCloudPayload(kind,d) {
    const text=(key,limit)=>{const v=String(d?.[key]??'');if(v.length>limit)throw Error('「'+key+'」草稿內容過長，請精簡後重試。');return v;};
    const photo=v=>{
      const value=String(v||'');
      if(value && (value.length>210*1024 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)))throw Error('照片格式或容量超出雲端草稿限制；本機照片仍保留。');
      return value;
    };
    if(kind==='inspection')return {desc:text('desc',6000),reg:text('reg',500),contractor:text('contractor',300),location:text('location',500),
      severity:text('severity',20),dueDate:text('dueDate',10),photo:photo(d?.photo)};
    const photos=Array.isArray(d?.photos)?d.photos:[];
    if(photos.length>4)throw Error('施工照片最多四張，本機草稿仍保留。');
    const result={baseVersion:text('baseVersion',300)||'new',workState:text('workState',50)||'正常施工',actualWorkers:text('actualWorkers',20),
      weather:text('weather',300),equipment:text('equipment',3000),workItems:text('workItems',6000),notes:text('notes',6000),
      photos:photos.map(p=>{const caption=String(p?.caption||'');if(caption.length>500)throw Error('照片圖說過長；本機草稿仍保留。');const dataUrl=photo(p?.dataUrl);if(!dataUrl)throw Error('照片資料不完整；本機草稿仍保留。');return {dataUrl,caption};})};
    if(new TextEncoder().encode(JSON.stringify(result)).length>920*1024)throw Error('施工草稿超出雲端容量；請精簡文字或照片後重試。本機草稿仍保留。');
    return result;
  }
  function draftCloudRecord(kind,d) {return JSON.stringify(fieldCloudPayload(kind,d));}
  function cloudDraftId(kind,date){return kind==='daily'?'daily-'+date:'inspection';}
  function cloudDraftRefs(db,uid,projectId,id){
    const parent=db.collection('fieldDraftOwners').doc(uid),key=projectId+'::'+id;
    return {doc:parent.collection('projects').doc(projectId).collection('drafts').doc(id),index:parent.collection('index').doc(key),key};
  }
  function cloudDraftMeta(row){
    return {projectId:row.projectId,draftId:row.draftId,kind:row.kind,date:row.date,version:row.version,token:row.token,updatedAt:row.updatedAt};
  }
  function cloudDraftSnapshot(snap) {
    if(snap?.metadata?.fromCache||snap?.metadata?.hasPendingWrites)throw Error('尚未取得伺服器已確認資料，請稍後重試。');
    return snap?.data()||null;
  }
  function sameCloudRevision(a,b){return a===null&&b===null || !!a&&!!b&&a.version===b.version&&a.token===b.token;}
  function cloudDraftLocal(kind,p,date,capture=false){
    if(kind==='inspection')return capture?captureInspectionDraft(p):ent.inspectionDrafts?.[draftKey(p.id,'inspection')]||ent.inspDraft||loadInspectionDraft(p);
    if(capture)persistDailyDraft(p,date);
    return getDailyLogDraft(p.id,date);
  }
  function cloudDraftContext(kind){
    const db=getDb(),p=getProj(),user=ent.user,date=kind==='daily'?(byId('entDailyDate')?.value||ent.dailyLogDate||getTodayLocalIso()):'';
    if(!db||!p||!user||!window.isEnterprisePlanActive()||isArchived(p)||p.deleting||p.restoreInProgress||ent.busy||
       (kind==='daily'?!/^\d{4}-\d{2}-\d{2}$/.test(date)||ent.activeSubTab!=='dailylog':ent.activeSubTab!=='inspections'))return null;
    const epoch=fieldCloudEpoch,projectEpoch=photoEpoch,key=draftKey(p.id,kind==='daily'?date:'inspection'),id=cloudDraftId(kind,date);
    const visible=()=>ent.user?.uid===user.uid&&ent.user?.email===user.email&&getProj()?.id===p.id&&window.activeTab===5&&
      (kind==='daily'?(byId('entDailyDate')?.value||ent.dailyLogDate)===date&&ent.activeSubTab==='dailylog':ent.activeSubTab==='inspections');
    const current=()=>visible()&&!isArchived(getProj())&&!getProj()?.deleting&&fieldCloudEpoch===epoch&&photoEpoch===projectEpoch&&
      window.isEnterprisePlanActive()&&!window.switchingWorkspace;
    return {db,p,user,date,key,id,kind,current,visible,refs:cloudDraftRefs(db,user.uid,p.id,id)};
  }
  function cloudDraftStatus(kind,key,d){
    if(cloudDraftBusy()[key])return '正在同步／讀取雲端草稿…尚未確認。';
    const state=cloudDraftState()[key];
    if(!state)return '雲端尚未查詢；可明確儲存或載入自己的草稿（未歸檔）。';
    if(state.error)return state.error;
    if(!state.version)return '目前無已確認的雲端草稿；本機草稿仍保留。';
    let same=false;try{same=state.content===draftCloudRecord(kind,d);}catch{}
    return '雲端已確認第 '+state.version+' 版（'+new Date(state.updatedAt).toLocaleString('zh-TW')+'）'+(same?'；目前本機與此版一致。':'；本機可能有變更，尚未同步。')+' 草稿不等於已歸檔，已有正式紀錄請勿重複送出。';
  }
  function updateCloudDraftStatus(kind,key,d){
    const node=byId(kind==='daily'?'entDailyCloudDraftStatus':'entInspectionCloudDraftStatus');
    if(node)node.textContent=cloudDraftStatus(kind,key,d);
  }
  function cloudDraftControls(kind,key,d,arch=false){
    const id=kind==='daily'?'entDailyCloudDraftStatus':'entInspectionCloudDraftStatus',disabled=cloudDraftBusy()[key]?'disabled':'';
    return '<section class="rounded-lg border border-slate-200 bg-slate-50 p-2.5 space-y-2"><p class="text-xs font-bold">個人雲端草稿（非正式紀錄）</p>'+
      (arch?'<p class="text-xs text-slate-600">專案封存後停止讀寫草稿內容。仍可清理自己的草稿。</p>':
      '<div class="flex flex-wrap gap-1.5"><button type="button" data-cloud-draft-save class="px-3 py-2 rounded-lg text-xs font-bold border border-teal-600 text-teal-800 bg-white" '+disabled+' onclick="saveCloudFieldDraft(\''+kind+'\')">儲存雲端草稿</button>'+
      '<button type="button" data-cloud-draft-load class="px-3 py-2 rounded-lg text-xs font-bold border border-slate-300 bg-white" '+disabled+' onclick="loadCloudFieldDraft(\''+kind+'\')">載入雲端草稿</button>'+
      '<button type="button" data-cloud-draft-clear class="px-3 py-2 rounded-lg text-xs font-bold border border-slate-300 bg-white" '+disabled+' onclick="clearCloudFieldDraft(\''+kind+'\')">清除雲端草稿</button></div>'+
      '<p id="'+id+'" role="status" aria-live="polite" class="text-xs text-slate-600">'+escapeHtml(cloudDraftStatus(kind,key,d))+'</p>')+
      '<button type="button" class="text-xs underline font-bold text-slate-700" onclick="manageOwnCloudFieldDrafts()">查看／清理我的雲端草稿</button><p class="text-xs text-slate-500">只供本人跨裝置續填；不含在專案正式備份。載入或覆寫均須確認，不會改動正式紀錄；已有正式紀錄請勿重複送出。</p></section>';
  }
  function setCloudFieldState(c,row,content) {
    cloudDraftState()[c.key]=row?{version:row.version,token:row.token,updatedAt:row.updatedAt,content}:{version:0};
  }
  function assertCloudDraftRow(c,row){
    if(!row||row.projectId!==c.p.id||row.draftId!==c.id||row.kind!==c.kind||row.date!==c.date||
       !Number.isSafeInteger(row.version)||row.version<1||!/^([a-f0-9]{32})$/.test(row.token)||!Number.isFinite(row.updatedAt))
      throw Error('雲端草稿識別或版本不符，未載入。');
    return fieldCloudPayload(c.kind,row.payload);
  }
  async function runCloudFieldAction(kind,action){
    const c=cloudDraftContext(kind);if(!c)return showToast('請確認企業版、專案及登入狀態。','warning');
    if(cloudDraftBusy()[c.key])return;
    const busyMap=cloudDraftBusy();busyMap[c.key]=true;
    const statusNode=byId(kind==='daily'?'entDailyCloudDraftStatus':'entInspectionCloudDraftStatus');
    if(statusNode)statusNode.textContent='正在同步／讀取雲端草稿…尚未確認。';
    const buttons=[...document.querySelectorAll('[data-cloud-draft-save],[data-cloud-draft-load],[data-cloud-draft-clear]')];buttons.forEach(b=>b.disabled=true);
    try{await action(c);}
    catch(e){if(c.current()){cloudDraftState()[c.key]={...cloudDraftState()[c.key],error:'雲端草稿未完成：'+e.message+'；本機草稿保留。'};showToast('雲端草稿未完成：'+e.message,'warning');}}
    finally{
      delete busyMap[c.key];buttons.forEach(b=>{if(b.isConnected)b.disabled=false;});
      if(c.visible()&&!cloudDraftBusy()[c.key]){document.querySelectorAll('[data-cloud-draft-save],[data-cloud-draft-load],[data-cloud-draft-clear]').forEach(b=>b.disabled=false);updateCloudDraftStatus(kind,c.key,cloudDraftLocal(kind,c.p,c.date));}
    }
  }
  window.saveCloudFieldDraft=kind=>runCloudFieldAction(kind,async c=>{
    const local=cloudDraftLocal(kind,c.p,c.date,true),payload=fieldCloudPayload(kind,local),content=JSON.stringify(payload);
    if(kind==='inspection')writeFieldDraft(kind,c.key,local);
    const currentContent=()=>c.current()&&draftCloudRecord(kind,cloudDraftLocal(kind,c.p,c.date))===content;
    const existing=cloudDraftSnapshot(await c.refs.doc.get({source:'server'}));
    if(!currentContent())throw Error('表單或專案已變更，請重新操作。');
    if(existing){
      const previous=JSON.stringify(assertCloudDraftRow(c,existing));
      if(previous===content){setCloudFieldState(c,existing,content);showToast('雲端草稿已是目前內容。','success');return;}
      if(!confirm('雲端已有第 '+existing.version+' 版草稿（'+new Date(existing.updatedAt).toLocaleString('zh-TW')+'）。覆寫將取代該雲端草稿及照片，正式紀錄不受影響。確定以本機內容覆寫？'))return;
    }
    if(!currentContent())throw Error('表單或專案已變更，請重新操作。');
    const token=crypto.randomUUID().replaceAll('-','').toLowerCase();
    const next=await c.db.runTransaction(async tx=>{
      const old=cloudDraftSnapshot(await tx.get(c.refs.doc));
      if(!currentContent()||!sameCloudRevision(existing,old))throw Error('雲端草稿已被另一裝置修改，請重新比對。');
      const row={projectId:c.p.id,draftId:c.id,kind,date:c.date,version:(old?.version||0)+1,token,updatedAt:Math.max(Date.now(),(old?.updatedAt||0)+1),payload};
      tx.set(c.refs.doc,row);tx.set(c.refs.index,cloudDraftMeta(row));return row;
    });
    if(c.current()){setCloudFieldState(c,next,content);showToast('雲端草稿已同步，尚未歸檔。','success');}
  });
  window.loadCloudFieldDraft=kind=>runCloudFieldAction(kind,async c=>{
    const before=draftCloudRecord(kind,cloudDraftLocal(kind,c.p,c.date,true));
    const row=cloudDraftSnapshot(await c.refs.doc.get({source:'server'}));
    if(!c.current()||draftCloudRecord(kind,cloudDraftLocal(kind,c.p,c.date))!==before)throw Error('本機表單已變更，請重新操作。');
    if(!row){setCloudFieldState(c,null);showToast('找不到此日期／專案的雲端草稿。','info');return;}
    const payload=assertCloudDraftRow(c,row),content=JSON.stringify(payload);
    if(content!==before){
      if(!confirm('載入雲端第 '+row.version+' 版草稿（'+new Date(row.updatedAt).toLocaleString('zh-TW')+'）將取代目前本機表單及照片；未同步的內容可能遺失。確定載入？'))return;
      if(!c.current()||draftCloudRecord(kind,cloudDraftLocal(kind,c.p,c.date))!==before)throw Error('本機表單已變更，請重新操作。');
      // Do not load a stale version after a concurrent edit or deletion.
      const verified=cloudDraftSnapshot(await c.refs.doc.get({source:'server'}));
      if(!c.current()||draftCloudRecord(kind,cloudDraftLocal(kind,c.p,c.date))!==before||!sameCloudRevision(row,verified))throw Error('本機或雲端版本已變更，請重新操作。');
      if(kind==='daily'){
        const d={...payload,photos:payload.photos.map(x=>({...x}))};
        ent.dailyLogDrafts[c.key]=d;ent.dailyLogPhotos=d.photos.map(x=>({...x}));ent.dailyDraftScope=c.key;
        writeFieldDraft(kind,c.key,d);
      }else{
        const d={...payload,projectId:c.p.id};ent.inspectionDrafts[c.key]=d;ent.inspDraft=d;ent.inspDraftPhoto=d.photo;ent.inspectionDraftScope=c.key;
        writeFieldDraft(kind,c.key,d);
      }
      renderEnterpriseWorkspace();
    }
    if(c.current()){setCloudFieldState(c,row,content);showToast('已載入雲端草稿，尚未歸檔；請核對後再送出。','success');}
  });
  window.clearCloudFieldDraft=kind=>runCloudFieldAction(kind,async c=>{
    const row=cloudDraftSnapshot(await c.refs.doc.get({source:'server'}));
    if(!c.current())return;
    if(!row){setCloudFieldState(c,null);return showToast('此雲端草稿已不存在。','info');}
    assertCloudDraftRow(c,row);
    if(!confirmDraftDeletion('清除雲端第 '+row.version+' 版個人草稿','僅刪除本人此雲端草稿。','本機表單及已歸檔紀錄不會刪除。確定永久清除雲端版本？'))return;
    await c.db.runTransaction(async tx=>{
      const old=cloudDraftSnapshot(await tx.get(c.refs.doc));
      if(!c.current()||!sameCloudRevision(row,old))throw Error('雲端草稿已變更，未清除。');
      tx.delete(c.refs.doc);tx.delete(c.refs.index);
    });
    if(c.current()){setCloudFieldState(c,null);showToast('已清除雲端草稿；本機與正式紀錄保留。','success');}
  });
  // After a confirmed official write, delete only the exact previously synchronized version.
  // This can never turn an official submission failure into a draft deletion.
  async function finishCloudFieldDraft(kind,key,uid,projectId,draft){
    const state=cloudDraftState()[key];
    if(!state?.version||ent.user?.uid!==uid||getProj()?.id!==projectId)return '';
    let content;try{content=draftCloudRecord(kind,draft);}catch{return ' 雲端草稿未清除，請勿重複送出。';}
    if(state.content!==content){
      return ' 另有雲端草稿未同步，請勿重複送出並視需要清理。';
    }
    const date=kind==='daily'?key.split('::').at(-1):'',db=getDb(),refs=cloudDraftRefs(db,uid,projectId,cloudDraftId(kind,date));
    try{
      const cleared=await db.runTransaction(async tx=>{
        const latest=cloudDraftSnapshot(await tx.get(refs.doc));
        if(ent.user?.uid!==uid||getProj()?.id!==projectId||!sameCloudRevision(state,latest))return false;
        if(JSON.stringify(fieldCloudPayload(kind,latest.payload))!==content)return false;
        tx.delete(refs.doc);tx.delete(refs.index);return true;
      });
      if(cleared&&ent.user?.uid===uid){cloudDraftState()[key]={version:0};return '';}
      return ' 另一裝置的草稿仍保留，請勿重複送出。';
    }catch{return ' 雲端草稿清除未確認，請勿重複送出。';}
  }
  // Metadata is private to the owner and may be listed even when a project is revoked.
  // Only deletion, never body read, is permitted for revoked/archived drafts.
  async function ownCloudIndex(db,uid){
    const snap=await db.collection('fieldDraftOwners').doc(uid).collection('index').get({source:'server'});
    if(snap.metadata?.fromCache||snap.metadata?.hasPendingWrites)throw Error('雲端草稿索引尚未確認。');
    return snap.docs.map(doc=>({key:doc.id,...doc.data()}));
  }
  function validCloudIndex(row){
    return row&&typeof row.projectId==='string'&&row.projectId&&!row.projectId.includes('/')&&
      ((row.kind==='inspection'&&row.draftId==='inspection'&&row.date==='')||(row.kind==='daily'&&/^\d{4}-\d{2}-\d{2}$/.test(row.date)&&row.draftId==='daily-'+row.date))&&row.key===row.projectId+'::'+row.draftId;
  }
  async function deleteCloudIndexEntry(db,uid,row){
    if(!validCloudIndex(row))throw Error('雲端草稿索引格式不符。');
    if(ent.user?.uid!==uid)throw Error('登入帳號已切換。');
    const refs=cloudDraftRefs(db,uid,row.projectId,row.draftId);
    await db.runTransaction(async tx=>{
      const latest=cloudDraftSnapshot(await tx.get(refs.index));
      if(ent.user?.uid!==uid||!sameCloudRevision(row,latest))throw Error('另一裝置已修改草稿，請重新查詢再清除。');
      tx.delete(refs.doc);tx.delete(refs.index);
    });
  }
  async function clearOwnCloudFieldDrafts(uid){
    const db=getDb();if(!db||ent.user?.uid!==uid)throw Error('無法確認雲端草稿清理帳號。');
    for(let attempt=0;attempt<3;attempt++){
      const rows=await ownCloudIndex(db,uid);if(!rows.length)return;
      for(const row of rows)await deleteCloudIndexEntry(db,uid,row);
    }
    if((await ownCloudIndex(db,uid)).length)throw Error('其他裝置仍在新增雲端草稿，請先關閉後重試。');
  }
  window.manageOwnCloudFieldDrafts=async function(){
    const db=getDb(),uid=ent.user?.uid;if(!db||!uid||document.querySelector('[data-field-cloud-index]'))return;
    try{
      const rows=await ownCloudIndex(db,uid);
      if(ent.user?.uid!==uid||document.querySelector('[data-field-cloud-index]'))return;
      if(!rows.length)return showToast('找不到自己的雲端草稿。','info');
      const modal=document.createElement('dialog');modal.className='permit-dialog work-plan-dialog';modal.setAttribute('aria-label','我的雲端草稿');modal.setAttribute('data-field-cloud-index','');
      modal.innerHTML='<div class="permit-panel"><div class="permit-bar"><h3>我的雲端草稿</h3><button class="permit-action" data-close-modal>關閉</button></div><p class="text-xs">僅顯示您的草稿索引，無法讀取已封存或已移除權限的內容；可清除已不需要的草稿，不影響正式紀錄。</p><div data-cloud-index-list></div></div>';
      const list=modal.querySelector('[data-cloud-index-list]');
      for(const row of rows.filter(validCloudIndex)){
        const project=ent.projects.find(p=>p.id===row.projectId),item=document.createElement('div');item.className='permit-row draft-delete-card';
        const text=document.createElement('div');text.className='plan-meta';text.textContent=(project?.name||'已移除權限專案 '+row.projectId)+' ｜ '+(row.kind==='daily'?row.date+' 施工日誌':'稽查缺失')+' ｜ 第 '+row.version+' 版';item.append(text);
        if(project&&!isArchived(project)&&!project.deleting&&!project.restoreInProgress&&window.isEnterprisePlanActive()){
          const load=document.createElement('button');load.className='permit-action';load.textContent=getProj()?.id===row.projectId?'前往載入':'切換專案並載入';load.onclick=async()=>{
            if(ent.user?.uid!==uid)return modal.close();
            modal.close();try{
              if(getProj()?.id!==row.projectId)await window.selectEnterpriseProject(row.projectId);
              if(ent.user?.uid!==uid||getProj()?.id!==row.projectId||!window.isEnterprisePlanActive())return;
              window.setEnterpriseSubTab(row.kind==='daily'?'dailylog':'inspections');
              if(row.kind==='daily'){window.setDailyLogDate(row.date);if((byId('entDailyDate')?.value||ent.dailyLogDate)!==row.date)return;}
              await window.loadCloudFieldDraft(row.kind);
            }catch(e){if(ent.user?.uid===uid)showToast('未能載入草稿：'+e.message,'warning');}
          };item.append(load);
        }
        const remove=document.createElement('button');remove.className='draft-delete-btn';remove.title='清除雲端草稿';remove.setAttribute('aria-label','清除雲端草稿');remove.textContent='×';remove.onclick=async()=>{
          if(ent.user?.uid!==uid)return modal.close();if(!confirmDraftDeletion('清除這份個人雲端草稿','專案：'+(project?.name||row.projectId)+'；第 '+row.version+' 版。','永久清除此雲端草稿及內含照片，其他裝置本機資料與正式紀錄不受影響。'))return;
          remove.disabled=true;try{await deleteCloudIndexEntry(db,uid,row);item.remove();delete cloudDraftState()[draftKey(row.projectId,row.kind==='daily'?row.date:'inspection')];if(getProj()?.id===row.projectId)renderEnterpriseWorkspace();showToast('已清理個人雲端草稿。','success');}
          catch(e){remove.disabled=false;showToast('清除未確認：'+e.message,'warning');}
        };item.append(remove);list.append(item);
      }
      modal.querySelector('[data-close-modal]').onclick=()=>modal.close();modal.onclose=()=>modal.remove();document.body.append(modal);modal.showModal();
    }catch(e){if(ent.user?.uid===uid)showToast('無法讀取個人雲端草稿索引：'+e.message,'warning');}
  };
  function getDailyLogDraft(projId, dateStr, fallbackWeather) {
    const k = draftKey(projId, dateStr);
    ent.dailyLogDrafts ||= {};
    if(ent.dailyLogDrafts[k])return ent.dailyLogDrafts[k];
    const parsed=readFieldDraft('daily',k);
    if(parsed){ent.dailyLogDrafts[k]=parsed;return parsed;}
    return { baseVersion: dayVersion(dayRow(dateStr)), weather: fallbackWeather || '', equipment: '', workItems: '', notes: '',photos:[] };
  }
  function persistDailyDraft(p,date,explicit=false){
    if(!p||!ent.user||p?.status==='archived')return false;
    const k=draftKey(p.id,date),d=getDailyLogDraft(p.id,date,byId('entDailyWeather')?.value||'');
    for(const [field,id] of Object.entries({workState:'entWorkState',actualWorkers:'entActualWorkers',weather:'entDailyWeather',equipment:'entDailyEquipment',workItems:'entDailyWorkItems',notes:'entDailyNotes'})){
      const node=byId(id);if(node)d[field]=String(node.value??'');
    }
    d.photos=(ent.dailyLogPhotos||[]).map(ph=>({...ph}));ent.dailyLogDrafts[k]=d;
    return writeFieldDraft('daily',k,d,explicit);
  }
  window.saveDailyLogDraftField = function (field,val) {
    const p=getProj(),date=byId('entDailyDate')?.value||ent.dailyLogDate||getTodayLocalIso();
    if(!p||!ent.user||p?.status==='archived')return;
    const k=draftKey(p.id,date),d=getDailyLogDraft(p.id,date,byId('entDailyWeather')?.value||'');
    d[field]=String(val??'');d.photos=(ent.dailyLogPhotos||[]).map(ph=>({...ph}));ent.dailyLogDrafts[k]=d;
    writeFieldDraft('daily',k,d);
  };
  window.saveDailyLogDraft=()=>persistDailyDraft(getProj(),byId('entDailyDate')?.value||ent.dailyLogDate||getTodayLocalIso(),true);
  window.setDailyLogDate = function (dateStr) {
    const next=dateStr||getTodayLocalIso(),old=ent.dailyLogDate||getTodayLocalIso(),p=getProj();
    if(next!==old){
      fieldCloudEpoch++;
      const oldKey=draftKey(p?.id,old);
      if(ent.fieldDraftErrors?.[oldKey]&&!confirm('目前草稿未能寫入本機，切換後仍僅暫存本頁，確定切換？')){if(byId('entDailyDate'))byId('entDailyDate').value=old;return;}
      ent.dailyLogPhotos=(getDailyLogDraft(p?.id,next).photos||[]).map(ph=>({...ph}));ent.dailyDraftScope=draftKey(p?.id,next);
    }
    ent.dailyLogDate=next;renderEnterpriseWorkspace();
  };

  window.onDailyLogPhotosSelected = async function (input) {
    const files = Array.from(input?.files || []);
    if (!files.length) return;
    const project = getProj();
    if (!project) return;
    const date = ent.dailyLogDate || getTodayLocalIso();
    const draft = getDailyLogDraft(project.id, date);
    window.saveDailyLogDraftField('baseVersion', draft.baseVersion ?? 'new');
    const target = ent.dailyLogPhotos;
    const owner = ent.selectedProjectId,uid=ent.user?.uid;
    const remain = 4 - target.length;
    if (remain <= 0) { showToast('最多上傳 4 張施工照片。', 'warning'); input.value = ''; return; }
    try {
      const prepared = [];
      for (const f of files.slice(0, remain)) {
        const dataUrl = await compressInspectionPhoto(f);
        if (target !== ent.dailyLogPhotos || owner !== ent.selectedProjectId || uid!==ent.user?.uid) return;
        prepared.push({ dataUrl, caption: '' });
      }
      target.push(...prepared.slice(0, 4 - target.length));
      const saved=persistDailyDraft(project,date);
      input.value = '';
      showToast(saved?`已加入照片並儲存本機草稿（目前 ${ent.dailyLogPhotos.length}/4 張）`:'照片已加入，但本機草稿未保存，請勿關閉網頁。',saved?'success':'warning');
      renderEnterpriseWorkspace();
    } catch (e) {
      input.value = '';
      showToast('照片處理失敗：' + (e.message || e), 'error');
    }
  };

  window.removeDailyLogPhoto = function (idx) {
    ent.dailyLogPhotos.splice(idx, 1);
    persistDailyDraft(getProj(),ent.dailyLogDate||getTodayLocalIso());
    renderEnterpriseWorkspace();
  };

  window.updateDailyLogPhotoCaption = function (idx, val) {
    if (ent.dailyLogPhotos[idx]) {ent.dailyLogPhotos[idx].caption = String(val || '').slice(0, 60);persistDailyDraft(getProj(),ent.dailyLogDate||getTodayLocalIso());}
  };

  function attendanceText(summary) {
    const n = summary?.actualWorkers;
    return Number.isSafeInteger(n) && n >= 0 ? n + ' 人' : '未確認';
  }
  function readAttendance(summary) {
    const raw = (byId('entActualWorkers')?.value || '').trim();
    if (raw && !/^[0-9]{1,5}$/.test(raw)) {
      showToast('實際出工人數請填 0 至 99999 的整數，未確認可留白', 'warning');
      return false;
    }
    summary.actualWorkers = raw ? Number(raw) : null;
    return true;
  }
  window.saveDailyLogRecord = async function () {
    if (!window.isEnterprisePlanActive()) { showToast('此功能為企業版專屬。', 'warning'); return; }
    const db = getDb(), p = getProj();
    if (!db || !p || !ent.user) return;
    if (isArchived(p)) { showToast('此專案已封存，無法新增施工日誌。', 'warning'); return; }
    const dateStr = byId('entDailyDate')?.value || ent.dailyLogDate || getTodayLocalIso();
    if (!requireDetails('records', 'inspections', 'dailyLogs')) return;
    if (ent.busy) return;
    const previous = dayRow(dateStr);
    const expected = getDailyLogDraft(p.id, dateStr).baseVersion ?? 'new';
    if (dayVersion(previous) !== expected) return showToast('請先比對雲端版本，草稿已保留。', 'warning');
    if (previous &&
        !confirm('當日已有日誌，繼續將以目前表單及照片覆蓋該日紀錄。確定覆蓋？')) return;
    const key = draftKey(p.id, dateStr);
    const target = ent.dailyLogPhotos;
    const uid=ent.user.uid;persistDailyDraft(p,dateStr);
    const submittingDraft = JSON.stringify(ent.dailyLogDrafts[key]),stored=readFieldDraftRaw('daily',key);
    const summary = buildDailyLogSummary(dateStr);
    if (!readAttendance(summary)) return;
    const workItems = (byId('entDailyWorkItems')?.value || '').trim();
    const equipment = (byId('entDailyEquipment')?.value || '').trim();
    const notes = (byId('entDailyNotes')?.value || '').trim();
    const weather = (byId('entDailyWeather')?.value || '').trim() || summary.weather;
    const workState = byId('entWorkState')?.value || workStates[0];
    if (!workStates.includes(workState)) return;
    if (workState !== '正常施工' && workState !== '未排工' && !notes)
      return showToast('請在備註填寫部分施工、停工或待料原因。', 'warning');
    if ((workState === '正常施工' || workState === '部分施工') && !workItems && !summary.tbmCount && !ent.dailyLogPhotos.length) {
      showToast('請填寫今日施工項目，或確認當日已有簽到紀錄／照片。', 'warning');
      return;
    }
    beginEntBusy();
    renderEnterpriseWorkspace();
    try {
      const payload = {
        date: dateStr, workState, revision: (Number(previous?.revision) || 0) + 1,
        weather,
        workItems,
        equipment,
        notes,
        photos: (target || []).slice(0, 4).map(ph => ({...ph})),
        summary,
        createdBy: ent.user.name,
        createdByEmail: ent.user.email,
        updatedAt: nowStr(),
        updatedAtMs: Date.now(),
      };
      const submittedPhotos = JSON.stringify(payload.photos);
      // Reserve room for document metadata and nested field overhead.
      if (new TextEncoder().encode(JSON.stringify(payload)).byteLength > 940 * 1024) {
        showToast('日誌容量過大，請減少照片或文字後重試。草稿仍保留。', 'warning');
        return;
      }
      await withProject(db, p, async (tx, ref) => {
        const doc = ref.collection('dailyLogs').doc(dateStr);
        const current = await tx.get(doc);
        if (dayVersion(current.data()) !== expected) throw new Error('DAY_CHANGED');
        tx.set(doc, payload, { merge: true });
      });
      const cloudCleanup=await finishCloudFieldDraft('daily',key,uid,p.id,JSON.parse(submittingDraft));
      if (submittingDraft === JSON.stringify(ent.dailyLogDrafts[key])) {
        delete ent.dailyLogDrafts[key];
        removeFieldDraft('daily',key,stored);
        if (target === ent.dailyLogPhotos && JSON.stringify(target) === submittedPhotos) ent.dailyLogPhotos = [];
      }
      if (uid!==ent.user?.uid || p.id !== ent.selectedProjectId) return;
      await loadDetails(loadedAllDetails);
      showToast(`已儲存歸檔 ${dateStr} 每日施工日誌！`+cloudCleanup, cloudCleanup?'warning':'success');
    } catch (e) {
      if (e.message === 'DAY_CHANGED' && uid===ent.user?.uid && p.id === ent.selectedProjectId) {
        if (!ent.dailyLogDrafts[key]) {
          ent.dailyLogDrafts[key] = { baseVersion: expected, workState, workItems, weather, equipment, notes, actualWorkers: String(summary.actualWorkers ?? ''),photos:target.map(ph=>({...ph})) };
          writeFieldDraft('daily',key,ent.dailyLogDrafts[key]);
        }
        await loadDetails(true);
        showToast('其他人已修改日誌，未覆寫。請先比對雲端版，草稿仍保留。', 'warning');
      } else showToast('儲存失敗，請確認連線及專案狀態。' + (e.message || e), 'error');
    } finally {
      endEntBusy();
      renderEnterpriseWorkspace();
    }
  };

  function addCanvasPaginatedToPdf(pdf, canvas, isFirstPage, jpegQuality = 0.92) {
    const pageW = 210;
    const pageH = 297;
    if (!canvas || typeof canvas.toDataURL !== 'function' || canvas.width === 0 || canvas.height === 0) {
      throw new Error('空白版面無法產生 PDF');
    }
    if (canvas.width == null || canvas.height == null) {
      if (!isFirstPage) pdf.addPage();
      pdf.addImage(canvas.toDataURL('image/jpeg', jpegQuality), 'JPEG', 0, 0, pageW, pageH);
      return;
    }
    const pagePxH = Math.round((canvas.width * pageH) / pageW);
    if (canvas.height <= pagePxH + 8) {
      if (!isFirstPage) pdf.addPage();
      const renderH = Math.min(pageH, (canvas.height * pageW) / canvas.width);
      pdf.addImage(canvas.toDataURL('image/jpeg', jpegQuality), 'JPEG', 0, 0, pageW, renderH);
      return;
    }
    let y = 0;
    let firstSlice = isFirstPage;
    while (y < canvas.height) {
      const sliceH = Math.min(pagePxH, canvas.height - y);
      const slice = document.createElement('canvas');
      slice.width = canvas.width;
      slice.height = sliceH;
      const sctx = slice.getContext('2d');
      sctx.fillStyle = '#ffffff';
      sctx.fillRect(0, 0, slice.width, slice.height);
      sctx.drawImage(canvas, 0, y, canvas.width, sliceH, 0, 0, canvas.width, sliceH);
      if (!firstSlice) pdf.addPage();
      firstSlice = false;
      const renderH = (sliceH * pageW) / canvas.width;
      pdf.addImage(slice.toDataURL('image/jpeg', jpegQuality), 'JPEG', 0, 0, pageW, renderH);
      slice.width = slice.height = 0;
      y += sliceH;
    }
  }

  window.getWorkbenchDocumentPreviewSource=()=>{
    if(!workbenchDocumentPreviewActive()||ent.workbenchView!=='module'||ent.workbenchProjectForm)return null;
    const p=getProj(),u=ent.user,kind=ent.activeSubTab;
    if(!p||!u||isArchived(p)||p.deleting||p.restoreInProgress||!['dailylog','inspections'].includes(kind))return null;
    const date=kind==='dailylog'?(byId('entDailyDate')?.value||ent.dailyLogDate||getTodayLocalIso()):'';
    const current=()=>workbenchDocumentPreviewActive()&&ent.workbenchView==='module'&&!ent.workbenchProjectForm&&ent.activeSubTab===kind&&
      ent.user?.uid===u.uid&&ent.user?.email===u.email&&getProj()?.id===p.id&&!isArchived(getProj())&&!getProj()?.deleting&&!getProj()?.restoreInProgress&&
      (kind!=='dailylog'||date===(byId('entDailyDate')?.value||ent.dailyLogDate||getTodayLocalIso()));
    const val=id=>String(byId(id)?.value||'');
    return {key:[u.uid,p.id,kind,date].join('|'),title:kind==='dailylog'?'每日施工日誌':'工安稽查缺失改善通知單',current,build:async valid=>{
      if(!valid())return [];
      let stage;
      if(kind==='dailylog'){
        if(!byId('entDailyDate'))return [];
        const summary=buildDailyLogSummary(date),workers=val('entActualWorkers').trim();
        summary.actualWorkers=workers&&/^[0-9]{1,5}$/.test(workers)?Number(workers):null;
        stage=buildDailyLogPaper(p,date,null,summary);
      }else{
        if(!byId('entInspDesc'))return [];
        const it={description:val('entInspDesc'),regulation:val('entInspReg'),contractor:val('entInspContractor'),location:val('entInspLocation'),
          severity:val('entInspSeverity'),dueDate:val('entInspDueDate'),beforePhoto:ent.inspDraftPhoto||'',afterPhoto:'',status:'draft',createdAt:'尚未歸檔',createdBy:u.name||''};
        stage=buildInspectionPaper(p,it,true).stage;
      }
      if(!valid())return [];
      for(const page of stage.children){
        const note=document.createElement('p');note.className='work-live-paper-note';
        note.textContent='編輯預覽・尚未正式歸檔｜正式 PDF 以實際匯出分頁為準'+(kind==='dailylog'&&(ent.loadingDetails||ent.detailErrors?.length||ent.partialDetails?.length)?'｜彙整資料可能不完整':'');
        // Keep the warning inside the content block. The page is a flex column with a bottom signature footer.
        // Adding a third flex child would distribute spare space above the actual form.
        (page.firstElementChild||page).prepend(note);
      }
      return livePreviewPaperPages([...stage.children],false);
    }};
  };
  function buildDailyLogPaper(p,dateStr,saved,summary){
    const workState = saved ? saved.workState || '狀態未記錄' : byId('entWorkState')?.value || workStates[0];
    const weather = saved ? (saved.weather || '') : ((byId('entDailyWeather')?.value || '').trim() || summary.weather || '');
    const workItems = saved ? (saved.workItems || '') : (byId('entDailyWorkItems')?.value || '').trim();
    const equipment = saved ? (saved.equipment || '') : (byId('entDailyEquipment')?.value || '').trim();
    const notes = saved ? (saved.notes || '') : (byId('entDailyNotes')?.value || '').trim();
    const photos = saved ? (saved.photos || []) : (ent.dailyLogPhotos || []);
    const author = saved ? (saved.createdBy || ent.user?.name || '') : (ent.user?.name || '');

    const bp = window.brandProfile || {};
    const company = escapeHtml(bp.name || '工安簽TBM');
    const logoSrc = typeof imageSource === 'function' ? imageSource(bp.logoDataUrl) : (bp.logoDataUrl || '');
    const logoHtml = logoSrc ? `<img src="${logoSrc}" alt="" style="max-height:42px; max-width:110px; object-fit:contain; display:block; margin:0 auto;">` : `<div style="font-size:12px; font-weight:900; color:#0f172a;">${company}</div>`;
    const now = new Date(), z = (n) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}-${z(now.getMonth() + 1)}-${z(now.getDate())} ${z(now.getHours())}:${z(now.getMinutes())}`;

    const attRows = (summary.contractors || []).length
      ? summary.contractors.map((c) => `<tr><td style="border:1px solid #0f172a; padding:4px 8px; font-weight:700;">${escapeHtml(c.name)}</td><td style="border:1px solid #0f172a; padding:4px 8px; text-align:center;">${Number.isSafeInteger(c.visits) ? c.visits : '—'}</td><td style="border:1px solid #0f172a; padding:4px 8px; font-size:9.5px; color:#334155;">${escapeHtml((c.names || []).join('、') || '（無姓名資料）')}</td></tr>`).join('')
      : `<tr><td colspan="3" style="border:1px solid #0f172a; padding:6px 8px; text-align:center; color:#64748b;">當日尚無 TBM 簽到紀錄</td></tr>`;

    const hasPhotos = photos.length > 0;
    const totalPages = hasPhotos ? 2 : 1;
    const photoGrid = hasPhotos
      ? `<div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">${photos.slice(0, 4).map((ph, i) => `<div style="border:1px solid #0f172a; padding:6px; background:#fafafa; text-align:center;"><img src="${imageSource(ph.dataUrl)}" alt="" style="width:100%; height:340px; object-fit:cover; display:block;"><div style="font-size:10px; color:#334155; margin-top:4px; font-weight:700;">圖 ${i + 1}${ph.caption ? '：' + escapeHtml(ph.caption) : ''}</div></div>`).join('')}</div>`
      : '';

    const stage = document.createElement('div');
    stage.style.cssText = 'position:fixed; left:-99999px; top:0; width:794px; background:#fff; z-index:-1;';
    stage.innerHTML = `<div class="dl-pdf-page" style="width:794px; min-height:1123px; padding:26px 30px; box-sizing:border-box; background:#fff; color:#0f172a; font-family:'Noto Sans TC','Microsoft JhengHei',sans-serif; display:flex; flex-direction:column; justify-content:space-between;">
      <div style="display:flex; flex-direction:column; gap:8px;">
        <table style="width:100%; border-collapse:collapse; border:2px solid #0f172a;">
          <colgroup><col style="width:20%;"><col style="width:52%;"><col style="width:28%;"></colgroup>
          <tr>
            <td rowspan="3" style="border:1px solid #0f172a; text-align:center; vertical-align:middle; padding:5px;">${logoHtml}</td>
            <td rowspan="3" style="border:1px solid #0f172a; text-align:center; vertical-align:middle; padding:6px;">
              <div style="font-size:19px; font-weight:900; letter-spacing:1.2px;">每日施工日誌</div>
              <div style="font-size:10px; color:#475569; margin-top:2px;">${company} ｜ ${escapeHtml(workState)} ｜ 工程進度與安全衛生紀錄</div>
            </td>
            <td style="border:1px solid #0f172a; font-size:9.5px; padding:3px 7px; background:#f8fafc;"><strong>表單編號：</strong>ISO-45001-LOG</td>
          </tr>
          <tr><td style="border:1px solid #0f172a; font-size:9.5px; padding:3px 7px; background:#f8fafc;"><strong>填報日期：</strong>${escapeHtml(dateStr)}</td></tr>
          <tr><td style="border:1px solid #0f172a; font-size:9.5px; padding:3px 7px; background:#f8fafc;"><strong>天氣狀況：</strong>${escapeHtml(weather || '未填寫')}</td></tr>
        </table>

        <table style="width:100%; border-collapse:collapse; font-size:10.5px;">
          <colgroup><col style="width:16%;"><col style="width:34%;"><col style="width:16%;"><col style="width:34%;"></colgroup>
          <tr>
            <th style="border:1px solid #0f172a; background:#f1f5f9; padding:5px 7px; text-align:left;">專案名稱</th>
            <td style="border:1px solid #0f172a; padding:5px 7px; font-weight:700;">${escapeHtml(p.name || '')}</td>
            <th style="border:1px solid #0f172a; background:#f1f5f9; padding:5px 7px; text-align:left;">業主／代碼</th>
            <td style="border:1px solid #0f172a; padding:5px 7px;">${escapeHtml(p.client || '-')} ／ ${escapeHtml(p.code || '-')}</td>
          </tr>
          <tr>
            <th style="border:1px solid #0f172a; background:#f1f5f9; padding:5px 7px; text-align:left;">主要承攬商</th>
            <td style="border:1px solid #0f172a; padding:5px 7px;">${escapeHtml(p.contractors?.[0] || p.contractor || '-')}</td>
            <th style="border:1px solid #0f172a; background:#f1f5f9; padding:5px 7px; text-align:left;">當日工安摘要</th>
            <td style="border:1px solid #0f172a; padding:5px 7px;">${summary.permitRefs?.length ? '關聯許可：'+escapeHtml(summary.permitRefs.join('、'))+'<br>' : ''}TBM ${Number(summary.tbmCount) || 0} 場（已核備 ${Number(summary.tbmApproved) || 0}）｜ 稽查缺失 ${Number(summary.inspTotal) || 0} 件（待改善 ${Number(summary.inspOpen) || 0}）</td>
          </tr>
        </table>

        <table style="width:100%; border-collapse:collapse; font-size:10px;">
          <colgroup><col style="width:24%;"><col style="width:14%;"><col style="width:62%;"></colgroup>
          <tr><th colspan="3" style="border:1px solid #0f172a; background:#0f2933; color:#fff; padding:4px 8px; text-align:left; font-size:10.5px;">一、當日出工與簽到人員統計（簽到 ${Number(summary.totalHeadcount) || 0} 人次，實際出工 ${attendanceText(summary)}）</th></tr>
          <tr>
            <th style="border:1px solid #0f172a; background:#f1f5f9; padding:3px 7px;">承攬廠商</th>
            <th style="border:1px solid #0f172a; background:#f1f5f9; padding:3px 7px;">簽到人次</th>
            <th style="border:1px solid #0f172a; background:#f1f5f9; padding:3px 7px;">簽到姓名（同廠商同名合併）</th>
          </tr>
          ${attRows}
        </table>

        <table style="width:100%; border-collapse:collapse; font-size:10.5px;">
          <tr><th style="border:1px solid #0f172a; background:#0f2933; color:#fff; padding:4px 8px; text-align:left;">二、今日主要施工項目與進度</th></tr>
          <tr><td style="border:1px solid #0f172a; padding:7px 10px; min-height:76px; white-space:pre-line; line-height:1.6;">${escapeHtml(workItems || '（未填寫）')}</td></tr>
          <tr><th style="border:1px solid #0f172a; background:#f1f5f9; padding:4px 8px; text-align:left; font-size:10px;">三、使用機具／主要材料與其他重要事項</th></tr>
          <tr><td style="border:1px solid #0f172a; padding:6px 10px; min-height:46px; white-space:pre-line; line-height:1.55;">${escapeHtml([equipment && `機具／材料：${equipment}`, notes && `重要事項：${notes}`].filter(Boolean).join('\n') || '無')}</td></tr>
        </table>

        ${hasPhotos ? `<div style="font-size:10px; color:#334155; border:1px dashed #94a3b8; padding:8px 10px; background:#f8fafc;"><strong>四、現場施工照片紀錄：</strong>詳見附頁（共 ${Math.min(photos.length, 4)} 張施工照片）。</div>` : `<div style="font-size:10px; color:#64748b; border:1px dashed #cbd5e1; padding:12px; text-align:center;">四、現場施工照片紀錄：（當日未附施工照片）</div>`}
      </div>

      <div>
        <table style="width:100%; border-collapse:collapse; font-size:10px;">
          <colgroup><col style="width:33.3%;"><col style="width:33.3%;"><col style="width:33.4%;"></colgroup>
          <tr>
            <th style="border:1px solid #0f172a; background:#f1f5f9; padding:4px 8px;">填報人員</th>
            <th style="border:1px solid #0f172a; background:#f1f5f9; padding:4px 8px;">工地主任覆核</th>
            <th style="border:1px solid #0f172a; background:#f1f5f9; padding:4px 8px;">監造／業主備查</th>
          </tr>
          <tr>
            <td style="border:1px solid #0f172a; height:58px; vertical-align:bottom; padding:5px 9px;"><div style="display:flex; justify-content:space-between;"><span style="font-weight:700;">${escapeHtml(author)}</span><span style="font-size:8px; color:#94a3b8;">簽章／日期</span></div></td>
            <td style="border:1px solid #0f172a; height:58px; vertical-align:bottom; padding:5px 9px; text-align:right; font-size:8px; color:#94a3b8;">簽章／日期</td>
            <td style="border:1px solid #0f172a; height:58px; vertical-align:bottom; padding:5px 9px; text-align:right; font-size:8px; color:#94a3b8;">簽章／日期</td>
          </tr>
        </table>
        <div style="display:flex; justify-content:space-between; font-size:8px; color:#64748b; margin-top:3px; font-family:monospace;">
          <span>${escapeHtml(p.name || '')} ｜ ${escapeHtml(dateStr)} 施工日誌</span>
          <span>第 1 / ${totalPages} 頁 ｜ 產出 ${stamp} ｜ 工安簽TBM</span>
        </div>
      </div>
    </div>
    ${hasPhotos ? `<div class="dl-pdf-page" style="width:794px; min-height:1123px; padding:26px 30px; box-sizing:border-box; background:#fff; color:#0f172a; font-family:'Noto Sans TC','Microsoft JhengHei',sans-serif; display:flex; flex-direction:column; justify-content:space-between;">
      <div style="display:flex; flex-direction:column; gap:10px;">
        <table style="width:100%; border-collapse:collapse; border:2px solid #0f172a;">
          <colgroup><col style="width:20%;"><col style="width:52%;"><col style="width:28%;"></colgroup>
          <tr>
            <td rowspan="2" style="border:1px solid #0f172a; text-align:center; vertical-align:middle; padding:5px;">${logoHtml}</td>
            <td rowspan="2" style="border:1px solid #0f172a; text-align:center; vertical-align:middle; padding:6px;">
              <div style="font-size:17px; font-weight:900; letter-spacing:1px;">每日施工日誌 — 現場施工照片附頁</div>
              <div style="font-size:10px; color:#475569; margin-top:2px;">${escapeHtml(p.name || '')} ｜ ${escapeHtml(dateStr)}</div>
            </td>
            <td style="border:1px solid #0f172a; font-size:9.5px; padding:3px 7px; background:#f8fafc;"><strong>表單編號：</strong>ISO-45001-LOG</td>
          </tr>
          <tr><td style="border:1px solid #0f172a; font-size:9.5px; padding:3px 7px; background:#f8fafc;"><strong>照片張數：</strong>${Math.min(photos.length, 4)} 張</td></tr>
        </table>
        ${photoGrid}
      </div>
      <div style="display:flex; justify-content:space-between; font-size:8px; color:#64748b; margin-top:6px; font-family:monospace;">
        <span>${escapeHtml(p.name || '')} ｜ ${escapeHtml(dateStr)} 施工日誌附頁</span>
        <span>第 2 / 2 頁 ｜ 產出 ${stamp} ｜ 工安簽TBM</span>
      </div>
    </div>` : ''}`;

    return stage;
  }
  window.downloadDailyLogA4Pdf = async function (savedDate,preview=false) {
    if (!window.isEnterprisePlanActive()) { showToast('此功能為企業版專屬。', 'warning'); return; }
    const p = getProj();
    if (!p) return;
    if (typeof html2canvas !== 'function' || !window.jspdf?.jsPDF) {
      showToast('PDF 元件尚未就緒，請稍後再試。', 'error');
      return;
    }
    const dateStr = savedDate || byId('entDailyDate')?.value || ent.dailyLogDate || getTodayLocalIso();
    const saved = savedDate ? (ent.dailyLogs || []).find((x) => x.date === savedDate) : null;
    if (savedDate && !saved) return showToast('找不到已歸檔日誌，請重新載入。', 'error');
    if (!saved && !requireDetails('records', 'inspections')) return;
    const summary = saved?.summary || buildDailyLogSummary(dateStr);
    if (!saved && !readAttendance(summary)) return;
    if(preview){
      const uid=ent.user?.uid,email=ent.user?.email,current=()=>uid===ent.user?.uid&&email===ent.user?.email&&p.id===getProj()?.id&&window.isEnterprisePlanActive()&&!window.switchingWorkspace&&(!!savedDate||dateStr===(byId('entDailyDate')?.value||ent.dailyLogDate||getTodayLocalIso()));
      return openWorkPaperPreview('每日施工日誌｜'+dateStr,()=>{
        const stage=buildDailyLogPaper(p,dateStr,saved,summary);
        if(!saved)for(const page of stage.children){const note=document.createElement('p');note.className='work-live-paper-note';note.textContent='編輯預覽・尚未正式歸檔';(page.firstElementChild||page).prepend(note);}
        return livePreviewPaperPages([...stage.children],false);
      },current,()=>window.downloadDailyLogA4Pdf(savedDate));
    }
    showToast(`正在產生 ${dateStr} 每日施工日誌 A4 PDF…`, 'info');
    const stage=buildDailyLogPaper(p,dateStr,saved,summary);
    document.body.appendChild(stage);
    try {
      const pages = [...stage.querySelectorAll('.dl-pdf-page')];
      await Promise.all([...stage.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));
      const pdf = new window.jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      for (let i = 0; i < pages.length; i++) {
        const canvas = await html2canvas(pages[i], { scale: 2, backgroundColor: '#ffffff', useCORS: true });
        addCanvasPaginatedToPdf(pdf, canvas, i === 0, 0.9);
        canvas.width = canvas.height = 0;
      }
      const blob = pdf.output('blob');
      const safeP = String(p.name || '專案').replace(/[\/:*?"<>|]/g, '').slice(0, 20);
      const filename = `${dateStr}_${safeP}_每日施工日誌.pdf`;
      if (typeof triggerBlobDownload === 'function') triggerBlobDownload(blob, filename);
      else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1500);
      }
      showToast('已產生每日施工日誌 A4 PDF！', 'success');
    } catch (e) {
      showToast('PDF 產生失敗：' + (e.message || e), 'error');
    } finally {
      stage.remove();
    }
  };

  function buildInspectionPaper(p,it,preview=false){
    const bp = window.brandProfile || {};
    const company = escapeHtml(bp.name || '工安簽TBM');
    const logoSrc = typeof imageSource === 'function' ? imageSource(bp.logoDataUrl) : (bp.logoDataUrl || '');
    const logoHtml = logoSrc ? `<img src="${logoSrc}" alt="" style="max-height:42px; max-width:110px; object-fit:contain; display:block; margin:0 auto;">` : `<div style="font-size:12px; font-weight:900; color:#0f172a;">${company}</div>`;
    const sevText = it.severity === 'critical' ? '重大（立即停工）' : it.severity === 'minor' ? '輕微（勸導改善）' : '一般（限期改善）';
    const sevColor = it.severity === 'critical' ? '#be123c' : it.severity === 'minor' ? '#475569' : '#b45309';
    const closed = it.status === 'closed';
    const statusText = preview?'編輯預覽・尚未歸檔':closed ? '已複查結案' : '待改善';
    const statusColor = closed ? '#047857' : '#be123c';
    const now = new Date(), z = (n) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}-${z(now.getMonth() + 1)}-${z(now.getDate())} ${z(now.getHours())}:${z(now.getMinutes())}`;
    const noticeNo = preview?'尚未建立':`INSP-${String(it.id || '').slice(0, 6).toUpperCase()}`;
    const stage = document.createElement('div');
    stage.style.cssText = 'position:fixed; left:-99999px; top:0; width:794px; background:#fff; z-index:-1;';
    stage.innerHTML = `<div style="width:794px; min-height:1123px; padding:28px 32px; box-sizing:border-box; background:#fff; color:#0f172a; font-family:'Noto Sans TC','Microsoft JhengHei',sans-serif; display:flex; flex-direction:column; justify-content:space-between;"><div style="display:flex; flex-direction:column; gap:10px;"><table style="width:100%; border-collapse:collapse; border:2px solid #0f172a;"><colgroup><col style="width:20%;"><col style="width:52%;"><col style="width:28%;"></colgroup><tr><td rowspan="3" style="border:1px solid #0f172a; text-align:center; vertical-align:middle; padding:6px;">${logoHtml}</td><td rowspan="3" style="border:1px solid #0f172a; text-align:center; vertical-align:middle; padding:8px;"><div style="font-size:19px; font-weight:900; letter-spacing:1.2px;">工安稽查缺失改善通知單</div><div style="font-size:10.5px; color:#475569; margin-top:3px;">${company} ｜ 承攬商安全衛生改善通知</div></td><td style="border:1px solid #0f172a; font-size:9.5px; padding:4px 8px; background:#f8fafc;"><strong>表單編號：</strong>ISO-45001-INSP</td></tr><tr><td style="border:1px solid #0f172a; font-size:9.5px; padding:4px 8px; background:#f8fafc;"><strong>通知單號：</strong><span style="font-family:monospace;">${escapeHtml(noticeNo)}</span></td></tr><tr><td style="border:1px solid #0f172a; font-size:9.5px; padding:4px 8px; background:#f8fafc;"><strong>目前狀態：</strong><span style="font-weight:900; color:${statusColor};">${statusText}</span></td></tr></table><table style="width:100%; border-collapse:collapse; font-size:11px;"><colgroup><col style="width:16%;"><col style="width:34%;"><col style="width:16%;"><col style="width:34%;"></colgroup><tr><th style="border:1px solid #0f172a; background:#f1f5f9; padding:7px 8px; text-align:left;">專案名稱</th><td style="border:1px solid #0f172a; padding:7px 8px; font-weight:700;">${escapeHtml(p.name || '')}</td><th style="border:1px solid #0f172a; background:#f1f5f9; padding:7px 8px; text-align:left;">稽查時間</th><td style="border:1px solid #0f172a; padding:7px 8px;">${escapeHtml(it.createdAt || '')}</td></tr><tr><th style="border:1px solid #0f172a; background:#f1f5f9; padding:7px 8px; text-align:left;">責任承攬商</th><td style="border:1px solid #0f172a; padding:7px 8px; font-weight:700;">${escapeHtml(it.contractor || '-')}</td><th style="border:1px solid #0f172a; background:#f1f5f9; padding:7px 8px; text-align:left;">稽查位置</th><td style="border:1px solid #0f172a; padding:7px 8px;">${escapeHtml(it.location || '-')}</td></tr><tr><th style="border:1px solid #0f172a; background:#f1f5f9; padding:7px 8px; text-align:left;">嚴重等級</th><td style="border:1px solid #0f172a; padding:7px 8px; font-weight:900; color:${sevColor};">${sevText}</td><th style="border:1px solid #0f172a; background:#f1f5f9; padding:7px 8px; text-align:left;">限期改善日</th><td style="border:1px solid #0f172a; padding:7px 8px; font-weight:700; color:#be123c;">${escapeHtml(it.dueDate || '立即改善')}</td></tr></table><table style="width:100%; border-collapse:collapse; font-size:11.5px;"><tr><th style="border:1px solid #0f172a; background:#0f2933; color:#fff; padding:6px 10px; text-align:left; font-size:11px;">一、現場稽查缺失內容</th></tr><tr><td style="border:1px solid #0f172a; padding:10px 12px; min-height:70px; line-height:1.7; white-space:pre-line;">${escapeHtml(it.description || '')}</td></tr><tr><th style="border:1px solid #0f172a; background:#f1f5f9; color:#0f172a; padding:6px 10px; text-align:left; font-size:11px;">二、違反職業安全衛生法規依據</th></tr><tr><td style="border:1px solid #0f172a; padding:8px 12px; font-weight:700; color:#9f1239;">${escapeHtml(it.regulation || '（未指定條號，請依現場危害與相關法規辦理改善）')}</td></tr></table><table style="width:100%; border-collapse:collapse;"><colgroup><col style="width:50%;"><col style="width:50%;"></colgroup><tr><th style="border:1px solid #0f172a; background:#fff1f2; color:#9f1239; padding:6px; font-size:11px;">改善前照片（稽查採證）</th><th style="border:1px solid #0f172a; background:#ecfdf5; color:#065f46; padding:6px; font-size:11px;">改善後照片（覆核佐證）</th></tr><tr><td style="border:1px solid #0f172a; height:360px; text-align:center; vertical-align:middle; padding:10px; background:#fafafa;">${it.beforePhoto ? `<img src="${imageSource(it.beforePhoto)}" alt="" style="max-width:100%; max-height:336px; object-fit:contain; display:block; margin:0 auto;">` : '<span style="font-size:11px; color:#94a3b8;">（無現場照片）</span>'}</td><td style="border:1px solid #0f172a; height:360px; text-align:center; vertical-align:middle; padding:10px; background:#fafafa;">${it.afterPhoto ? `<img src="${imageSource(it.afterPhoto)}" alt="" style="max-width:100%; max-height:336px; object-fit:contain; display:block; margin:0 auto;">` : '<div style="border:1.5px dashed #cbd5e1; padding:36px 14px; border-radius:8px; font-size:11px; color:#64748b;">待承攬商完成改善後<br>補附改善後佐證照片</div>'}</td></tr></table><div style="font-size:9.5px; color:#475569; line-height:1.55; padding:6px 8px; background:#f8fafc; border:1px solid #cbd5e1;"><strong>注意事項：</strong>請責任承攬商於限期改善日前確實完成改善，並將改善後照片回傳現場職安／工地主任覆核；如屬「重大（立即停工）」項目，未經複查合格前禁止復工。</div></div><div><table style="width:100%; border-collapse:collapse; font-size:10.5px;"><colgroup><col style="width:33.3%;"><col style="width:33.3%;"><col style="width:33.4%;"></colgroup><tr><th style="border:1px solid #0f172a; background:#f1f5f9; padding:5px 8px;">稽查人員</th><th style="border:1px solid #0f172a; background:#f1f5f9; padding:5px 8px;">承攬商／責任人簽認</th><th style="border:1px solid #0f172a; background:#f1f5f9; padding:5px 8px;">工地主任／複查結案</th></tr><tr><td style="border:1px solid #0f172a; height:72px; vertical-align:bottom; padding:6px 10px;"><div style="display:flex; justify-content:space-between; align-items:flex-end;"><span style="font-weight:700;">${escapeHtml(it.createdBy || '')}</span><span style="font-size:8.5px; color:#94a3b8;">簽章／日期</span></div></td><td style="border:1px solid #0f172a; height:72px; vertical-align:bottom; padding:6px 10px; text-align:right; font-size:8.5px; color:#94a3b8;">簽章／日期</td><td style="border:1px solid #0f172a; height:72px; vertical-align:bottom; padding:6px 10px;"><div style="display:flex; justify-content:space-between; align-items:flex-end;"><span style="font-weight:700; color:#047857;">${closed ? escapeHtml(it.closedBy || '') : ''}</span><span style="font-size:8.5px; color:#94a3b8;">${closed ? escapeHtml(it.closedAt || '') : '簽章／日期'}</span></div></td></tr></table><div style="display:flex; justify-content:space-between; font-size:8px; color:#64748b; margin-top:4px; font-family:monospace;"><span>單號：${escapeHtml(noticeNo)} ｜ ${escapeHtml(p.name || '')}</span><span>產出 ${stamp} ｜ 工安簽TBM</span></div></div></div>`;
    return {stage,noticeNo};
  }
  window.previewInspectionDraftA4=()=>{
    const source=window.getWorkbenchDocumentPreviewSource?.();
    if(!source||source.title!=='工安稽查缺失改善通知單')return;
    return openWorkPaperPreview(source.title,source.build,source.current);
  };
  window.downloadInspectionA4Pdf = async function (inspId,preview=false) {
    if (!window.isEnterprisePlanActive()) { showToast('此功能為企業版專屬。', 'warning'); return; }
    const p = getProj();
    const it = (ent.inspections || []).find((x) => x.id === inspId);
    if (!p || !it) { showToast('找不到該筆稽查缺失資料。', 'error'); return; }
    if (typeof html2canvas !== 'function' || !window.jspdf?.jsPDF) {
      showToast('PDF 元件尚未就緒，請稍後再試。', 'error');
      return;
    }
    if(preview){
      const uid=ent.user?.uid,email=ent.user?.email,current=()=>uid===ent.user?.uid&&email===ent.user?.email&&p.id===getProj()?.id&&window.isEnterprisePlanActive()&&!window.switchingWorkspace;
      return openWorkPaperPreview('工安稽查缺失改善通知單',()=>livePreviewPaperPages([...buildInspectionPaper(p,it).stage.children],false),current,()=>window.downloadInspectionA4Pdf(inspId));
    }
    showToast('正在產生 A4 缺失改善通知單 PDF…', 'info');
    const {stage,noticeNo}=buildInspectionPaper(p,it);
    document.body.appendChild(stage);
    try {
      const sheet = stage.firstElementChild;
      await Promise.all([...sheet.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));
      const canvas = await html2canvas(sheet, { scale: 2, backgroundColor: '#ffffff', useCORS: true });
      const pdf = new window.jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      addCanvasPaginatedToPdf(pdf, canvas, true, 0.92);
      canvas.width = canvas.height = 0;
      const blob = pdf.output('blob');
      const safeC = String(it.contractor || '承攬商').replace(/[\/:*?"<>|]/g, '').slice(0, 16);
      const filename = `${noticeNo}_${safeC}_缺失改善通知單.pdf`;
      if (typeof triggerBlobDownload === 'function') triggerBlobDownload(blob, filename);
      else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1500);
      }
      showToast('已產生 A4 缺失改善通知單 PDF！', 'success');
    } catch (e) {
      showToast('PDF 產生失敗：' + (e.message || e), 'error');
    } finally {
      stage.remove();
    }
  };
  window.exportEnterpriseRecordsCsv = function () {
    if (!requireDetails('records')) return;
    if (!window.isEnterprisePlanActive()) {
      showToast('此功能為企業版專屬。', 'warning');
      return;
    }
    const p = getProj();
    if (!p || !ent.records.length) {
      showToast('此專案目前尚無紀錄可匯出。', 'info');
      return;
    }
    const esc = (v) => {
      let s = String(v ?? '');
      if (/^[\t\r ]*[=+\-@]/.test(s) || /^[\t\r]/.test(s)) s = "'" + s;
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ['單號', '會議日期', '時間', '工程名稱', '作業地點', '承攬商', '主持人', '危害數', '對策數', '照片數', '實到人數', '簽名筆數', '人數待核對', '審核狀態', '送件人', '核備人'];
    const lines = [header.map(esc).join(',')];
    ent.records.forEach((r) => {
      const d = getEnterpriseMeetingData(r);
      const hazardsCnt = Array.isArray(d.hazards) ? d.hazards.length : (r.hazardsCount ?? '');
      const measuresCnt = Array.isArray(d.measures) ? d.measures.length : (r.measuresCount ?? '');
      const photosCnt = Array.isArray(d.photos) ? d.photos.length : (r.photosCount ?? 0);
      const attendance = recordAttendance(r);
      const statusText = r.status === 'approved' ? '已核備歸檔' : '待覆核';
      lines.push([
        r.displayDocNo || r.docNo || '',
        r.date || '',
        r.time || '',
        r.projectName || p.name || '',
        d.location || r.location || '',
        r.contractor || '',
        d.host || r.host || '',
        hazardsCnt,
        measuresCnt,
        photosCnt,
        attendance.people, attendance.entries, attendance.needsCheck ? "是" : "否",
        statusText,
        r.submittedBy || '',
        r.approvedBy || '',
      ].map(esc).join(','));
    });
    const csv = '\uFEFF' + lines.join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const d = new Date(), z = (n) => String(n).padStart(2, '0');
    const today = `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
    const safeName = String(p.name || '專案').replace(/[\/:*?"<>|]/g, '').slice(0, 24);
    const filename = `${safeName}_工安稽核總表_${today}.csv`;
    if (typeof triggerBlobDownload === 'function') triggerBlobDownload(blob, filename);
    else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    }
    showToast(`已匯出 ${ent.records.length} 筆稽核總表 CSV（Excel 可直接開啟）`, 'success');
  };
  window.renderEnterpriseWorkspace = renderEnterpriseWorkspace;

  window.addEventListener('DOMContentLoaded', () => {
    window.renderAccountPlanBadges();
    if (isGuest()) return;
    const j = new URLSearchParams(location.search).get('join');
    if (j) ent.pendingJoinCode = j.trim().toUpperCase();
    renderEnterpriseWorkspace();
    ensureFb();
  });
})();
