// =========================================================================
// PRODUCTION & CLOUD CONFIGURATION
// =========================================================================
const EMBEDDED_OAUTH_CLIENT_ID = '583085277230-aunf7v5bis3pbs0o8up53uoumn6diuqn.apps.googleusercontent.com';

const EMBEDDED_REMOTE_RELAY_URL = 'https://safety-22a43-default-rtdb.asia-southeast1.firebasedatabase.app';

const PERSONAL_DRIVE_FOLDER_NAME = '工安工具箱會議_個人歸檔';
const PERSONAL_DB_FILENAME = 'TBM_PERSONAL_DB_V5.json';
const PERSONAL_ROSTER_FILENAME = 'TBM_PERSONAL_ROSTER_V1.json';
const PROJECT_FILE_PREFIX = 'TBM專案_';

const STORAGE_KEYS = {
  CURRENT: 'tbm_current_meeting_v5',
  SAVED: 'tbm_saved_meetings_v5',
  ROSTER: 'tbm_worker_roster_v5',
  UI_STATE: 'tbm_ui_state_v5',
  BRAND: 'tbm_brand_profile_v6',
  OAUTH_CLIENT_ID: 'tbm_oauth_client_id_v5',

  GOOGLE_AUTH: 'tbm_google_auth_v5',
  GOOGLE_PROFILE: 'tbm_google_profile_v5',
  WELCOME_DISMISSED: 'tbm_welcome_dismissed_v5',
  FONT_SCALE: 'tbm_user_font_scale_v5',

  VOICE_PREFS: 'tbm_voice_prefs_v6',
};

const DEFAULT_BRAND_PROFILE = {
  name: '工安簽TBM',
  subtitle: '職業安全衛生管理紀錄 ・ 勤前教育暨危害因素告知單 (TBM-KY)',
  logoDataUrl: '',
  defaultContractor: '',
  defaultHost: '',
  selectedTrades: ['general', 'hvac'],
};

// TBM-KY hazard presets loaded from src/presets.js (SPECIALTY_HAZARD_PRESETS + BASE_HAZARD_PRESETS)

const DEFAULT_PRE_CHECKS = [
  '無飲酒/精神狀態良好',
  '作業許可證已核准張貼',
  '機具電動工具檢查合格',
  '逃生與滅火器位置已告知',
];

const DEFAULT_WORKERS = [];
const LEGACY_DEMO_WORKER_NAMES = new Set(['王大明', '林志豪', '張家瑋', 'NGUYEN VAN AN']);

const PASS_AROUND_DECLARATIONS = {
  zh: {
    langCode: 'zh-TW',
    title: '作業安全與危害因素告知確認書',
    body: '本人已參加今日工具箱會議（TBM-KY），充分了解今日作業之潛在危害因素、安全防範對策與個人防護具穿戴規定。本人承諾作業期間確實遵守安全規範、不飲酒、不違規操作，如發現危險立即通報。',
  },
  vi: {
    langCode: 'vi-VN',
    title: 'XÁC NHẬN THÔNG BÁO MỐI NGUY HIỂM AN TOÀN LAO ĐỘNG',
    body: 'Tôi đã tham gia cuộc họp an toàn hôm nay và hiểu rõ các mối nguy hiểm tiềm ẩn, biện pháp phòng ngừa cũng như quy định đeo thiết bị bảo hộ cá nhân (PPE). Tôi cam kết tuân thủ nghiêm ngặt quy định an toàn trong suốt quá trình làm việc.',
  },
  id: {
    langCode: 'id-ID',
    title: 'PERNYATAAN KESELAMATAN KERJA & IDENTIFIKASI BAHAYA',
    body: 'Saya telah mengikuti rapat keselamatan kerja hari ini dan memahami seluruh potensi bahaya, langkah pencegahan, serta kewajiban penggunaan Alat Pelindung Diri (APD). Saya berjanji mematuhi peraturan keselamatan selama bekerja.',
  },
  en: {
    langCode: 'en-US',
    title: 'WORKPLACE HAZARD BRIEFING & SAFETY ACKNOWLEDGEMENT',
    body: "I have attended today's Toolbox Meeting (TBM-KY) and fully understand the potential hazards, safety countermeasures, and PPE requirements. I commit to following all safety rules strictly throughout the work shift.",
  },
};

// =========================================================================
// GLOBAL STATE
// =========================================================================
window.brandProfile = { ...DEFAULT_BRAND_PROFILE };
window.currentMeeting = null;
window.savedMeetings = [];
window.workerRoster = [];
window.activeTab = 1;
window.isPcSplitMode = false;
window.currentPassAroundLang = 'zh';
window.fullscreenInkColor = '#0f172a';
window.cloudDrivePdfFiles = [];
window.cloudDriveProjectFiles = [];
window._savedScrollY = 0;
window._isInModalGuestPreview = false;

window.googleAuthState = {
  accessToken: null,
  expiresAt: 0,
  user: null,
  folderId: null,
  folderUrl: null,
  dbFileId: null,
  rosterFileId: null,
};
window.gasNativeState = { connected: false, email: '', folderUrl: '' };

let toastTimer = null;
let confirmCallback = null;
let silentRefreshTimer = null;
let cloudAutoSyncDebounce = null;
let rosterAutoSyncDebounce = null;

window._pendingCloudAction = null;

// =========================================================================
// WHITE-LABEL BRAND MANAGEMENT
// =========================================================================
function loadBrandProfile() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.BRAND);
    if (raw) {
      const parsed = JSON.parse(raw);
      window.brandProfile = Object.assign({}, DEFAULT_BRAND_PROFILE, parsed || {});
    }
  } catch (e) {}
  applyBrandProfileToUi();
}

function applyBrandProfileToUi() {
  const bp = window.brandProfile || DEFAULT_BRAND_PROFILE;
  const title = bp.name || DEFAULT_BRAND_PROFILE.name;
  document.title = `${title}｜工安危害告知與工具箱會議系統`;

  const hTitle = document.getElementById('headerBrandTitle');
  const gTitle = document.getElementById('guestBrandHeaderTitle');
  const wTitle = document.getElementById('welcomeBrandHeading');
  const pTitle = document.getElementById('guestPoweredByBrand');
  if (hTitle) hTitle.textContent = title;
  if (gTitle) gTitle.textContent = `${title}｜工安危害告知`;
  if (wTitle) wTitle.textContent = title;
  if (pTitle) pTitle.textContent = title;

  const setLogoPair = (imgId, iconId) => {
    const img = document.getElementById(imgId);
    const icon = document.getElementById(iconId);
    if (!img || !icon) return;
    if (imageSource(bp.logoDataUrl)) {
      img.src = bp.logoDataUrl;
      img.classList.remove('hidden');
      img.style.display = '';
      icon.classList.add('hidden');
      icon.style.display = 'none';
    } else {
      img.removeAttribute('src');
      img.classList.add('hidden');
      img.style.display = 'none';
      icon.classList.remove('hidden');
      icon.style.display = '';
    }
  };
  setLogoPair('headerBrandLogoImg', 'headerBrandDefaultIcon');
  setLogoPair('guestBrandLogoImg', 'guestBrandDefaultIcon');
  setLogoPair('brandLogoPreviewImg', 'brandLogoPreviewIcon');
  fitGoogleAccountHeader();
}

let brandSettingsDraft = null;

