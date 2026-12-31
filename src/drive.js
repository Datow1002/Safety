// =========================================================================
// GOOGLE OAUTH 2.0 + PERSONAL GOOGLE DRIVE API v3
// =========================================================================
function isGasNativeMode() {
  return !!(window.google && window.google.script && window.google.script.run);
}
function getConfiguredOAuthClientId() {
  try {
    const s = localStorage.getItem(STORAGE_KEYS.OAUTH_CLIENT_ID);
    if (s && s.trim()) return s.trim();
  } catch (e) {}
  return EMBEDDED_OAUTH_CLIENT_ID.trim();
}
function isPersonalDriveConnected() {
  return !!(window.googleAuthState.accessToken && Date.now() < window.googleAuthState.expiresAt - 15000);
}
function getRememberedGoogleProfile() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.GOOGLE_PROFILE);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}
function saveGoogleAuthPersistence() {
  try {
    // OAuth bearer credentials stay in memory; remove legacy on-disk copies.
    sessionStorage.removeItem(STORAGE_KEYS.GOOGLE_AUTH);
    localStorage.removeItem(STORAGE_KEYS.GOOGLE_AUTH);
    if (window.googleAuthState.user?.email) {
      localStorage.setItem(
        STORAGE_KEYS.GOOGLE_PROFILE,
        JSON.stringify({
          email: window.googleAuthState.user.email,
          name: window.googleAuthState.user.name || '',
          picture: window.googleAuthState.user.picture || '',
          folderId: window.googleAuthState.folderId || null,
          folderUrl: window.googleAuthState.folderUrl || null,
          dbFileId: window.googleAuthState.dbFileId || null,
          rosterFileId: window.googleAuthState.rosterFileId || null,
        })
      );
    }
  } catch (e) {}
}
function restoreGoogleAuthFromStorage() {
  // Don't resurrect old bearer tokens, even if their local expiry has not passed.
  try { sessionStorage.removeItem(STORAGE_KEYS.GOOGLE_AUTH); } catch (_) {}
  try { localStorage.removeItem(STORAGE_KEYS.GOOGLE_AUTH); } catch (_) {}
  const rem = getRememberedGoogleProfile();
  if (rem?.email) {
    window.googleAuthState.user = { email: rem.email, name: rem.name, picture: rem.picture };
    window.googleAuthState.folderId = rem.folderId || null;
    window.googleAuthState.folderUrl = rem.folderUrl || null;
    window.googleAuthState.dbFileId = rem.dbFileId || null;
    window.googleAuthState.rosterFileId = rem.rosterFileId || null;
  }
  return false;
}
function scheduleSilentRefresh() {
  if (silentRefreshTimer) clearTimeout(silentRefreshTimer);
  if (!window.googleAuthState.expiresAt || isGasNativeMode()) return;
  silentRefreshTimer = setTimeout(
    () => trySilentGoogleReconnect(),
    Math.max(30000, window.googleAuthState.expiresAt - Date.now() - 300000)
  );
}

const LOCAL_OWNER_EMAIL_KEY = 'tbm_local_owner_email_v5';

function getLocalWorkspaceOwnerEmail() {
  try {
    return (localStorage.getItem(LOCAL_OWNER_EMAIL_KEY) || '').trim().toLowerCase();
  } catch (e) {
    return '';
  }
}

function setLocalWorkspaceOwnerEmail(email) {
  try {
    if (email) localStorage.setItem(LOCAL_OWNER_EMAIL_KEY, String(email).trim().toLowerCase());
    else localStorage.removeItem(LOCAL_OWNER_EMAIL_KEY);
  } catch (e) {}
}

async function resetLocalWorkspaceForAccountSwitch() {
  if (window.switchingWorkspace) return false;
  window.switchingWorkspace=true;
  try {
    if (typeof saveQueue!=='undefined') await saveQueue;
    return await clearPreviousWorkspace();
  } finally {window.switchingWorkspace=false;}
}
async function clearPreviousWorkspace() {
  window.dispatchEvent(new CustomEvent('safesite-clear-plan-drafts'));
  if (typeof cloudAutoSyncDebounce !== 'undefined') clearTimeout(cloudAutoSyncDebounce);
  if (typeof rosterAutoSyncDebounce !== 'undefined') clearTimeout(rosterAutoSyncDebounce);
  if (typeof openTbmIndexedDb === 'function') {
    try {
      const db = await openTbmIndexedDb();
      const idbOk = await new Promise((resolve) => {
        const tx = db.transaction('kv', 'readwrite');
        tx.objectStore('kv').clear();
        tx.oncomplete = () => {
          try {
            db.close();
          } catch (e) {}
          resolve(true);
        };
        tx.onerror = tx.onabort = () => {
          try {
            db.close();
          } catch (e) {}
          resolve(false);
        };
      });
      if (!idbOk) return false;
    } catch (e) {
      return false;
    }
  }
  try {
    [STORAGE_KEYS.BRAND, STORAGE_KEYS.CURRENT, STORAGE_KEYS.SAVED, STORAGE_KEYS.ROSTER, STORAGE_KEYS.UI_STATE, 'tbm_snapshot_v6', 'tbm_enterprise_active_project_v1'].forEach((k) => {
      if (k) localStorage.removeItem(k);
    });
    const extraKeys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.startsWith('tbm_dl_draft_') || k.startsWith('tbm_insp_draft_') || k.startsWith('safesite_plan_autosave_v1:') || k.startsWith('safesite_plan_emergency_preset_v1:'))) extraKeys.push(k);
    }
    extraKeys.forEach((k) => localStorage.removeItem(k));
    if (window.enterpriseState) {
      window.enterpriseState.selectedProjectId = '';
      window.enterpriseState.dailyLogDrafts = {};
      window.enterpriseState.inspectionDrafts = {};
      window.enterpriseState.fieldDraftErrors = {};
      window.enterpriseState.dailyLogPhotos = [];
      window.enterpriseState.inspDraftPhoto = '';
      window.enterpriseState.inspDraft = null;
      window.enterpriseState.dailyDraftScope = '';window.enterpriseState.inspectionDraftScope = '';
    }
  } catch (e) {
    return false;
  }
  window.cloudDrivePdfFiles=[];
  window.cloudDriveProjectFiles=[];
  window._pendingCloudAction=window._pendingCloudDoc=null;
  window.selectedSignerId='';
  if (typeof DEFAULT_BRAND_PROFILE!=='undefined') {
    window.brandProfile={...DEFAULT_BRAND_PROFILE};
    applyBrandProfileToUi();
  }
  window.savedMeetings = [];
  window.docRemovals=new Map();
  window.docRestores=new Set();
  resetRosterWorkspace();
  if (typeof createDefaultMeeting === 'function') {
    window.currentMeeting = createDefaultMeeting(true);
    syncFormFromCurrentMeeting();
  }
  return true;
}

async function finalizeGoogleAccountSignIn(user, accessToken, expiresAt, silentMode) {
  if (user.email !== window.googleAuthState.user?.email) {
    Object.assign(window.googleAuthState, { folderId: null, folderUrl: null, dbFileId: null, rosterFileId: null });
  }
  window.googleAuthState.accessToken = accessToken;
  window.googleAuthState.expiresAt = expiresAt;
  window.googleAuthState.user = user;
  setLocalWorkspaceOwnerEmail(user.email);
  moveRosterOwner(user.email);
  saveGoogleAuthPersistence();
  scheduleSilentRefresh();
  closeCommercialWelcomeModal(false);
  updateGoogleAccountUi();
  if (typeof window.syncEnterpriseAuthFromGoogleToken === 'function') {
    window.syncEnterpriseAuthFromGoogleToken(accessToken, user?.email).catch(() => {});
  }
  await pullFromCloudNow(silentMode);
  if (window.googleAuthState.user?.email!==user.email) return;
  if (!silentMode) showToast(`✅ 歡迎 ${window.googleAuthState.user?.name || ''}！已連結個人雲端硬碟`, 'success');
  const pending = window._pendingCloudAction;
  window._pendingCloudAction = null;
  if (window._pendingCloudDoc && window._pendingCloudDoc !== window.currentMeeting.docNo) return;
  window._pendingCloudDoc = null;
  const expected=window.currentMeeting;
  if (pending) setTimeout(()=>{
    if (expected!==window.currentMeeting || user.email!==window.googleAuthState.user?.email) return;
    if (pending==='uploadPdf') exportAndUploadPdfToDrive();
    else if (pending==='saveProject') saveCurrentProjectToDrive();
  },250);
}

