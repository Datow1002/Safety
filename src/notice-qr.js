// Candidate: independent contractor notice return. It never reads or writes TBM records.
const NOTICE_QR_TTL=72*60*60*1000; // Server allows 72 hours plus 5 minutes of clock skew for new links.
const NOTICE_QR_FIELDS={
  task:'工程／承攬作業名稱',location:'作業地點／區域',issuerCompany:'交付承攬單位',issuerName:'告知人姓名',issuerRole:'告知人職務',
  contractor:'受告知承攬商／再承攬商',recipientName:'受告知人姓名',recipientRole:'受告知人身分',
  method:'告知方式',contractDate:'交付承攬日期',noticeDate:'實際告知日期',noticeTime:'實際告知時間',startDate:'預定開工日期',startTime:'預定開工時間',
  scope:'承攬範圍與作業活動',environment:'工作環境及相鄰／共同作業條件',assessmentRef:'事前風險評估日期、編號與結果',
  hazards:'已辨識危害因素',controls:'應採安全衛生設備及防護措施',followup:'執行確認、配合事項與變更再告知',emergency:'停工條件、緊急應變與聯絡方式'
};
// New compact first-party link uses the original 256-bit key, never a lookup code.
const noticeQrCompactMode=(hash=location.hash)=>/^#n(?:=|$)/.test(String(hash||''));
const noticeQrMode=()=>noticeQrCompactMode()||(new URLSearchParams(location.search).get('g')==='1'&&new URLSearchParams(location.search).get('cn')==='1');
const noticeQrKeyValid=key=>/^[A-Za-z0-9_-]{43}$/.test(key||'');
function noticeQrGuestKey(){
  if(!noticeQrCompactMode())return readRelayKeyFromHash(); // original v1 guest URL
  const key=/^#n=([A-Za-z0-9_-]{43})$/.exec(location.hash)?.[1]||'';
  // Reject truncated, ambiguous or non-canonical fragment values; never fall back to a different key.
  try{return noticeQrKeyValid(key)&&bytesToBase64Url(base64UrlToBytes(key))===key?key:'';}catch{return '';}
}
const noticeQrHash=async value=>workPlanPdfHash(new TextEncoder().encode(JSON.stringify(value)));
const noticeQrRoute=key=>{if(!noticeQrKeyValid(key))throw Error('缺少安全加密金鑰');return 'n1_'+sha256HexSync('SafeSite/notice-qr/v1/'+key);};
const noticeQrContent=row=>Object.fromEntries(['project','projectCode',...Object.keys(NOTICE_QR_FIELDS)].map(k=>[k,row[k]]));
function validNoticeQrContent(content){
  const keys=['project','projectCode',...Object.keys(NOTICE_QR_FIELDS)];
  return !!content&&Object.keys(content).length===keys.length&&keys.every(k=>typeof content[k]==='string'&&content[k].length<=(['scope','environment','assessmentRef','hazards','controls','followup','emergency'].includes(k)?1000:300)&&(k==='projectCode'||content[k].trim()))&&
    ['承攬人代表人','承攬人授權代理人（含工作場所負責人）'].includes(content.recipientRole)&&['書面／電子文件','協商會議紀錄'].includes(content.method);
}
async function noticeQrRevision(content,id,updatedAt,expiresAt){
  if(!validNoticeQrContent(content)||!/^CN-[a-f0-9]{32}$/.test(id)||!Number.isFinite(updatedAt)||!Number.isFinite(expiresAt))throw Error('告知資料或版次不完整。');
  return noticeQrHash(['contractor-notice-qr-v1',id,updatedAt,expiresAt,...Object.keys(noticeQrContent(content)).map(k=>content[k])]);
}
function noticeQrUrl(key){
  const u=new URL(location.href);u.search='';u.hash='';
  if(u.protocol!=='https:')throw Error('需在 HTTPS 正式網站使用');
  if(!noticeQrKeyValid(key))throw Error('缺少安全加密金鑰');
  u.hash='n='+key; // Fragment never travels in the HTTP request; no third-party redirect.
  return u.toString();
}
function noticeQrShareText(link,expiresAt){
  return '請指定承攬商代表人／授權代理人本人於 '+new Date(expiresAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false})+'（台灣時間）前開啟以下完整私密連結，閱讀行前危害告知、親筆簽名並回傳。不需登入。請勿轉傳或代簽；回傳後尚須告知人核對歸檔。\n'+link;
}
async function noticeQrRequest(ticket,endpoint,{method='GET',data,owner=false}={}){
  const route=noticeQrRoute(ticket.key), path=relayEndpoint()+'/notice_qr/'+route+'/'+endpoint+'.json';
  if(!['brief','return'].includes(endpoint))throw Error('不合法的收件端點');
  const controller=createFetchTimeoutSignal(9000);
  try{
    const res=await relayAuthFetch(path,{method,cache:'no-store',headers:{'Content-Type':'application/json'},...(data===undefined?{}:{body:JSON.stringify(data)}),signal:controller.signal},{relayProtocol:2,relayOwnerUid:ticket.ownerUid||''},owner);
    if(!res.ok)throw Error('簽認收件未確認（HTTP '+res.status+'）');
    return res.json();
  }finally{controller.clear();}
}
async function noticeQrReadBrief(ticket,owner=false){
  const brief=await noticeQrRequest(ticket,'brief',{owner});
  if(!brief||typeof brief!=='object'||brief.closed!==false||!Number.isFinite(brief.expiresAt)||Date.now()>=brief.expiresAt||!/^[a-f0-9]{64}$/.test(brief.revision||'')||typeof brief.ct!=='string'||brief.ct.length>100000||!/^[A-Za-z0-9_-]{16}$/.test(brief.iv||''))
    throw Error('連結已失效或無法確認告知資料。');
  const plain=await e2eeDecryptJson(brief.iv,brief.ct,ticket.key);
  if(!plain||plain.kind!=='notice-brief-v1'||plain.expiresAt!==brief.expiresAt||plain.revision!==brief.revision||
    await noticeQrRevision(plain.content,plain.id,plain.updatedAt,plain.expiresAt)!==brief.revision)throw Error('無法驗證告知內容及版本。');
  return plain;
}
function noticeQrDetails(content){
  return '<article class="permit-sheet"><div><strong>工程專案</strong><span>'+escapeHtml([content.projectCode,content.project].filter(Boolean).join(' ｜ '))+'</span></div>'+
    Object.entries(NOTICE_QR_FIELDS).map(([key,label])=>'<div><strong>'+escapeHtml(label)+'</strong><span>'+escapeHtml(content[key])+'</span></div>').join('')+'</article>';
}
// A local recipient copy, deliberately distinct from the issuer's archived notice.
// The only inputs are the disclosed brief and precisely the recipient ink accepted by the server.
async function buildNoticeQrRecipientPdf(brief,ink,returnedAt,preview=false){
  if(!window.jspdf?.jsPDF||typeof html2canvas!=='function')throw Error('PDF 元件尚未就緒');
  const label='回簽副本／待告知人核對歸檔（非正式核備）';
  const code=noticeDisplayCode(brief.id),stamp=new Date(returnedAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false});
  const stage=document.createElement('div');stage.className='plan-print cn-receipt-print';stage.setAttribute('aria-hidden','true');document.body.appendChild(stage);
  const pages=[];
  const addPage=()=>{
    const p=document.createElement('section');
    p.innerHTML='<header>承攬商行前危害告知｜'+escapeHtml(code)+'</header><h2 style="font-size:22px;color:#9a3412;margin:12px 0">'+label+'</h2><article class="permit-sheet"></article><footer></footer>';
    stage.append(p);pages.push(p);return p.querySelector('article');
  };
  try{
    await document.fonts.ready;
    const template=document.createElement('template');template.innerHTML=noticeQrDetails(brief.content);
    const rows=[...template.content.querySelector('article').children];
    const line=(name,value)=>{const el=document.createElement('div'),title=document.createElement('strong'),span=document.createElement('span');title.textContent=name;span.textContent=value;el.append(title,span);return el;};
    rows.push(line('回傳確認時間（裝置時間）',stamp+'（台灣時間）'),line('告知版本時間',new Date(brief.updatedAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false})+'（台灣時間）'),
      line('簽認聲明','本人確認：我是指定承攬商代表人／授權代理人，已實際閱讀並確認告知內容。回傳成功尚待告知人核對身分、實際告知與歸檔。本副本不含告知人簽名，並非正式雙方簽認紀錄、核備或開工許可。'));
    const sig=line('承攬商代表人／代理人簽名','');const image=document.createElement('img');image.alt='回傳之承攬商親筆簽名';image.src=ink;image.style.cssText='max-width:100%;max-height:110px;object-fit:contain;display:block';sig.querySelector('span').append(image);rows.push(sig);
    let sheet=addPage();
    for(const row of rows){
      const span=row.querySelector('span'),parts=[];
      if(!span.querySelector('img')&&(span.textContent.length>350||(span.textContent.match(/\n/g)||[]).length>14)){
        let part='',lines=0;
        const flush=()=>{parts.push(line(row.querySelector('strong').textContent+(parts.length?'（續）':''),part));part='';lines=0;};
        for(const ch of span.textContent){if(part.length>=350||lines>=14)flush();part+=ch;if(ch==='\n')lines++;}if(part)flush();
      }else parts.push(row);
      for(const item of parts){
        sheet.append(item);await Promise.all([...item.querySelectorAll('img')].map(img=>img.decode()));
        if(sheet.offsetHeight>900){item.remove();sheet=addPage();sheet.append(item);if(sheet.offsetHeight>900)throw Error('副本內容過長，無法完整排版');}
      }
    }
    if(preview){pages.forEach((p,i)=>p.querySelector('footer').textContent=code+' ｜ 回簽副本（非正式核備） ｜ '+(i+1)+' / '+pages.length);return livePreviewPaperPages(pages);}
    const pdf=new window.jspdf.jsPDF({unit:'mm',format:'a4'});
    pdf.setProperties({title:code+' - recipient return copy',subject:'Recipient copy - pending issuer review; not formally archived'});
    for(const [i,p] of pages.entries()){
      p.querySelector('footer').textContent=code+' ｜ 回簽副本（非正式核備） ｜ '+(i+1)+' / '+pages.length;
      const canvas=await html2canvas(p,{scale:1.6,backgroundColor:'#fff',logging:false});
      try{if(i)pdf.addPage();pdf.addImage(canvas.toDataURL('image/jpeg',.93),'JPEG',0,0,210,297);}finally{canvas.width=canvas.height=0;}
    }
    return pdf.output('blob');
  }finally{stage.remove();}
}
function showNoticeQrRecipientReceipt(mount,brief,ink,returnedAt){
  const receipt=document.createElement('section');receipt.className='work-guide-banner cn-receipt-result';
  receipt.innerHTML='<h2 class="font-bold text-lg">保留您的回簽副本</h2><p>已回傳成功，尚待告知人核對歸檔。請下載 A4 PDF 留存；離開此頁後無法用同一連結重新取得副本。</p><p role="status" data-cn-receipt-status>正在產生 A4 PDF…</p><button type="button" class="permit-action" data-cn-receipt-retry hidden>重新產生 PDF</button><button type="button" class="permit-action" data-cn-receipt-preview hidden>預覽 A4 回簽副本</button><a class="permit-action primary" data-cn-receipt-download hidden>下載 A4 回簽副本</a>';
  mount.append(receipt);
  const status=receipt.querySelector('[data-cn-receipt-status]'),retry=receipt.querySelector('[data-cn-receipt-retry]'),download=receipt.querySelector('[data-cn-receipt-download]');
  const previewButton=receipt.querySelector('[data-cn-receipt-preview]');
  let objectUrl='',busy=false,visible=true,autoAttempted=false,previewDialog=null;
  previewButton.onclick=()=>{if(visible&&receipt.isConnected&&objectUrl)previewDialog=openWorkPaperPreview('承攬商回簽副本',()=>buildNoticeQrRecipientPdf(brief,ink,returnedAt,true),()=>visible&&receipt.isConnected&&!!objectUrl,()=>download.click());};
  const release=()=>{if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl='';download.removeAttribute('href');download.hidden=true;previewButton.hidden=true;};
  const generate=async()=>{
    if(busy||!receipt.isConnected)return;busy=true;release();retry.hidden=true;status.textContent='正在產生 A4 PDF…';
    try{
      const blob=await buildNoticeQrRecipientPdf(brief,ink,returnedAt);
      if(!receipt.isConnected||!visible)return;
      objectUrl=URL.createObjectURL(blob);download.href=objectUrl;download.download=noticeDisplayCode(brief.id)+'-回簽副本.pdf';download.hidden=false;previewButton.hidden=false;
      status.textContent='A4 PDF 已產生，請確認下載是否完成；若瀏覽器未自動下載，請點選下方按鈕。';
      if(!autoAttempted){autoAttempted=true;try{download.click();}catch{}}
    }catch{status.textContent='已回傳成功，但 PDF 產生失敗。請重新產生副本（不會再次送出簽名）。';retry.hidden=false;}
    finally{busy=false;}
  };
  retry.onclick=generate;
  window.addEventListener('pagehide',()=>{visible=false;if(previewDialog?.open)previewDialog.close();release();});
  window.addEventListener('pageshow',e=>{visible=true;if(e.persisted&&!objectUrl){status.textContent='請重新產生副本。';retry.hidden=false;}});
  void generate();
}
async function startContractorNoticeQrGuest(){
  for(const id of ['hostMainHeader','mainWorkspace','hostMobileBottomNav','guestSigningPage']){const node=byId(id);if(node)node.style.display='none';}
  document.body.classList.remove('pb-24');
  const mount=document.createElement('main');mount.className='permit-panel';mount.style.cssText='max-width:740px;width:100%;margin:auto;';
  mount.innerHTML='<h1 class="font-bold text-lg">承攬商行前危害告知｜指定人員回簽</h1><p role="status" data-cn-guest-status>正在確認加密告知單…</p><section data-cn-guest-content hidden></section>';
  document.body.appendChild(mount);
  const status=mount.querySelector('[data-cn-guest-status]'),body=mount.querySelector('[data-cn-guest-content]'),key=noticeQrGuestKey();
  try{
    if(!noticeQrKeyValid(key)||!isWebCryptoAvailable())throw Error('需開啟完整安全連結。');
    const ticket={key},brief=await noticeQrReadBrief(ticket);
    body.hidden=false;
    body.innerHTML='<p class="work-guide-banner">本單僅供指定承攬商代表人／授權代理人親自簽認，不是 TBM 或開工許可。連結只證明持有人能讀取資料，不等於身分認證；不得轉傳代簽。告知人須另核對本人及實際告知後才歸檔。</p><p>告知紀錄：'+escapeHtml(noticeDisplayCode(brief.id))+'</p>'+noticeQrDetails(brief.content)+
      '<p>指定簽認人：<strong>'+escapeHtml(brief.content.recipientName)+'</strong>（'+escapeHtml(brief.content.contractor)+'）</p>'+
      '<label class="permit-check"><input type="checkbox" data-cn-self>我是上述指定承攬商代表人／授權代理人本人，已實際閱讀並確認告知內容。</label>'+
      '<div class="permit-sign"><strong>親筆簽名</strong><button type="button" class="permit-action" data-cn-clear>清除</button><canvas id="cn-guest-pad" aria-label="承攬人本人簽名"></canvas><span id="cn-guest-hint">在此親筆簽名</span></div>'+
      '<button type="button" class="permit-action primary" data-cn-submit>確認並安全回傳</button>';
    const canvas=body.querySelector('canvas'),check=body.querySelector('[data-cn-self]'),button=body.querySelector('[data-cn-submit]');
    bindPad(canvas,'cn-guest-hint',()=> '#13283c',ink=>canvas.dataset.ink=String(ink),false);
    body.querySelector('[data-cn-clear]').onclick=()=>clearPad(canvas);
    status.textContent='已解密本版告知單，有效至 '+new Date(brief.expiresAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})+'（台灣時間）';
    button.onclick=async()=>{
      if(button.disabled)return;
      if(!check.checked||canvas.dataset.ink!=='true'){status.textContent='請先本人確認並親筆簽名。';return;}
      const ink=cropSignatureCanvasToDataUrl(canvas);
      if(!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(ink||'')||ink.length>260000){status.textContent='簽名過大或不完整，請重新親簽。';return;}
      button.disabled=true;body.inert=true;status.textContent='正在核對原告知版本並回傳…';
      try{
        const fresh=await noticeQrReadBrief(ticket);
        if(fresh.revision!==brief.revision||fresh.id!==brief.id||fresh.updatedAt!==brief.updatedAt)throw Error('告知內容已變更，請重新取得連結。');
        const identity=await window.relayIdentity(false);
        if(!identity?.uid)throw Error('無法取得回簽驗證身分。');
        const payload={kind:'notice-return-v1',id:brief.id,revision:brief.revision,updatedAt:brief.updatedAt,guestUid:identity.uid,recipientName:brief.content.recipientName,confirmed:true,ink};
        const sealed=await e2eeEncryptJson(payload,key);
        if(!sealed)throw Error('簽名加密失敗。');
        await noticeQrRequest(ticket,'return',{method:'PUT',data:{guestUid:identity.uid,revision:brief.revision,iv:sealed.iv,ct:sealed.ct}});
      }catch(e){
        status.textContent='尚未確認回傳：'+e.message+'。若網路中斷，請聯繫告知人核對收件，不能以畫面代替歸檔。';
        button.disabled=false;body.inert=false;return;
      }
      const returnedAt=Date.now();
      clearPad(canvas);body.remove();status.textContent='已安全回傳。尚待告知人核對與歸檔；此連結僅接受一次回簽。';
      showNoticeQrRecipientReceipt(mount,brief,ink,returnedAt);
    };
  }catch(e){status.textContent='無法開啟此告知簽認：'+e.message+' 請向告知人取得有效連結或改以紙本。';}
}
// Explicit user-held recovery: independent random 256-bit code encrypts a
// minimal ticket. Neither the code nor raw ticket is placed in localStorage,
// cloud storage, file metadata, URL, or logs. The existing sessionStorage key
// remains tab-local only after the restored server ticket is verified.
const NOTICE_RECOVERY_KIND='safesite-notice-recovery-v1';
const noticeQrCanonicalSecret=value=>{try{return noticeQrKeyValid(value)&&bytesToBase64Url(base64UrlToBytes(value))===value;}catch{return false;}};
const noticeRecoveryTicketKeys=['kind','ownerUid','projectId','id','key','updatedAt','expiresAt','basis','revision'];
function exactRecoveryKeys(obj,keys){return !!obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));}
function validNoticeRecoveryTicket(t){
  return exactRecoveryKeys(t,noticeRecoveryTicketKeys)&&t.kind===NOTICE_RECOVERY_KIND&&noticeQrCanonicalSecret(t.key)&&
    typeof t.ownerUid==='string'&&t.ownerUid.length>0&&t.ownerUid.length<=128&&typeof t.projectId==='string'&&t.projectId.length>0&&t.projectId.length<=512&&
    /^CN-[a-f0-9]{32}$/.test(t.id||'')&&Number.isSafeInteger(t.updatedAt)&&Number.isSafeInteger(t.expiresAt)&&
    /^[a-f0-9]{64}$/.test(t.basis||'')&&/^[a-f0-9]{64}$/.test(t.revision||'');
}
async function sealNoticeRecovery(ticket,projectId){
  const value={kind:NOTICE_RECOVERY_KIND,ownerUid:ticket.ownerUid,projectId,id:ticket.id,key:ticket.key,updatedAt:ticket.updatedAt,expiresAt:ticket.expiresAt,basis:ticket.basis,revision:ticket.revision};
  if(!validNoticeRecoveryTicket(value)||Date.now()>=value.expiresAt)throw Error('收件備份資料無效或已到期。');
  const code=generateRelayKey(),sealed=await e2eeEncryptJson(value,code);
  if(!sealed)throw Error('無法產生加密備份。');
  return {code,file:{kind:NOTICE_RECOVERY_KIND,iv:sealed.iv,ct:sealed.ct}};
}
async function unsealNoticeRecovery(file,code){
  if(!noticeQrCanonicalSecret(code)||!exactRecoveryKeys(file,['kind','iv','ct'])||file.kind!==NOTICE_RECOVERY_KIND||!/^[A-Za-z0-9_-]{16}$/.test(file.iv||'')||
    typeof file.ct!=='string'||file.ct.length>7000||!/^[A-Za-z0-9+/]+={0,2}$/.test(file.ct))throw Error('備份檔或復原碼格式不正確。');
  const t=await e2eeDecryptJson(file.iv,file.ct,code);
  if(!validNoticeRecoveryTicket(t))throw Error('無法解密或驗證備份；請核對檔案與復原碼。');
  return t;
}
// Preserve same-account reload recovery, but never expose a prior user's tab-local keys.
function forgetForeignNoticeQrTickets(uid=''){
  const prefix='safesite-cn-qr-v1:';
  try{
    for(let i=sessionStorage.length-1;i>=0;i--){
      const key=sessionStorage.key(i);
      if(key?.startsWith(prefix)&&(!uid||!key.startsWith(prefix+uid+':')))sessionStorage.removeItem(key);
    }
  }catch{}
  for(const dialog of document.querySelectorAll('dialog[data-cn-owner]')){
    if(!uid||dialog.dataset.cnOwner!==uid){if(dialog.open)dialog.close();dialog.remove();}
  }
}
// Host-side controller is bound to the same pending-record authority and transaction as the notice form.
function createContractorNoticeQr({ent,getProj,getDb,writable,current,completeRemote,snapshot}){
  const storageKey=(p,u,id)=>'safesite-cn-qr-v1:'+u.uid+':'+p.id+':'+id;
  const validPending=(row,p,u,id)=>isContractorNotice(row)&&row.id===id&&row.status==='waiting-recipient'&&row.author===u.uid&&row.submittedBy===u.email&&row.project===p.name&&
    Number.isFinite(row.updatedAt)&&validNoticeQrContent(noticeQrContent(row))&&/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(row.issuerInk||'')&&!row.recipientInk&&row.confirmed===false;
  async function open(id){
    const p=getProj(),u=ent.user;
    const live=()=>current(p,u)&&writable(getProj());
    if(!live()||!/^CN-[a-f0-9]{32}$/.test(id))return;
    const modal=document.createElement('dialog');
    modal.className='permit-dialog cn-qr-dialog';modal.setAttribute('aria-label','承攬商告知 QR 回簽');modal.dataset.cnOwner=u.uid;
    modal.innerHTML='<section class="permit-panel cn-qr-panel"><header class="cn-qr-header"><div class="cn-qr-title"><p>承攬商行前危害告知</p><h3>QR 遠端回簽</h3><small>單號 '+escapeHtml(noticeDisplayCode(id))+'</small></div><button type="button" autofocus class="permit-action cn-qr-close" data-cn-close>關閉視窗</button></header>'+
      '<div class="cn-qr-state"><span class="cn-qr-badge" data-cn-badge data-tone="neutral">確認中</span><p role="status" aria-live="polite" data-cn-host-status>正在讀取原告知單…</p></div>'+
      '<p class="cn-qr-essential">僅私訊指定本人；連結非身分證明，歸檔前須核對。未備份前請勿登出或清除資料。</p>'+
      '<section class="cn-qr-host-body" data-cn-host-body></section>'+
      '<details class="cn-qr-safety"><summary>安全及收件說明</summary><p>專供本單指定代表人回簽，請私下交付完整連結，不得轉傳或代簽。這不是身分證實；歸檔前須由告知人人工核對本人及實際告知。</p><p>原分頁可直接重新整理。若分頁遺失，僅原告知人可用事先下載的加密備份檔＋另存的復原碼，在原場次尚有效時核對伺服器後續收件。無備份或已失效時請改用紙本。檔案與復原碼分開保密保存，不得交付廠商。</p><p>關閉視窗只收合畫面，連結仍依有效期限開放。若告知內容變更或連結須停用，請先作廢再建立新場次。</p></details></section>';
    document.body.appendChild(modal);modal.showModal();
    const status=modal.querySelector('[data-cn-host-status]'),body=modal.querySelector('[data-cn-host-body]'),active=()=>live()&&modal.open&&modal.isConnected;
    const badge=modal.querySelector('[data-cn-badge]');
    function setBadge(label,tone='neutral'){badge.textContent=label;badge.dataset.tone=tone;}
    const keyName=storageKey(p,u,id);
    modal.querySelector('[data-cn-close]').onclick=()=>modal.close();
    let linkExpiryTimer=0,cancelChoice=()=>{};
    modal.onclose=()=>{clearTimeout(linkExpiryTimer);cancelChoice();modal.remove();};
    const ref=()=>getDb().collection('projects').doc(p.id).collection('plans').doc(id);
    const fresh=async()=>{if(!active())throw Error('帳號或專案已切換。');const snap=await ref().get({source:'server'});const row=snap.data();if(!active()||!snap.exists||snap.metadata?.fromCache||snap.metadata?.hasPendingWrites||!validPending(row,p,u,id))throw Error('僅原告知人可收件，且單據須保留待受告知人簽名狀態。');return row;};
    let ticket=null,seen=null;
    // An owner may read a closed/expired brief to clean up, but that alone
    // does not prove an import is still valid. Also require an independent
    // anonymous read, whose existing RTDB rule enforces server clock + open.
    async function verifyRecoverable(candidate){
      if(!active()||candidate.ownerUid!==u.uid||candidate.projectId!==p.id||candidate.id!==id||Date.now()>=candidate.expiresAt)throw Error('備份不屬於目前告知人、專案、單據，或已到期。');
      const row=await fresh(),basis=await noticeQrHash([snapshot(row),row.issuerInk]);
      if(row.updatedAt!==candidate.updatedAt||basis!==candidate.basis||await noticeQrRevision(noticeQrContent(row),id,row.updatedAt,candidate.expiresAt)!==candidate.revision)throw Error('目前告知單已變更，不能使用舊備份。');
      const hostBrief=await noticeQrRequest(candidate,'brief',{owner:true});
      if(!hostBrief||hostBrief.ownerUid!==u.uid||hostBrief.closed!==false||hostBrief.expiresAt!==candidate.expiresAt||hostBrief.revision!==candidate.revision)throw Error('原收件場次已作廢、遺失或不符。');
      const guestIdentity=await window.relayIdentity(false);
      if(!guestIdentity?.uid||guestIdentity.uid===u.uid)throw Error('無法獨立核對伺服器場次效期。');
      const openBrief=await noticeQrRequest(candidate,'brief');
      if(!openBrief||openBrief.ownerUid!==u.uid||openBrief.closed!==false||openBrief.expiresAt!==candidate.expiresAt||openBrief.revision!==candidate.revision||
        openBrief.iv!==hostBrief.iv||openBrief.ct!==hostBrief.ct||typeof openBrief.ct!=='string'||openBrief.ct.length>100000||!/^[A-Za-z0-9_-]{16}$/.test(openBrief.iv||''))throw Error('原收件場次已失效或版本不符。');
      const plain=await e2eeDecryptJson(openBrief.iv,openBrief.ct,candidate.key);
      if(!plain||plain.kind!=='notice-brief-v1'||plain.id!==id||plain.updatedAt!==row.updatedAt||plain.expiresAt!==candidate.expiresAt||plain.revision!==candidate.revision||
         await noticeQrRevision(plain.content,id,plain.updatedAt,plain.expiresAt)!==candidate.revision)throw Error('無法驗證原加密告知版本。');
      const now=await fresh();
      if(Date.now()>=candidate.expiresAt||now.updatedAt!==candidate.updatedAt||await noticeQrHash([snapshot(now),now.issuerInk])!==candidate.basis)throw Error('告知單或有效期限已變更。');
      return now;
    }
    function chooseTicket(){
      setBadge('選擇收件場次','neutral');status.textContent='本分頁沒有已確認的收件金鑰。';
      body.innerHTML='<section class="cn-qr-recovery"><h4>已有遠端回簽連結？</h4><p>如先前已傳給廠商，請先匯入那次的加密收件備份。新連結不會停止舊連結；未能復原時請改紙本，避免重複回簽。</p><label>加密收件備份（JSON）<input type="file" accept=".json,application/json" data-cn-recovery-file></label><label>另存的復原碼<input type="password" autocomplete="off" spellcheck="false" autocapitalize="none" maxlength="43" data-cn-recovery-code></label><button type="button" class="permit-action primary" data-cn-recover>匯入並核對原收件場次</button><p role="alert" data-cn-recovery-error></p><hr><button type="button" class="permit-action" data-cn-create>確認無有效舊場次，建立新連結</button><p>只有確定尚未建立／交付，或舊場次已作廢、到期時，才建立新連結。</p></section>';
      return new Promise(resolve=>{
        const create=body.querySelector('[data-cn-create]'),recover=body.querySelector('[data-cn-recover]'),file=body.querySelector('[data-cn-recovery-file]'),code=body.querySelector('[data-cn-recovery-code]'),error=body.querySelector('[data-cn-recovery-error]');
        let decided=false;
        const finish=value=>{if(decided)return;decided=true;code.value='';file.value='';cancelChoice=()=>{};resolve(value);};
        cancelChoice=()=>finish(null);
        create.onclick=()=>{if(active()&&!recover.disabled)finish('create');};
        recover.onclick=async()=>{
          if(!active()||recover.disabled)return;
          recover.disabled=create.disabled=true;error.textContent='';status.textContent='正在驗證備份與原場次…';
          try{
            const f=file.files?.[0];if(!f||!f.size||f.size>8192)throw Error('請選擇有效的加密備份檔（最多 8 KB）。');
            let encrypted;try{encrypted=JSON.parse(await f.text());}catch{throw Error('備份檔格式不正確。');}
            const candidate=await unsealNoticeRecovery(encrypted,code.value.trim());
            await verifyRecoverable(candidate);
            if(active())finish(candidate);
          }catch(e){if(active()){setBadge('未復原','warning');status.textContent='未復原原場次；未建立新連結。';error.textContent=e.message+' 可重試正確備份，或改用紙本。';}}
          finally{recover.disabled=create.disabled=false;}
        };
      });
    }
    async function revoke(){
      if(!active()||!ticket)return;
      // Closing is irreversible; preserve encrypted response if cleanup fails.
      const brief=await noticeQrRequest(ticket,'brief',{owner:true});
      if(!brief||brief.ownerUid!==u.uid||brief.revision!==ticket.revision||brief.expiresAt!==ticket.expiresAt)throw Error('收件資料不符。');
      if(!brief.closed)await noticeQrRequest(ticket,'brief',{method:'PUT',owner:true,data:{ownerUid:u.uid,revision:ticket.revision,expiresAt:ticket.expiresAt,closed:true}});
    }
    async function cleanup(){
      await noticeQrRequest(ticket,'return',{method:'DELETE',owner:true}).catch(()=>{}); // empty/missing slot may reject; next read verifies
      const remains=await noticeQrRequest(ticket,'return',{owner:true});
      if(remains)throw Error('已作廢連結，但暫存簽名清理尚未確認。');
      sessionStorage.removeItem(keyName);
    }
    async function verifyReturn(raw){
      if(!raw||raw.revision!==ticket.revision||typeof raw.guestUid!=='string'||!raw.guestUid||raw.guestUid===u.uid||typeof raw.ct!=='string'||raw.ct.length>550000||!/^[A-Za-z0-9_-]{16}$/.test(raw.iv||''))throw Error('回簽版本不符。');
      const plain=await e2eeDecryptJson(raw.iv,raw.ct,ticket.key);
      if(!plain||plain.kind!=='notice-return-v1'||plain.id!==id||plain.revision!==ticket.revision||plain.updatedAt!==ticket.updatedAt||
        raw.guestUid!==plain.guestUid||plain.recipientName!==ticket.recipientName||plain.confirmed!==true||
        !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(plain.ink||'')||plain.ink.length>260000)throw Error('無法驗證回簽內容及指定人員。');
      const img=new Image();img.src=plain.ink;await img.decode();
      if(!img.width||!img.height||img.width*img.height>10000000)throw Error('簽名圖檔無法驗證。');
      return plain;
    }
    function staleTicketPanel(message){
      body.innerHTML='<div class="cn-qr-alert"><p>原收件連結已不適用目前單據，不得採用其回簽。最多仍可在原有效期限內讀取舊版；請先作廢連結再開新場次。</p><button type="button" class="permit-action cn-qr-danger" data-cn-cancel-stale>作廢舊連結並清除暫存</button>'+ (Date.now()>=ticket.expiresAt?'<button type="button" class="permit-action" data-cn-forget-expired>捨棄到期本機金鑰（不保證雲端清理）</button>':'')+'</div>';
      setBadge('舊場次待處理','warning');status.textContent=message;
      const cancel=body.querySelector('[data-cn-cancel-stale]');
      const forget=body.querySelector('[data-cn-forget-expired]');
      if(forget)forget.onclick=()=>{if(!active()||!confirm('僅忘記本分頁金鑰，無法確認雲端密文是否清理，亦無法再使用舊回簽。舊連結以伺服器時限失效。確定？'))return;sessionStorage.removeItem(keyName);body.replaceChildren();setBadge('未確認清理','warning');status.textContent='已捨棄本機金鑰；未確認雲端清理。請關閉視窗，重新建立場次或使用紙本。';};
      cancel.onclick=async()=>{
        if(!active()||cancel.disabled||!confirm('確定作廢原連結並清除未歸檔回簽？'))return;
        cancel.disabled=true;
        try{await revoke();await cleanup();body.replaceChildren();setBadge('已作廢','neutral');status.textContent='舊場次已作廢並清除暫存。可關閉並重新開啟本單 QR。';}
        catch(e){cancel.disabled=false;status.textContent='尚無法確認作廢或清理：'+e.message+'。舊連結有效至 '+new Date(ticket.expiresAt).toLocaleString('zh-TW')+'，請勿使用其回簽。';}
      };
    }
    try{
      let saved;
      try{saved=JSON.parse(sessionStorage.getItem(keyName)||'null');}catch{}
      if(saved&&(!noticeQrKeyValid(saved.key)||saved.ownerUid!==u.uid||saved.id!==id))throw Error('原收件金鑰無法核對，請改紙本。');
      if(saved)ticket=saved;
      let row;
      try{row=await fresh();}catch(e){if(ticket){staleTicketPanel(e.message);return;}throw e;}
      let content=noticeQrContent(row),basis=await noticeQrHash([snapshot(row),row.issuerInk]);
      let recovering=false;
      if(saved){
        if(saved.basis!==basis||saved.updatedAt!==row.updatedAt){staleTicketPanel('原告知單已變更，舊連結不得用於本版。');return;}
      }else{
        const choice=await chooseTicket();
        if(!choice||!active())return;
        row=await fresh();content=noticeQrContent(row);basis=await noticeQrHash([snapshot(row),row.issuerInk]);
        if(choice!=='create'){
          // Only already-verified exact tickets are installed. Never issue a
          // replacement on import failure or a missing/revoked cloud ticket.
          if(choice.basis!==basis||choice.updatedAt!==row.updatedAt||Date.now()>=choice.expiresAt)throw Error('原告知單或場次效期已變更。');
          ticket={key:choice.key,ownerUid:u.uid,id,updatedAt:choice.updatedAt,expiresAt:choice.expiresAt,basis,revision:choice.revision,recovered:true};
          recovering=true;
        }else{
        const expiresAt=Date.now()+NOTICE_QR_TTL;
        ticket={key:generateRelayKey(),ownerUid:u.uid,id,updatedAt:row.updatedAt,expiresAt,basis,
          revision:await noticeQrRevision(content,id,row.updatedAt,expiresAt)};
        // Save only session key and metadata, no document content or ink.
        sessionStorage.setItem(keyName,JSON.stringify(ticket));
        }
      }
      ticket.recipientName=content.recipientName;
      let existing=null;
      try{existing=await noticeQrRequest(ticket,'brief',{owner:true});}catch{}
      if(!existing){
        if(ticket.recovered)throw Error('復原場次在伺服器上已不存在或無法核對；不會建立替代連結。');
        if(Date.now()>=ticket.expiresAt){staleTicketPanel('原連結已超過有效期限。');return;}
        const sealed=await e2eeEncryptJson({kind:'notice-brief-v1',id,updatedAt:row.updatedAt,expiresAt:ticket.expiresAt,revision:ticket.revision,content},ticket.key);
        if(!sealed)throw Error('加密告知單失敗。');
        await noticeQrRequest(ticket,'brief',{method:'PUT',owner:true,data:{ownerUid:u.uid,revision:ticket.revision,expiresAt:ticket.expiresAt,closed:false,iv:sealed.iv,ct:sealed.ct}});
        existing=await noticeQrRequest(ticket,'brief',{owner:true});
      }
      if(!active()||existing?.ownerUid!==u.uid||existing.revision!==ticket.revision||existing.expiresAt!==ticket.expiresAt)throw Error('收件場次無法確認。');
      // Active brief must still decrypt to exactly the current form content before showing QR.
      if(recovering&&(existing.closed!==false||Date.now()>=ticket.expiresAt))throw Error('復原場次已作廢或到期。');
      if(!existing.closed&&Date.now()<ticket.expiresAt)await noticeQrReadBrief(ticket,true);
      if(recovering){if(!active())return;const stillOpen=await noticeQrRequest(ticket,'brief');if(!stillOpen||stillOpen.closed!==false||stillOpen.ownerUid!==u.uid||stillOpen.revision!==ticket.revision||stillOpen.expiresAt!==ticket.expiresAt||stillOpen.iv!==existing.iv||stillOpen.ct!==existing.ct)throw Error('復原場次已失效或變更。');const now=await fresh();if(now.updatedAt!==ticket.updatedAt||await noticeQrHash([snapshot(now),now.issuerInk])!==ticket.basis)throw Error('告知單已變更。');const {recipientName:_omit,...recoveryState}=ticket;sessionStorage.setItem(keyName,JSON.stringify(recoveryState));}
      const expiry=new Date(ticket.expiresAt),expiryDate=expiry.toLocaleDateString('zh-TW',{timeZone:'Asia/Taipei'}),expiryTime=expiry.toLocaleTimeString('zh-TW',{timeZone:'Asia/Taipei',hour12:false,hour:'2-digit',minute:'2-digit',second:'2-digit'});
      body.innerHTML='<div class="cn-qr-meta"><div class="cn-qr-recipient"><span>指定簽認人</span><strong>'+escapeHtml(content.recipientName)+'</strong><small>'+escapeHtml(content.contractor)+'</small></div>'+
        '<div class="cn-qr-expiry"><span>有效期限</span><strong>'+escapeHtml(expiryTime)+'</strong><small>'+escapeHtml(expiryDate)+'（台灣時間）</small></div></div>'+
        '<section class="cn-qr-delivery" data-cn-linkarea hidden><figure class="cn-qr-scan"><div class="cn-qr-frame" data-cn-qrbox role="img" aria-label="本次私密回簽 QR Code"></div><figcaption>現場可直接掃碼</figcaption></figure>'+
        '<div class="cn-qr-share-primary"><h4>遠端傳送</h4><p>指定本人開啟即可，無須登入或安裝。</p>'+
        '<button type="button" class="permit-action primary cn-qr-copy" data-cn-copy>一鍵複製回簽連結</button></div>'+
        '<div class="cn-qr-share-panel"><div class="cn-qr-share-actions"><button type="button" class="permit-action" data-cn-copy-message>複製傳送文字</button><button type="button" class="permit-action" data-cn-share hidden>手機分享</button></div>'+
        '<label class="cn-qr-url">完整私密連結<input readonly spellcheck="false" autocapitalize="none" data-cn-link></label>'+
        '<p class="cn-qr-link-help">保留 #n= 後方完整金鑰，勿截短或公開傳送；必要時複製完整網址至 Safari／Chrome 開啟。</p></div></section>'+
        '<details class="cn-qr-recovery" data-cn-export-area><summary>備份收件金鑰（換裝置／分頁復原）</summary><p>請先下載加密備份，再把隨機復原碼另行保密保存。不可把兩者一起傳送或交予廠商；復原不會延長原期限。</p><button type="button" class="permit-action" data-cn-export>產生加密收件備份</button><div data-cn-export-result hidden></div></details>'+
        '<section class="cn-qr-receive"><h4>收到簽名後</h4><p>請確認回傳內容並核對本人，再正式歸檔。</p><button type="button" class="permit-action cn-qr-check" data-cn-check>確認收到回簽</button><section class="cn-qr-review" data-cn-review></section></section>'+
        '<div class="cn-qr-end"><button type="button" class="permit-action cn-qr-danger" data-cn-revoke>結束收件並清除暫存</button><small>作廢連結不會刪除原告知單。</small></div>';
      const qrbox=body.querySelector('[data-cn-qrbox]'),linkarea=body.querySelector('[data-cn-linkarea]'),link=body.querySelector('[data-cn-link]'),review=body.querySelector('[data-cn-review]');
      const check=body.querySelector('[data-cn-check]'),cancel=body.querySelector('[data-cn-revoke]');
      const backupArea=body.querySelector('[data-cn-export-area]'),exportButton=body.querySelector('[data-cn-export]'),exportResult=body.querySelector('[data-cn-export-result]');
      function hideLink(){backupArea.hidden=true;exportResult.replaceChildren();clearTimeout(linkExpiryTimer);qrbox.replaceChildren();link.value='';linkarea.hidden=true;check.classList.add('primary');}
      if(!existing.closed&&Date.now()<ticket.expiresAt){
        backupArea.hidden=false;
        exportButton.onclick=async()=>{
          if(!active()||exportButton.disabled||Date.now()>=ticket.expiresAt)return;
          exportButton.disabled=true;exportResult.hidden=true;exportResult.replaceChildren();
          try{
            const candidate={kind:NOTICE_RECOVERY_KIND,ownerUid:u.uid,projectId:p.id,id,key:ticket.key,updatedAt:ticket.updatedAt,expiresAt:ticket.expiresAt,basis:ticket.basis,revision:ticket.revision};
            await verifyRecoverable(candidate);
            const sealed=await sealNoticeRecovery(ticket,p.id);
            if(!active()||backupArea.hidden||Date.now()>=ticket.expiresAt)return;
            exportResult.innerHTML='<p>復原碼只會顯示在此，不會另存。請先另外安全保存再下載檔案。</p><label>本次復原碼<input readonly spellcheck="false" autocomplete="off" autocapitalize="none" data-cn-export-code></label><button type="button" class="permit-action" data-cn-copy-code>複製復原碼</button><button type="button" class="permit-action primary" data-cn-download-recovery>下載加密備份 JSON</button><button type="button" class="permit-action" data-cn-clear-recovery>已保管，清除畫面</button>';
            const field=exportResult.querySelector('[data-cn-export-code]');field.value=sealed.code;
            exportResult.querySelector('[data-cn-copy-code]').onclick=async()=>{if(!active()||!exportResult.isConnected)return;try{await navigator.clipboard.writeText(sealed.code);if(active())status.textContent='已複製復原碼，請安全另存，不要與檔案一起傳送。';}catch{if(active()){field.focus();field.select();status.textContent='請手動複製完整復原碼。';}}};
            exportResult.querySelector('[data-cn-download-recovery]').onclick=()=>{if(!active()||Date.now()>=ticket.expiresAt)return;triggerBlobDownload(new Blob([JSON.stringify(sealed.file)],{type:'application/json'}),'工安告知收件加密備份.json');status.textContent='已提供加密備份下載；請確認檔案與另存的復原碼均已保管。';};
            exportResult.querySelector('[data-cn-clear-recovery]').onclick=()=>{exportResult.replaceChildren();exportResult.hidden=true;};
            exportResult.hidden=false;status.textContent='請分開保存加密備份與復原碼。';
          }catch(e){if(active())status.textContent='無法建立收件備份：'+e.message;}
          finally{exportButton.disabled=false;}
        };
        const url=noticeQrUrl(ticket.key);new QRCode(qrbox,{text:url,width:200,height:200,correctLevel:QRCode.CorrectLevel.M});
        link.value=url;linkarea.hidden=false;
        function canShareLink(){
          if(!active()||!link.value)return false;
          if(Date.now()>=ticket.expiresAt){hideLink();setBadge('已到期','warning');status.textContent='連結已到期，不能再交付；可核對先前已回傳的簽名。';return false;}
          return true;
        }
        async function copyLink(withText){
          if(!canShareLink())return;
          const value=withText?noticeQrShareText(link.value,ticket.expiresAt):link.value;
          try{
            await navigator.clipboard.writeText(value);
            if(active())status.textContent=withText?'已複製傳送說明及完整連結，請僅私訊指定本人。':'已複製完整回簽連結，請僅私下交付指定本人。';
          }catch{
            if(active()&&link.value){link.focus();link.select();status.textContent='瀏覽器未允許自動複製，請長按或手動複製已選取的完整連結；另確認有效期限及指定本人。';}
          }
        }
        linkarea.querySelector('[data-cn-copy]').onclick=()=>copyLink(false);
        linkarea.querySelector('[data-cn-copy-message]').onclick=()=>copyLink(true);
        const share=linkarea.querySelector('[data-cn-share]');
        share.hidden=typeof navigator.share!=='function';
        share.parentElement.classList.toggle('single',share.hidden);
        share.onclick=async()=>{
          if(!canShareLink())return;
          try{
            // Share only after an explicit tap; the user chooses the intended recipient in the system sheet.
            await navigator.share({title:'承攬商行前危害告知回簽',text:noticeQrShareText('',ticket.expiresAt).trim(),url:link.value});
            if(active())status.textContent='已完成系統分享操作，請確認僅交付指定本人；尚未確認對方收到。';
          }catch(e){
            if(active())status.textContent=e?.name==='AbortError'?'已取消分享；未確認交付。':'手機分享不可用，請改用複製傳送文字。';
          }
        };
        linkExpiryTimer=setTimeout(()=>{
          if(active()&&!linkarea.hidden){hideLink();setBadge('已到期','warning');status.textContent='連結已到期，仍可核對先前已回傳的簽名。';}
        },Math.max(0,ticket.expiresAt-Date.now()));
        setBadge('收件中','active');status.textContent=recovering?'已核對並復原原收件場次，未建立新連結或延長期限。':'安全連結已備妥，請私訊指定本人。';
      }else{hideLink();setBadge(existing.closed?'已作廢':'已到期','warning');status.textContent='連結已作廢或到期，仍可核對先前收件。';}
      check.onclick=async()=>{
        if(!active()||check.disabled)return;check.disabled=true;review.replaceChildren();seen=null;
        try{
          const now=await fresh();if(await noticeQrHash([snapshot(now),now.issuerInk])!==ticket.basis||now.updatedAt!==ticket.updatedAt)throw Error('此告知單已變更。');
          const raw=await noticeQrRequest(ticket,'return',{owner:true});
          if(!raw){status.textContent='尚未收到回簽；請讓指定人員確認傳送。';return;}
          const verified=await verifyReturn(raw);seen={raw,verified};setBadge('待人工核對','warning');
          review.innerHTML='<p class="work-guide-banner">已收到加密簽名，尚未歸檔。必須由告知人確認實際簽認人身分、確已告知及簽認，而非只因掃碼完成就視為符合規定。</p>'+
            '<img alt="待核對的承攬人簽名" style="max-height:120px;max-width:100%;background:white" src="'+imageSource(verified.ink)+'">'+
            '<label class="permit-check"><input type="checkbox" data-cn-accept-check>本人已核對實際受告知人身分及雙方告知，並確認此簽名是本人親簽。</label>'+
            '<button type="button" class="permit-action primary" data-cn-accept>確認並歸檔雙方簽認</button>';
          const accept=review.querySelector('[data-cn-accept]');
          accept.onclick=async()=>{
            if(!active()||accept.disabled||!seen)return;
            if(!review.querySelector('[data-cn-accept-check]').checked){status.textContent='請先確認實際告知及簽認身分。';return;}
            accept.disabled=true;check.disabled=true;cancel.disabled=true;
            try{
              await revoke();hideLink();setBadge('已作廢／待歸檔','warning');
              const remote=await noticeQrRequest(ticket,'return',{owner:true});
              if(!remote||remote.ct!==seen.raw.ct||remote.iv!==seen.raw.iv||remote.guestUid!==seen.raw.guestUid)throw Error('回簽已變更，請重新確認。');
              const now=await fresh(),payload=await verifyReturn(remote);
              if(now.updatedAt!==ticket.updatedAt||await noticeQrHash([snapshot(now),now.issuerInk])!==ticket.basis)throw Error('告知單已變更。');
              const signed=await completeRemote(id,ticket.updatedAt,snapshot(now),payload.ink);
              if(!signed||signed.status!=='signed'||signed.issuerInk!==now.issuerInk||signed.recipientInk!==payload.ink)throw Error('尚未確認正式歸檔。');
              review.replaceChildren();setBadge('已歸檔','active');status.textContent='雙方簽認已歸檔。正在清除回簽暫存…';
              try{await cleanup();status.textContent='雙方簽認已正式歸檔，連結已作廢並清除暫存。';}
              catch(e){status.textContent='雙方簽認已歸檔；連結已作廢，但暫存清理尚未確認。';
                const retry=document.createElement('button');retry.type='button';retry.className='permit-action';retry.textContent='重試清理暫存';review.append(retry);
                retry.onclick=async()=>{retry.disabled=true;try{await cleanup();review.replaceChildren();status.textContent='雙方簽認已正式歸檔，暫存已清除。';}catch{retry.disabled=false;}};}
            }catch(e){status.textContent='未確認正式歸檔：'+e.message+'（收件連結可能已關閉，請重新核對）。';accept.disabled=false;check.disabled=false;cancel.disabled=false;}
          };
          status.textContent='有一筆待核對的回簽，請確認後歸檔。';
        }catch(e){status.textContent='未能核對回簽：'+e.message;}
        finally{check.disabled=false;}
      };
      cancel.onclick=async()=>{
        if(!active()||cancel.disabled)return;
        if(!confirm('確定作廢連結並清除未歸檔的回簽？原行前告知單保留待簽狀態。'))return;
        cancel.disabled=true;check.disabled=true;
        try{await revoke();hideLink();setBadge('已作廢／待清理','warning');await cleanup();review.replaceChildren();setBadge('已結束','neutral');status.textContent='收件已結束、連結已作廢，原單未改。';}
        catch(e){status.textContent=e.message;cancel.disabled=false;check.disabled=false;}
      };
    }catch(e){setBadge('無法啟用','danger');status.textContent='無法啟用 QR 回簽：'+e.message+' 可使用原有 A4 紙本或現場簽名。';}
  }
  return {open};
}