function applyBrandPreviewOnly(logoDataUrl) {
  const img = document.getElementById('brandLogoPreviewImg');
  const icon = document.getElementById('brandLogoPreviewIcon');
  if (!img || !icon) return;
  if (imageSource(logoDataUrl)) {
    img.src = logoDataUrl;
    img.classList.remove('hidden');
    img.style.display = '';
    icon.classList.add('hidden');
    icon.style.display = 'none';
  } else {
    img.removeAttribute('src');
    img.classList.add('hidden');
    img.style.display = 'none';
    icon.classList.remove('hidden');
    icon.style.display = '';
  }
}

function openBrandSettingsModal() {
  const bp = window.brandProfile || DEFAULT_BRAND_PROFILE;
  brandSettingsDraft = {
    logoDataUrl: bp.logoDataUrl || '',
    selectedTrades: Array.isArray(bp.selectedTrades) ? bp.selectedTrades.slice() : ['general', 'hvac'],
  };
  document.getElementById('brandNameInput').value = bp.name || '';
  document.getElementById('brandSubtitleInput').value = bp.subtitle || '';
  document.getElementById('brandDefaultContractorInput').value = bp.defaultContractor || '';
  document.getElementById('brandDefaultHostInput').value = bp.defaultHost || '';
  applyBrandProfileToUi();
  applyBrandPreviewOnly(brandSettingsDraft.logoDataUrl);
  renderBrandTradeOptions();
  highlightFontScaleOption();
  updateBrandCloudSyncNotice();
  const m = document.getElementById('brandSettingsModal');
  m.classList.remove('hidden');
  m.classList.add('flex');
}

function closeBrandSettingsModal() {
  brandSettingsDraft = null;
  applyBrandProfileToUi();
  const m = document.getElementById('brandSettingsModal');
  m.classList.add('hidden');
  m.classList.remove('flex');
}

function handleBrandLogoUpload(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  const targetDraft = brandSettingsDraft;
  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      if (targetDraft && brandSettingsDraft !== targetDraft) return;
      const maxDim = 240;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(20, Math.round(img.width * scale));
      c.height = Math.max(20, Math.round(img.height * scale));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const dataUrl = c.toDataURL('image/png');
      if (brandSettingsDraft) {
        brandSettingsDraft.logoDataUrl = dataUrl;
        applyBrandPreviewOnly(dataUrl);
      } else {
        window.brandProfile.logoDataUrl = dataUrl;
        applyBrandProfileToUi();
      }
      showToast('已載入公司 Logo，請點「儲存並套用」生效', 'info');
    };
    img.onerror = () => showToast('無法讀取照片，請選擇 JPG 或 PNG。', 'error');
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function clearBrandLogo() {
  if (brandSettingsDraft) {
    brandSettingsDraft.logoDataUrl = '';
    applyBrandPreviewOnly('');
  } else {
    window.brandProfile.logoDataUrl = '';
    applyBrandProfileToUi();
  }
  showToast('已恢復預設工安圖示，請點「儲存並套用」生效', 'info');
}

function updateBrandCloudSyncNotice() {
  const txt = document.getElementById('brandCloudSyncText');
  if (!txt) return;
  if (isPersonalDriveConnected()) {
    const email = window.googleAuthState?.user?.email ? `（${window.googleAuthState.user.email}）` : '';
    txt.textContent = `已連線個人 Google 雲端${email}：按下儲存後，公司抬頭、Logo 與預設欄位將自動存成 JSON 同步至您的雲端硬碟。`;
  } else {
    txt.textContent =
      '登入個人 Google 帳號後，您的公司抬頭、識別標誌與預設人員將自動存成 JSON 備份於您各自的雲端硬碟，換裝置登入即自動同步。';
  }
}


function renderBrandTradeOptions() {
  const grid = document.getElementById('brandTradeOptionsGrid');
  if (!grid || typeof TRADE_CATEGORIES === 'undefined') return;
  const active = new Set(
    brandSettingsDraft?.selectedTrades
      ? brandSettingsDraft.selectedTrades
      : typeof getActiveTradeIds === 'function'
        ? getActiveTradeIds()
        : ['general', 'hvac']
  );
  grid.innerHTML = TRADE_CATEGORIES.map((t) => {
    const on = active.has(t.id);
    return `<button type="button" onclick="toggleBrandTradeOption('${t.id}')" aria-pressed="${on}" class="py-2 px-2.5 rounded-xl text-xs font-bold border transition flex items-center justify-center gap-1.5 ${
      on
        ? 'bg-slate-900 border-slate-900 text-white shadow-sm'
        : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-400'
    }"><i class="fa-solid ${t.icon} ${on ? 'text-amber-400' : 'text-slate-400'}"></i><span>${escapeHtml(t.label)}</span></button>`;
  }).join('');
}

function toggleBrandTradeOption(tradeId) {
  const current = new Set(
    brandSettingsDraft?.selectedTrades
      ? brandSettingsDraft.selectedTrades
      : typeof getActiveTradeIds === 'function'
        ? getActiveTradeIds()
        : ['general', 'hvac']
  );
  if (current.has(tradeId)) {
    if (current.size <= 1) return showToast('請至少保留 1 個工程題庫類別。', 'info');
    current.delete(tradeId);
  } else {
    current.add(tradeId);
  }
  if (brandSettingsDraft) brandSettingsDraft.selectedTrades = Array.from(current);
  else window.brandProfile.selectedTrades = Array.from(current);
  renderBrandTradeOptions();
}

function saveBrandSettings() {
  window.brandProfile.name = document.getElementById('brandNameInput').value.trim() || DEFAULT_BRAND_PROFILE.name;
  window.brandProfile.subtitle =
    document.getElementById('brandSubtitleInput').value.trim() || DEFAULT_BRAND_PROFILE.subtitle;
  window.brandProfile.defaultContractor = document.getElementById('brandDefaultContractorInput').value.trim();
  window.brandProfile.defaultHost = document.getElementById('brandDefaultHostInput').value.trim();
  if (brandSettingsDraft) {
    window.brandProfile.logoDataUrl = brandSettingsDraft.logoDataUrl;
    window.brandProfile.selectedTrades = brandSettingsDraft.selectedTrades.slice();
  }
  window.brandProfile.updatedAt = Date.now();

  try {
    localStorage.setItem(STORAGE_KEYS.BRAND, JSON.stringify(window.brandProfile));
  } catch (e) {}
  brandSettingsDraft = null;
  applyBrandProfileToUi();
  if (typeof renderHazardPresetsGrid === 'function') renderHazardPresetsGrid();

  let meetingPopulated = false;
  if (window.currentMeeting && !window.currentMeeting.signatures.length) {
    if (!window.currentMeeting.contractor && window.brandProfile.defaultContractor) {
      window.currentMeeting.contractor = window.brandProfile.defaultContractor;
      const cInp = document.getElementById('inputContractor');
      if (cInp) cInp.value = window.currentMeeting.contractor;
      const scInp = document.getElementById('signerContractorInput');
      if (scInp && !scInp.value) scInp.value = window.currentMeeting.contractor;
      meetingPopulated = true;
    }
    if (!window.currentMeeting.host && window.brandProfile.defaultHost) {
      window.currentMeeting.host = window.brandProfile.defaultHost;
      const hInp = document.getElementById('inputHost');
      if (hInp) hInp.value = window.currentMeeting.host;
      meetingPopulated = true;
    }
    if (meetingPopulated) {
      window.currentMeeting.isDefaultUnmodified = false;
      if (typeof persistAllStateImmediately === 'function') persistAllStateImmediately(false);
    }
  }

  updateKpiDashboardStrip();
  if (window.activeTab === 3 || window.isPcSplitMode) renderA4Report();
  closeBrandSettingsModal();

  if (isPersonalDriveConnected()) {
    syncDatabaseToCloud(true);
    showToast('已套用品牌設定，正在嘗試同步。', 'info');
  } else {
    showToast('✅ 已套用公司品牌與偏好設定（登入 Google 後將自動備份至個人雲端）', 'success');
  }
}