function createGoogleTokenClient(clientId, silentMode) {
  const remembered = getRememberedGoogleProfile();
  const cfg = {
    client_id: clientId,
    scope:
      'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile',
    callback: async (resp) => {
      if (resp.error || !resp.access_token) {
        if (!silentMode) showToast('Google 登入未完成授權', 'error');
        return;
      }
      const pendingToken = resp.access_token;
      const pendingExpires = Date.now() + (resp.expires_in || 3500) * 1000;
      let user = null;
      try {
        const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${pendingToken}` },
        });
        if (!res.ok) throw new Error('無法確認帳號');
        user = await res.json();
        if (!user.email) throw Error('無法辨識使用者');
      } catch (e) {
        if (silentMode) return;
        signOutGoogleAccount();
        showToast('無法確認 Google 帳號，請重新登入。', 'error');
        return;
      }
      const prevOwner = getLocalWorkspaceOwnerEmail();
      const nextEmail = user.email.trim().toLowerCase();
      if (prevOwner && prevOwner !== nextEmail) {
        if (silentMode) return;
        openConfirmDialog(
          '偵測到切換 Google 帳號',
          `這台裝置目前保留「${prevOwner}」的本機紀錄。為避免個資與雲端紀錄混用，是否先清空本機紀錄，再以「${user.email}」登入並載入其雲端資料？（按取消將中止本次登入）`,
          async () => {
            const cleared = await resetLocalWorkspaceForAccountSwitch();
            if (!cleared) {
              showToast('無法清空原本機資料庫，已中止切換 Google 帳號，請關閉其他分頁或重整後再試。', 'error');
              return;
            }
            await finalizeGoogleAccountSignIn(user, pendingToken, pendingExpires, false);
          }
        );
        return;
      }
      await finalizeGoogleAccountSignIn(user, pendingToken, pendingExpires, silentMode);
    },
  };
  if (remembered?.email) cfg.hint = remembered.email;
  return window.google.accounts.oauth2.initTokenClient(cfg);
}

function signInWithGoogleAccount(forceSelectAccount = false) {
  if (isGasNativeMode()) {
    pullFromCloudNow(false);
    return;
  }
  if (window.location.protocol === 'file:') {
    showToast('請在 https:// 網址下開啟以使用 Google 雲端登入', 'error');
    return;
  }
  const clientId = getConfiguredOAuthClientId();
  if (!clientId) {
    showToast('尚未設定 Google 登入。', 'error');
    return;
  }
  if (!window.google?.accounts?.oauth2) {
    showToast('Google 登入元件載入中，請稍後再試（預覽環境限制時可於正式網域使用）', 'info');
    return;
  }
  try {
    const client = createGoogleTokenClient(clientId, false);
    const rem = getRememberedGoogleProfile();
    const opts = { prompt: forceSelectAccount ? 'select_account' : '' };
    if (!forceSelectAccount && rem?.email) opts.hint = rem.email;
    client.requestAccessToken(opts);
  } catch (e) {
    showToast('請於正式網址（如 GitHub Pages）進行 Google 登入', 'info');
  }
}

function trySilentGoogleReconnect() {
  if (isGasNativeMode()) return;
  const clientId = getConfiguredOAuthClientId();
  const rem = getRememberedGoogleProfile();
  if (!clientId || !rem?.email) return;
  let tries = 0;
  const t = setInterval(() => {
    tries++;
    if (window.google?.accounts?.oauth2) {
      clearInterval(t);
      try {
        createGoogleTokenClient(clientId, true).requestAccessToken({ prompt: 'none', hint: rem.email });
      } catch (e) {}
    } else if (tries > 10) clearInterval(t);
  }, 350);
}

function signOutGoogleAccount(silent = false) {
  if(!silent&&window.hasFieldDrafts?.()&&!confirm('登出將清除本帳號未歸檔的本機施工日誌、稽查、計畫書草稿及應變底稿；已明確儲存雲端的個人草稿可於重新登入後取回。未同步的本機變更會遺失。確定登出？'))return;
  forgetForeignNoticeQrTickets();
  clearTimeout(cloudAutoSyncDebounce);
  clearTimeout(rosterAutoSyncDebounce);
  window._pendingCloudAction = window._pendingCloudDoc = null;
  if (silentRefreshTimer) clearTimeout(silentRefreshTimer);
  window.googleAuthState = {
    accessToken: null,
    expiresAt: 0,
    user: null,
    folderId: null,
    folderUrl: null,
    dbFileId: null,
    rosterFileId: null,
  };
  window.cloudDrivePdfFiles = [];
  window.cloudDriveProjectFiles = [];
  try {
    sessionStorage.removeItem(STORAGE_KEYS.GOOGLE_AUTH);
    localStorage.removeItem(STORAGE_KEYS.GOOGLE_AUTH);
    localStorage.removeItem(STORAGE_KEYS.GOOGLE_PROFILE);
  } catch (e) {}
  try {
    if (window.firebase?.apps?.length && window.firebase.auth().currentUser) {
      window.firebase.auth().signOut().catch(() => {});
    }
  } catch (e) {}
  closeAccountPopover();
  updateGoogleAccountUi();
  renderDrivePdfFilesList();
  renderDriveProjectFilesList();
  if (!silent) showToast('已登出 Google 帳號', 'info');
}

// Keep the account label only when the full text fits without squeezing the company name.
function fitGoogleAccountHeader() {
  const pill = document.getElementById('googleUserHeaderPill');
  const name = document.getElementById('googleUserNameText');
  const brand = document.getElementById('headerBrandTitle');
  if (!pill || !name || !pill.getClientRects().length) return;
  name.classList.remove('hidden');
  const clipped = name.scrollWidth > name.clientWidth ||
    (brand && (brand.scrollWidth > brand.clientWidth || brand.getBoundingClientRect().height > parseFloat(getComputedStyle(brand).lineHeight)+1));
  name.classList.toggle('hidden', clipped);
  positionAccountPopover();
}

function updateGoogleAccountUi() {
  const isNative = isGasNativeMode() && window.gasNativeState.connected;
  const connected = isNative || isPersonalDriveConnected();
  const isFree = typeof window.isFreePlanActive === 'function' && window.isFreePlanActive();
  const user = isNative
    ? {
        name: (window.gasNativeState.email || '個人帳號').split('@')[0],
        email: window.gasNativeState.email,
        picture: '',
      }
    : window.googleAuthState.user;
  const folderUrl = isNative ? window.gasNativeState.folderUrl : window.googleAuthState.folderUrl;

  const signInBtn = document.getElementById('googleSignInHeaderBtn');
  const userPill = document.getElementById('googleUserHeaderPill');
  const avatar = document.getElementById('googleUserAvatar');
  const initial = document.getElementById('googleUserInitial');
  const nameText = document.getElementById('googleUserNameText');
  const exportDesc = document.getElementById('exportCloudStatusDesc');
  const exportLoginBtn = document.getElementById('exportQuickLoginBtn');
  const cabinetSub = document.getElementById('cabinetDriveSubtitle');
  const cabinetFolderBtn = document.getElementById('cabinetOpenDriveFolderBtn');

  if (connected && user) {
    signInBtn.classList.add('hidden');
    userPill.classList.remove('hidden');
    userPill.classList.add('flex');
    nameText.textContent = user.name || user.email || '個人帳號';
    userPill.setAttribute('aria-label', 'Google 帳號：' + nameText.textContent);
    userPill.title = nameText.textContent;
    if (user.picture) {
      avatar.src = user.picture;
      avatar.classList.remove('hidden');
      initial.classList.add('hidden');
    } else {
      avatar.classList.add('hidden');
      initial.classList.remove('hidden');
      initial.textContent = (user.name || user.email || 'G').charAt(0).toUpperCase();
    }
    fitGoogleAccountHeader();
    document.getElementById('popName').textContent = user.name || '個人帳號';
    document.getElementById('popEmail').textContent = user.email || '';
    const popDriveLink = document.getElementById('popDriveFolderLink');
    if (folderUrl) {
      if (popDriveLink) popDriveLink.href = folderUrl;
      cabinetFolderBtn.href = folderUrl;
      cabinetFolderBtn.classList.remove('hidden');
    } else {
      if (popDriveLink) popDriveLink.href = '#';
      cabinetFolderBtn.href = '#';
      cabinetFolderBtn.classList.add('hidden');
    }
    exportDesc.textContent = isFree
      ? '免費版僅提供本機匯出與分享（含浮水印）；升級 Pro／企業版解鎖雲端歸檔與檔案室。'
      : `已連結「${user.name} (${user.email})」的個人雲端硬碟`;
    exportLoginBtn.classList.add('hidden');
    cabinetSub.textContent = `個人資料夾：${PERSONAL_DRIVE_FOLDER_NAME}（${user.email || user.name}）`;
  } else {
    const popDriveLink = document.getElementById('popDriveFolderLink');
    if (popDriveLink) popDriveLink.href = '#';
    cabinetSub.textContent = '登入 Google 帳號後即可跨裝置同步專案與歷史 PDF。';
    signInBtn.classList.remove('hidden');
    userPill.classList.add('hidden');
    userPill.classList.remove('flex');
    if (isFree) {
      exportDesc.textContent = '免費版僅提供本機匯出與分享（含浮水印）；升級 Pro／企業版解鎖雲端歸檔與檔案室。';
      exportLoginBtn.classList.add('hidden');
    } else {
      exportDesc.textContent = '登入 Google 帳號後，一鍵將正式 A4 PDF 歸檔至個人雲端硬碟';
      exportLoginBtn.classList.remove('hidden');
    }
    cabinetFolderBtn.href = '#';
    cabinetFolderBtn.classList.add('hidden');
  }
}

async function driveApiFetch(url, options = {}) {
  const destination=new URL(url);
  if(destination.origin!=='https://www.googleapis.com' || destination.username || destination.password)throw Error('拒絕將 Google 登入憑證送往非授權網址');
  const token = window.googleAuthState.accessToken;
  const owner=window.googleAuthState.user?.email?.trim().toLowerCase();
  if (window.switchingWorkspace || !owner || owner!==getLocalWorkspaceOwnerEmail()) throw Error('帳號已切換，請重新整理。');
  if (!token) throw new Error('尚未登入 Google 帳號');
  const res = await fetch(
    url,
    Object.assign({}, options, { headers: Object.assign({ Authorization: `Bearer ${token}` }, options.headers || {}) })
  );
  if (window.switchingWorkspace || owner!==window.googleAuthState.user?.email?.trim().toLowerCase() || owner!==getLocalWorkspaceOwnerEmail() || !window.googleAuthState.accessToken) throw Error('登入狀態變更，請重新整理。');
  if (res.status===412) throw Error('雲端版本衝突，已停止覆寫。請先同步再重試。');
  if (res.status === 401) {
    window.googleAuthState.accessToken = null;
    saveGoogleAuthPersistence();
    updateGoogleAccountUi();
    throw new Error('登入憑證已過期，請重新登入');
  }
  if (!res.ok && !(res.status === 404 && url.includes('uploadType=multipart')))
    throw new Error('Google Drive HTTP ' + res.status);
  return res;
}

let inFlightDriveFolder = { owner: '', promise: null };
async function ensurePersonalDriveFolder() {
  const owner=window.googleAuthState.user?.email;
  const check=()=>{if (!owner || owner!==window.googleAuthState.user?.email) throw Error('登入帳號已切換。');};
  if (window.googleAuthState.folderId) return window.googleAuthState.folderId;
  if (inFlightDriveFolder.promise && inFlightDriveFolder.owner === owner) {
    return await inFlightDriveFolder.promise;
  }
  const job = (async () => {
    const q = encodeURIComponent(
      `mimeType='application/vnd.google-apps.folder' and name='${PERSONAL_DRIVE_FOLDER_NAME}' and trashed=false`
    );
    const sd = await (
      await driveApiFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,webViewLink)`)
    ).json();
    check();
    if (sd.files?.length > 0) {
      window.googleAuthState.folderId = sd.files[0].id;
      window.googleAuthState.folderUrl =
        sd.files[0].webViewLink || `https://drive.google.com/drive/folders/${sd.files[0].id}`;
      saveGoogleAuthPersistence();
      updateGoogleAccountUi();
      return window.googleAuthState.folderId;
    }
    const created = await (
      await driveApiFetch('https://www.googleapis.com/drive/v3/files?fields=id,webViewLink', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: PERSONAL_DRIVE_FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }),
      })
    ).json();
    check();
    window.googleAuthState.folderId = created.id;
    window.googleAuthState.folderUrl = created.webViewLink || `https://drive.google.com/drive/folders/${created.id}`;
    saveGoogleAuthPersistence();
    updateGoogleAccountUi();
    return created.id;
  })();
  inFlightDriveFolder = { owner, promise: job };
  try {
    return await job;
  } finally {
    if (inFlightDriveFolder.promise === job) inFlightDriveFolder = { owner: '', promise: null };
  }
}

