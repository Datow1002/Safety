// =========================================================================
// AES-256-GCM End-to-End Encryption, 12h Link TTL, Revoke & Privacy Cleanup
// =========================================================================
const RELAY_TTL_MS = 12 * 60 * 60 * 1000;
const LEGACY_RELAY_READ_END = 1798682400000; // 2026-12-31 10:00 Asia/Taipei

function bytesToBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(str) {
  const norm = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = norm.length % 4 ? '='.repeat(4 - (norm.length % 4)) : '';
  const bin = atob(norm + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(bin);
}

function base64ToBytes(str) {
  const bin = atob(String(str || ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function isWebCryptoAvailable() {
  return typeof crypto !== 'undefined' && !!crypto.subtle && typeof crypto.getRandomValues === 'function';
}

function generateRelayKey() {
  const bytes = new Uint8Array(32);
  if (!isWebCryptoAvailable()) throw Error('無法產生安全加密金鑰');
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

async function importAesKey(keyB64Url) {
  const raw = base64UrlToBytes(keyB64Url);
  if (raw.length !== 32) throw new Error('Invalid key length');
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

async function e2eeEncryptJson(payload, keyB64Url) {
  if (!isWebCryptoAvailable() || !keyB64Url) return null;
  const key = await importAesKey(keyB64Url);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
  return {
    e2ee: 'aes-gcm-v1',
    iv: bytesToBase64Url(iv),
    ct: bytesToBase64(new Uint8Array(cipherBuf)),
  };
}

async function e2eeDecryptJson(ivB64Url, ctB64, keyB64Url) {
  if (!isWebCryptoAvailable() || !ivB64Url || !ctB64 || !keyB64Url) return null;
  try {
    const key = await importAesKey(keyB64Url);
    const iv = base64UrlToBytes(ivB64Url);
    const ct = base64ToBytes(ctB64);
    const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    return JSON.parse(new TextDecoder().decode(plainBuf));
  } catch (e) {
    return null;
  }
}

function readRelayKeyFromHash() {
  const hash = String(window.location.hash || '').replace(/^#/, '');
  if (!hash) return '';
  const hp = new URLSearchParams(hash);
  const key = hp.get('k') || '';
  return /^[A-Za-z0-9_-]{40,50}$/.test(key) ? key : '';
}

// --- E2EE overrides for relay & guest signing ---
// V2 addressing uses a domain-separated hash of the existing random E2EE key.
// Neither the public document number nor the key itself is a database address.
function relayDocKey(session){
  if(session?.relayProtocol===2){
    if(!/^[A-Za-z0-9_-]{43}$/.test(session.relayKey||''))throw Error('缺少安全場次金鑰');
    return 'v2_'+sha256HexSync('SafeSite/relay/v2/'+session.relayKey);
  }
  return sanitizeRemoteDocKey(session?.docNo);
}
async function relayAuthFetch(path,opts,session,host=false){
  if(session?.relayProtocol!==2)return fetch(path,opts);
  const identity=await window.relayIdentity(host,host?session.relayOwnerUid||'':'');
  if(!identity?.token || !identity.uid || (host&&session.relayOwnerUid&&session.relayOwnerUid!==identity.uid))throw Error('QR 身分驗證失敗');
  const url=new URL(path);
  if(url.protocol!=='https:'||url.origin!==new URL(relayEndpoint()).origin||url.username||url.password)throw Error('拒絕非授權 QR 伺服器');
  url.searchParams.set('auth',identity.token);
  return fetch(url.toString(),opts);
}
// One live route per host/account and document; different devices sharing the
// original Google account must recover the original key rather than replace it.
async function reserveRelaySession(session,identity){
  const route=relayDocKey(session), path=relayEndpoint()+'/tbm_relay_index/'+encodeURIComponent(identity.uid)+'/'+encodeURIComponent(sanitizeRemoteDocKey(session.docNo))+'.json';
  const t=createFetchTimeoutSignal(9000);
  try{
    const read=await relayAuthFetch(path,{cache:'no-store',headers:{'X-Firebase-ETag':'true'},signal:t.signal},session,true);
    if(!read.ok)throw Error('無法核對主持人場次');
    const old=await read.json(),tag=read.headers.get('ETag');
    if(old===route)return;
    if(old||!tag)throw Error('此單已有其他裝置的安全收件場次，請同步原金鑰或沿用開新單。');
    const res=await relayAuthFetch(path,{method:'PUT',headers:{'Content-Type':'application/json','If-Match':tag},body:JSON.stringify(route),signal:t.signal},session,true);
    if(!res.ok)throw Error('場次已由其他裝置建立，請先同步原金鑰。');
  }finally{t.clear();}
}
async function releaseRelaySession(session){
  if(session.relayProtocol!==2)return true;
  const route=relayDocKey(session), path=relayEndpoint()+'/tbm_relay_index/'+encodeURIComponent(session.relayOwnerUid)+'/'+encodeURIComponent(sanitizeRemoteDocKey(session.docNo))+'.json';
  const t=createFetchTimeoutSignal(9000);
  try{
    const read=await relayAuthFetch(path,{cache:'no-store',headers:{'X-Firebase-ETag':'true'},signal:t.signal},session,true);
    if(!read.ok)return false; const val=await read.json(),tag=read.headers.get('ETag'); if(val!==route)return true;if(!tag)return false;
    const result=await relayAuthFetch(path,{method:'DELETE',headers:{'If-Match':tag},signal:t.signal},session,true);return result.ok;
  }catch{return false;}finally{t.clear();}
}
async function publishBrief() {
  const m = window.currentMeeting;
  const attempt = ++relayAttempt;
  allowGuestLinks(false);
  clearInterval(hostRemotePollTimer);
  byId('qrProjectTitle').textContent = m.projectName;
  byId('qrDocNoTag').textContent = formatDisplayDocNo(m.docNo);
  renderQrModalSignedChips();
  const box = byId('guestQrCodeBox');
  box.textContent = '正在準備加密簽名連結…';
  setConnection('qrRelayStatus', '正在加密並發佈會議…', 'waiting');
  const unavailable = (message) => {
    if (attempt !== relayAttempt || m !== window.currentMeeting) return;
    box.textContent = message;
    setConnection('qrRelayStatus', '尚未連線，請用本機簽名', 'error');
  };
  if (!/^https?:$/.test(location.protocol)) return unavailable('請從正式網站開啟，才能使用跨裝置掃碼。');
  if (!isWebCryptoAvailable()) {
    return unavailable('此瀏覽器不支援 AES-256 端對端加密（需使用 HTTPS 安全連線），已拒絕明文發佈。');
  }
  if (m.relayKey && m.relayPublished !== false && m.relayRevision && m.relayBasis !== briefingKey(m))
    return unavailable('本機告知內容或版本已變更。請先同步原主持裝置的雲端紀錄，或沿用開新單；不得覆蓋原場次。');
  if (!m.relayKey) {
    const issue = await preflightNewRelayKey(relayEndpoint(), m.docNo);
    if (attempt !== relayAttempt || m !== window.currentMeeting) return;
    if (issue) return unavailable(issue);
  }
  if (!m.relayKey || !m.relayRevision || m.relayBasis !== briefingKey(m)) {
    m.relayRevision = generateMeetingKey();
    m.relayBasis = briefingKey(m);
  }
  if (!m.relayKey) {
    m.relayKey=generateRelayKey();
    m.relayProtocol=2;
    delete m.relayOwnerUid;
    m.relayPublished=false;
    m.relayCleaned=false;
  }
  if (!m.relayIssuedAt || !m.relayExpiresAt || m.relayPublished === false) {
    m.relayIssuedAt = Date.now();
    m.relayExpiresAt = m.relayIssuedAt + RELAY_TTL_MS;
  }
  if(m.relayProtocol===2){
    try {const who=await window.relayIdentity(true,m.relayOwnerUid||'');if(attempt!==relayAttempt||m!==window.currentMeeting)return;m.relayOwnerUid=who.uid;}
    catch{return unavailable('無法驗證主持人身分，請使用原帳號或裝置並按同步重試。');}
  }
  m.shareRoster = byId('allowGuestRosterPickToggle').checked;
  // Save the key locally before making it public; sync it to Drive only after verified publication.
  if (!(await persistAllStateImmediately(false))) return unavailable('無法保存本機收件資料，請確認裝置儲存空間後重試。');
  if (attempt !== relayAttempt || m !== window.currentMeeting) return;
  if(m.relayProtocol===2){try{await reserveRelaySession(m,{uid:m.relayOwnerUid});}catch(e){return unavailable(e.message||'場次驗證失敗');}}
  if(attempt!==relayAttempt||m!==window.currentMeeting)return;
  const rosterSwitch = byId('allowGuestRosterPickToggle');
  rosterSwitch.disabled = true;
  let ok=false, failure='發佈未完成，請按同步重試。';
  try {ok=await pushMeetingBriefToRemote(relayEndpoint(), message=>failure=message);}
  finally {rosterSwitch.disabled=false;}
  if (attempt !== relayAttempt || m !== window.currentMeeting) return;
  if (!ok) return unavailable(failure);
  m.relayPublished=true;
  if (!await persistAllStateImmediately(true)) return unavailable('無法保存收件狀態，請檢查本機儲存空間。');
  if (attempt!==relayAttempt || m!==window.currentMeeting) return;
  const result = await pullGuestSigsFromRemote(true);
  if (attempt !== relayAttempt || m !== window.currentMeeting) return;
  if (result === null) return unavailable('無法讀取工班簽名，請按同步重試。');
  try {
    renderGuestQrCodeNow();
    allowGuestLinks(true);
    setConnection('qrRelayStatus', '已加密發佈（AES-256），正在收件', 'ok');
    hostRemotePollTimer = setInterval(() => pullGuestSigsFromRemote(true), 5000);
  } catch {
    unavailable('無法產生 QR Code，請改用現場連簽。');
  }
}

function createFetchTimeoutSignal(ms) {
  if (typeof AbortController === 'function' && typeof setTimeout === 'function') {
    const ctrl = new AbortController();
    const id = setTimeout(() => ctrl.abort(), ms);
    return { signal: ctrl.signal, clear: () => clearTimeout(id) };
  }
  return {
    signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(ms) : undefined,
    clear: () => {},
  };
}

function relayHttpDiagnostic(status, action) {
  if (status===401 || status===403) return 'QR '+action+'權限遭 Realtime Database 拒絕（HTTP '+status+'）。請檢查 RTDB 規則，勿調整 Firestore。';
  if (status===412) return '另一裝置剛更新同一場次（版本衝突）。請先同步原主持裝置紀錄，再重試；未覆蓋舊 QR。';
  return 'QR '+action+'失敗（HTTP '+status+'）。請檢查網路後重試。';
}
function relayNetworkDiagnostic(error) {
  return error?.name === 'AbortError' ? 'QR 連線逾時，請確認網路後按同步。' : 'QR 網路連線或加密失敗，請確認網路後按同步。';
}
async function preflightNewRelayKey(relayUrl, docNo) {
  const url = normalizeRemoteRelayUrl(relayUrl);
  if (detectRemoteRelayType(url) !== 'firebase') return '未設定可用的 QR Realtime Database。';
  // After the legacy cutoff, check the authenticated owner's existing
  // reservation BEFORE creating and persisting a replacement key. The later
  // conditional reserve still prevents races and never overwrites another route.
  if(Date.now()>=LEGACY_RELAY_READ_END){
    const t=createFetchTimeoutSignal(9000);
    try{
      const identity=await window.relayIdentity(true);
      if(!identity?.uid||!identity?.token)return '無法驗證主持人身分，請使用原帳號或裝置。';
      const session={relayProtocol:2,relayOwnerUid:identity.uid};
      const path=url+'/tbm_relay_index/'+encodeURIComponent(identity.uid)+'/'+encodeURIComponent(sanitizeRemoteDocKey(docNo))+'.json';
      const read=await relayAuthFetch(path,{cache:'no-store',headers:{'X-Firebase-ETag':'true'},signal:t.signal},session,true);
      if(!read.ok)return relayHttpDiagnostic(read.status,'場次核對');
      if(!read.headers?.get('ETag'))return '無法取得 QR 場次版本，已停止發佈。';
      if(await read.json()!==null)return '此單已有其他裝置的 QR 場次，本機沒有原加密金鑰。請先同步原主持裝置的個人雲端紀錄；若是新作業，請沿用開新單。';
      return '';
    }catch(e){return relayNetworkDiagnostic(e);}
    finally{t.clear();}
  }
  const suffix = encodeURIComponent(sanitizeRemoteDocKey(docNo));
  const t = createFetchTimeoutSignal(9000);
  try {
    const read=await fetch(url+'/tbm_briefs/'+suffix+'.json',{cache:'no-store',headers:{'X-Firebase-ETag':'true'},signal:t.signal});
    if (!read.ok) return relayHttpDiagnostic(read.status,'讀取');
    if (!read.headers?.get('ETag')) return '無法取得 QR 版本，已停止發佈；請確認網路或 RTDB 回應。';
    const existing=await read.json();
    if (existing && !existing.closed)
      return '此單已有其他裝置的 QR 場次，本機沒有原加密金鑰。請先同步原主持裝置的個人雲端紀錄；若是新作業，請沿用開新單。';
    if (!existing || existing.closed) {
      const sig=await fetch(url+'/tbm_sigs/'+suffix+'.json',{cache:'no-store',signal:t.signal});
      if (!sig.ok) return relayHttpDiagnostic(sig.status,'簽名核對');
      if (Object.keys(await sig.json() || {}).length)
        return '舊場次尚有未清除的簽名。請由原主持裝置完成收件，或沿用開新單；未覆蓋紀錄。';
    }
    return '';
  } catch(e) {return relayNetworkDiagnostic(e);}
  finally {t.clear();}
}
async function relayBriefMatches(existing, docNo, revision, key) {
  if (!existing || existing.docNo !== docNo || existing.revision !== revision ||
      existing.e2ee !== 'aes-gcm-v1' || !existing.iv || !existing.ct || !key) return false;
  const decoded=await e2eeDecryptJson(existing.iv,existing.ct,key);
  return !!decoded && decoded.docNo===docNo && decoded.revision===revision;
}
async function pushMeetingBriefToRemote(relayUrl, onFailure=()=>{}) {
  const deny=message=>{onFailure(message);return false;};
  const url = normalizeRemoteRelayUrl(relayUrl || getConfiguredRemoteRelayUrl());
  if (detectRemoteRelayType(url) !== 'firebase') return deny('未設定可用的 QR Realtime Database。');
  const m = window.currentMeeting || {};
  const brief = getCurrentMeetingBriefObject();
  const key=m.relayKey;
  if (!key || !isWebCryptoAvailable()) return deny('缺少加密金鑰，已停止發佈。');
  const same=()=>window.currentMeeting===m && m.relayRevision===brief.revision && m.relayKey===key;
  let t1=null,t2=null;
  try {
    const path=url+'/tbm_briefs/'+encodeURIComponent(relayDocKey(m))+'.json';
    t1=createFetchTimeoutSignal(9000);
    const read=await relayAuthFetch(path,{cache:'no-store',headers:{'X-Firebase-ETag':'true'},signal:t1.signal},m,true);
    if (!read.ok) return deny(relayHttpDiagnostic(read.status,'讀取'));
    const tag=read.headers?.get('ETag');
    if (!tag) return deny('無法取得 QR 版本，已停止發佈；請確認網路或 RTDB 回應。');
    const existing=await read.json();
    t1.clear();t1=null;
    if (!same()) return false;
    let expiresAt=m.relayExpiresAt || Date.now()+RELAY_TTL_MS;
    if (existing && !existing.closed) {
      if (existing.revision!==brief.revision)
        return deny('此單已有其他裝置發佈的場次（版本不同）。請同步原主持裝置的雲端紀錄，或沿用開新單；未覆蓋原 QR。');
      if (!await relayBriefMatches(existing,brief.docNo,brief.revision,key))
        return deny('同一場次的加密金鑰不一致。請使用原主持裝置，或先同步其雲端紀錄；未覆蓋原 QR。');
      const original=await e2eeDecryptJson(existing.iv,existing.ct,key);
      const fields=['projectName','location','date','time','weather','host','workSummary','contractor','selectedPresets','hazards','measures','ppe','notes'];
      if (!original || fields.some(field=>JSON.stringify(original[field] ?? null)!==JSON.stringify(brief[field] ?? null)))
        return deny('同一場次的告知內容與雲端版本不一致。請同步原主持裝置或沿用開新單；未覆蓋原 QR。');
      if (!same()) return false;
      if (!Number.isFinite(Number(existing.expiresAt)) || Number(existing.expiresAt)<=Date.now())
        return deny('舊 QR 場次已超過有效時間。請由原主持裝置先結束收件，或沿用開新單。');
      expiresAt=Number(existing.expiresAt);
    }
    if (existing?.closed && m.relayPublished) return deny('舊 QR 已結束收件。請同步原裝置或沿用開新單。');
    if (!existing && m.relayPublished) return deny('舊 QR 場次已清除。請同步原裝置或沿用開新單，避免舊連結重新生效。');
    if (existing?.closed) {
      t1=createFetchTimeoutSignal(9000);
      const sig=await relayAuthFetch(url+'/tbm_sigs/'+encodeURIComponent(relayDocKey(m))+'.json',{cache:'no-store',signal:t1.signal},m,true);
      if (!sig.ok) return deny(relayHttpDiagnostic(sig.status,'簽名核對'));
      if (Object.keys(await sig.json() || {}).length)
        return deny('舊場次尚有未確認簽名，請由原主持裝置完成收件；未覆蓋紀錄。');
      t1.clear();t1=null;
    }
    if (!same()) return false;
    brief.expiresAt=expiresAt;
    const enc=await e2eeEncryptJson(brief,key);
    if (!enc) return deny('告知內容加密失敗，已停止發佈。');
    if (!same())return false;
    const bodyObj={
      docNo:brief.docNo,revision:brief.revision,updatedAt:Date.now(),expiresAt,e2ee:enc.e2ee,iv:enc.iv,ct:enc.ct,
      ...(m.relayProtocol===2?{ownerUid:m.relayOwnerUid}:{}),
      projectName:'[ENCRYPTED]',location:'[ENCRYPTED]',workSummary:'[ENCRYPTED]',date:'0000-00-00',
      time:'00:00',contractor:'[ENCRYPTED]',host:'[ENCRYPTED]',hazards:['[ENCRYPTED]'],measures:['[ENCRYPTED]']
    };
    t2=createFetchTimeoutSignal(9000);
    const res=await relayAuthFetch(path,{method:'PUT',headers:{'Content-Type':'application/json','If-Match':tag},
      body:JSON.stringify(bodyObj),signal:t2.signal},m,true);
    if (!res.ok) return deny(relayHttpDiagnostic(res.status,'發佈'));
    if (!same()) return false;
    m.relayExpiresAt=expiresAt;
    m.relayIssuedAt=expiresAt-RELAY_TTL_MS;
    return true;
  } catch(e) {return deny(relayNetworkDiagnostic(e));}
  finally {if(t1)t1.clear();if(t2)t2.clear();}
}

async function fetchMeetingBriefFromRemote(relayUrl, docNo, relayKey = '', relayProtocol=1) {
  const url = normalizeRemoteRelayUrl(relayUrl);
  if (detectRemoteRelayType(url) !== 'firebase' || !docNo) return null;
  const t = createFetchTimeoutSignal(9000);
  try {
    const session={docNo,relayKey,relayProtocol};
    const res = await relayAuthFetch(`${url}/tbm_briefs/${encodeURIComponent(relayDocKey(session))}.json`, {
      cache: 'no-store',
      signal: t.signal,
    },session);
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || typeof data !== 'object' || !data.docNo) return null;
    if (data.closed) return { __closed: true };
    if (data.expiresAt && Date.now() > Number(data.expiresAt)) return { __expired: true };
    if (data.e2ee !== 'aes-gcm-v1' || !data.iv || !data.ct || !relayKey || !isWebCryptoAvailable()) {
      return { __decryptFailed: true };
    }
    const plain = await e2eeDecryptJson(data.iv, data.ct, relayKey);
    if (!plain) return { __decryptFailed: true };
    if (plain.expiresAt && Date.now() > Number(plain.expiresAt)) return { __expired: true };
    return plain;
  } catch (e) {
    return null;
  } finally {
    t.clear();
  }
}

async function uploadGuestSigToRemote(relayUrl, sigRecord, relayKey = '', relayProtocol=1) {
  const url = normalizeRemoteRelayUrl(relayUrl);
  if (detectRemoteRelayType(url) !== 'firebase') return { ok: false, reason: '未設定有效後台' };
  if (!relayKey || !isWebCryptoAvailable()) {
    return { ok: false, reason: '此瀏覽器不支援端對端加密或缺少金鑰，已拒絕明文上傳' };
  }
  let timer = null;
  try {
    const enc = await e2eeEncryptJson(
      {
        ...(relayProtocol===2?{id:sigRecord.id,docNo:sigRecord.docNo,revision:sigRecord.revision}:{}),
        workerId:sigRecord.workerId,
        name: sigRecord.name,
        contractor: sigRecord.contractor,
        role: sigRecord.role,
        time: sigRecord.time,
        signatureDataUrl: sigRecord.signatureDataUrl,
      },
      relayKey
    );
    if (!enc) {
      return { ok: false, reason: '簽名加密失敗，已拒絕明文上傳' };
    }
    const session={docNo:sigRecord.docNo,relayKey,relayProtocol};
    const identity=relayProtocol===2?await window.relayIdentity(false):null;
    const payload = {
      ...(identity?{guestUid:identity.uid}:{}),
      id: sigRecord.id,
      docNo: sigRecord.docNo,
      revision: sigRecord.revision || '',
      uploadedAt: Date.now(),
      name: '[ENCRYPTED]',
      contractor: '[ENCRYPTED]',
      role: '[ENCRYPTED]',
      time: '00:00',
      signatureDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      e2ee: enc.e2ee,
      iv: enc.iv,
      ct: enc.ct,
    };
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    timer = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;
    const res = await relayAuthFetch(
      `${url}/tbm_sigs/${encodeURIComponent(relayDocKey(session))}/${encodeURIComponent(sanitizeRemoteDocKey(sigRecord.id))}.json`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: ctrl ? ctrl.signal : undefined,
      },session
    );
    return res.ok ? { ok: true } : { ok: false, reason: `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, reason: e && e.name === 'AbortError' ? '連線逾時' : e.message || '連線失敗' };
  } finally {
    if (timer) clearTimeout(timer);
  }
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
  if(m.relayProtocol===2)params.set('v','2');
  const hashPart = m.relayKey ? `#k=${encodeURIComponent(m.relayKey)}` : '';
  return `${url.toString()}?${params.toString()}${hashPart}`;
}

const pendingRelaySaves = new WeakSet();
async function pullGuestSigsFromRemote(silent = false, finalCheck = false, snapshot=null) {
  const m = window.currentMeeting;
  const revision = m?.relayRevision;
  const key = m?.relayKey;
  const stillCurrent = () => window.currentMeeting === m && m.docNo === docNo &&
    m.relayRevision === revision && m.relayKey === key;
  const docNo = m?.docNo;
  const url = relayEndpoint();
  if (!docNo || !url || (m.relayBasis && m.relayBasis !== briefingKey(m))) {
    if (!silent) showToast('本單尚未發佈，請開啟工班掃碼。', 'info');
    return null;
  }
  const tCtrl = typeof AbortController === 'function' && typeof setTimeout === 'function' ? new AbortController() : null;
  const tTimer = tCtrl ? setTimeout(() => tCtrl.abort(), 9000) : null;
  const tSig = tCtrl
    ? tCtrl.signal
    : typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(9000)
      : undefined;
  try {
    const res = await relayAuthFetch(`${url}/tbm_sigs/${encodeURIComponent(relayDocKey(m))}.json`, {
      cache: 'no-store',
      ...(snapshot ? {headers:{'X-Firebase-ETag':'true'}} : {}),
      signal: tSig,
    },m,true);
    if (!res.ok) throw Error();
    if (snapshot) {
      snapshot.tag=res.headers?.get('ETag');
      if (!snapshot.tag) throw Error('缺少簽名版本');
    }
    const data = await res.json();
    if (tTimer) clearTimeout(tTimer);
    if (window.currentMeeting !== m || m.docNo !== docNo || revision !== m.relayRevision) return null;
    let count = 0;
    let failedDecrypt = 0;
    for (const rawSig of Object.values(data || {})) {
      if (rawSig && rawSig.docNo === docNo && rawSig.revision && revision && rawSig.revision !== revision) {
        if (finalCheck) failedDecrypt++;
        continue;
      }
      if (!rawSig || rawSig.e2ee !== 'aes-gcm-v1' || !rawSig.iv || !rawSig.ct || !key) {
        failedDecrypt++;
        continue;
      }
      const plain = await e2eeDecryptJson(rawSig.iv, rawSig.ct, key);
      if (!stillCurrent()) return null;
      if (!plain || (m.relayProtocol===2 && (plain.id!==rawSig.id || plain.docNo!==rawSig.docNo || plain.revision!==rawSig.revision))) {
        failedDecrypt++;
        continue;
      }
      const result = acceptIncomingGuestSignature({ ...rawSig, ...plain }, true);
      if (result === 'added') count++;
      else if (!result) failedDecrypt++;
    }
    if (count) {
      renderRosterChips();
      renderSignedWorkersList();
      renderQrModalSignedChips();
    }
    // A previous write can fail even though the signatures are in memory.
    // Always retry on close, including when every received ID is a duplicate.
    if (count || finalCheck || pendingRelaySaves.has(m)) {
      pendingRelaySaves.add(m);
      const saved = await persistAllStateImmediately(true);
      if (!stillCurrent()) return null;
      if (!saved) {
        setConnection('qrRelayStatus', '本機未存檔，請確認儲存空間後重試', 'error');
        showToast('簽名尚未存妥，已保留雲端暫存及金鑰。', 'error');
        return null;
      }
      pendingRelaySaves.delete(m);
    }
    if (failedDecrypt) {
      setConnection('qrRelayStatus', '有簽名未能核對，暫停清除', 'error');
      if (!silent || finalCheck) showToast('有簽名未能核對，已保留雲端暫存與金鑰。', 'error');
      return null;
    }
    if (relayReady) setConnection('qrRelayStatus', '加密收件正常 · ' + getLocalTimeString(), 'ok');
    if (count || !silent) showToast(`新增 ${count} 筆工班簽名，共 ${m.signatures.length} 筆。`, 'success');
    return count;
  } catch {
    if (relayReady) setConnection('qrRelayStatus', '收件中斷，正在重試', 'error');
    if (!silent) showToast('無法接收簽名，請檢查網路。', 'error');
    return null;
  } finally {
    if (tTimer) clearTimeout(tTimer);
  }
}

async function startGuestPage() {
  for (const id of ['hostMainHeader', 'mainWorkspace', 'hostMobileBottomNav']) byId(id).style.display = 'none';
  byId('guestSigningPage').classList.remove('hidden');
  byId('guestSigningPage').classList.add('flex');
  const p = new URLSearchParams(location.search);
  const docNo = p.get('d') || p.get('docNo') || '';
  const revision = p.get('r') || '';
  const relayKey = readRelayKeyFromHash();
  const relayProtocol=p.get('v')==='2'?2:1;
  const api = relayEndpoint();
  for (const id of ['guestInputName', 'guestInputContractor', 'guestInputRole', 'guestFsSignerName']) {
    byId(id).addEventListener('input', ()=>{if (id!=='guestInputRole') selectedGuestWorkerId='';hideOfflineCode();});
  }
  byId('guestHeaderDocNo').textContent = '單號 ' + formatDisplayDocNo(docNo);
  byId('guestContent').hidden = true;
  document.querySelector('a[href="#guestSignFormCard"]').hidden = true;
  setConnection('guestConn', '正在解密並讀取本次危害告知…', 'waiting');
  try {
    if (!/^[A-Za-z0-9_-]{4,80}$/.test(docNo) || (p.has('api') && normalizeRemoteRelayUrl(p.get('api')) !== api))
      throw Error();
    const brief = await fetchMeetingBriefFromRemote(api, docNo, relayKey, relayProtocol);
    if (brief && brief.__closed) {
      byId('guestContent').hidden = true;
      setConnection('guestConn', '本場次已由主持人結束收件，此連結已作廢。', 'error');
      return;
    }
    if (brief && brief.__expired) {
      byId('guestContent').hidden = true;
      setConnection('guestConn', '本場次簽名連結已超過 12 小時效期，請向主持人取得新連結。', 'error');
      return;
    }
    if (brief && brief.__decryptFailed) {
      byId('guestContent').hidden = true;
      setConnection('guestConn', '連結缺少或無效的端對端解密金鑰，請向主持人重新索取完整連結。', 'error');
      return;
    }
    if (!validBrief(brief, docNo, revision)) throw Error();
    guestPageParams = { docNo, api, revision, relayProtocol, key: relayKey, contractor: brief.contractor, content: briefingKey(brief) };
    applyGuestMeetingBrief(brief);
    setGuestDeclLang('zh');
    byId('guestContent').hidden = false;
    document.querySelector('a[href="#guestSignFormCard"]').hidden = false;
    setConnection('guestConn', '已透過端對端加密驗證本次會議，請確認後親筆簽名。', 'ok');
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

async function submitGuestSignature(sourceCanvas = null, bypassDuplicateCheck = false) {
  if (!guestPageParams || byId('guestContent').hidden || byId('btnGuestSubmitSig').disabled) return;
  if (!byId('guestRead').checked) {
    showToast('請先確認已了解本次危害與防範對策。', 'error');
    return;
  }
  if (window.guestSending) return;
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
    openConfirmDialog('偵測到重複簽到', `「${name}」在本場次（${formatDisplayDocNo(docNo)}）已經簽過名了，確定要再補簽一次嗎？`, () =>
      submitGuestSignature(sourceCanvas, true)
    );
    return;
  }

  const cropped = cropSignatureCanvasToDataUrl(targetCanvas);
  if (!cropped) return showToast('請清楚簽名後再送出。', 'error');
  const sigRecord=guestSubmission({
    workerId:identity.workerId || '', revision:guestPageParams.revision || '',
    docNo,name,contractor,role,signatureDataUrl:cropped
  });

  const fsBtn = document.getElementById('btnGuestFsSubmitDirect');
  const mainBtn = document.getElementById('btnGuestSubmitSig');
  if (fsBtn) {
    fsBtn.disabled = true;
    fsBtn.textContent = '加密上傳中...';
  }
  if (mainBtn) mainBtn.disabled = true;
  const panels=[byId('guestSignFormCard'),byId('guestFullscreenModal')].filter(el=>el && !el.inert);
  for (const el of panels) el.inert=true;
  window.guestSending=true;
  try {
    if (!window._isInModalGuestPreview) {
      const fresh = await fetchMeetingBriefFromRemote(guestPageParams.api, docNo, guestPageParams.key || '',guestPageParams.relayProtocol||1);
      if (!validBrief(fresh, docNo, guestPageParams.revision) || guestPageParams.content !== briefingKey(fresh) || (target||'')!==String(fresh.targetContractor||'').trim()) {
        if (fresh) {
          hideOfflineCode();
          showToast(
            fresh.__closed
              ? '本場次已結束收件。'
              : fresh.__expired
                ? '簽名連結已逾時失效，請向主持人取得新連結。'
                : '會議已更新，請向主持人取得最新連結。',
            'error'
          );
        } else await showOfflineCode(sigRecord, targetCanvas);
        return;
      }
      const up = await uploadGuestSigToRemote(guestPageParams.api, sigRecord, guestPageParams.key || '',guestPageParams.relayProtocol||1).catch(()=>({ok:false}));
      if (!up.ok) {
        await showOfflineCode(sigRecord, targetCanvas);
        return;
      }
    }
  } finally {
    if (fsBtn) {
      fsBtn.disabled = false;
      fsBtn.textContent = '直接上傳';
    }
    window.guestSending=false;
    for (const el of panels) el.inert=false;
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
    : name + '，簽名已加密送出';
  byId('guestSuccessDesc').textContent = window._isInModalGuestPreview
    ? '本次僅模擬工班畫面。'
    : '請向會議主持人確認已收到本次簽名。';
  document.getElementById('guestReceiptMeta').innerHTML = `
    <div class="flex justify-between"><span class="text-slate-400">簽到單號</span><span class="font-mono font-bold">${escapeHtml(formatDisplayDocNo(sigRecord.docNo))}</span></div>
    <div class="flex justify-between"><span class="text-slate-400">簽名人員</span><span class="font-bold">${escapeHtml(name)}（${escapeHtml(role)}）</span></div>
    <div class="flex justify-between"><span class="text-slate-400">所屬廠商</span><span class="font-semibold">${escapeHtml(contractor)}</span></div>
    <div class="flex justify-between"><span class="text-slate-400">簽到時間</span><span class="font-mono font-bold tabular-nums">${getLocalDateString()} ${sigRecord.time}</span></div>
`;
  byId('guestSuccessCard').scrollIntoView({ block: 'center' });
}

async function showOfflineCode(signature, canvas) {
  if (canvas === guestFsCanvas) confirmGuestFullscreenToPreview();
  hideOfflineCode();
  retryGuestRecord=signature;
  retryGuestPreviewDataUrl =
    typeof guestFsCanvas !== 'undefined' && canvas === guestFsCanvas && typeof cropSignatureCanvasToDataUrl === 'function'
      ? cropSignatureCanvasToDataUrl(guestSigCanvas)
      : signature.signatureDataUrl;
  let enc;
  try {
    if (guestPageParams?.key && isWebCryptoAvailable()) enc=await e2eeEncryptJson(signature,guestPageParams.key);
  } catch { enc=null; }
  if (retryGuestRecord!==signature) return;
  if (!enc?.iv || !enc.ct) {
    showToast('離線回傳碼加密失敗。請保留簽名畫面，恢復連線後重試。','error');
    return;
  }
  byId('guestOfflineCodeText').value='TBM_SIG_E2EE:'+enc.iv+'.'+enc.ct;
  byId('guestOfflineCodeBox').classList.remove('hidden');
  byId('guestOfflineCodeBox').scrollIntoView({ block: 'center' });
  showToast('無法確認送達。請重試或交由主持人匯入加密回傳碼。', 'error');
}

async function importOfflineGuestCode() {
  const inp = document.getElementById('offlineGuestCodeInput');
  const meeting=window.currentMeeting;
  const raw = (inp?.value || '').trim();
  if (!raw) {
    showToast('請貼上簽名回傳碼', 'error');
    return;
  }
  try {
    if (raw.length > 2200000) throw new Error();
    let sig = null;
    if (raw.startsWith('TBM_SIG_E2EE:')) {
      const parts = raw.slice(13).split('.');
      const key = window.currentMeeting?.relayKey || '';
      if (parts.length !== 2 || !key) return showToast('此加密回傳碼與本場次金鑰不符，無法解密。', 'error');
      sig = await e2eeDecryptJson(parts[0], parts[1], key);
      if (!sig) return showToast('加密回傳碼解密失敗，請確認是否為本場次。', 'error');
    } else {
      if (!meeting?.relayRevision) {
        return showToast('本場次尚未發佈或已結束掃碼，無法匯入明文回傳碼。', 'error');
      }
      const cleaned = raw.startsWith('TBM_SIG:') ? raw.slice(8) : raw;
      sig = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(cleaned), (ch) => ch.charCodeAt(0))));
    }
    if (meeting!==window.currentMeeting || inp.value.trim()!==raw) return;
    const result=acceptIncomingGuestSignature(sig,true);
    if (result!=='added' && result!=='duplicate') return showToast('回傳碼不符、已刪除或資料不完整。','error');
    renderRosterChips();
    renderSignedWorkersList();
    renderQrModalSignedChips();
    let saved=false;
    try {saved=await persistAllStateImmediately(true);} catch {}
    if (meeting!==window.currentMeeting || inp.value.trim()!==raw) return;
    if (!saved) return showToast('簽名尚未存妥，已保留回傳碼。請確認儲存空間後重試。','error');
    inp.value='';
    showToast(result==='added'?'簽名已存入本機。':'簽名已存在並已存妥，未重複新增。','success');
  } catch (e) {
    showToast('回傳碼格式無效', 'error');
  }
}

async function closeAndRevokeGuestSession() {
  const m = window.currentMeeting;
  if (!m?.relayKey || !m.relayRevision) return showToast('目前沒有可結束的掃碼連結。', 'info');
  const { docNo, relayKey, relayRevision } = m;
  const sameSession = () => window.currentMeeting === m && m.docNo === docNo &&
    m.relayKey === relayKey && m.relayRevision === relayRevision;
  const mkTimeout = (ms) => {
    if (typeof AbortController === 'function' && typeof setTimeout === 'function') {
      const c = new AbortController();
      const id = setTimeout(() => c.abort(), ms);
      return { signal: c.signal, clear: () => clearTimeout(id) };
    }
    return {
      signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(ms) : undefined,
      clear: () => {},
    };
  };
  openConfirmDialog(
    '結束收件並作廢此連結',
    '確定要立即停用本次掃碼連結並清除雲端暫存內容嗎？（系統會先確認最後一批簽名已接收，再作廢連結並清除雲端簽名暫存）',
    async () => {
      const url = relayEndpoint();
      if (!sameSession() || !docNo || detectRemoteRelayType(url) !== 'firebase') return;
      clearInterval(hostRemotePollTimer);
      hostRemotePollTimer = null;
      allowGuestLinks(false);
      byId('guestQrCodeBox').textContent = '正在結束收件。若未成功，請再次按「結束收件」重試。';
      {
        const docKey = encodeURIComponent(relayDocKey(m));
        let t1 = null;
        let t2 = null;
        try {
          const briefUrl=`${url}/tbm_briefs/${docKey}.json`;
          t1 = mkTimeout(9000);
          const read=await relayAuthFetch(briefUrl,{headers:{'X-Firebase-ETag':'true'},cache:'no-store',signal:t1.signal},m,true);
          const tag=read.headers?.get('ETag');
          if (!read.ok || !tag) throw Error('無法核對告知版本');
          const brief=await read.json();
          t1.clear();
          t1 = null;
          if (!sameSession()) return;
          if (brief && !brief.closed && !await relayBriefMatches(brief,docNo,relayRevision,m.relayKey))
            return showToast('其他裝置的場次版本或金鑰不符，已停止作廢舊連結。','error');
          if (!sameSession()) return;
          t2 = mkTimeout(9000);
          const res = await relayAuthFetch(briefUrl, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json','If-Match':tag },
            body: JSON.stringify({
              docNo: m.docNo,
              ...(m.relayProtocol===2?{ownerUid:m.relayOwnerUid}:{}),
              revision: 'CLOSED',
              closed: true,
              updatedAt: Date.now(),
            }),
            signal: t2.signal,
          },m,true);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
        } catch (e) {
          showToast('無法連線至雲端停用連結，已保留目前金鑰，請於網路恢復後重試。', 'error');
          return;
        } finally {
          if (t1) t1.clear();
          if (t2) t2.clear();
        }
        const snapshot={};
        let pulled = null;
        try {
          if (!sameSession()) return;
          pulled = await pullGuestSigsFromRemote(true, true,snapshot);
        } catch (e) {
          pulled = null;
        }
        if (pulled === null) {
          showToast('雲端連結已停用，但最後一批簽名尚未確認收齊，已保留金鑰，請於網路恢復後重試。', 'error');
          return;
        }
        if (!sameSession()) return;
        let t3 = null;
        try {
          if (!snapshot.tag) throw Error('缺少簽名版本');
          t3 = mkTimeout(9000);
          const delRes = await relayAuthFetch(`${url}/tbm_sigs/${docKey}.json`, {
            method: 'DELETE',headers:{'If-Match':snapshot.tag},
            signal: t3.signal,
          },m,true);
          if (!delRes.ok) throw new Error(`HTTP ${delRes.status}`);
        } catch (e) {
          showToast('連結已停用，可能仍有新簽名或清除失敗。已保留金鑰，請再按結束收件。', 'error');
          return;
        } finally {
          if (t3) t3.clear();
        }
      }
      if (!sameSession()) return;
      if(!await releaseRelaySession(m))return showToast('簽名已保存，場次索引未清除，請再次結束收件。','error');
      if(!sameSession())return;
      m.relayPublished=false;
      m.relayRevision = '';
      m.relayKey = '';delete m.relayProtocol;delete m.relayOwnerUid;
      m.relayExpiresAt = 0;
      const saved = await persistAllStateImmediately(true);
      closeGuestQrModal();
      if (!saved) return showToast('簽名已存妥，連結已停用，但本機結案狀態未存檔。', 'error');
      showToast('已停用連結、收齊簽名並確認清除雲端暫存。', 'success');
    }
  );
}

function confirmClearAllLocalData() {
  openConfirmDialog(
    '清除本機所有資料',
    '確定要徹底清除這台裝置上所有會議紀錄、常用名冊、親筆簽名、現場照片與登入狀態嗎？（已同步至個人 Google 雲端硬碟的檔案不會被刪除）',
    async () => {
      window.__tbmWipingLocalData = true;
      forgetForeignNoticeQrTickets();
      if (typeof hostRemotePollTimer !== 'undefined' && hostRemotePollTimer) {
        clearInterval(hostRemotePollTimer);
        hostRemotePollTimer = null;
      }
      if (typeof cloudAutoSyncDebounce !== 'undefined' && cloudAutoSyncDebounce) {
        clearTimeout(cloudAutoSyncDebounce);
      }
      if (typeof rosterAutoSyncDebounce !== 'undefined' && rosterAutoSyncDebounce) {
        clearTimeout(rosterAutoSyncDebounce);
      }
      try {
        if (typeof saveQueue !== 'undefined' && saveQueue) await saveQueue;
      } catch (e) {}
      let dbStatus = 'ok';
      try {
        if (window.indexedDB) {
          dbStatus = await new Promise((resolve) => {
            const req = indexedDB.deleteDatabase('TbmKyStorageDB_V5');
            req.onsuccess = () => resolve('ok');
            req.onerror = () => resolve('error');
            req.onblocked = () => resolve('blocked');
          });
        }
      } catch (e) {
        dbStatus = 'error';
      }
      if (dbStatus === 'blocked') {
        window.__tbmWipingLocalData = false;
        showToast('本機資料庫正被其他分頁使用，請先關閉其他 Safety 分頁後再重試。', 'error');
        return;
      }
      if (dbStatus === 'error') {
        window.__tbmWipingLocalData = false;
        showToast('清除本機資料庫失敗，請重新整理後再試一次。', 'error');
        return;
      }
      try {
        if (window.googleAuthState) window.googleAuthState.accessToken = null;
        if (window.firebase?.apps?.length && window.firebase.auth().currentUser) {
          await window.firebase.auth().signOut();
        }
      } catch (e) {}
      try {
        if (window.indexedDB) {
          await Promise.race([
            new Promise((resolve) => {
              const req = indexedDB.deleteDatabase('firebaseLocalStorageDb');
              req.onsuccess = req.onerror = req.onblocked = () => resolve();
            }),
            new Promise((resolve) => setTimeout(resolve, 800)),
          ]);
        }
      } catch (e) {}
      try {
        if (typeof signOutGoogleAccount === 'function') signOutGoogleAccount(true);
      } catch (e) {}
      try {
        const toRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && /^(tbm_|safesite_|TBM_|firebase:)/i.test(k)) toRemove.push(k);
        }
        toRemove.forEach((k) => localStorage.removeItem(k));
      } catch (e) {}
      try {
        const sRemove = [];
        for (let i = 0; i < sessionStorage.length; i++) {
          const k = sessionStorage.key(i);
          if (k && /^(tbm_|safesite_|TBM_|firebase:)/i.test(k)) sRemove.push(k);
        }
        sRemove.forEach((k) => sessionStorage.removeItem(k));
      } catch (e) {}
      try {
        if (typeof caches !== 'undefined' && caches.keys) {
          const keys = await caches.keys();
          await Promise.all(keys.filter((k) => k.startsWith('safesite-tbm-')).map((k) => caches.delete(k)));
        }
      } catch (e) {}
      showToast('已徹底清除本機所有個資與快取，即將重新整理…', 'success');
      setTimeout(() => window.location.reload(), 700);
    }
  );
}

function mountPrivacySecurityUi() {
  const refMeta = document.querySelector('meta[name="referrer"]');
  if (refMeta) refMeta.setAttribute('content', 'no-referrer');

  const qrHint = document.getElementById('qrModalHintText');
  if (qrHint) {
    qrHint.textContent =
      '本連結採 AES-256 端對端加密，12 小時後自動失效。關閉此視窗只會停止自動收件，若要立即停用請按下方「結束收件並作廢連結」。';
  }

  const qrModal = document.getElementById('guestQrModal');
  if (qrModal && !document.getElementById('btnRevokeGuestSession')) {
    const previewBtn = qrModal.querySelector('button[onclick="previewGuestModeInModal()"]');
    const actionsWrap = previewBtn?.closest('.space-y-2');
    if (actionsWrap) {
      const revokeBtn = document.createElement('button');
      revokeBtn.id = 'btnRevokeGuestSession';
      revokeBtn.type = 'button';
      revokeBtn.className =
        'w-full bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold px-3.5 py-2 rounded-xl text-xs transition inline-flex items-center justify-center gap-1.5';
      revokeBtn.innerHTML = '<i class="fa-solid fa-ban"></i><span>結束收件並作廢此連結（清除雲端暫存）</span>';
      revokeBtn.addEventListener('click', closeAndRevokeGuestSession);
      actionsWrap.appendChild(revokeBtn);
    }
  }

  const brandNotice = document.getElementById('brandCloudSyncNotice');
    bindSitePhotoLightbox();
  if (brandNotice && !document.getElementById('privacySecurityBox')) {
    const box = document.createElement('div');
    box.id = 'privacySecurityBox';
    box.className = 'pt-2 border-t border-slate-100 space-y-2';
    box.innerHTML = `
      <div class="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80 text-[0.76rem] text-slate-700 space-y-1">
        <div class="font-bold text-emerald-900 flex items-center gap-1.5">
          <i class="fa-solid fa-shield-halved text-emerald-700"></i>
          <span>隱私權與加密保護</span>
        </div>
        <p class="leading-relaxed">會議紀錄、名冊、簽名與照片預設保存於您的本機裝置與個人 Google 雲端硬碟（若主動送交「企業專案檔案室」，該筆紀錄將同步存於該專案團隊的 Firebase Firestore）；跨裝置掃碼採用 <strong>AES-256-GCM 端對端加密</strong>（金鑰僅存在連結 # 片段不經伺服器），連結 12 小時後自動失效。</p>
        <p class="mt-2"><a href="./privacy.html" target="_blank" rel="noopener" class="font-bold text-teal-800 underline hover:text-teal-900">檢視完整隱私權政策與服務條款 →</a></p>
      </div>
      <button type="button" onclick="confirmClearAllLocalData()" class="w-full bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold px-3.5 py-2.5 rounded-xl text-xs transition inline-flex items-center justify-center gap-1.5">
        <i class="fa-solid fa-trash-can"></i>
        <span>一鍵清除本機所有個資與快取（共用裝置離場用）</span>
      </button>
    `;
    brandNotice.insertAdjacentElement('afterend', box);
  }
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountPrivacySecurityUi);
  } else {
    mountPrivacySecurityUi();
  }
}
function openSitePhotoLightbox(src) {
  const safeSrc = imageSource(src);
  if (!safeSrc) return;
  let overlay = document.getElementById('sitePhotoLightbox');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'sitePhotoLightbox';
    overlay.className = 'fixed inset-0 z-[160] bg-slate-950/90 backdrop-blur-sm flex flex-col items-center justify-center p-4';
    overlay.innerHTML = `
      <button type="button" id="sitePhotoLightboxClose" aria-label="關閉大圖預覽" class="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white text-lg font-bold flex items-center justify-center">✕</button>
      <img id="sitePhotoLightboxImg" alt="現場佐證照大圖" class="max-w-full max-h-[85vh] object-contain rounded-xl shadow-2xl border border-white/20 bg-slate-900">
      <div class="text-xs text-slate-300 mt-3">點擊任意空白處或右上角 ✕ 關閉預覽</div>
    `;
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay || e.target.id === 'sitePhotoLightboxClose') overlay.classList.add('hidden');
    });
    document.body.appendChild(overlay);
  }
  const img = document.getElementById('sitePhotoLightboxImg');
  if (img) img.src = safeSrc;
  overlay.classList.remove('hidden');
}