function highlightFontScaleOption() {
  let current = 'auto';
  try {
    current = localStorage.getItem(STORAGE_KEYS.FONT_SCALE) || 'auto';
  } catch (e) {}
  ['auto', 'lg', 'xl', 'xxl'].forEach((id) => {
    const btn = document.getElementById(`fontOpt-${id}`);
    if (!btn) return;
    btn.className =
      id === current
        ? 'py-2 rounded-xl text-xs font-bold border-2 border-slate-900 bg-slate-900 text-white'
        : 'py-2 rounded-xl text-xs font-semibold border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100';
  });
}

function selectFontScaleFromModal(modeId) {
  applyUserFontScale(modeId);
  highlightFontScaleOption();
}

// =========================================================================
// UTILITIES
// =========================================================================
function getLocalDateString(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getLocalTimeString(d = new Date()) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function formatDisplayDocNo(docNo) {
  const raw = String(docNo || '').trim();
  const match = raw.match(/^(TBM-\d{8}-)([A-Za-z0-9]{4})[A-Za-z0-9]{4,}$/);
  return match ? `${match[1]}${match[2].toUpperCase()}` : raw;
}

function createDefaultMeeting(isFreshBlank = false) {
  const dateStr = getLocalDateString();
  const timeStr = getLocalTimeString();
  const pin = generateMeetingKey();
  const bp = window.brandProfile || DEFAULT_BRAND_PROFILE;
  return {
    docNo: `TBM-${dateStr.replace(/-/g, '')}-${pin}`,
    pin: pin,
    projectName: '',
    location: '',
    date: dateStr,
    time: timeStr,
    weather: '',
    contractor: bp.defaultContractor || '',
    host: bp.defaultHost || '',
    workSummary: '',
    selectedPresets: [],
    hazards: [],
    measures: [],
    ppe: [],
    preChecks: [],
    notApplicable: [],
    notes: '',
    photos: [],
    signatures: [],
    updatedAt: isFreshBlank ? 0 : Date.now(),
    isDefaultUnmodified: isFreshBlank,
  };
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(msg, type = 'info') {
  const container = document.getElementById('toastContainer');
  const box = document.getElementById('toastBox');
  const msgEl = document.getElementById('toastMessage');
  if (!container || !box || !msgEl) return;
  msgEl.textContent = msg;
  const styles = {
    success: 'bg-emerald-700 text-white border-emerald-500',
    warning: 'bg-amber-600 text-white border-amber-400',
    error: 'bg-rose-700 text-white border-rose-500',
    info: 'bg-slate-900 text-white border-slate-700',
  };
  box.className = `flex items-center justify-between gap-3 px-4 py-3 rounded-2xl shadow-xl border text-xs font-bold ${styles[type] || styles.info}`;
  container.style.display = 'block';
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 2600);
}

function hideToast() {
  const container = document.getElementById('toastContainer');
  if (container) container.style.display = 'none';
}

function openConfirmDialog(title, message, onConfirm) {
  document.getElementById('confirmDialogTitle').textContent = title;
  document.getElementById('confirmDialogMessage').textContent = message;
  confirmCallback = onConfirm;
  const modal = document.getElementById('confirmDialogModal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

// All draft destruction is two explicit decisions, never implied by closing an editor.
function confirmDraftDeletion(title, detail, finalDetail='確認後無法復原此草稿；正式紀錄不受影響。'){
  return confirm('第 1／2 階段｜'+title+'\n'+detail+'\n要繼續嗎？') &&
    confirm('第 2／2 階段｜最後確認\n'+finalDetail+'\n確定執行？');
}
function draftDeleteButton(kind,id,label='刪除草稿'){
  return '<button type="button" class="draft-delete-btn" title="'+escapeHtml(label)+'" aria-label="'+escapeHtml(label)+'" onclick="deleteProjectDraft(\''+eventArg(kind)+'\',\''+eventArg(id)+'\')">×</button>';
}

function resolveConfirmDialog(accepted) {
  const modal = document.getElementById('confirmDialogModal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  const cb = confirmCallback;
  confirmCallback = null;
  if (accepted && typeof cb === 'function') cb();
}

function autoResizeTextarea(el) {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${Math.max(44, el.scrollHeight + 2)}px`;
}

function autoResizeAllTextareas() {
  autoResizeTextarea(document.getElementById('inputWorkSummary'));
  autoResizeTextarea(document.getElementById('inputNotes'));
}

const FONT_SCALE_MODES = [
  { id: 'auto', label: '標準', mult: 1.0 },
  { id: 'lg', label: '加大', mult: 1.2 },
  { id: 'xl', label: '特大', mult: 1.35 },
  { id: 'xxl', label: '超大', mult: 1.5 },
];

function detectDeviceDynamicTypeScale() {
  try {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed; visibility:hidden; pointer-events:none; font:-apple-system-body;';
    probe.textContent = 'A';
    document.body.appendChild(probe);
    const px = parseFloat(window.getComputedStyle(probe).fontSize) || 0;
    document.body.removeChild(probe);
    const isAppleMobile =
      /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (isAppleMobile && px > 0) {
      const ratio = Math.min(1.4, Math.max(1.06, px / 16));
      document.documentElement.style.setProperty('--device-font-scale', ratio.toFixed(3));
      return;
    }
  } catch (e) {}
  const isSmallScreen = window.innerWidth <= 640;
  document.documentElement.style.setProperty('--device-font-scale', isSmallScreen ? '1.06' : '1');
}

function applyUserFontScale(modeId) {
  const mode = FONT_SCALE_MODES.find((m) => m.id === modeId) || FONT_SCALE_MODES[0];
  document.documentElement.style.setProperty('--user-font-scale', String(mode.mult));
  document.documentElement.dataset.fontScale=mode.id;
  fitGoogleAccountHeader();
  try {
    localStorage.setItem(STORAGE_KEYS.FONT_SCALE, mode.id);
  } catch (e) {}
  requestAnimationFrame(() => {
    autoResizeAllTextareas();
    if (window.activeTab === 3 || window.isPcSplitMode) fitA4PreviewToScreen();
  });
}

function initDeviceFontScaling() {
  detectDeviceDynamicTypeScale();
  let savedMode = 'auto';
  try {
    savedMode = localStorage.getItem(STORAGE_KEYS.FONT_SCALE) || 'auto';
  } catch (e) {}
  applyUserFontScale(savedMode);
}

async function copyTextSafe(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  ta.style.fontSize = '16px';
  document.body.appendChild(ta);
  try {
    ta.focus({ preventScroll: true });
  } catch {}
  ta.select();
  try {
    ta.setSelectionRange(0, ta.value.length);
  } catch {}
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {}
  ta.remove();
  if (!copied) showToast('瀏覽器未允許複製，請手動選取文字。', 'error');
  return copied;
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  if (document.body) document.body.appendChild(a);
  a.click();
  if (a.parentNode) a.parentNode.removeChild(a);
  if (typeof setTimeout === 'function' && typeof URL.revokeObjectURL === 'function') {
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
}

// =========================================================================
// MULTI-LAYER AUTO-SAVE
// =========================================================================

function openTbmIndexedDb() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) return reject(new Error('No IDB'));
    const req = indexedDB.open('TbmKyStorageDB_V5', 1);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function meetingDedupeKey(m) {
  if (!m || typeof m.docNo !== 'string') return '';
  const doc = m.docNo.trim();
  const tailMatch = doc.match(/^TBM-\d{8}-([A-Za-z0-9]+)$/);
  if (tailMatch && tailMatch[1]) return 'PIN:' + tailMatch[1].toLowerCase();
  if (m.pin && String(m.pin).trim()) return 'PIN:' + String(m.pin).trim().toLowerCase();
  return 'DOC:' + doc.toLowerCase();
}

function dedupeSavedMeetings(list) {
  const map = new Map();
  (Array.isArray(list) ? list : []).forEach((m) => {
    if (!m || typeof m.docNo !== 'string' || !m.docNo.trim()) return;
    const key = meetingDedupeKey(m);
    const ex = map.get(key);
    if (!ex) {
      map.set(key, m);
      return;
    }
    const mTs = Number(m.updatedAt || 0);
    const exTs = Number(ex.updatedAt || 0);
    if (mTs > exTs || (mTs === exTs && (m.signatures?.length || 0) > (ex.signatures?.length || 0))) {
      map.set(key, m);
    }
  });
  return Array.from(map.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

function upsertCurrentIntoSavedList() {
  if (!window.currentMeeting || window.currentMeeting.isDefaultUnmodified) return;
  const copy = structuredClone(window.currentMeeting);
  const copyKey = meetingDedupeKey(copy);
  window.savedMeetings = (window.savedMeetings || []).filter(
    (m) => m.docNo !== copy.docNo && meetingDedupeKey(m) !== copyKey
  );
  window.savedMeetings.unshift(copy);
  window.savedMeetings = dedupeSavedMeetings(window.savedMeetings);
}

function saveDraftUiState() {
  const uiState = {
    docNo: window.currentMeeting?.docNo,
    activeTab: window.activeTab,
    signerName: document.getElementById('signerNameInput')?.value || '',
    signerContractor: document.getElementById('signerContractorInput')?.value || '',
    signerRole: document.getElementById('signerRoleInput')?.value || '施工人員',
  };
  try {
    localStorage.setItem(STORAGE_KEYS.UI_STATE, JSON.stringify(uiState));
  } catch (e) {}
}

async function restoreAllLocalState() {
  let bestBundle = null;
  try {
    const cur = JSON.parse(localStorage.getItem(STORAGE_KEYS.CURRENT) || 'null');
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.SAVED) || '[]');
    const roster = JSON.parse(localStorage.getItem(STORAGE_KEYS.ROSTER) || 'null');
    const uiState = JSON.parse(localStorage.getItem(STORAGE_KEYS.UI_STATE) || 'null');
    if (cur || (Array.isArray(saved) && saved.length > 0)) {
      bestBundle = {
        currentMeeting: cur,
        savedMeetings: Array.isArray(saved) ? saved : [],
        workerRoster: Array.isArray(roster) ? roster : null,
        uiState,
        savedAt: Number(localStorage.getItem('tbm_saved_at_v6')) || cur?.updatedAt || 0,
      };
    }
  } catch (e) {}

  try {
    const snapshot = JSON.parse(localStorage.getItem('tbm_snapshot_v6'));
    if (snapshot && snapshot.savedAt >= (bestBundle?.savedAt || 0)) bestBundle = snapshot;
  } catch {}
  const idbBundle = await readIdbValue('tbm_bundle_v5');
  if (idbBundle && (idbBundle.savedAt || 0) > (bestBundle?.savedAt || 0)) bestBundle = idbBundle;

  if (bestBundle?.rosterOwner && bestBundle.rosterOwner!==getLocalWorkspaceOwnerEmail()) {
    showToast('本機快照屬於其他帳號，已略過。','info');
    bestBundle=null;
  }
  if (bestBundle) {
    lastSaveTime = bestBundle.savedAt || 0;
    if (!validMeeting(bestBundle.currentMeeting)) bestBundle.currentMeeting = null;
    if (Array.isArray(bestBundle.savedMeetings))
      bestBundle.savedMeetings = bestBundle.savedMeetings.filter(validMeeting);
    try {
      const ui = JSON.parse(localStorage.getItem(STORAGE_KEYS.UI_STATE));
      if (ui && ui.docNo === bestBundle.currentMeeting?.docNo) bestBundle.uiState = ui;
    } catch {}
    window.docRemovals = new Map(bestBundle.docRemovals || []);
    window.docRestores = new Set(bestBundle.docRestores || []);
    window.savedMeetings = dedupeSavedMeetings(Array.isArray(bestBundle.savedMeetings) ? bestBundle.savedMeetings : []);
    window.workerRoster = Array.isArray(bestBundle.workerRoster)
      ? bestBundle.workerRoster.filter(
          (w) => !(w && w.contractor === '示範工程有限公司' && LEGACY_DEMO_WORKER_NAMES.has(w.name))
        )
      : [];
    if (
      bestBundle.currentMeeting &&
      !bestBundle.currentMeeting.isDefaultUnmodified &&
      !(
        bestBundle.currentMeeting.projectName === 'A 棟三樓機電設備吊裝與配電檢修工程（範例）' &&
        (bestBundle.currentMeeting.signatures || []).length === 0
      )
    ) {
      window.currentMeeting = bestBundle.currentMeeting;
    } else if (window.savedMeetings.length > 0) {
      window.currentMeeting = JSON.parse(JSON.stringify(window.savedMeetings[0]));
    } else {
      window.currentMeeting = createDefaultMeeting(true);
    }
    if (bestBundle.uiState?.docNo === window.currentMeeting.docNo) {
      if (bestBundle.uiState.signerName)
        document.getElementById('signerNameInput').value = bestBundle.uiState.signerName;
      if (bestBundle.uiState.signerContractor)
        document.getElementById('signerContractorInput').value = bestBundle.uiState.signerContractor;
      if (bestBundle.uiState.signerRole)
        document.getElementById('signerRoleInput').value = bestBundle.uiState.signerRole;
      if ([1, 2, 3, 4].includes(bestBundle.uiState.activeTab)) window.activeTab = bestBundle.uiState.activeTab;
      else if(bestBundle.uiState.activeTab===5)window.restoreProfessionalWorkbench=true;
    }
  } else {
    window.currentMeeting = createDefaultMeeting(true);
    window.savedMeetings = [];
    window.workerRoster = [...DEFAULT_WORKERS];
  }
  initRoster(bestBundle);
}

// =========================================================================
// NAVIGATION & LAYOUT
// =========================================================================
// Fixed host navigation: a real measured bottom reservation, with no manual
// scroll or focusing tricks. Native dialogs and guest screens keep their own UI.
function initHostMobileNavigation() {
  const nav=document.getElementById('hostMobileBottomNav');
  if(!nav||nav.dataset.viewportBound)return;
  nav.dataset.viewportBound='true';
  const root=document.documentElement,mobile=matchMedia('(max-width:1023px)'),vv=window.visualViewport;
  let baseHeight=vv?.height||innerHeight,lastWidth=innerWidth,keyboard=false,frame=0;
  const editable=()=>{
    const el=document.activeElement;
    return !!el?.closest('#mainWorkspace')&&el.matches('textarea,input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=button]):not([type=submit]):not([type=reset]):not([type=date]):not([type=time]):not([type=range]):not([type=color]),[contenteditable]:not([contenteditable=false])');
  };
  const sync=()=>{
    frame=0;
    const mobileMode=mobile.matches,rect=nav.getBoundingClientRect();
    const height=mobileMode&&getComputedStyle(nav).display!=='none'?Math.ceil(rect.height):0;
    const measured=height+'px';
    if(root.style.getPropertyValue('--host-nav-height')!==measured)root.style.setProperty('--host-nav-height',measured);
    const viewHeight=vv?.height||innerHeight,scale=vv?.scale||1;
    const changedWidth=Math.abs(innerWidth-lastWidth)>40;
    if(changedWidth){baseHeight=viewHeight;lastWidth=innerWidth;keyboard=false;}
    const focus=editable(),gap=Math.max(0,document.documentElement.clientHeight-viewHeight-(vv?.offsetTop||0));
    // A focused text field is not itself a keyboard: account for real visual
    // viewport shrink, or a same-width resize that reduces the layout viewport.
    const shrunken=gap>120||baseHeight-viewHeight>120;
    keyboard=mobileMode&&Math.abs(scale-1)<.05&&(focus||keyboard)&&shrunken;
    if(!keyboard&&!focus)baseHeight=viewHeight;
    else if(!keyboard&&viewHeight>baseHeight)baseHeight=viewHeight;
    root.classList.toggle('host-nav-keyboard',keyboard);
  };
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(sync);};
  document.addEventListener('focusin',schedule);document.addEventListener('focusout',schedule);
  window.addEventListener('resize',schedule);window.addEventListener('orientationchange',schedule);
  vv?.addEventListener('resize',schedule);vv?.addEventListener('scroll',schedule);
  if(typeof ResizeObserver!=='undefined')new ResizeObserver(schedule).observe(nav);
  sync();
}

function switchTab(tabNum) {
  if(tabNum===5 && !(window.enterpriseState?.user && window.isEnterprisePlanActive?.()))tabNum=1;
  window.activeTab = tabNum;
  for (let i = 1; i <= 5; i++) {
    const panel = document.getElementById(`tabPanel-${i}`);
    const btn = document.getElementById(`tabBtn-${i}`);
    const mob = document.getElementById(`mobNav-${i}`);
    const isActive = i === tabNum;

    if (btn) {
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-controls', panel.id);
      btn.setAttribute('aria-selected', String(isActive));
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', btn.id);
    }
    if (mob) mob.setAttribute('aria-current', isActive ? 'page' : 'false');
    if (panel) panel.classList.toggle('hidden', !isActive);
    if (btn) {
      btn.className = isActive
        ? 'tab-btn flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition bg-slate-900 text-white shadow-sm'
        : 'tab-btn flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-semibold transition text-slate-600 hover:bg-slate-100';
      const numBadge = btn.querySelector('.step-num');
      if (numBadge) {
        numBadge.className = isActive
          ? 'step-num w-5 h-5 rounded-md bg-amber-400 text-slate-950 text-[0.78rem] font-black flex items-center justify-center shrink-0'
          : 'step-num w-5 h-5 rounded-md bg-slate-200 text-slate-700 text-[0.78rem] font-black flex items-center justify-center shrink-0';
      }
    }
    if (mob) {
      mob.className = isActive
        ? 'relative flex flex-col items-center justify-center gap-0.5 text-slate-900 font-bold'
        : 'relative flex flex-col items-center justify-center gap-0.5 text-slate-400 font-medium';
    }
  }

  if (tabNum === 1) {
    requestAnimationFrame(autoResizeAllTextareas);
  } else if (tabNum === 2) {
    requestAnimationFrame(() => resizeCanvasPreserveInk(inlineSigCanvas, inlineSigCtx));
    renderRosterChips();
    renderSignedWorkersList();
    if (window.currentMeeting.relayRevision) pullGuestSigsFromRemote(true);
  } else if (tabNum === 3) {
    if (window.currentMeeting.relayRevision) pullGuestSigsFromRemote(true);
    renderA4Report();
  } else if (tabNum === 4) {
    renderSavedRecordsList();
    renderDriveProjectFilesList();
    renderDrivePdfFilesList();
  } else if(tabNum===5){
    window.renderProfessionalWorkbench?.();
  }

  if(window.isPcSplitMode)renderA4Report();
  refreshAllLiveWorkPreviews();
  saveDraftUiState();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function togglePcSplitMode() {
  window.isPcSplitMode = !window.isPcSplitMode;
  const main = document.getElementById('mainWorkspace');
  const grid = document.getElementById('workspaceGrid');
  const previewCol = document.getElementById('pcSplitPreviewColumn');
  const label = document.getElementById('pcSplitToggleLabel');

  if (window.isPcSplitMode) {
    main.classList.remove('max-w-5xl');
    main.classList.add('max-w-[1440px]');
    grid.classList.remove('grid-cols-1');
    grid.classList.add('xl:grid-cols-12');
    document.getElementById('primaryColumn').classList.add('xl:col-span-7');
    previewCol.classList.remove('hidden');
    previewCol.classList.add('xl:col-span-5');
    if (label) label.textContent = '單欄檢視';
    renderA4Report();
  } else {
    resetWorkbenchDocumentPreview();
    main.classList.add('max-w-5xl');
    main.classList.remove('max-w-[1440px]');
    grid.classList.add('grid-cols-1');
    grid.classList.remove('xl:grid-cols-12');
    document.getElementById('primaryColumn').classList.remove('xl:col-span-7');
    previewCol.classList.add('hidden');
    previewCol.classList.remove('xl:col-span-5');
    if (label) label.textContent = '雙欄預覽';
  }
}

// =========================================================================
// SITE PHOTOS
// =========================================================================
function handlePhotoUpload(event) {
  const targetMeeting = window.currentMeeting;
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  if ((window.currentMeeting.photos || []).length >= 2) {
    showToast('最多可附加 2 張現場佐證照片', 'error');
    return;
  }
  const failed = () => {
    if (window.currentMeeting === targetMeeting) showToast('無法讀取照片，請選擇 JPG 或 PNG。', 'error');
  };
  const reader = new FileReader();
  reader.onerror = failed;
  reader.onload = (e) => {
    if (targetMeeting !== window.currentMeeting) return;
    const img = new Image();
    img.onload = async () => {
      if (targetMeeting !== window.currentMeeting || targetMeeting.photos.length >= 2) return;
      let photo;
      try {
        const maxW = 960;
        const scale = Math.min(1, maxW / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale),
          h = Math.round(img.height * scale);
        const cvs = document.createElement('canvas');
        cvs.width = w;
        cvs.height = h;
        const ctx = cvs.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const m = window.currentMeeting || {};
        const timeStamp = `加入 ${getLocalDateString()} ${getLocalTimeString()}`;
        const locLabel = [m.projectName, m.location].filter(Boolean).join('｜').slice(0, 28);
        const fullStamp = locLabel ? `${timeStamp}｜${locLabel}` : timeStamp;
        ctx.font = 'bold 12px sans-serif';
        const textW = Math.min(w - 24, Math.ceil(ctx.measureText(fullStamp).width) + 18);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.fillRect(w - textW - 8, h - 30, textW, 22);
        ctx.fillStyle = '#fbbf24';
        ctx.fillText(fullStamp, w - textW + 1, h - 15, textW - 14);
        photo = cvs.toDataURL('image/jpeg', 0.72);
        if (!imageSource(photo)) return failed();
      } catch { return failed(); }
      targetMeeting.isDefaultUnmodified = false;
      const id = 'photo-' + (crypto.randomUUID?.() || generateMeetingKey());
      targetMeeting.photoIds = [...meetingPhotoIds(targetMeeting), id];
      targetMeeting.photos.push(photo);
      renderSitePhotosPreview();
      let saved = false;
      try { saved = await persistAllStateImmediately(true); } catch {}
      if (targetMeeting !== window.currentMeeting || !targetMeeting.photoIds?.includes(id)) return;
      if (!saved) return showToast('照片已加入預覽，但本機存檔未確認，請勿關閉頁面。', 'error');
      showToast('已加入現場佐證照（含時間浮水印）', 'success');
    };
    img.onerror = failed;
    img.src = e.target.result;
  };
  try { reader.readAsDataURL(file); } catch { failed(); }
}

let photoPreviewVersion = 0;
let displayedPhotos;
function renderSitePhotosPreview() {
  const version = ++photoPreviewVersion;
  displayedPhotos = {meeting:window.currentMeeting, photos:[...(window.currentMeeting.photos || [])]};
  const container = document.getElementById('sitePhotosPreview');
  const photos = window.currentMeeting.photos || [];
  if (photos.length === 0) {
    container.innerHTML =
      '<div class="col-span-2 text-center py-4 text-xs text-slate-400 bg-slate-50 rounded-xl border border-dashed border-slate-200">尚未附加現場照片（選填）</div>';
    return;
  }
  container.innerHTML = photos
    .map(
      (src, idx) => `
        <div class="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100 aspect-video">
            <img src="${imageSource(src)}" alt="現場佐證照" class="w-full h-full object-cover">
            <button type="button" onclick="removeSitePhoto(${idx}, ${version})" class="absolute top-2 right-2 w-7 h-7 rounded-full bg-slate-900/80 hover:bg-rose-600 text-white font-bold text-xs shadow">✕</button>
        </div>
    `
    )
    .join('');
}

const photoRemovalLocks = new WeakSet();
async function removeSitePhoto(idx, version) {
  const m = window.currentMeeting;
  if (version != null && (version !== photoPreviewVersion || displayedPhotos?.meeting !== m ||
      displayedPhotos.photos[idx] !== m.photos[idx])) {
    renderSitePhotosPreview();
    return showToast('照片已更新，請重新核對後再刪除。','info');
  }
  if (!m?.photos?.[idx] || photoRemovalLocks.has(m)) return;
  const ids = meetingPhotoIds(m);
  const deletedPhotoIds = [...new Set([...(m.deletedPhotoIds || []), ids[idx]])];
  photoRemovalLocks.add(m);
  const original = [...m.photos];
  const next = {...m, photoIds:ids.filter((_,i) => i !== idx), deletedPhotoIds, photos:original.filter((_,i) => i !== idx), updatedAt:Date.now(), isDefaultUnmodified:false};
  try {
    const savedMeetings = dedupeSavedMeetings([next, ...window.savedMeetings.filter(row => row.docNo !== m.docNo)]);
    let saved = false;
    try {
      saved = await persistAllStateImmediately(false, true, {currentMeeting:next, savedMeetings});
    } catch {}
    if (window.currentMeeting !== m || window.switchingWorkspace || window.__tbmWipingLocalData) return;
    if (!saved) return showToast('照片刪除存檔未確認，請核對後重試。', 'error');
    if (m.photos.length !== original.length || meetingPhotoIds(m)[idx] !== ids[idx] || original.some((photo,i) => photo !== m.photos[i])) {
      await persistAllStateImmediately(false);
      return showToast('照片已變更，請重新確認。','info');
    }
    m.photos = next.photos;
    m.photoIds = next.photoIds;
    m.deletedPhotoIds = deletedPhotoIds;
    m.updatedAt = next.updatedAt;
    m.isDefaultUnmodified = false;
    upsertCurrentIntoSavedList();
    renderSitePhotosPreview();
    if (window.activeTab === 3 || window.isPcSplitMode) renderA4Report();
    if (isPersonalDriveConnected()) {
      clearTimeout(cloudAutoSyncDebounce);
      cloudAutoSyncDebounce = setTimeout(() => syncDatabaseToCloud(true), 1800);
    }
  } finally {
    // A second tap at the same coordinates can land on the next photo.
    setTimeout(() => photoRemovalLocks.delete(m), 400);
  }
}

// =========================================================================
// SAVED RECORDS
// =========================================================================
function renderQuickHistoryDropdown() {
  const sel = document.getElementById('quickHistorySelect');
  if (!sel) return;
  const curDoc = window.currentMeeting?.docNo;
  let opts = `<option value="${escapeHtml(curDoc)}">目前：${escapeHtml(window.currentMeeting.projectName || '未命名會議　｜　切換本機紀錄')}</option>`;
  window.savedMeetings.forEach((m) => {
    if (m.docNo === curDoc) return;
    opts += `<option value="${escapeHtml(m.docNo)}">${escapeHtml(m.date)} ｜ ${escapeHtml(m.projectName || formatDisplayDocNo(m.docNo))} (${meetingAttendance(m).people}人)</option>`;
  });
  sel.innerHTML = opts;
}

function handleQuickHistoryChange(docNo) {
  if (!docNo || docNo === window.currentMeeting.docNo) return;
  loadSavedMeetingByDocNo(docNo);
}

function loadSavedMeetingByDocNo(docNo) {
  if (window.currentMeeting?.docNo === docNo) return;
  const target = window.savedMeetings.find((m) => m.docNo === docNo);
  if (!target) return;
  if (typeof window.isMeetingExpiredForFree === 'function' && window.isMeetingExpiredForFree(target)) {
    showToast('此紀錄已超過 30 天，免費版仍可查閱與逐筆匯出 PDF（含浮水印）。', 'info');
  }
  upsertCurrentIntoSavedList();
  window.currentMeeting = JSON.parse(JSON.stringify(target));
  window.currentMeeting.isDefaultUnmodified = false;
  syncFormFromCurrentMeeting();
  persistAllStateImmediately(false);
  showToast(`已載入：${target.projectName || formatDisplayDocNo(target.docNo)}`, 'success');
}

function confirmCreateNewMeeting() {
  openConfirmDialog('建立全新會議單號', '目前的表單會自動保留在紀錄庫中，確定要建立一張新會議單嗎？', () => {
    upsertCurrentIntoSavedList();
    const prevC = window.currentMeeting.contractor || window.brandProfile.defaultContractor || '';
    const prevH = window.currentMeeting.host || window.brandProfile.defaultHost || '';
    window.currentMeeting = createDefaultMeeting(false);
    window.currentMeeting.contractor = prevC;
    window.currentMeeting.host = prevH;
    syncFormFromCurrentMeeting();
    persistAllStateImmediately(true);
    switchTab(1);
    showToast(`已建立新單號：${formatDisplayDocNo(window.currentMeeting.docNo)}`, 'success');
  });
}

function isUnsignedMeetingDraft(m){
  return !!m&&Array.isArray(m.signatures)&&!m.signatures.length&&!m.deletedSignatureIds?.length&&!m.relayRevision&&!m.relayKey&&!m.relayOwnerUid;
}
function deleteSavedMeeting(docNo,draftOnly=false) {
  const target=window.savedMeetings.find(m=>m.docNo===docNo);
  if (!target) return;
  if(draftOnly&&(!isUnsignedMeetingDraft(target)||!confirm('第 1／2 階段｜刪除未簽名的本機工具箱會議草稿\n單號 '+formatDisplayDocNo(docNo)+'\n僅刪除本機／個人同步副本，不刪除企業正式歸檔。要繼續嗎？')))return;
  const basis=JSON.stringify(target);
  return openConfirmDialog(draftOnly?'第 2／2 階段｜最後確認刪除草稿':'刪除歷史紀錄', `確定要刪除單號「${formatDisplayDocNo(docNo)}」的紀錄嗎？`, async () => {
    if (window.deletingHistory) return showToast('正在儲存上一筆刪除，請稍後再試。','info');
    const current = window.currentMeeting;
    const replacing = current.docNo === docNo;
    const latest = window.savedMeetings.find(m => m.docNo === docNo);
    if (JSON.stringify(latest) !== basis || (draftOnly&&!isUnsignedMeetingDraft(latest)) || (replacing && JSON.stringify(current) !== basis))
      return showToast('會議已更新，請重新確認後再刪除。','info');
    const docRemovals = new Map(window.docRemovals || []);
    const signatures = latest.signatures || [];
    docRemovals.set(generateMeetingKey(), {
      docNo, updatedAt:Number(latest.updatedAt || 0), seen:signatures.map(signatureSyncId),
      seenPhotos:[...meetingPhotoIds(latest), ...(latest.deletedPhotoIds || [])],
      roleVersions:signatures.map(sig => [signatureSyncId(sig), sig.roleRevision ?? 0, sig.role || ''])
    });
    const savedMeetings = window.savedMeetings.filter(m => m.docNo !== docNo);
    const next = replacing ? (savedMeetings.length ? structuredClone(savedMeetings[0]) : createDefaultMeeting(true)) : current;
    window.deletingHistory = true;
    try {
      let saved = false;
      try {
        saved = await persistAllStateImmediately(false, true, {currentMeeting:next, savedMeetings, docRemovals});
      } catch {}
      if (window.currentMeeting !== current || window.switchingWorkspace || window.__tbmWipingLocalData) return;
      if (!saved) return showToast('刪除存檔未確認，請核對紀錄後重試。','error');
      if ((replacing && JSON.stringify(current) !== basis) ||
          JSON.stringify(window.savedMeetings.find(m => m.docNo === docNo)) !== basis) {
        await persistAllStateImmediately(false);
        return showToast('會議已更新，請重新確認後再刪除。','info');
      }
      window.docRemovals = docRemovals;
      window.savedMeetings = savedMeetings;
      if (replacing) {
        window.currentMeeting = next;
        syncFormFromCurrentMeeting();
      }
      renderSavedRecordsList();
      renderQuickHistoryDropdown();
      if (typeof updateKpiDashboardStrip === 'function') updateKpiDashboardStrip();
      if (isPersonalDriveConnected()) {
        clearTimeout(cloudAutoSyncDebounce);
        cloudAutoSyncDebounce = setTimeout(() => syncDatabaseToCloud(true), 1800);
      }
      showToast('本機已刪除該筆紀錄', 'info');
    } finally {
      window.deletingHistory = false;
    }
  });
}

window.cabinetViewState = {
  query: '',
  limits: { cloudProjects: 10, cloudPdfs: 10, localRecords: 10 },
};

function onCabinetSearchInput(val) {
  window.cabinetViewState.query = (val || '').trim();
  window.cabinetViewState.limits = { cloudProjects: 10, cloudPdfs: 10, localRecords: 10 };
  const clearBtn = document.getElementById('cabinetSearchClearBtn');
  if (clearBtn) {
    clearBtn.classList.toggle('hidden', !window.cabinetViewState.query);
    clearBtn.classList.toggle('inline-flex', !!window.cabinetViewState.query);
  }
  const summaryEl = document.getElementById('cabinetFilterSummary');
  if (summaryEl) {
    summaryEl.textContent = window.cabinetViewState.query
      ? `篩選關鍵字：「${window.cabinetViewState.query}」`
      : '預設顯示各區最近 10 筆';
  }
  renderDriveProjectFilesList();
  renderDrivePdfFilesList();
  renderSavedRecordsList();
}

function clearCabinetSearch() {
  const input = document.getElementById('cabinetSearchInput');
  if (input) input.value = '';
  onCabinetSearchInput('');
}

function expandCabinetList(section, step = 10) {
  const cur = window.cabinetViewState.limits[section] || 10;
  window.cabinetViewState.limits[section] = step >= 9999 ? 9999 : cur + step;
  if (section === 'cloudProjects') renderDriveProjectFilesList();
  else if (section === 'cloudPdfs') renderDrivePdfFilesList();
  else if (section === 'localRecords') renderSavedRecordsList();
}

function collapseCabinetList(section) {
  window.cabinetViewState.limits[section] = 10;
  if (section === 'cloudProjects') renderDriveProjectFilesList();
  else if (section === 'cloudPdfs') renderDrivePdfFilesList();
  else if (section === 'localRecords') renderSavedRecordsList();
}

function buildCabinetPagerHtml(section, shownCount, totalCount) {
  if (totalCount <= 10) return '';
  const hasMore = shownCount < totalCount;
  const remaining = totalCount - shownCount;
  return `
        <div class="flex flex-wrap items-center justify-between gap-2 pt-3 mt-2 border-t border-slate-100 text-xs">
            <span class="text-[0.78rem] text-slate-500 tabular-nums">已顯示 <strong>${shownCount}</strong> / ${totalCount} 筆</span>
            <div class="flex items-center gap-1.5">
                ${
                  hasMore
                    ? `
                    <button type="button" onclick="expandCabinetList('${section}', 10)" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold transition">展開更多 (+${Math.min(10, remaining)})</button>
                    <button type="button" onclick="expandCabinetList('${section}', 9999)" class="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 font-semibold transition">顯示全部</button>
                `
                    : `
                    <button type="button" onclick="collapseCabinetList('${section}')" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold transition">收合為最近 10 筆</button>
                `
                }
            </div>
        </div>
    `;
}

function renderSavedRecordsList() {
  const container = document.getElementById('savedRecordsList');
  if (!container) return;
  if (window.savedMeetings.length === 0) {
    container.innerHTML =
      '<div class="text-center py-8 text-xs text-slate-400">尚無歷史紀錄，開始填寫表單或簽名後會自動存檔。</div>';
    return;
  }
  const q = (window.cabinetViewState?.query || '').toLowerCase();
  const filtered = q
    ? window.savedMeetings.filter((m) => {
        const hay = [m.projectName, m.docNo, m.date, m.location, m.contractor, m.host]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      })
    : window.savedMeetings;
  if (filtered.length === 0) {
    container.innerHTML = '<div class="text-center py-8 text-xs text-slate-400">查無符合條件的本機紀錄。</div>';
    return;
  }
  const limit = window.cabinetViewState?.limits?.localRecords || 10;
  const visible = filtered.slice(0, limit);
  const curDoc = window.currentMeeting?.docNo;
  container.innerHTML =
    visible
      .map((m) => {
        const isCurrent = m.docNo === curDoc;
        const draft=isUnsignedMeetingDraft(m);
        const isExpiredFree = typeof window.isMeetingExpiredForFree === 'function' && window.isMeetingExpiredForFree(m);
        return `
            <div class="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border transition ${
              isCurrent ? 'bg-amber-50/50 border-amber-400' : 'bg-white border-slate-200 hover:border-slate-300'
            } ${draft?'draft-delete-card':''}">
                ${draft?`<button type="button" class="draft-delete-btn" title="刪除本機會議草稿" aria-label="刪除本機會議草稿" onclick="deleteSavedMeeting('${eventArg(m.docNo)}',true)">×</button>`:''}
                <div class="min-w-0 record-card-copy">
                    <div class="flex items-center gap-2 record-title-row">
                        <span class="text-xs font-bold text-slate-900 record-card-title">${escapeHtml(m.projectName || '（未填寫工程名稱）')}</span>
                        ${isCurrent ? '<span class="text-[0.72rem] font-bold bg-amber-400 text-slate-950 px-2 py-0.5 rounded-full">編輯中</span>' : ''}
                        ${isExpiredFree ? '<span class="text-[0.72rem] font-bold bg-slate-200 text-slate-600 px-2 py-0.5 rounded-full">超過 30 天（可查閱）</span>' : ''}
              </div>
                    <div class="text-[0.78rem] text-slate-500 mt-0.5 tabular-nums">
                        <span class="font-mono">${escapeHtml(formatDisplayDocNo(m.docNo))}</span> ｜ ${escapeHtml(m.date)} ｜ 已簽 <strong>${meetingAttendance(m).people}</strong> 人
                    </div>
                </div>
                <div class="flex items-center gap-1.5 record-card-actions">
                    <button type="button" onclick="cloneMeetingAsToday('${eventArg(m.docNo)}')" class="bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-semibold px-2.5 py-1.5 rounded-lg text-xs" title="複製工程與危害為今日新單">複製為今日</button>
                    ${isExpiredFree ? `<button type="button" onclick="loadSavedMeetingByDocNo('${eventArg(m.docNo)}'); switchTab(3);" class="bg-slate-700 hover:bg-slate-800 text-white font-semibold px-3 py-1.5 rounded-lg text-xs">查閱／PDF</button>` : `<button type="button" onclick="loadSavedMeetingByDocNo('${eventArg(m.docNo)}'); switchTab(1);" class="bg-slate-900 hover:bg-slate-800 text-white font-semibold px-3 py-1.5 rounded-lg text-xs">載入</button>`}
                    ${draft?'':`<button type="button" onclick="deleteSavedMeeting('${eventArg(m.docNo)}')" class="bg-white hover:bg-rose-50 text-slate-500 hover:text-rose-600 border border-slate-200 font-semibold px-2.5 py-1.5 rounded-lg text-xs">刪除本機副本</button>`}
                </div>
            </div>
        `;
      })
      .join('') + buildCabinetPagerHtml('localRecords', visible.length, filtered.length);
}

// =========================================================================
// BOOTSTRAP
// =========================================================================
window.addEventListener('DOMContentLoaded', async () => {
  initDeviceFontScaling();
  loadBrandProfile();

  if (noticeQrMode()) { await startContractorNoticeQrGuest(); return; }
  if (isGuestModeUrl()) {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const confirmModal = document.getElementById('confirmDialogModal');
        if (confirmModal && !confirmModal.classList.contains('hidden')) return resolveConfirmDialog(false);
        if (typeof closeGuestFullscreenSignature === 'function') closeGuestFullscreenSignature();
      }
    });
    await startGuestPage();
    return;
  }

  initSignatureCanvases();
  for (const id of ['hostMainHeader', 'mainWorkspace', 'hostMobileBottomNav']) byId(id).inert = true;
  try {
    await restoreAllLocalState();
  } finally {
    for (const id of ['hostMainHeader', 'mainWorkspace', 'hostMobileBottomNav']) byId(id).inert = false;
  }
  initHostMobileNavigation();
  initMeetingEvents();
  syncFormFromCurrentMeeting();
  const hasValidSession = restoreGoogleAuthFromStorage();
  updateGoogleAccountUi();
  switchTab(window.activeTab || 1);

  if (hasValidSession) pullFromCloudNow(true);
  else if (typeof trySilentGoogleReconnect === 'function') trySilentGoogleReconnect();

  document.addEventListener('click', (e) => {
    const pop = document.getElementById('accountPopover');
    const pill = document.getElementById('googleUserHeaderPill');
    if (pop && !pop.classList.contains('hidden') && !pop.contains(e.target) && (!pill || !pill.contains(e.target)))
      closeAccountPopover();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!document.getElementById('confirmDialogModal').classList.contains('hidden'))
        return resolveConfirmDialog(false);
      closeSoloFullscreenSignature();
      closePassAroundModal();
      closeVoiceBriefingModal();
      closeRosterModal();
      closeEditSignedWorkerModal();
      closeBrandSettingsModal();
      closeCloudProjectsModal();
      closeGuestQrModal();
      closeGuestFullscreenSignature();
      closeCommercialWelcomeModal(true);
      closeAccountPopover();
    }
  });

  if (typeof ResizeObserver !== 'undefined') {
    const a4Ro = new ResizeObserver(() => requestAnimationFrame(fitA4PreviewToScreen));
    ['a4ReportScaleWrapper', 'pcSplitScaleWrapper'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) a4Ro.observe(el);
    });
    window.a4PreviewResizeObserver = a4Ro;
  }
  if (window.visualViewport) {
    const onVvChange = () => {
      if (document.body.classList.contains('lock-scroll')) syncFullscreenModalViewport();
    };
    window.visualViewport.addEventListener('resize', onVvChange);
    window.visualViewport.addEventListener('scroll', onVvChange);
  }
  document.fonts?.ready.then(fitGoogleAccountHeader);
  window.addEventListener('resize', () => {
    fitGoogleAccountHeader();
    if (window.activeTab === 1) requestAnimationFrame(autoResizeAllTextareas);
    if (window.isPcSplitMode && innerWidth < 1280) togglePcSplitMode();
    if (window.activeTab === 2) resizeCanvasPreserveInk(inlineSigCanvas, inlineSigCtx);
    if (!document.getElementById('soloFullscreenModal')?.classList.contains('hidden')) syncFullscreenModalViewport();
    if (!document.getElementById('guestFullscreenModal')?.classList.contains('hidden')) syncFullscreenModalViewport();
    if (window.activeTab === 3 || window.isPcSplitMode) fitA4PreviewToScreen();
  });
});