function buildSafeDriveAppProperties(rawObj) {
  const out = {};
  const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  Object.keys(rawObj || {}).forEach((k) => {
    let v = String(rawObj[k] ?? '').trim();
    if (encoder) {
      while (v.length > 0 && encoder.encode(k + v).length > 118) v = v.slice(0, -1);
    } else v = v.slice(0, 30);
    out[k] = v;
  });
  return out;
}

function buildMultipartRelatedBody(metadataObj, fileBlob, fileMimeType) {
  const boundary = 'tbm_ky_boundary_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  const metaPart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadataObj)}\r\n--${boundary}\r\nContent-Type: ${fileMimeType}\r\n\r\n`;
  return {
    contentType: `multipart/related; boundary=${boundary}`,
    body: new Blob([metaPart, fileBlob, `\r\n--${boundary}--`]),
  };
}

async function uploadPdfToPersonalDriveOAuth(pdfBlob, filename, isRetry = false, report = {
  docNo: String(window.currentMeeting?.docNo || ''),
  contentRevision: computePdfArchiveRevision(window.currentMeeting),
}) {
  const owner=window.googleAuthState.user?.email;
  const folderId = await ensurePersonalDriveFolder();
  if(owner!==window.googleAuthState.user?.email) throw Error('已切換帳號，請重新匯出。');
  const mp = buildMultipartRelatedBody(
      {
      name: filename,
      parents: [folderId],
      mimeType: 'application/pdf',
      appProperties: {
        docNo: report.docNo,
        contentRevision: report.contentRevision,
        reportType: 'tbm-a4-pdf',
      },
    },
    pdfBlob,
    'application/pdf'
  );
  const res = await driveApiFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: { 'Content-Type': mp.contentType },
      body: mp.body,
    }
  );
  if (res.status === 404 && !isRetry) {
    window.googleAuthState.folderId = null;
    window.googleAuthState.folderUrl = null;
    saveGoogleAuthPersistence();
    return await uploadPdfToPersonalDriveOAuth(pdfBlob, filename, true, report);
  }
  if (!res.ok) throw new Error(`上傳 PDF 失敗 (HTTP ${res.status})`);
  return await res.json();
}

// Enterprise backup files are independent snapshots, never the live workspace DB.
async function uploadEnterpriseBackupToDrive(blob, filename, owner, current) {
  const check = () => {
    if (!current() || window.switchingWorkspace || !isPersonalDriveConnected() ||
        window.googleAuthState.user?.email?.trim().toLowerCase() !== owner ||
        getLocalWorkspaceOwnerEmail() !== owner)
      throw Error('請以相同 Google 帳號登入個人雲端，並保持目前專案。');
  };
  const privateFolder = async id => {
    check();
    const info = await (await driveApiFetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(id)+
      '?fields=id,mimeType,ownedByMe,shared,trashed')).json();
    check();
    if (info.id !== id || info.mimeType !== 'application/vnd.google-apps.folder' ||
        info.ownedByMe !== true || info.shared !== false || info.trashed !== false)
      throw Error('歸檔資料夾非本人私有或已共用，為保護簽名與工地資料，停止上傳。');
  };
  check();
  const root = await ensurePersonalDriveFolder();
  await privateFolder(root);
  const folderName = '企業專案完整備份';
  const escapedRoot = root.replace(/['\\]/g, c => '\\'+c);
  const q = encodeURIComponent("'" + escapedRoot + "' in parents and name='" + folderName +
    "' and mimeType='application/vnd.google-apps.folder' and trashed=false");
  const list = await (await driveApiFetch('https://www.googleapis.com/drive/v3/files?q='+q+
    '&fields=nextPageToken,files(id)&pageSize=2')).json();
  check();
  if (!Array.isArray(list.files) || list.nextPageToken || list.files.length > 1)
    throw Error('無法唯一確認備份資料夾，請檢查 Google Drive。');
  let folderId = list.files[0]?.id;
  if (!folderId) {
    const folder = await (await driveApiFetch('https://www.googleapis.com/drive/v3/files?fields=id', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({name:folderName,parents:[root],mimeType:'application/vnd.google-apps.folder'})
    })).json();
    check();
    folderId = folder.id;
  }
  if (!folderId) throw Error('無法建立備份資料夾。');
  await privateFolder(folderId);
  // A resumable session supports full snapshots with photos that exceed multipart limits.
  const session = await driveApiFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,size,parents,ownedByMe,shared', {
    method:'POST',headers:{'Content-Type':'application/json; charset=UTF-8','X-Upload-Content-Type':'application/json',
      'X-Upload-Content-Length':String(blob.size)},
    body:JSON.stringify({name:filename,parents:[folderId],mimeType:'application/json',
      appProperties:{reportType:filename.endsWith('-v5.json')?'tbm-enterprise-backup-v5':'tbm-enterprise-backup-v4'}})
  });
  check();
  const location = new URL(session.headers.get('Location') || '');
  if (location.origin !== 'https://www.googleapis.com' || location.username || location.password ||
      location.pathname !== '/upload/drive/v3/files' || !location.searchParams.get('upload_id'))
    throw Error('Google Drive 回傳的上傳網址不正確。');
  const response = await driveApiFetch(location.href, {method:'PUT', headers:{'Content-Type':'application/json'},body:blob});
  check();
  const saved = await response.json();
  check();
  if (!saved.id || saved.name !== filename || String(saved.size) !== String(blob.size) ||
      !saved.parents?.includes(folderId) || saved.ownedByMe !== true || saved.shared !== false)
    throw Error('無法確認雲端備份的完整性或私有權限。');
  return saved;
}