function bindSitePhotoLightbox() {
  const container = document.getElementById('sitePhotosPreview');
  if (!container || container.dataset.lightboxBound) return;
  container.dataset.lightboxBound = '1';
  container.addEventListener('click', (e) => {
    const img = e.target.closest('img');
    if (img && img.src) openSitePhotoLightbox(img.src);
  });
}

// --- PWA Service Worker, LINE In-App Browser Guard & 24h Expired Firebase Relay Cleanup ---
function registerSafeSiteServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (!/^https?:$/.test(location.protocol)) return;
  if (location.protocol === 'http:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;
  navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
}

function mountInAppBrowserBanner() {
  if (document.getElementById('inAppBrowserGuardBanner')) return;
  const ua = navigator.userAgent || '';
  const isInApp = /\bLine\//i.test(ua) || /FBAN|FBAV|Instagram|MicroMessenger/i.test(ua);
  if (!isInApp) return;
  const bar = document.createElement('div');
  bar.id = 'inAppBrowserGuardBanner';
  bar.className = 'sticky top-0 z-[120] bg-amber-400 text-slate-950 px-3 py-2 text-xs font-semibold flex flex-wrap items-center justify-between gap-2 shadow';
  bar.innerHTML = `
    <span>偵測到您正使用 App 內建瀏覽器（如 LINE），建議改用 Safari／Chrome 開啟以確保簽名與存檔正常。</span>
    <div class="flex items-center gap-1.5 shrink-0">
      <button type="button" id="copyUrlForExternalBrowserBtn" class="bg-slate-950 text-white px-2.5 py-1 rounded-md text-[11px] font-bold">複製網址</button>
      <button type="button" id="dismissInAppBannerBtn" aria-label="關閉提示" class="px-1.5 py-1 text-slate-900 font-bold">✕</button>
    </div>
  `;
  document.body.prepend(bar);
  byId('copyUrlForExternalBrowserBtn')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      showToast('已複製網址，請貼到 Safari 或 Chrome 開啟', 'success');
    } catch {
      showToast('請點右上角選單選擇「以預設瀏覽器開啟」', 'info');
    }
  });
  byId('dismissInAppBannerBtn')?.addEventListener('click', () => bar.remove());
}