let cloudWriteQueue = Promise.resolve();
async function syncDatabaseToCloud(silent = true) {
  const owner = window.googleAuthState.user?.email;
  const write=()=>writeWorkspace(owner,silent,0);
  cloudWriteQueue = cloudWriteQueue.catch(()=>{}).then(()=>globalThis.navigator?.locks?.request
    ? navigator.locks.request('tbm-workspace-'+owner,write) : write());
  return cloudWriteQueue;
}
async function writeWorkspace(owner,silent,retryCount = 0) {
  const same = () => !window.switchingWorkspace && owner && window.googleAuthState.user?.email===owner && getLocalWorkspaceOwnerEmail()===owner.trim().toLowerCase();
  if (!same()) return;
  try {
    if (isPersonalDriveConnected()) {
      const folderId = await ensurePersonalDriveFolder();
      if (!same()) return;
      if (!window.googleAuthState.dbFileId) {
        const q = encodeURIComponent(`name='${PERSONAL_DB_FILENAME}' and '${folderId}' in parents and trashed=false`);
        const sd = await (
          await driveApiFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`)
        ).json();
        if (!same()) return;
        if (sd.files?.length>1) throw Error('有多份雲端工作區，請先核對檔案。');
        if (sd.files?.length > 0) window.googleAuthState.dbFileId = sd.files[0].id;
      }
      const file=window.googleAuthState.dbFileId;
      const media='https://www.googleapis.com/drive/v3/files/'+file;
      const version=async()=> {
        const v=(await (await driveApiFetch(media+'?fields=version')).json()).version;
        if (!v) throw Error('無法確認雲端版本，已停止寫入。');
        return v;
      };
      let tag,base,guard;
      if (file) {
        base=await version();
        if (!same()) return;
        const response=await driveApiFetch(media+'?alt=media');
        tag=response.headers?.get('ETag');
        const remote=await response.json();
        if (!same()) return;
        if (!Array.isArray(remote?.savedMeetings) || !remote.savedMeetings.every(validMeeting) || remote.meeting || remote.docNo || (remote.rosterOwner && remote.rosterOwner!==getLocalWorkspaceOwnerEmail()))
          throw Error('雲端資料格式或帳號不符。');
        if (remote.savedMeetings.length && !await storeBundle(remote,recoveryKey(getLocalWorkspaceOwnerEmail()))) throw Error('無法備份上一版，請確認本機儲存空間。');
        if (!same()) return;
        guard=await driveUpdateGuard(file,base,tag);
        if (file!==window.googleAuthState.dbFileId) throw Error('另一台裝置剛更新雲端，請重新同步。');
        if (!same()) return;
        mergeCloudDatabaseIntoLocal(remote,true);
        if (byId('rosterModal')?.classList.contains('flex')) renderRosterModalList();
        renderRosterChips();
        renderFullscreenRosterStrip();
      }
      const payload = {savedMeetings:window.savedMeetings,docRemovals:[...(window.docRemovals||[])],docRestores:[...(window.docRestores||[])], ...rosterSnapshot(),
        brandProfile:window.brandProfile || DEFAULT_BRAND_PROFILE, updatedAt:Date.now()};
      const jsonBlob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
      if (file) {
        const receipt=await driveApiFetch(
          `${guard.url}?uploadType=media&fields=id,version`,
          {
            method:guard.method,
            headers:{'Content-Type':'application/json','If-Match':guard.tag},
            body: jsonBlob,
          }
        );
        if (!same()) return;
        await verifyDriveWrite(receipt,base);
      } else {
        if (window.googleAuthState.dbFileId) {
          if (retryCount < 2) return await writeWorkspace(owner, silent, retryCount + 1);
          throw Error('雲端版本衝突，請重新同步。');
        }
        const mp = buildMultipartRelatedBody(
          { name: PERSONAL_DB_FILENAME, parents: [folderId], mimeType: 'application/json' },
          jsonBlob,
          'application/json'
        );
        const createRes = await driveApiFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
          method: 'POST',
          headers: { 'Content-Type': mp.contentType },
          body: mp.body,
        });
        if (!createRes.ok) throw new Error('Google Drive HTTP ' + createRes.status);
        const cd = await createRes.json();
        if (!same()) return;
        if (!cd.id) throw Error('雲端未回傳檔案 ID');
        if (cd.id) {
          window.googleAuthState.dbFileId = cd.id;
          saveGoogleAuthPersistence();
        }
      }
      if (!same()) return false;
      if (!silent) showToast('☁️ 已同步至個人雲端硬碟', 'success');
      return true;
    }
  } catch (e) {
    if (retryCount < 2 && String(e?.message || '').includes('HTTP 404')) {
      if (window.googleAuthState.dbFileId) window.googleAuthState.dbFileId = null;
      else {
        window.googleAuthState.folderId = null;
        window.googleAuthState.folderUrl = null;
      }
      saveGoogleAuthPersistence();
      return await writeWorkspace(owner, silent, retryCount + 1);
    }
    showToast('雲端同步失敗，請確認本機存檔。' + e.message, 'error');
    return false;
  }
}

async function listPersonalDrivePdfFiles() {
  const owner=window.googleAuthState.user?.email;
  if (!isPersonalDriveConnected()) return;
  const folderId = await ensurePersonalDriveFolder();
  const q = encodeURIComponent(`'${folderId}' in parents and mimeType='application/pdf' and trashed=false`);
  const data = await (
    await driveApiFetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&pageSize=30&fields=files(id,name,modifiedTime,webViewLink,size,appProperties)`
    )
  ).json();
  if (owner!==window.googleAuthState.user?.email) return;
  window.cloudDrivePdfFiles = data.files || [];
  renderDrivePdfFilesList();
}

async function listPersonalDriveProjectFiles() {
  const owner=window.googleAuthState.user?.email;
  if (!isPersonalDriveConnected()) return [];
  const folderId = await ensurePersonalDriveFolder();
  const q = encodeURIComponent(`'${folderId}' in parents and name contains '${PROJECT_FILE_PREFIX}' and trashed=false`);
  const data = await (
    await driveApiFetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&pageSize=50&fields=files(id,name,modifiedTime,webViewLink,appProperties)`
    )
  ).json();
  if (owner!==window.googleAuthState.user?.email) return;
  window.cloudDriveProjectFiles = data.files || [];
  renderDriveProjectFilesList();
  return window.cloudDriveProjectFiles;
}

const driveProjectSaves = new Map();
let lastProjectLoad=0;
async function saveCurrentProjectToDrive() {
  const m=window.currentMeeting;
  if (!m) return;
  const key=JSON.stringify([window.googleAuthState.user?.email,m.docNo]);
  if (driveProjectSaves.has(key)) return driveProjectSaves.get(key);
  const buttons=[...document.querySelectorAll('[onclick="saveCurrentProjectToDrive()"]')].filter(b=>!b.disabled);
  for (const button of buttons) { button.disabled=true; button.setAttribute('aria-busy','true'); }
  const saving=writeDriveProject().finally(()=>{
    driveProjectSaves.delete(key);
    for (const button of buttons) { button.disabled=false; button.removeAttribute('aria-busy'); }
  });
  driveProjectSaves.set(key,saving);
  return saving;
}
async function writeDriveProject() {
  const m = window.currentMeeting;
  if (!m) return;
  m.isDefaultUnmodified = false;
  if (!m.updatedAt) m.updatedAt = Date.now();
  persistAllStateImmediately(false);
  if (!isPersonalDriveConnected() && !isGasNativeMode()) {
    window._pendingCloudDoc = m.docNo;
    window._pendingCloudAction = 'saveProject';
    showToast('🔐 請先登入 Google 帳號，登入後將自動把專案存入雲端', 'info');
    signInWithGoogleAccount(false);
    return;
  }
  const owner=window.googleAuthState.user?.email;
  showToast('⏳ 正在儲存雲端專案...', 'info');
  try {
    const safeName =
      (m.projectName || '未命名工程')
        .replace(/[\\/:*?"<>|]/g, '')
        .trim()
        .slice(0, 24) || '未命名工程';
    const filename = `${PROJECT_FILE_PREFIX}${m.docNo}_${safeName}.json`;
    const payload = {
      type: 'tbm_project_v5',
      savedAt: Date.now(),
      meeting: JSON.parse(JSON.stringify(m)),
    };
    for (const key of ['workerRoster','deletedWorkerKeys','rosterRemoved','rosterOwner']) delete payload.meeting[key];
    const folderId = await ensurePersonalDriveFolder();
    if (owner!==window.googleAuthState.user?.email) return;
    let fileId = m.cloudProjectFileId || null;
    if (!fileId && m.docNo) {
      const doc = String(m.docNo).replaceAll('\\','\\\\').replaceAll("'", "\\'");
      const q = encodeURIComponent(`'${folderId}' in parents and trashed=false and mimeType='application/json' and appProperties has { key='docNo' and value='${doc}' }`);
      const matches = await (await driveApiFetch('https://www.googleapis.com/drive/v3/files?q='+q+'&fields=files(id)&pageSize=2')).json();
      if (owner!==window.googleAuthState.user?.email) return;
      if (matches.files?.length>1) throw Error('已有多份相同單號，請先在雲端專案選擇要更新的檔案。');
      if (matches.files?.length===1) {
        if (!confirm('雲端已有相同單號，確定以目前內容更新該份檔案？')) return;
        fileId=matches.files[0].id;
      }
    }
    let tag,base,guard;
    if (fileId) {
      const url='https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(fileId);
      const version=async()=> (await (await driveApiFetch(url+'?fields=version')).json()).version;
      base=await version();
      if (!base || owner!==window.googleAuthState.user?.email) throw Error('無法確認專案版本。');
      const response=await driveApiFetch(url+'?alt=media');
      const data=await response.json();
      tag=response.headers?.get('ETag');
      if (owner!==window.googleAuthState.user?.email) return;
      guard=await driveUpdateGuard(fileId,base,tag);
      if (owner!==window.googleAuthState.user?.email || m!==window.currentMeeting) return;
      const remote=data?.meeting || data;
      if (!validMeeting(remote) || remote.docNo!==m.docNo || Number(remote.updatedAt||0)>Number(m.updatedAt||0))
        throw Error('雲端專案較新或單號不符，請先載入專案核對。');
      payload.meeting=mergeMeetingPair(m,remote);
      for (const key of ['workerRoster','deletedWorkerKeys','rosterRemoved','rosterOwner']) delete payload.meeting[key];
    }
    if (m!==window.currentMeeting || owner!==window.googleAuthState.user?.email) return;
    const appProps = buildSafeDriveAppProperties({
      docNo: m.docNo,
      projectName: m.projectName || '未命名工程',
      date: m.date,
      location: m.location,
      signedCount: String(meetingAttendance(payload.meeting).people),
    });
    const jsonBlob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    let savedFile = null;
    if (fileId) {
      const metadata=guard.useV2 ? {
        title:filename,properties:Object.entries(appProps).map(([key,value])=>({key,value,visibility:'PRIVATE'}))
      } : {name:filename,appProperties:appProps};
      const mp=buildMultipartRelatedBody(metadata,jsonBlob,'application/json');
      const ur = await driveApiFetch(
        `${guard.url}?uploadType=multipart&fields=id,version`,
        {method:guard.method, headers:{'Content-Type':mp.contentType,'If-Match':guard.tag},body:mp.body}
      );
      if (!ur.ok) throw Error('原專案已移除或無法更新，請重新整理雲端清單。');
      savedFile = await verifyDriveWrite(ur,base);
      if (owner!==window.googleAuthState.user?.email) return;
    }
    if (!savedFile) {
      let targetFolderId = folderId;
      let mp = buildMultipartRelatedBody(
        { name: filename, parents: [targetFolderId], mimeType: 'application/json', appProperties: appProps },
        jsonBlob,
        'application/json'
      );
      let cr = await driveApiFetch(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name',
        { method: 'POST', headers: { 'Content-Type': mp.contentType }, body: mp.body }
      );
      if (cr.status === 404) {
        window.googleAuthState.folderId = null;
        window.googleAuthState.folderUrl = null;
        saveGoogleAuthPersistence();
        targetFolderId = await ensurePersonalDriveFolder();
        if (owner!==window.googleAuthState.user?.email) return;
        mp = buildMultipartRelatedBody(
          { name: filename, parents: [targetFolderId], mimeType: 'application/json', appProperties: appProps },
          jsonBlob,
          'application/json'
        );
        cr = await driveApiFetch(
          'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name',
          { method: 'POST', headers: { 'Content-Type': mp.contentType }, body: mp.body }
        );
      }
      if (!cr.ok) throw new Error(`建立雲端專案失敗 (HTTP ${cr.status})`);
      savedFile = await cr.json();
    }
    if (owner!==window.googleAuthState.user?.email) return;
    if (!savedFile?.id) throw Error('未取得檔案 ID，請核對雲端清單。');
    if (window.currentMeeting!==m) return;
    m.cloudProjectFileId = savedFile.id;
    const merged=mergeMeetingPair(payload.meeting,m);
    m.signatures=merged.signatures;
    m.deletedSignatureIds=merged.deletedSignatureIds;
    m.photos=merged.photos;
    m.photoIds=merged.photoIds;
    m.deletedPhotoIds=merged.deletedPhotoIds;
    refreshSyncedEvidence();
    renderSignedWorkersList();
    renderRosterChips();
    if (await persistAllStateImmediately(false)===false) throw Error('已上傳，本機存檔失敗，請檢查剩餘空間。');
    await listPersonalDriveProjectFiles();
    renderCloudProjectsModalList();
    showToast(`☁️ 專案「${m.projectName || formatDisplayDocNo(m.docNo)}」已存入雲端！`, 'success');
  } catch (e) {
    showToast('儲存專案失敗：' + (e.message || e), 'error');
  }
}

async function loadCloudProjectByFileId(fileId, goToSignTab = false) {
  const account=window.googleAuthState.user?.email;
  const request=++lastProjectLoad, source=window.currentMeeting;
  const active=()=>request===lastProjectLoad && account===window.googleAuthState.user?.email && !window.switchingWorkspace;
  showToast('⏳ 正在載入雲端專案...', 'info');
  try {
    const res = await driveApiFetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`);
    const data = await res.json();
    if (!active() || window.currentMeeting!==source) return;
    let meeting = data?.meeting || (data?.docNo ? data : null);
    if (!validMeeting(meeting)) throw new Error('此檔案缺少必要欄位或格式無法辨識');
    const before=window.currentMeeting;
    upsertCurrentIntoSavedList();
    const saved=window.savedMeetings;
    const local=saved.find(item=>item.docNo===meeting.docNo);
    if (local) meeting=mergeMeetingPair(meeting,local);
    const removed=[...(window.docRemovals||[])].filter(([id,entry])=>removalDoc(entry)===meeting.docNo && !window.docRestores?.has(id));
    if (removed.length && !confirm('這筆會議曾經刪除。確定從雲端專案還原？')) return;
    for (const [id] of removed) (window.docRestores ||= new Set()).add(id);
    for (const key of ['workerRoster','deletedWorkerKeys','rosterRemoved','rosterOwner']) delete meeting[key];
    meeting.cloudProjectFileId = fileId;
    meeting.isDefaultUnmodified = false;
    window.currentMeeting = meeting;
    syncFormFromCurrentMeeting();
    const ok=await persistAllStateImmediately(false);
    if (!active() || window.currentMeeting!==meeting) return;
    if (ok===false) {
      window.currentMeeting=before;
      window.savedMeetings=saved;
      for (const [id] of removed) window.docRestores.delete(id);
      syncFormFromCurrentMeeting();
      throw Error('本機存檔失敗，已返回原會議。');
    }
    closeCloudProjectsModal();
    switchTab(goToSignTab ? 2 : 1);
    showToast(`✅ 已載入專案：${meeting.projectName || formatDisplayDocNo(meeting.docNo)}`, 'success');
  } catch (e) {
    if (active()) showToast('讀取失敗：' + e.message, 'error');
  }
}

function confirmDeleteCloudProject(fileId, displayName) {
  openConfirmDialog('刪除雲端專案', `確定要從雲端硬碟刪除「${displayName}」嗎？`, async () => {
    try {
      await driveApiFetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, { method: 'DELETE' });
      window.cloudDriveProjectFiles = window.cloudDriveProjectFiles.filter((f) => f.id !== fileId);
      renderDriveProjectFilesList();
      renderCloudProjectsModalList();
      showToast(`已刪除：${displayName}`, 'info');
    } catch (e) {
      showToast('刪除失敗：' + e.message, 'error');
    }
  });
}

function openCloudProjectsModal() {
  const m = document.getElementById('cloudProjectsModal');
  m.classList.remove('hidden');
  m.classList.add('flex');
  renderCloudProjectsModalList();
  if (isPersonalDriveConnected()) refreshCloudProjectsList(true);
}
function closeCloudProjectsModal() {
  const m = document.getElementById('cloudProjectsModal');
  m.classList.add('hidden');
  m.classList.remove('flex');
}
async function refreshCloudProjectsList(silent = false) {
  if (!isPersonalDriveConnected()) {
    if (!silent) signInWithGoogleAccount(false);
    return;
  }
  await listPersonalDriveProjectFiles();
  renderCloudProjectsModalList();
  if (!silent) showToast('✅ 雲端專案清單已更新', 'success');
}

function buildCloudProjectCardsHtml(files, opts = {}) {
  if (!isPersonalDriveConnected()) {
    return `<div class="text-center py-6 space-y-3 bg-white rounded-xl border border-dashed border-slate-200">
            <p class="text-xs text-slate-500 px-3">登入 Google 帳號後，即可跨裝置同步專案與現場簽名資料。</p>
            <button type="button" onclick="signInWithGoogleAccount(false)" class="inline-flex items-center gap-2 bg-slate-900 text-white font-bold px-4 py-2 rounded-lg text-xs">立即登入 Google 帳號</button>
        </div>`;
  }
  if (!files || files.length === 0) {
    return '<div class="text-center py-6 text-xs text-slate-400 bg-white rounded-xl border border-dashed border-slate-200">尚無已儲存的雲端專案。</div>';
  }
  const q = opts.applyFilter ? (window.cabinetViewState?.query || '').toLowerCase() : '';
  const filtered = q
    ? files.filter((f) => {
        const props = f.appProperties || {};
        const mod = f.modifiedTime ? new Date(f.modifiedTime).toLocaleString('zh-TW', { hour12: false }) : '';
        const hay = [props.projectName, props.docNo, f.name, mod].filter(Boolean).join(' ').toLowerCase();
        return hay.includes(q);
      })
    : files;
  if (filtered.length === 0) {
    return '<div class="text-center py-6 text-xs text-slate-400 bg-white rounded-xl border border-dashed border-slate-200">查無符合條件的雲端專案。</div>';
  }
  const limit = opts.applyFilter ? window.cabinetViewState?.limits?.cloudProjects || 10 : filtered.length;
  const visible = filtered.slice(0, limit);
  return (
    '<div class="space-y-2">' +
    visible
      .map((f) => {
        const props = f.appProperties || {};
        const title = props.projectName || f.name.replace(PROJECT_FILE_PREFIX, '').replace(/\.json$/i, '');
        const mod = f.modifiedTime ? new Date(f.modifiedTime).toLocaleString('zh-TW', { hour12: false }) : '';
        return `
            <div class="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-white border border-slate-200">
                <div class="min-w-0 flex-1">
                    <div class="text-xs font-bold text-slate-900 truncate">${escapeHtml(title)}</div>
                    <div class="text-[0.78rem] text-slate-500 mt-0.5 tabular-nums">${escapeHtml(formatDisplayDocNo(props.docNo || ''))} ｜ 更新：${escapeHtml(mod)}</div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                    <button type="button" onclick="loadCloudProjectByFileId('${eventArg(f.id)}', true)" class="bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold px-3 py-1.5 rounded-lg text-xs">讀出簽名</button>
                    <button type="button" onclick="loadCloudProjectByFileId('${eventArg(f.id)}', false)" class="bg-slate-900 text-white font-semibold px-2.5 py-1.5 rounded-lg text-xs">編輯</button>
                    <button type="button" onclick="confirmDeleteCloudProject('${eventArg(f.id)}', '${eventArg(title)}')" class="text-slate-400 hover:text-rose-600 px-2 py-1.5 text-xs">✕</button>
                </div>
            </div>`;
      })
      .join('') +
    '</div>' +
    (opts.applyFilter ? buildCabinetPagerHtml('cloudProjects', visible.length, filtered.length) : '')
  );
}
function renderDriveProjectFilesList() {
  const el = document.getElementById('driveProjectFilesContainer');
  if (el) el.innerHTML = buildCloudProjectCardsHtml(window.cloudDriveProjectFiles, { applyFilter: true });
}
function renderCloudProjectsModalList() {
  const el = document.getElementById('cloudProjectsModalList');
  if (el) el.innerHTML = buildCloudProjectCardsHtml(window.cloudDriveProjectFiles, { applyFilter: false });
}