async function cleanupExpiredRemoteRelays() {
  if (window.__tbmExpiredCleanupDone) return;
  window.__tbmExpiredCleanupDone = true;
  if (new URLSearchParams(location.search).has('g') || new URLSearchParams(location.search).has('guest') || (typeof noticeQrMode==='function'&&noticeQrMode())) return;
  const url = typeof relayEndpoint === 'function' ? relayEndpoint() : '';
  if (!url || detectRemoteRelayType(url) !== 'firebase') return;
  const now = Date.now();
  const list = Array.isArray(window.savedMeetings) ? window.savedMeetings : [];
  const targets = list.filter((m) => {
    if (!m || !m.docNo || m.relayCleaned) return false;
    const exp = Number(m.relayExpiresAt || 0);
    const issued = Number(m.relayIssuedAt || 0);
    const isExpired = (exp > 0 && now > exp) || (issued > 0 && now - issued > 24 * 3600 * 1000);
    if (!isExpired) return false;
    if (window.currentMeeting && window.currentMeeting.docNo === m.docNo && exp > now) return false;
    return true;
  });
  if (!targets.length) return;
  let cleanedAny = false;
  for (const m of targets.slice(0, 8)) {
    const docKey = encodeURIComponent(relayDocKey(m));
    try {
      const owner=getLocalWorkspaceOwnerEmail(), revision=m.relayRevision, key=m.relayKey;
      const same=()=>!window.__tbmWipingLocalData && !window.switchingWorkspace && owner===getLocalWorkspaceOwnerEmail() &&
        window.savedMeetings.some(item=>item.docNo===m.docNo && item.relayRevision===revision && item.relayKey===key) &&
        (window.currentMeeting?.docNo!==m.docNo || (window.currentMeeting.relayRevision===revision && window.currentMeeting.relayKey===key));
      if (!revision || !key || !same()) continue;
      const opts={cache:'no-store',headers:{'X-Firebase-ETag':'true'}};
      const briefUrl=`${url}/tbm_briefs/${docKey}.json`, sigUrl=`${url}/tbm_sigs/${docKey}.json`;
      const briefRes=await relayAuthFetch(briefUrl,opts,m,true);
      const briefTag=briefRes.headers?.get('ETag');
      if (!briefRes.ok || !briefTag) continue;
      const brief=await briefRes.json();
      if (brief && !brief.closed && (brief.revision!==revision || Number(brief.expiresAt)>now ||
          !await relayBriefMatches(brief,m.docNo,revision,key))) continue;
      if (!same()) continue;
      const checkRes=await relayAuthFetch(sigUrl,opts,m,true);
      const sigTag=checkRes.headers?.get('ETag');
      if (!checkRes.ok || !sigTag || !same()) continue;
      const remoteSigs = await checkRes.json();
      const entries = Object.values(remoteSigs || {});
      let hasUnresolvedRemote = false;
      const stagedSigs = [];
      if (entries.length) {
        if (!m.relayKey || !isWebCryptoAvailable()) continue;
        for (const rawSig of entries) {
          if (rawSig && rawSig.docNo === m.docNo && rawSig.revision && revision && rawSig.revision !== revision) {
            hasUnresolvedRemote = true;
            continue;
          }
          if (!rawSig || rawSig.e2ee !== 'aes-gcm-v1' || !rawSig.iv || !rawSig.ct) {
            hasUnresolvedRemote = true;
            continue;
          }
          const plain = await e2eeDecryptJson(rawSig.iv, rawSig.ct, m.relayKey);
          if (!same()) {
            hasUnresolvedRemote = true;
            break;
          }
          if (!plain || (m.relayProtocol===2 && (plain.id!==rawSig.id || plain.docNo!==rawSig.docNo || plain.revision!==rawSig.revision))) {
            hasUnresolvedRemote = true;
            continue;
          }
          const sig = { ...rawSig, ...plain };
          const validFormat =
            sig.docNo === m.docNo &&
            (sig.revision || '') === (m.relayRevision || '') &&
            typeof sig.id === 'string' &&
            /^gsig_[a-zA-Z0-9_-]{1,100}$/.test(sig.id) &&
            ['name', 'contractor', 'role', 'time'].every(
              (k) => typeof (sig[k] ?? '') === 'string' && (sig[k] || '').length <= 120
            ) &&
            !!sig.name?.trim() &&
            typeof imageSource === 'function' &&
            !!imageSource(sig.signatureDataUrl) &&
            sig.signatureDataUrl.length <= 1500000;
          if (!validFormat) {
            hasUnresolvedRemote = true;
            continue;
          }
          stagedSigs.push({
            workerId:typeof sig.workerId==='string'?sig.workerId:'',
            name: sig.name.trim(),
            contractor: sig.contractor || m.contractor || '-',
            role: sig.role || '施工人員',
            id: sig.id,
            signatureDataUrl: sig.signatureDataUrl,
            time: sig.time || (typeof getLocalTimeString === 'function' ? getLocalTimeString() : ''),
          });
        }
        if (hasUnresolvedRemote || !same() || !window.savedMeetings.includes(m)) continue;
        const isCur = !!(window.currentMeeting && window.currentMeeting.docNo === m.docNo);
        const targetsToSync = isCur && window.currentMeeting !== m ? [m, window.currentMeeting] : [m];
        const toAdd = [];
        for (const cleanSig of stagedSigs) {
          const isDeleted = targetsToSync.some((t) => Array.isArray(t.deletedSignatureIds) && t.deletedSignatureIds.includes(cleanSig.id));
          if (isDeleted) continue;
          let conflict = false;
          for (const t of targetsToSync) {
            const existing = (t.signatures || []).find((s) => s?.id === cleanSig.id);
            if (existing && (existing.signatureDataUrl !== cleanSig.signatureDataUrl || existing.name !== cleanSig.name || existing.contractor !== cleanSig.contractor)) {
              conflict = true;
              break;
            }
          }
          if (conflict) {
            hasUnresolvedRemote = true;
            break;
          }
          toAdd.push(cleanSig);
        }
        if (hasUnresolvedRemote || !same() || !window.savedMeetings.includes(m)) continue;
        for (const cleanSig of toAdd) {
          for (const t of targetsToSync) {
            if (!Array.isArray(t.signatures)) t.signatures = [];
            if (!t.signatures.some((s) => s?.id === cleanSig.id)) {
              t.signatures.push({ ...cleanSig });
              t.isDefaultUnmodified = false;
            }
          }
        }
        // Retry a previously failed write even when this pass found only duplicates.
        {
          try {
            if (isCur && typeof renderSignedWorkersList === 'function') renderSignedWorkersList();
            const savedOk =
              typeof persistAllStateImmediately === 'function' ? await persistAllStateImmediately(false) : false;
            if (!savedOk) continue;
          } catch {
            continue;
          }
        }
      }
      if (!same()) continue;
      const stored=window.savedMeetings.find(item=>item.docNo===m.docNo);
      if (!m.signatures.every(sig=>stored.signatures.some(item=>signatureSyncId(sig)===signatureSyncId(item)))) continue;
      let bRes,sRes;
      if(m.relayProtocol===2){
        sRes=await relayAuthFetch(sigUrl,{method:'DELETE',headers:{'If-Match':sigTag}},m,true);
        if(!sRes.ok||!same())continue;
        bRes=await relayAuthFetch(briefUrl,{method:'PUT',headers:{'Content-Type':'application/json','If-Match':briefTag},body:JSON.stringify({docNo:m.docNo,ownerUid:m.relayOwnerUid,revision:'CLOSED',closed:true,updatedAt:Date.now()})},m,true);
        if(!bRes.ok||!same()||!await releaseRelaySession(m))continue;
      }else{
        bRes=await fetch(briefUrl,{method:'DELETE',headers:{'If-Match':briefTag}});
        if(!bRes.ok||!same())continue;
        sRes=await fetch(sigUrl,{method:'DELETE',headers:{'If-Match':sigTag}});
      }
      if (sRes.ok && same()) {
        for (const t of [...window.savedMeetings,window.currentMeeting]) {
          if (t?.docNo!==m.docNo || t.relayRevision!==revision || t.relayKey!==key) continue;
          t.relayPublished=false;
          t.relayCleaned=true;
          t.relayRevision='';
          t.relayBasis='';
          t.relayExpiresAt=0;
          delete t.relayKey;delete t.relayProtocol;delete t.relayOwnerUid;
        }
        cleanedAny = true;
      }
    } catch {}
  }
  if (cleanedAny && typeof persistAllStateImmediately === 'function') {
    try {
      persistAllStateImmediately(false);
    } catch {}
  }
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.addEventListener('load', () => {
    registerSafeSiteServiceWorker();
    mountInAppBrowserBanner();
    setTimeout(() => cleanupExpiredRemoteRelays(), 3500);
  });
}