async function pullFromCloudNow(silent = false) {
  if (!isPersonalDriveConnected()) {
    if (!silent) signInWithGoogleAccount(false);
    return;
  }
  const owner=window.googleAuthState.user?.email;
  if (!silent) showToast('⏳ 正在同步 Google 雲端資料...', 'info');
  try {
    const folderId = await ensurePersonalDriveFolder();
    if (!owner || owner!==window.googleAuthState.user?.email || owner.trim().toLowerCase()!==getLocalWorkspaceOwnerEmail()) return;
    const q = encodeURIComponent(`name='${PERSONAL_DB_FILENAME}' and '${folderId}' in parents and trashed=false`);
    const sd = await (await driveApiFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`)).json();
    if (owner!==window.googleAuthState.user?.email) return;
    if (sd.files?.length>1) throw Error('有多份雲端工作區，請先核對檔案。');
    if (sd.files?.length > 0) {
      window.googleAuthState.dbFileId = sd.files[0].id;
      saveGoogleAuthPersistence();
      const cloudData = await (
        await driveApiFetch(`https://www.googleapis.com/drive/v3/files/${sd.files[0].id}?alt=media`)
      ).json();
      if (owner!==window.googleAuthState.user?.email) return;
      mergeCloudDatabaseIntoLocal(cloudData);
    }
    try {
      await pullRosterFromCloud(true, true);
    } catch (e) {
      console.warn('pullRosterFromCloud skipped:', e);
    }
    await listPersonalDriveProjectFiles();
    await listPersonalDrivePdfFiles();
    if (!silent) showToast('✅ 雲端同步完成！', 'success');
  } catch (e) {
    showToast('同步失敗：' + e.message, 'error');
  }
}

function signatureSyncId(sig) {
  return sig.id || 'legacy-'+sha256HexSync(JSON.stringify([sig.name,sig.contractor,sig.time,sig.signatureDataUrl]));
}
// A media response may lack a usable strong validator. Use a matching v2
// metadata / upload pair in that case. Never downgrade to an unconditional write.
async function driveUpdateGuard(file,base,mediaTag) {
  const id=encodeURIComponent(file);
  const strong=t=>typeof t==='string' && /^"[^"\r\n]+"$/.test(t);
  const useV2=!strong(mediaTag);
  const meta=await (await driveApiFetch('https://www.googleapis.com/drive/'+
    (useV2?'v2':'v3')+'/files/'+id+'?fields='+(useV2?'etag,version':'version'))).json();
  const tag=useV2?meta.etag:mediaTag;
  if (!base || meta.version!==base || !strong(tag)) throw Error('雲端版本衝突或缺少版本標記，已停止覆寫。請先同步再重試。');
  return {
    url:'https://www.googleapis.com/upload/drive/'+(useV2?'v2':'v3')+'/files/'+id,
    method:useV2?'PUT':'PATCH',tag,useV2
  };
}
async function verifyDriveWrite(response,base) {
  const result=await response.json();
  if (!result?.id || !/^\d+$/.test(String(result.version)) || !/^\d+$/.test(String(base)))
    throw Error('雲端寫入結果無法確認，請先核對雲端版本。');
  if (BigInt(result.version)<=BigInt(base))
    throw Error('雲端版本衝突，可能有裝置同時寫入。請保留本機紀錄並核對雲端版本。');
  return result;
}
function removalDoc(value) { return typeof value==='string'?value:value.docNo; }
// Photos are immutable. Older records only stored data URLs, so derive the
// same ID offline on every device, even if two legacy slots contain one image.
function meetingPhotoIds(m) {
  const photos = m.photos || [];
  if (m.photoIds != null) {
    if (!Array.isArray(m.photoIds) || m.photoIds.length !== photos.length ||
        new Set(m.photoIds).size !== photos.length ||
        m.photoIds.some(id => typeof id !== 'string' || !id))
      throw Error('照片識別資料不一致，請先核對兩端紀錄。');
    return [...m.photoIds];
  }
  const occurrences = new Map();
  return photos.map(src => {
    const key = sha256HexSync(src);
    const n = occurrences.get(key) || 0;
    occurrences.set(key, n + 1);
    return 'legacy-photo-' + key + '-' + n;
  });
}

function mergeMeetingPhotos(a, b) {
  const removed = new Set();
  const images = new Map();
  const orders = [];
  for (const m of [a,b]) {
    if (m.deletedPhotoIds != null && (!Array.isArray(m.deletedPhotoIds) ||
        m.deletedPhotoIds.some(id => typeof id !== 'string' || !id)))
      throw Error('照片刪除紀錄異常，已停止同步。');
    for (const id of m.deletedPhotoIds || []) removed.add(id);
    const order = meetingPhotoIds(m);
    orders.push(order);
    order.forEach((id,i) => {
      if (images.has(id) && images.get(id) !== m.photos[i])
        throw Error('同一張照片有不同內容，請先核對兩端紀錄。');
      images.set(id,m.photos[i]);
    });
  }
  for (const id of removed) images.delete(id);
  if (images.size > 2)
    throw Error('兩端合計超過 2 張照片，已暫停同步。請先分別匯出 PDF 備份，再移除不需要的照片後重試。');
  const ids = [...images.keys()];
  // Preserve an existing complete ordering. Break ties for concurrent additions.
  const full = orders.filter(order => order.length === ids.length && order.every(id => images.has(id)));
  const photoIds = full.length && full.every(order => order[0] === full[0][0]) ? full[0] : ids.sort();
  return {photos:photoIds.map(id => images.get(id)), photoIds, deletedPhotoIds:[...removed].sort()};
}

function refreshSyncedEvidence() {
  if (typeof renderSitePhotosPreview === 'function') renderSitePhotosPreview();
  if (window.activeTab === 3 || window.isPcSplitMode) renderA4Report();
}

function mergeMeetingPair(prev,m) {
  prev=structuredClone(prev);
  m=structuredClone(m);
  if (!validMeeting(prev) || !validMeeting(m) || prev.docNo!==m.docNo) throw Error('專案單號或資料不符，已停止覆寫。');
  const [old,next]=Number(prev.updatedAt||0)>Number(m.updatedAt||0)?[m,prev]:[prev,m];
  const deleted=new Set([...(old.deletedSignatureIds||[]),...(next.deletedSignatureIds||[])]);
  const signatures=new Map();
  const conflict=()=>{throw Error('單號 '+m.docNo+' 的告知內容或簽名有衝突，已暫停同步。請先保留兩端紀錄並核對。')};
  if (old.relayKey && old.relayPublished!==false && next.relayKey && (old.relayKey!==next.relayKey || old.relayRevision!==next.relayRevision)) conflict();
  if (briefingKey(old)!==briefingKey(next) &&
      ((old.updatedAt||0)===(next.updatedAt||0) || (old.relayKey && old.relayPublished!==false) || (old.signatures||[]).some(s=>!deleted.has(signatureSyncId(s))))) conflict();
  for (const sig of [...(old.signatures||[]),...(next.signatures||[])]) {
    const id=signatureSyncId(sig);
    if (deleted.has(id)) continue;
    const prior=signatures.get(id);
    if (prior && (prior.signatureDataUrl!==sig.signatureDataUrl || prior.name!==sig.name || prior.contractor!==sig.contractor || (prior.workerId && sig.workerId && prior.workerId!==sig.workerId))) conflict();
    // A new sign-in advances the meeting timestamp, not every worker's role.
    const merged = prior?.workerId && !sig.workerId ? {...sig,workerId:prior.workerId} : sig;
    if (prior) {
      const previous = prior.roleRevision ?? 0;
      const incoming = sig.roleRevision ?? 0;
      if (![previous, incoming].every(v => Number.isSafeInteger(v) && v >= 0)) conflict();
      if (previous === incoming && previous > 0 && prior.role !== sig.role) conflict();
      if (previous > incoming) {
        merged.role = prior.role;
        merged.roleRevision = previous;
      }
    }
    signatures.set(id, merged);
  }
  const result={...next,...mergeMeetingPhotos(old,next),signatures:[...signatures.values()],deletedSignatureIds:[...deleted]};
  if (old.relayKey && old.relayPublished!==false && !next.relayKey && next.relayPublished===undefined) {
    for (const k of ['relayKey','relayRevision','relayExpiresAt','relayBasis','relayPublished','relayProtocol','relayOwnerUid']) result[k]=old[k];
  }
  return result;
}
function reconcileWorkspace(data) {
  if (!data || data.meeting || data.docNo || !Array.isArray(data.savedMeetings) ||
      (data.rosterOwner && data.rosterOwner!==getLocalWorkspaceOwnerEmail()) ||
      !data.savedMeetings.every(validMeeting)) throw Error('雲端資料格式或帳號不符，已停止寫入。');
  const removals=new Map([...(window.docRemovals||[]),...(data.docRemovals||[])]);
  const restores=new Set([...(window.docRestores||[]),...(data.docRestores||[])]);
  const removed=new Set();
  const candidates=[...window.savedMeetings,...data.savedMeetings];
  for (const [id,entry] of removals) {
    if (restores.has(id)) continue;
    const doc=removalDoc(entry);
    const versions = new Map((entry.roleVersions || []).map(([id,revision,role]) => [id,{revision,role}]));
    const changed=candidates.some(m=>m.docNo===doc && (
      (typeof entry!=='string' && Number(m.updatedAt||0)>entry.updatedAt) ||
      (Array.isArray(entry.seenPhotos) && meetingPhotoIds(m).some(id => !entry.seenPhotos.includes(id))) ||
      (m.signatures || []).some(sig => {
        const id = signatureSyncId(sig);
        if (!entry.seen?.includes(id)) return true;
        const seen = versions.get(id);
        const revision = sig.roleRevision ?? 0;
        return seen && (revision > seen.revision ||
          (revision === seen.revision && (sig.role || '') !== seen.role));
      })
    ));
    if (changed) {
      restores.add(id);
      showToast('單號 '+doc+' 有其他裝置的更新，已保留會議，請重新確認。','info');
    } else removed.add(doc);
  }
  const rows=new Map();
  for (const m of [...structuredClone(window.savedMeetings),...data.savedMeetings]) {
    if (!validMeeting(m)) throw Error("本機會議格式不符，已停止同步。");
    if (removed.has(m.docNo)) continue;
    const prev=rows.get(m.docNo);
    if (!prev) {rows.set(m.docNo,m); continue;}
    rows.set(m.docNo,mergeMeetingPair(prev,m));
  }
  const current=window.currentMeeting;
  window.docRemovals=removals;
  window.docRestores=restores;
  window.savedMeetings=[...rows.values()].sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
  if (removed.has(current.docNo)) window.currentMeeting=createDefaultMeeting(true);
  else if (rows.has(current.docNo)) {
    const merged=rows.get(current.docNo);
    if (briefingKey(merged)===briefingKey(current)) {
      for (const key of Object.keys(current)) if (!(key in merged)) delete current[key];
      Object.assign(current,structuredClone(merged));
    }
    else window.currentMeeting=structuredClone(merged);
  }
}
function recoveryKey(owner) {return 'tbm_previous_cloud_'+owner;}
async function restoreMissingMeetings() {
  const owner=getLocalWorkspaceOwnerEmail();
  if (!owner || owner!==window.googleAuthState.user?.email?.trim().toLowerCase()) return;
  const copy=await readIdbValue(recoveryKey(owner));
  if (owner!==getLocalWorkspaceOwnerEmail() || owner!==window.googleAuthState.user?.email?.trim().toLowerCase()) return;
  const missing=copy?.savedMeetings?.filter(m=>validMeeting(m) && !window.savedMeetings.some(x=>x.docNo===m.docNo));
  if (!missing?.length) return showToast('本機上一版雲端備份沒有可補回的會議。','info');
  if (!confirm('從本機上一版雲端備份補回 '+missing.length+' 筆缺少的會議？含已刪除的紀錄，不覆蓋現有會議，下次同步會一併上傳。')) return;
  // Do not expose restored rows or cancellation markers to cloud sync before local commit.
  if (window.restoringMeetings) return;
  const previous=window.savedMeetings;
  const staged={savedMeetings:[...previous,...missing],docRestores:new Set(window.docRestores||[])};
  for (const [id,doc] of window.docRemovals||[]) {
    if (missing.some(m=>m.docNo===removalDoc(doc))) staged.docRestores.add(id);
  }
  window.restoringMeetings=true;
  try {
    const ok=await persistAllStateImmediately(false,true,staged);
    if (owner!==getLocalWorkspaceOwnerEmail() || owner!==window.googleAuthState.user?.email?.trim().toLowerCase()) return;
    if (window.savedMeetings!==previous) return showToast('會議已更新，請重新核對還原清單。','info');
    if (!ok) return showToast('還原未完成，請確認本機儲存空間後重試。','error');
    window.savedMeetings=staged.savedMeetings;
    window.docRestores=staged.docRestores;
    if (typeof renderSavedRecordsList==='function') renderSavedRecordsList();
    renderQuickHistoryDropdown();
    updateKpiDashboardStrip();
    showToast('已補回本機，下一次上傳時同步。','info');
  } finally {window.restoringMeetings=false;}
}
function mergeCloudDatabaseIntoLocal(cloudData,writing=false) {
  if (!cloudData || cloudData.meeting || cloudData.docNo) return;
  if (cloudData.rosterOwner && cloudData.rosterOwner!==getLocalWorkspaceOwnerEmail()) throw Error('雲端帳號不符');
  const before=window.currentMeeting;
  if (cloudData.savedMeetings!==undefined) reconcileWorkspace(cloudData);
  mergeRoster(cloudData);
  if (cloudData.brandProfile && typeof cloudData.brandProfile === 'object') {
    const cloudTs = Number(cloudData.brandProfile.updatedAt || 0);
    const localTs = Number(window.brandProfile?.updatedAt || 0);
    const localIsDefault =
      !window.brandProfile?.logoDataUrl && window.brandProfile?.name === DEFAULT_BRAND_PROFILE.name;
    if (
      cloudTs > localTs ||
      (localIsDefault &&
        (cloudData.brandProfile.logoDataUrl || cloudData.brandProfile.name !== DEFAULT_BRAND_PROFILE.name))
    ) {
      window.brandProfile = { ...DEFAULT_BRAND_PROFILE, ...cloudData.brandProfile };
      try {
        localStorage.setItem(STORAGE_KEYS.BRAND, JSON.stringify(window.brandProfile));
      } catch (e) {}
      applyBrandProfileToUi();
    }
  }
  if (!writing || briefingKey(before)!==briefingKey(window.currentMeeting) || before.docNo!==window.currentMeeting.docNo) syncFormFromCurrentMeeting();
  else { renderSignedWorkersList(); refreshSyncedEvidence(); }
  persistAllStateImmediately(false,true);
}

function renderDrivePdfFilesList() {
  updateKpiDashboardStrip();
  const el = document.getElementById('drivePdfFilesContainer');
  if (!el) return;
  if (!isPersonalDriveConnected()) {
    el.innerHTML =
      '<div class="text-center py-6 text-xs text-slate-400">登入 Google 帳號後，已歸檔的A4 PDF 將自動顯示於此。</div>';
    return;
  }
  if (window.cloudDrivePdfFiles.length === 0) {
    el.innerHTML =
      '<div class="text-center py-6 text-xs text-slate-400">尚無已歸檔 PDF，請至「3. 報表歸檔」上傳。</div>';
    return;
  }
  const q = (window.cabinetViewState?.query || '').toLowerCase();
  const filtered = q
    ? window.cloudDrivePdfFiles.filter((f) => {
        const mod = f.modifiedTime ? new Date(f.modifiedTime).toLocaleString('zh-TW', { hour12: false }) : '';
        return `${f.name || ''} ${mod}`.toLowerCase().includes(q);
      })
    : window.cloudDrivePdfFiles;
  if (filtered.length === 0) {
    el.innerHTML = '<div class="text-center py-6 text-xs text-slate-400">查無符合條件的已歸檔 PDF。</div>';
    return;
  }
  const limit = window.cabinetViewState?.limits?.cloudPdfs || 10;
  const visible = filtered.slice(0, limit);
  el.innerHTML =
    '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">' +
    visible
      .map(
        (f) => `
        <a href="${escapeHtml(f.webViewLink || '#')}" target="_blank" rel="noopener noreferrer" class="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 transition">
            <div class="flex items-center gap-2.5 min-w-0">
                <i class="fa-solid fa-file-pdf text-rose-600 text-lg shrink-0"></i>
                <div class="min-w-0">
                    <div class="text-xs font-bold text-slate-900 truncate">${escapeHtml(f.name)}</div>
                    <div class="text-[0.72rem] text-slate-500 tabular-nums">${f.modifiedTime ? new Date(f.modifiedTime).toLocaleString('zh-TW', { hour12: false }) : ''}</div>
                </div>
            </div>
            <i class="fa-solid fa-arrow-up-right-from-square text-xs text-slate-400 shrink-0"></i>
        </a>
    `
      )
      .join('') +
    '</div>' +
    buildCabinetPagerHtml('cloudPdfs', visible.length, filtered.length);
}

function callGasNativeServer(fnName, arg) {
  return new Promise((resolve, reject) =>
    window.google.script.run.withSuccessHandler(resolve).withFailureHandler(reject)[fnName](arg)
  );
}

// =========================================================================
// ACCOUNT MENU
// =========================================================================
function positionAccountPopover() {
  const row=document.querySelector('#hostMainHeader > div:first-child');
  const pop=document.getElementById('accountPopover');
  if(row && pop && !pop.classList.contains('hidden')) pop.style.setProperty('--account-popover-top', Math.ceil(row.getBoundingClientRect().bottom+8)+'px');
}
function toggleAccountPopover(e) {
  if (e) e.stopPropagation();
  document.getElementById('accountPopover').classList.toggle('hidden');
  positionAccountPopover();
}
function closeAccountPopover() {
  document.getElementById('accountPopover').classList.add('hidden');
}
function openCommercialWelcomeModal() {
  const m = document.getElementById('commercialWelcomeModal');
  m.classList.remove('hidden');
  m.classList.add('flex');
}
function closeCommercialWelcomeModal(remember = true) {
  const m = document.getElementById('commercialWelcomeModal');
  m.classList.add('hidden');
  m.classList.remove('flex');
  if (remember) {
    try {
      sessionStorage.setItem(STORAGE_KEYS.WELCOME_DISMISSED, '1');
    } catch (e) {}
  }
}

window.syncGoogleDriveFromFirebaseResult = async function (fbResult) {
  try {
    const accessToken = fbResult?.credential?.accessToken;
    const fbUser = fbResult?.user;
    if (!accessToken || !fbUser?.email) return false;
    const nextEmail = String(fbUser.email).trim().toLowerCase();
    if (isPersonalDriveConnected() && String(window.googleAuthState.user?.email || '').toLowerCase() === nextEmail) {
      return true;
    }
    const prevOwner = getLocalWorkspaceOwnerEmail();
    if (prevOwner && prevOwner !== nextEmail) {
      return false;
    }
    const user = {
      email: fbUser.email,
      name: fbUser.displayName || fbUser.email,
      picture: fbUser.photoURL || '',
    };
    await finalizeGoogleAccountSignIn(user, accessToken, Date.now() + 3300 * 1000, true);
    return true;
  } catch (e) {
    console.warn('Sync Drive from Firebase skipped:', e);
    return false;
  }
};
// ==================== Independent Personal Roster Cloud Sync ====================
let rosterWriteQueue = Promise.resolve();
let lastRosterPullAt = 0;

function scheduleRosterCloudSync(delayMs = 500) {
  if (typeof isPersonalDriveConnected !== 'function' || !isPersonalDriveConnected()) return;
  if (window.switchingWorkspace) return;
  if (typeof clearTimeout === 'function' && rosterAutoSyncDebounce) clearTimeout(rosterAutoSyncDebounce);
  if (typeof setTimeout !== 'function') {
    syncRosterToCloud(true);
    return;
  }
  rosterAutoSyncDebounce = setTimeout(() => {
    rosterAutoSyncDebounce = null;
    syncRosterToCloud(true);
  }, delayMs);
}

async function syncRosterToCloud(silent = true) {
  const owner = window.googleAuthState?.user?.email;
  const write = () => writePersonalRoster(owner, silent, 0);
  rosterWriteQueue = rosterWriteQueue
    .catch(() => {})
    .then(() =>
      globalThis.navigator?.locks?.request ? navigator.locks.request('tbm-roster-' + owner, write) : write()
    );
  return rosterWriteQueue;
}

async function writePersonalRoster(owner, silent, retryCount = 0) {
  const same = () =>
    !window.switchingWorkspace &&
    owner &&
    window.googleAuthState?.user?.email === owner &&
    getLocalWorkspaceOwnerEmail() === owner.trim().toLowerCase();
  if (!same()) return false;
  if (!isPersonalDriveConnected()) return false;
  try {
    const folderId = await ensurePersonalDriveFolder();
    if (!same()) return false;
    const fname = typeof PERSONAL_ROSTER_FILENAME === 'string' ? PERSONAL_ROSTER_FILENAME : 'TBM_PERSONAL_ROSTER_V1.json';
    if (!window.googleAuthState.rosterFileId) {
      const q = encodeURIComponent(`name='${fname}' and '${folderId}' in parents and trashed=false`);
      const sd = await (
        await driveApiFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&fields=files(id)`)
      ).json();
      if (!same()) return false;
      if (sd.files?.length > 0) {
        window.googleAuthState.rosterFileId = sd.files[0].id;
        saveGoogleAuthPersistence();
      }
    }
    const file = window.googleAuthState.rosterFileId;
    let base, guard;
    if (file) {
      const media = 'https://www.googleapis.com/drive/v3/files/' + file;
      const vMeta = await (await driveApiFetch(media + '?fields=version')).json();
      if (!same()) return false;
      base = vMeta?.version;
      if (!base) throw Error('無法確認名冊雲端版本，已停止寫入。');
      const response = await driveApiFetch(media + '?alt=media');
      const tag = response.headers?.get('ETag');
      const remote = await response.json();
      if (!same()) return false;
      if (remote?.meeting || remote?.docNo || (remote?.rosterOwner && remote.rosterOwner !== getLocalWorkspaceOwnerEmail())) {
        throw Error('雲端名冊格式或帳號不符。');
      }
      guard = await driveUpdateGuard(file, base, tag);
      if (file !== window.googleAuthState.rosterFileId || !same()) return false;
      mergeRoster(remote, true);
    }
    const payload = {
      schema: 'tbm_roster_v1',
      ...rosterSnapshot(),
      updatedAt: Date.now(),
    };
    const jsonBlob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    if (file) {
      const receipt = await driveApiFetch(`${guard.url}?uploadType=media&fields=id,version`, {
        method: guard.method,
        headers: { 'Content-Type': 'application/json', 'If-Match': guard.tag },
        body: jsonBlob,
      });
      if (!same()) return false;
      await verifyDriveWrite(receipt, base);
    } else {
      if (window.googleAuthState.rosterFileId) {
        if (retryCount < 2) return await writePersonalRoster(owner, silent, retryCount + 1);
        throw Error('雲端版本衝突，請重新同步。');
      }
      const mp = buildMultipartRelatedBody(
        { name: fname, parents: [folderId], mimeType: 'application/json' },
        jsonBlob,
        'application/json'
      );
      const createRes = await driveApiFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
        method: 'POST',
        headers: { 'Content-Type': mp.contentType },
        body: mp.body,
      });
      if (!createRes.ok) throw new Error('Google Drive HTTP ' + createRes.status);
      const cd = await createRes.json();
      if (!same()) return false;
      if (!cd?.id) throw Error('雲端未回傳名冊檔案 ID');
      window.googleAuthState.rosterFileId = cd.id;
      saveGoogleAuthPersistence();
    }
    if (typeof updateRosterContractorSuggestions === 'function') updateRosterContractorSuggestions();
    if (typeof renderRosterChips === 'function') renderRosterChips();
    if (typeof renderFullscreenRosterStrip === 'function') renderFullscreenRosterStrip();
    if (typeof byId === 'function' && byId('rosterModal')?.classList?.contains('flex') && typeof renderRosterModalList === 'function') {
      renderRosterModalList();
    }
    lastRosterPullAt = Date.now();
    return true;
  } catch (e) {
    if (retryCount < 2 && String(e?.message || '').includes('HTTP 404')) {
      if (window.googleAuthState.rosterFileId) window.googleAuthState.rosterFileId = null;
      else {
        window.googleAuthState.folderId = null;
        window.googleAuthState.folderUrl = null;
      }
      saveGoogleAuthPersistence();
      return await writePersonalRoster(owner, silent, retryCount + 1);
    }
    if (retryCount < 1 && /412|版本衝突/.test(String(e?.message || ''))) {
      return await writePersonalRoster(owner, silent, retryCount + 1);
    }
    console.warn('Personal roster cloud sync error:', e);
    if (!silent && typeof showToast === 'function') {
      showToast('常用名單同步失敗：' + (e?.message || '未知錯誤'), 'error');
    }
    return false;
  }
}

async function pullRosterFromCloud(silent = true, force = false, isRetry = false) {
  if (typeof isPersonalDriveConnected !== 'function' || !isPersonalDriveConnected()) return false;
  if (window.switchingWorkspace) return false;
  const owner = window.googleAuthState?.user?.email;
  const same = () =>
    !window.switchingWorkspace &&
    owner &&
    window.googleAuthState?.user?.email === owner &&
    getLocalWorkspaceOwnerEmail() === owner.trim().toLowerCase();
  if (!same()) return false;
  if (!force && !isRetry && Date.now() - lastRosterPullAt < 8000) return false;
  await rosterWriteQueue.catch(() => {});
  if (!same()) return false;
  lastRosterPullAt = Date.now();
  try {
    const folderId = await ensurePersonalDriveFolder();
    if (!same()) return false;
    const fname = typeof PERSONAL_ROSTER_FILENAME === 'string' ? PERSONAL_ROSTER_FILENAME : 'TBM_PERSONAL_ROSTER_V1.json';
    let fileId = window.googleAuthState.rosterFileId;
    if (!fileId) {
      const q = encodeURIComponent(`name='${fname}' and '${folderId}' in parents and trashed=false`);
      const sd = await (
        await driveApiFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&fields=files(id)`)
      ).json();
      if (!same()) return false;
      if (sd.files?.length > 0) {
        fileId = sd.files[0].id;
        window.googleAuthState.rosterFileId = fileId;
        saveGoogleAuthPersistence();
      }
    }
    if (!fileId) {
      if (Array.isArray(window.workerRoster) && window.workerRoster.length > 0) {
        scheduleRosterCloudSync(300);
      }
      return false;
    }
    const res = await driveApiFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`);
    if (!same()) return false;
    const remote = await res.json();
    if (!same()) return false;
    if (!remote || remote.meeting || remote.docNo || (remote.rosterOwner && remote.rosterOwner !== getLocalWorkspaceOwnerEmail())) {
      return false;
    }
    const remoteChangedAt = new Map();
    for (const w of Array.isArray(remote.workerRoster) ? remote.workerRoster : []) {
      if (!w) continue;
      remoteChangedAt.set(w.workerId || rosterKey(w), Number(w.changedAt) || 0);
    }
    const remoteRemovedAt = new Map();
    for (const [k, ts] of Object.entries(remote.rosterRemoved || {})) {
      remoteRemovedAt.set(k, Number(ts) || 0);
    }
    mergeRoster(remote, true);
    const localHasNewer =
      (window.workerRoster || []).some((w) => {
        const k = w?.workerId || rosterKey(w);
        return !remoteChangedAt.has(k) || (Number(w?.changedAt) || 0) > remoteChangedAt.get(k);
      }) ||
      (typeof rosterRemoved !== 'undefined' &&
        rosterRemoved instanceof Map &&
        [...rosterRemoved.entries()].some(([k, ts]) => !remoteRemovedAt.has(k) || (Number(ts) || 0) > remoteRemovedAt.get(k)));
    if (localHasNewer) {
      scheduleRosterCloudSync(300);
    }
    if (typeof updateRosterContractorSuggestions === 'function') updateRosterContractorSuggestions();
    if (typeof renderRosterChips === 'function') renderRosterChips();
    if (typeof renderFullscreenRosterStrip === 'function') renderFullscreenRosterStrip();
    if (typeof byId === 'function' && byId('rosterModal')?.classList?.contains('flex') && typeof renderRosterModalList === 'function') {
      renderRosterModalList();
    }
    return true;
  } catch (e) {
    if (!isRetry && String(e?.message || '').includes('HTTP 404')) {
      window.googleAuthState.rosterFileId = null;
      saveGoogleAuthPersistence();
      return await pullRosterFromCloud(silent, true, true);
    }
    console.warn('Pull personal roster failed:', e);
    if (!silent && typeof showToast === 'function') {
      showToast('拉取常用名單失敗：' + (e?.message || '未知錯誤'), 'error');
    }
    return false;
  }
}

if (typeof document !== 'undefined' && typeof window !== 'undefined' && typeof document.addEventListener === 'function') {
  const refreshRosterOnReturn = () => {
    if (document.visibilityState && document.visibilityState !== 'visible') return;
    if (typeof isPersonalDriveConnected === 'function' && isPersonalDriveConnected()) {
      pullRosterFromCloud(true, false).catch(() => {});
    }
  };
  document.addEventListener('visibilitychange', refreshRosterOnReturn);
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('focus', refreshRosterOnReturn);
  }
}
