// Separate contractor pre-work notice. Shared project document storage keeps legacy full backups safe.
const CONTRACTOR_NOTICE_KIND='contractor-prework-notice-v1';
const CONTRACTOR_NOTICE_TYPE='contractor-notice';
const CONTRACTOR_NOTICE_TITLE='承攬商行前危害告知';
const isContractorNotice=row=>row?.kind===CONTRACTOR_NOTICE_KIND && row?.type===CONTRACTOR_NOTICE_TYPE;
// A purged notice retains only an immutable audit marker; never treat it as a form.
const isPurgeableVoidedNotice=row=>isContractorNotice(row)&&row.status==='voided'&&
  /^CN-[a-f0-9]{32}$/.test(row.id)&&row.confirmed===false&&row.recipientInk===''&&
  typeof row.issuerInk==='string'&&row.issuerInk.startsWith('data:image/png;base64,')&&row.issuerInk.length>30;
const isNoticeDraft=row=>isContractorNotice(row)&&['draft','waiting-recipient'].includes(row.status);
// Eight-character display code only. All Firestore paths, revision checks,
// encryption and persisted references continue using the complete UUID.
function noticeDisplayCode(id) {
  const value=String(id||'');
  return /^CN-[a-f0-9]{32}$/i.test(value)?value.slice(-8).toUpperCase():value;
}
function displayNoticeRefs(text) {
  return String(text??'').replace(/\bCN-[a-f0-9]{32}\b/gi,id=>noticeDisplayCode(id));
}

function createContractorNotices({ent,getProj,getDb,withProject,writable,isPmOrAdmin,renderEnterpriseWorkspace,dialog,action,signature}){
  const esc=escapeHtml, find=id=>ent.plans.find(row=>row.id===id && isContractorNotice(row) && row.status!=='purged');
  const labels={
    task:'工程／承攬作業名稱',location:'作業地點／區域',issuerCompany:'交付承攬單位',issuerName:'告知人姓名',issuerRole:'告知人職務',
    contractor:'受告知承攬商／再承攬商',recipientName:'受告知人姓名',recipientRole:'受告知人身分',
    method:'告知方式',contractDate:'交付承攬日期',noticeDate:'實際告知日期',noticeTime:'實際告知時間',startDate:'預定開工日期',startTime:'預定開工時間',
    scope:'承攬範圍與作業活動',environment:'工作環境及相鄰／共同作業條件',assessmentRef:'事前風險評估日期、編號與結果',
    hazards:'已辨識危害因素',controls:'應採安全衛生設備及防護措施',followup:'執行確認、配合事項與變更再告知',emergency:'停工條件、緊急應變與聯絡方式'
  };
  const keys=Object.keys(labels);
  const noticeSnapshot=row=>JSON.stringify([row.project,row.projectCode,...keys.map(key=>row[key])]);
  const longKeys=['scope','environment','assessmentRef','hazards','controls','followup','emergency'];
  const hints={
    scope:'填實際發包範圍、工項、介面與預定順序。',
    environment:'填作業面、通道、臨近生產、其他工班、電源及現場限制。',
    assessmentRef:'填已完成之評估文件編號、日期、評估結果及未解除的風險；不得假填。',
    hazards:'依實際評估逐項編號，例如 1. 墜落、2. 感電；寫出發生情境。',
    controls:'對應上方危害編號，寫明防護設備、措施、使用限制與責任分工。',
    followup:'寫明實施與查核方式、轉告再承攬商、現場變更後重新評估與告知。',
    emergency:'填停工條件、警報、撤離動線及現場聯絡人。'
  };
  const methodOptions=['書面／電子文件','協商會議紀錄'];
  const roleOptions=['承攬人代表人','承攬人授權代理人（含工作場所負責人）'];
  function openNoticeExample(){
    const sample={
      issuerCompany:'示範機電工程有限公司（虛構）',issuerName:'王○○（示例）',issuerRole:'工地主任／依實際授權填寫',
      contractor:'示範空調工程有限公司（虛構）',recipientName:'陳○○（示例）',recipientRole:'承攬人授權代理人（含工作場所負責人）；確認實際代表或授權身分',
      task:'A 棟 3 樓空調箱汰換與管線接續（示例）',location:'示範廠區 A 棟 3 樓機房及指定搬運通道；填實際區域',
      method:'書面／電子文件（或實際召開協商會議並作紀錄）',contractDate:'2027/01/05（示例）',
      noticeDate:'2027/01/05（示例；填真正告知日期）',noticeTime:'09:00（示例）',startDate:'2027/01/06（示例）',startTime:'08:00（示例）',
      scope:'承攬範圍為空調箱拆除、搬運定位及管線接續；配合廠區管制與其他工班協調，實際工項及範圍以核定契約／圖說為準。',
      environment:'室內機房，部分設備仍運轉；出入口與搬運通道另有工班及人員通行。依現勘確認電源、樓板承載、動線與臨近設備，不明條件不得逕行施作。',
      assessmentRef:'示例：RA-DEMO-001（2027/01/04），評估辨識感電、搬運夾傷及共同作業交錯風險；措施未查驗或仍有不可接受風險時，不得據此開工。須填實際完成的評估結果、文件編號及剩餘風險。',
      hazards:'1. 拆接設備時可能接觸未確認隔離的電源，造成感電。\n2. 設備搬移過程可能發生夾傷、撞擊或失穩。\n3. 通道有其他工班穿越，存在碰撞及交錯作業風險。',
      controls:'1. 依實際核定能源隔離程序，由指定合格人員確認隔離與查驗；未確認不得作業。\n2. 依核定搬運計畫確認設備、路徑、承載與人員分工，設警戒並查驗防護。\n3. 與相關工班協調時段及動線，保持出口通暢，指定現場負責人查核。',
      followup:'交付方於施工前核對防護與人員分工；承攬商負責人將相關資訊轉達適用人員及再承攬商，施工中巡視與記錄。工項、工法或環境變更時重新評估及告知，留存新版。',
      emergency:'隔離、警戒或防護未落實，或現場條件異常時停止作業，依廠區應變程序通報、撤離至實際指定集合點。填現場窗口及可用電話；例如王○○／09XX-XXX-XXX（虛構）。'
    };
    const grid=(heading,items)=>'<section><h3>'+esc(heading)+'</h3><dl class="work-example-grid">'+items.map(k=>'<div class="work-example-row"><dt>'+esc(labels[k])+'</dt><dd>'+esc(sample[k])+'</dd></div>').join('')+'</dl></section>';
    const modal=document.createElement('dialog');modal.className='work-example-dialog';modal.setAttribute('aria-label',CONTRACTOR_NOTICE_TITLE+'填寫範本');
    modal.innerHTML='<div class="work-example-content"><header class="work-example-header"><h2>'+CONTRACTOR_NOTICE_TITLE+'｜填寫範本</h2><button type="button" class="permit-action" data-example-close autofocus>返回填寫</button></header>'+
      '<p class="work-example-warning"><strong>示範專用・不是正式危害告知單。</strong> 全部名稱、日期、編號、風險與措施均為欄位寫法示例，不代表你的工地已評估、告知或查驗。必須依現場實況填寫；範本不會帶入任何資料。</p>'+
      grid('一、告知雙方與工程',['issuerCompany','issuerName','issuerRole','contractor','recipientName','recipientRole','task','location'])+
      grid('二、告知方式與時間',['method','contractDate','noticeDate','noticeTime','startDate','startTime'])+
      grid('三、風險評估與告知內容',longKeys)+
      '<section><h3>四、雙方確認與簽認</h3><dl class="work-example-grid"><div class="work-example-row"><dt>告知人</dt><dd>確認原評估結果已實際傳達、內容及時點正確後，由本人簽名。</dd></div><div class="work-example-row"><dt>受告知人</dt><dd>由實際承攬人代表人或授權代理人確認告知內容並親簽。不得以範本代簽。</dd></div><div class="work-example-row"><dt>A4 文件</dt><dd>可先下載待紙本親簽版，或完成雙方電子親簽後歸檔並匯出正式紀錄。</dd></div></dl></section>'+
      '<button type="button" class="permit-action primary" data-example-close>返回填寫</button></div>';
    document.body.appendChild(modal);
    for(const close of modal.querySelectorAll('[data-example-close]'))close.onclick=()=>modal.close();
    modal.onclose=()=>modal.remove();modal.showModal();
  }
  const current=(project,user)=>!!project&&!!user&&ent.user?.uid===user.uid&&ent.user?.email===user.email&&getProj()?.id===project.id&&window.isEnterprisePlanActive()&&!window.switchingWorkspace;
  const complete=row=>keys.every(key=>typeof row[key]==='string'&&row[key].trim())&&methodOptions.includes(row.method)&&roleOptions.includes(row.recipientRole);
  const timing=row=> ![row.noticeDate,row.noticeTime,row.startDate,row.startTime,row.contractDate,row.method].every(Boolean)?'時點尚未填完整，須據實填寫。':row.noticeDate+'T'+row.noticeTime>=row.startDate+'T'+row.startTime
    ? '注意：告知時間不早於預定開工，不能視為已完成事前告知。'
    : row.method===methodOptions[0]&&row.noticeDate>row.contractDate
      ? '注意：文件告知日期晚於交付承攬日期，請確認實際告知時點及紀錄。' : '已記錄所填實際日期；仍須核對告知、評估與現場執行情況。';
  const stateLabel=row=>row.status==='voided'?'已作廢待簽單（保留原告知人簽名）':row.status==='signed'?'雙方簽認紀錄':row.status==='waiting-recipient'?'已存・待承攬商簽認':'未簽認草稿';
  const ownDraft=(row,user)=>isNoticeDraft(row)&&row.author===user?.uid&&row.submittedBy===user?.email;
  function panel(project){
    const all=ent.plans.filter(row=>isContractorNotice(row)&&row.status!=='purged'),rows=all.filter(row=>row.status!=='voided'),voided=all.filter(row=>row.status==='voided');
    const codeCounts=new Map();
    for(const row of rows){const code=noticeDisplayCode(row.id);codeCounts.set(code,(codeCounts.get(code)||0)+1);}

    return '<div class="permit-panel"><h3>承攬商行前危害告知</h3><p class="work-guide-banner">獨立於每日工具箱會議。依職業安全衛生法第26條及施行細則第36條，交付承攬前應實際進行風險評估，向承攬人代表人或授權代理人告知評估結果，並持續確認執行。此單僅供告知與簽認留存，不是開工許可。</p>'+
      (writable(project)?action('建立承攬商告知單','workPermits.notices.edit()',true):'')+
      '<h3>歷次告知紀錄</h3>'+
      (ent.detailErrors?.includes('plans')?'<p role="alert">資料讀取失敗，請重新整理。</p>':rows.map(row=>{
        const signed=row.status==='signed',own=ownDraft(row,ent.user);
        const id=eventArg(row.id);
        let localQr=false;try{localQr=row.author===ent.user?.uid&&!!sessionStorage.getItem('safesite-cn-qr-v1:'+ent.user.uid+':'+project.id+':'+row.id);}catch{}
        return '<div class="permit-row'+(writable(project)&&own?' draft-delete-card':'')+'" data-notice-id="'+esc(row.id)+'">'+(writable(project)&&own?draftDeleteButton('notice',row.id,row.status==='waiting-recipient'?'作廢待簽單':'刪除草稿'):'')+'<div class="record-card-copy"><strong>'+esc(row.contractor||'承攬商未填')+'｜'+esc(row.recipientName||'負責人未填')+'</strong><small>'+esc(row.task||'作業名稱未填')+'｜'+esc(row.noticeDate)+' '+esc(row.noticeTime)+'</small><small>'+esc(stateLabel(row))+'・<span title="'+esc(row.id)+'">'+esc(noticeDisplayCode(row.id))+'</span></small>'+(codeCounts.get(noticeDisplayCode(row.id))>1?'<small>短碼相同，請核對承攬商、日期及完整識別碼。</small>':'')+'</div>'+
          action('檢視',"workPermits.notices.view('"+id+"')")+
          action('預覽 A4',"workPermits.notices.pdf('"+id+"',true)")+action(signed?'A4 PDF':'下載 A4（紙本）',"workPermits.notices.pdf('"+id+"')")+
          (writable(project)&&signed?action('依此重開新版',"workPermits.notices.edit('"+id+"')")+action('建立共同作業協調',"workPermits.coordination.start('"+id+"')")+action('帶入 TBM',"startWorkDay('project','',[],'',true,'"+id+"')",true):'')+
          (writable(project)&&own?action('續填／簽認',"workPermits.notices.resume('"+id+"')",true):'')+
          (writable(project)&&((own&&row.status==='waiting-recipient')||localQr)?action(own&&row.status==='waiting-recipient'?'QR 遠端回簽':'QR 暫存清理',"workPermits.notices.qrReturn('"+id+"')",true):'')+
          '</div>';
      }).join('')||'<p>尚無行前危害告知紀錄。</p>')+
      (voided.length?'<details class="work-guide-banner"><summary>已作廢待簽單（'+voided.length+' 筆）</summary><p>原告知人簽認內容保留唯讀；本單不能續簽、產生 QR、帶入 TBM 或協調。僅管理者確認從未實際告知、交付或回簽的誤建／測試單方可永久刪除內容。</p>'+voided.map(row=>{
        const canPurge=writable(project)&&isPmOrAdmin(project)&&isPurgeableVoidedNotice(row);
        return '<div class="permit-row'+(canPurge?' draft-delete-card':'')+'" data-notice-id="'+esc(row.id)+'">'+
          (canPurge?draftDeleteButton('voided-notice',row.id,'永久刪除作廢測試單'):'')+
          '<div class="record-card-copy"><strong>'+esc(row.contractor||'承攬商未填')+'｜'+esc(noticeDisplayCode(row.id))+'</strong><small>已作廢・非正式雙方告知</small></div>'+
          action('檢視',"workPermits.notices.view('"+eventArg(row.id)+"')")+action('預覽 A4',"workPermits.notices.pdf('"+eventArg(row.id)+"',true)")+'</div>';
      }).join('')+'</details>':'')+
      (ent.partialDetails?.includes('plans')?action('載入完整紀錄','loadAllProjectDetails()'):'')+'</div>';
  }
  let opening=false;
  async function resume(id){
    const project=getProj(),user=ent.user;
    if(opening||!current(project,user)||!writable(project))return;
    opening=true;
    try{
      const snap=await getDb().collection('projects').doc(project.id).collection('plans').doc(id).get({source:'server'});
      const row=snap.data();
      if(!snap.exists||snap.metadata?.fromCache||snap.metadata?.hasPendingWrites||!ownDraft(row,user)||row.id!==id||!current(project,user)||!writable(getProj()))
        throw Error('草稿不存在、權限已變更或已完成簽認，請重新整理。');
      edit(undefined,row);
    }catch(e){showToast('無法開啟草稿：'+e.message,'error');}
    finally{opening=false;}
  }
  function edit(previousId,draft=null){
    const project=getProj(),user=ent.user,previous=previousId?find(previousId):null;
    if(!current(project,user)||!writable(project)||(previousId&&previous?.status!=='signed')||(draft&&!ownDraft(draft,user)))return;
    const priorId=draft?draft.previousId:previousId||'';
    const id=draft?.id||'CN-'+crypto.randomUUID().replaceAll('-','').toLowerCase();
    const fill=draft||previous;
    const value=(key,fallback='')=>esc(draft?draft[key]??'':previous?.[key]||fallback);
    const field=(key,fallback='',type='text')=>'<label>'+labels[key]+'<input type="'+type+'" name="'+key+'" required maxlength="180" value="'+value(key,fallback)+'"></label>';
    const selected=(key,opts)=>'<label>'+labels[key]+'<select required name="'+key+'"><option value="">請選擇</option>'+opts.map(opt=>'<option value="'+esc(opt)+'" '+(fill?.[key]===opt?'selected':'')+'>'+esc(opt)+'</option>').join('')+'</select></label>';
    const area=key=>'<label class="work-guided-label">'+labels[key]+'<textarea name="'+key+'" class="work-doc-autogrow" required rows="3" maxlength="1000" placeholder="'+esc(hints[key])+'">'+value(key)+'</textarea><small class="work-attachment-hint">'+esc(hints[key])+'</small></label>';
    const now=getLocalDateString(),time=getLocalTimeString();
    const form=dialog(CONTRACTOR_NOTICE_TITLE,'<p>'+esc([project.code,project.name].filter(Boolean).join(' ｜ '))+'</p><p class="work-guide-banner">一份單據對應一間承攬商。由實際告知人及受告知人簽認。若作業條件改變，請另開新版並重新告知；原紀錄保留。</p>'+
      '<p>告知單號：<strong data-notice-display-code>'+esc(noticeDisplayCode(id))+'</strong></p>'+
      (previous?'<p>依原紀錄 '+esc(noticeDisplayCode(previous.id))+' 建立新版；須重填時點並重新簽認，舊簽名不沿用。</p>':'')+
      (draft?'<p class="work-guide-banner">'+esc(stateLabel(draft))+' ｜ '+esc(noticeDisplayCode(id))+'。未完成雙方簽認，不是正式告知紀錄。修改任何告知內容須重新親簽。</p>':'')+
      workSourcePicker(ent,'notice')+
      '<h3>一、告知雙方與工程</h3><div class="permit-grid">'+field('issuerCompany',window.brandProfile?.name||'')+field('issuerName',user.name||'')+field('issuerRole')+field('contractor',project.contractors?.[0]||'')+field('recipientName')+selected('recipientRole',roleOptions)+field('task')+field('location')+'</div>'+
      '<h3>二、告知方式與時間</h3><div class="permit-grid">'+selected('method',methodOptions)+field('contractDate','','date')+
      '<label>實際告知日期<input required type="date" name="noticeDate" value="'+esc(draft?draft.noticeDate:now)+'"></label><label>實際告知時間<input required type="time" name="noticeTime" value="'+esc(draft?draft.noticeTime:time)+'"></label>'+
      '<label>預定開工日期<input required type="date" name="startDate" value="'+esc(draft?draft.startDate:now)+'"></label><label>預定開工時間<input required type="time" name="startTime" value="'+esc(draft?draft.startTime:'')+'"></label></div><p data-notice-timing role="status"></p>'+
      '<h3>三、風險評估與告知內容</h3>'+longKeys.map(area).join('')+
      '<h3>四、雙方確認</h3><p>已共同核對上述內容，並確認後續安全措施、查核與變更時重新告知。簽認不免除任何法定責任。</p>'+
      '<label class="permit-check"><input type="checkbox" name="confirmed" value="yes">雙方已實際告知及確認上述資料</label>'+
      signature('noticeIssuer','交付承攬方告知人簽名')+signature('noticeRecipient','承攬商代表人／授權代理人簽名')+
      '<p class="work-guide-banner">可先儲存未填完的草稿；若告知人已親簽且所有內容完整，可保留本人簽名並儲存為待承攬商簽認，待後續雙方確認。修改內容會清除簽名，不能沿用原簽認。</p>'+
      '<div class="permit-bar"><button type="button" class="permit-action" data-notice-save>儲存草稿／待簽認</button><button type="button" class="permit-action" data-notice-paper>下載待紙本簽認 A4</button></div>',
      '雙方簽認並歸檔',async(data,ink)=>{
        beginSave(form.querySelector('[type=submit]'));
        try{
          if(data.get('confirmed')!=='yes')throw Error('請先確認實際已完成雙方告知。');
          const row=read(data,true);row.issuerInk=issuerInk(row,()=>ink('noticeIssuer'));row.recipientInk=ink('noticeRecipient');
          row.status='signed';row.confirmed=true;
          await persist(row,source());
        }finally{endSave();}
      });
    // Live status is a sibling of the inert editing form, so it remains
    // available to assistive technology while duplicate inputs are blocked.
    const modal=form.closest('dialog');
    const saveStatus=document.createElement('div');
    saveStatus.className='notice-save-status';saveStatus.setAttribute('role','status');saveStatus.setAttribute('aria-live','polite');
    saveStatus.setAttribute('aria-atomic','true');saveStatus.dataset.noticeSaveStatus='true';
    modal.append(saveStatus);
    let saving=null;
    function beginSave(button){
      saving={button,label:button.textContent,disabled:button.disabled};
      button.textContent='儲存中…';button.disabled=true;
      saveStatus.innerHTML='<span class="notice-save-spinner" aria-hidden="true"></span><span>正在同步／儲存中… 請稍候，尚未確認雲端儲存。</span>';
      saveStatus.classList.add('active');
    }
    function endSave(){
      if(saving){saving.button.textContent=saving.label;saving.button.disabled=saving.disabled;saving=null;}
      saveStatus.classList.remove('active');saveStatus.replaceChildren();
    }
    modal.addEventListener('cancel',event=>{if(saving)event.preventDefault();});
    let savedInk=draft?.status==='waiting-recipient'&&imageSource(draft.issuerInk)?draft.issuerInk:'';
    if(savedInk&&(draft.project!==project.name||draft.projectCode!==(project.code||'')))savedInk='';
    const restoredSignature=form.querySelector('#permit-noticeIssuer').closest('.permit-sign');
    const issuerCanvas=form.querySelector('#permit-noticeIssuer');
    const issuerHint=form.querySelector('#hint-noticeIssuer');
    const originalClear=restoredSignature.querySelector('button');
    const savedBlock=document.createElement('div');savedBlock.hidden=true;
    savedBlock.innerHTML='<p data-saved-notice-label>已儲存的告知人親簽（內容未修改）</p><img alt="原告知人簽名" style="display:block;max-height:90px;max-width:100%"><button type="button" class="permit-action" data-clear-saved-notice>清除已儲存簽名</button>';
    restoredSignature.append(savedBlock);
    function updateSaved(){
      const has=!!savedInk;
      savedBlock.hidden=!has;issuerCanvas.hidden=has;issuerHint.hidden=has;originalClear.hidden=has;
      const expand=restoredSignature.querySelector('[data-expand-signature]');if(expand)expand.hidden=has;
      const img=savedBlock.querySelector('img');if(has)img.src=savedInk;else img.removeAttribute('src');
    }
    function discardSaved(){savedInk='';updateSaved();}
    savedBlock.querySelector('[data-clear-saved-notice]').onclick=()=>{discardSaved();clearPad(issuerCanvas);clearPad(form.querySelector('#permit-noticeRecipient'));form.elements.confirmed.checked=false;};
    updateSaved();
    if(draft?.status==='waiting-recipient'&&!savedInk)showToast('原專案資訊已變更，請重新確認及簽名。','warning');
    function issuerInk(row,newInk){
      if(savedInk){
        if(!draft||noticeSnapshot(row)!==noticeSnapshot(draft))throw Error('內容已變更，請清除原簽名並重新親簽。');
        return savedInk;
      }
      return newInk();
    }
    function read(data,complete=false){
      const row={id,kind:CONTRACTOR_NOTICE_KIND,type:CONTRACTOR_NOTICE_TYPE,project:project.name,projectCode:project.code||'',previousId:priorId,
        author:user.uid,submittedBy:user.email,submittedAt:draft?.submittedAt||new Date().toISOString(),updatedAt:Math.max(Date.now(),(draft?.updatedAt||0)+1)};
      for(const key of keys){
        const val=String(data.get(key)||'').trim();
        if((complete&&!val)||val.length>(longKeys.includes(key)?1000:180))throw Error('請填寫完整：'+labels[key]);
        row[key]=val;
      }
      if(((row.method||complete)&&!methodOptions.includes(row.method))||((row.recipientRole||complete)&&!roleOptions.includes(row.recipientRole)))
        throw Error('告知方式或對象不符。');
      return row;
    }
    async function persist(row,imported){
      if(!current(project,user)||!writable(project))throw Error('帳號或專案已切換。');
      if(row.issuerInk.length>400000||row.recipientInk.length>400000||new TextEncoder().encode(JSON.stringify(row)).length>930*1024)
        throw Error('簽名資料過大，請重新簽名。');
      await withProject(getDb(),project,async(tx,ref,live,prepared)=>{
        const {doc,old,past}=prepared;
        if(!current(project,user)||!writable(getProj())||live.name!==project.name||(live.code||'')!==(project.code||''))
          throw Error('專案或帳號已變更，請重新整理。');
        if(draft){
          const actual=old.data();
          if(!old.exists||!ownDraft(actual,user)||actual.updatedAt!==draft.updatedAt||actual.status!==draft.status)
            throw Error('草稿已在其他裝置修改或正式簽認，請重新整理。');
        }else if(old.exists)throw Error('單據已建立，請重新整理。');
        if(priorId&&(!past?.exists||!isContractorNotice(past.data())||past.data().status!=='signed'))throw Error('原告知紀錄不存在。');
        tx.set(doc,row);
      },false,async(tx,ref)=>{
        const doc=ref.collection('plans').doc(id);
        const [old,past]=await Promise.all([tx.get(doc),priorId?tx.get(ref.collection('plans').doc(priorId)):null,
          imported?requireReusableWorkSource(tx,ref,imported,'notice'):null]);
        return {doc,old,past};
      });
      if(!current(project,user))return;
      ent.plans=[row,...ent.plans.filter(x=>x.id!==id)];renderEnterpriseWorkspace();
      showToast(row.status==='signed'?'承攬商行前危害告知已歸檔':row.status==='waiting-recipient'?'已儲存告知人簽名，待承攬商簽認':'未簽認草稿已儲存','success');
    }
    const refresh=()=>{const d=new FormData(form);if(['noticeDate','noticeTime','startDate','startTime','contractDate','method'].every(k=>d.get(k)))form.querySelector('[data-notice-timing]').textContent=timing(Object.fromEntries(d));};
    form.addEventListener('input',e=>{
      if(!e.target.matches('input,select,textarea')||e.target.matches('[data-work-source-id]')||e.target.name==='confirmed')return;
      const pads=[...form.querySelectorAll('canvas')];
      const hadInk=savedInk||pads.some(c=>c.dataset.ink==='true');
      form.elements.confirmed.checked=false;
      if(hadInk){discardSaved();pads.forEach(clearPad);showToast('資料已變更，請由雙方重新簽認。','warning');}
      refresh();
    });refresh();
    const source=bindWorkSourcePicker(form,{ent,project,user,getProj,getDb,kind:'notice',writable,apply(row){
      const checks=row.type==='article213';
      const unresolved=checks?workPlanRiskRows(row).filter((r,i)=>row.riskChecks?.[i]!=='已查核').length:0;
      const ratings=workPlanRiskRows(row).map((r,i)=> (i+1)+'. '+r[2]+' → '+r[4]+(checks?'／'+(row.riskChecks?.[i]||'尚未確認'):'')).join('\n');
      const ref='來源文件：'+row.id+'（'+(checks?'自主風險評估':'含風險評估的作業計畫')+'）'+
        '\n編製／評估紀錄日期：'+String(row.submittedAt||'未載').slice(0,10)+
        '\n原紀錄共 '+workPlanRiskRows(row).length+' 項風險；'+(checks?'其中 '+unresolved+' 項措施未查核通過。':'當日措施查驗仍待確認。')+
        '\n'+ratings+'\n請核對適用承攬範圍、最新現場條件及實際評估結果。';
      const fields=sourceFormFields(form,{
        task:row.task,location:row.location,contractor:row.contractor,scope:row.procedure,
        assessmentRef:ref,hazards:workPlanRiskRows(row).map((r,i)=>(i+1)+'. '+r[0]+'：'+r[1]).join('\n'),
        controls:workPlanRiskRows(row).map((r,i)=>(i+1)+'. '+r[3]+'（責任人：'+r[5]+'）').join('\n'),
        followup:row.controls,emergency:row.emergency
      });
      return ()=>{discardSaved();resetWorkSourceSignatures(form);fields();refresh();};
    }});
    bindReadOnlyWorkExample(form,openNoticeExample);
    const draftButton=form.querySelector('[data-notice-save]');
    draftButton.onclick=async()=>{
      if(form.inert||draftButton.disabled)return;
      beginSave(draftButton);form.inert=true;
      try{
        const recipientCanvas=form.querySelector('#permit-noticeRecipient');
        if(recipientCanvas.dataset.ink==='true')throw Error('受告知人已簽名，請完成雙方確認並正式歸檔；若尚未完成，請先清除受告知人簽名。');
        const signedIssuer=!!savedInk||issuerCanvas.dataset.ink==='true';
        const row=read(new FormData(form),signedIssuer);
        row.issuerInk=signedIssuer?issuerInk(row,()=>cropSignatureCanvasToDataUrl(issuerCanvas)||''):'';
        if(signedIssuer&&!row.issuerInk)throw Error('告知人簽名無效，請重新簽名。');
        row.recipientInk='';row.status=signedIssuer?'waiting-recipient':'draft';row.confirmed=false;
        await persist(row,source());
        form.closest('dialog').close();
      }catch(e){form.querySelector('[role=alert]').textContent=e.message;}
      finally{form.inert=false;endSave();}
    };
    bindLiveWorkDocumentPreview(form,CONTRACTOR_NOTICE_TITLE,async currentPreview=>{
      const row=read(new FormData(form));row.status='draft';row.recipientInk='';row.issuerInk='';
      if(complete(row)&&(savedInk||issuerCanvas.dataset.ink==='true')){
        row.issuerInk=issuerInk(row,()=>cropSignatureCanvasToDataUrl(issuerCanvas)||'');
        if(row.issuerInk)row.status='waiting-recipient';
      }
      return buildPdf(row,currentPreview,true);
    },()=>current(project,user)&&writable(getProj()));
    const paper=form.querySelector('[data-notice-paper]');
    paper.onclick=async()=>{if(form.inert||paper.disabled)return;paper.disabled=true;try{
      const imported=source();
      const row=read(new FormData(form));row.status='draft';row.recipientInk='';
      if(complete(row)&&(savedInk||issuerCanvas.dataset.ink==='true')){
        row.issuerInk=issuerInk(row,()=>cropSignatureCanvasToDataUrl(issuerCanvas)||'');
        if(row.issuerInk)row.status='waiting-recipient';
      }
      if(imported){const ref=getDb().collection('projects').doc(project.id);await requireReusableWorkSource({get:doc=>doc.get({source:'server'})},ref,imported,'notice');}
      const blob=await buildPdf(row,()=>current(project,user)&&form.isConnected);
      if(current(project,user)&&form.isConnected)triggerBlobDownload(blob,pdfName(row));
    }catch(e){form.querySelector('[role=alert]').textContent=e.message;}finally{paper.disabled=false;}};
  }
  const pdfName=row=>noticeDisplayCode(row.id)+(row.status==='voided'?'-已作廢':row.status==='signed'?'':complete(row)?'-待紙本簽認':'-草稿未填完')+'.pdf';
  const pdfState=row=>row.status==='voided'?'已作廢・不得簽認或作為開工依據':row.status==='signed'?'雙方簽認紀錄':!complete(row)?'未填完草稿・僅供補填':row.status==='waiting-recipient'?'告知人已簽・待承攬商紙本親簽・未完成':'待紙本簽認・未完成';
  function sections(row){
    const line=(key,val)=>'<div><strong>'+esc(key)+'</strong><span>'+esc(val)+'</span></div>';
    const sign=(label,ink)=>'<div><strong>'+esc(label)+'</strong>'+(imageSource(ink)?'<img style="max-height:72px;max-width:100%" alt="'+esc(label)+'" src="'+imageSource(ink)+'">':'<span style="min-height:70px;display:block">待紙本親簽：________________　　日期：_______________</span>')+'</div>';
    return [line('工程專案',[row.projectCode,row.project].filter(Boolean).join(' ｜ ')),...keys.map(key=>line(labels[key],row[key]||'＿＿＿＿＿＿')),line('時點提醒',timing(row)),line('前版告知單',row.previousId?noticeDisplayCode(row.previousId):'初版'),line('雙方確認',(row.status==='voided'?'已作廢；保留原告知人已簽內容，不得續簽。':row.status==='signed'?'已完成本系統雙方簽認。':'尚未完成本系統雙方簽認；列印後須由實際雙方確認並親簽，自行留存紙本正本。')+' 實際告知、風險評估與後續執行應據實辦理。本單不是作業許可，不取代每日 TBM。'),sign('交付承攬方告知人簽名',row.issuerInk),row.status==='voided'?line('承攬商代表人／代理人簽名','未完成・已作廢，不得續簽'):sign('承攬商代表人／代理人簽名',row.status==='signed'?row.recipientInk:''),line('建立時間',row.submittedAt),line('文件版本時間',row.updatedAt?new Date(row.updatedAt).toISOString():'未記錄')];
  }
  function view(id){const row=find(id),project=getProj(),user=ent.user;if(!row||!current(project,user))return;dialog(CONTRACTOR_NOTICE_TITLE,'<p>告知單號：<strong>'+esc(noticeDisplayCode(id))+'</strong> ｜ '+esc(stateLabel(row))+'</p><details><summary>查看完整識別碼（追溯用）</summary><p>'+esc(id)+'</p>'+ (row.previousId?'<p>前版：'+esc(row.previousId)+'</p>':'')+'</details>'+
    (row.status==='voided'?'<p class="work-guide-banner">已作廢，不得續簽或作為開工依據；保留原始告知人簽認。</p>':row.status!=='signed'?'<p class="work-guide-banner">未完成雙方簽認；不是正式告知紀錄。</p>':'')+'<article class="permit-sheet">'+sections(row).join('')+'</article>'+
    (action(row.status==='voided'?'下載作廢 A4':row.status==='signed'?'A4 PDF':'下載 A4（紙本）',"workPermits.notices.pdf('"+eventArg(id)+"')")));}
  async function buildPdf(row,stillCurrent,preview=false){
    const stage=document.createElement('div');stage.className='plan-print';document.body.appendChild(stage);
    const pages=[];const addPage=()=>{const p=document.createElement('section');p.innerHTML='<header>'+CONTRACTOR_NOTICE_TITLE+'｜'+esc(noticeDisplayCode(row.id))+'</header><h2>'+CONTRACTOR_NOTICE_TITLE+'（'+esc(pdfState(row))+'）</h2><article class="permit-sheet"></article><footer></footer>';stage.append(p);pages.push(p);return p.querySelector('article');};
    try{
      await document.fonts.ready;
      let sheet=addPage();
      for(const html of sections(row)){
        const temp=document.createElement('template');temp.innerHTML=html;const el=temp.content.firstElementChild;const span=el.querySelector(':scope > span');
        const parts=[];if(span&&(span.textContent.length>350||(span.textContent.match(/\n/g)||[]).length>14)){let part='',lines=0;const flush=()=>{const b=el.cloneNode(true);b.querySelector('span').textContent=part;if(parts.length)b.querySelector('strong').textContent+='（續）';parts.push(b);part='';lines=0;};for(const ch of span.textContent){if(part.length>=350||lines>=14)flush();part+=ch;if(ch==='\n')lines++;}if(part)flush();}else parts.push(el);
        for(const part of parts){if(!stillCurrent())throw Error('帳號或專案已切換。');sheet.append(part);await Promise.all([...part.querySelectorAll('img')].map(img=>img.decode()));if(sheet.offsetHeight>900){part.remove();sheet=addPage();sheet.append(part);if(sheet.offsetHeight>900)throw Error('單項內容過長，請分段填寫。');}}
      }
      if(preview){
        if(!stillCurrent())throw Error('帳號或專案已切換。');
        pages.forEach((p,i)=>p.querySelector('footer').textContent=noticeDisplayCode(row.id)+' ｜ 編輯預覽 ｜ '+(i+1)+' / '+pages.length);
        return livePreviewPaperPages(pages);
      }
      const pdf=new window.jspdf.jsPDF({unit:'mm',format:'a4'});
      pdf.setProperties({title:noticeDisplayCode(row.id),subject:'SafeSite Notice ID: '+row.id+(row.previousId?' | Previous ID: '+row.previousId:'')});
      for(const [i,p] of pages.entries()){if(!stillCurrent())throw Error('帳號或專案已切換。');p.querySelector('footer').textContent=noticeDisplayCode(row.id)+'　｜　'+(row.updatedAt||'')+'　｜　'+(i+1)+' / '+pages.length;const canvas=await html2canvas(p,{scale:1.6,backgroundColor:'#fff',logging:false});if(i)pdf.addPage();pdf.addImage(canvas.toDataURL('image/jpeg',.93),'JPEG',0,0,210,297);canvas.width=canvas.height=0;}
      if(!stillCurrent())throw Error('帳號或專案已切換。');return pdf.output('blob');
    }finally{stage.remove();}
  }
  async function pdf(id,preview=false){const p=getProj(),u=ent.user;if(!current(p,u))return;try{
    const snap=await getDb().collection('projects').doc(p.id).collection('plans').doc(id).get({source:'server'});
    const row=snap.data();if(!snap.exists||snap.metadata?.fromCache||snap.metadata?.hasPendingWrites||!isContractorNotice(row)||!['draft','waiting-recipient','signed','voided'].includes(row.status)||!current(p,u))throw Error('未取得最新告知紀錄。');
    if(preview)return openWorkPaperPreview(CONTRACTOR_NOTICE_TITLE,valid=>buildPdf(row,valid,true),()=>current(p,u),()=>pdf(id));
    const blob=await buildPdf(row,()=>current(p,u));if(current(p,u))triggerBlobDownload(blob,pdfName(row));
  }catch(e){showToast('告知單匯出失敗：'+e.message,'error');}}
  // The QR receipt module performs the explicit host review and authenticates
  // the encrypted receipt. This final step is bound to the saved issuer version.
  async function completeRemote(id,expectedUpdate,expectedSnapshot,ink){
    const project=getProj(),user=ent.user;
    if(!current(project,user)||!writable(project)||!/^CN-[a-f0-9]{32}$/.test(id)||
      typeof expectedSnapshot!=='string'||!Number.isFinite(expectedUpdate)||
      typeof ink!=='string'||ink.length<=30||ink.length>400000||!ink.startsWith('data:image/png;base64,')||!imageSource(ink))
      throw Error('遠端回簽資料不符或權限已變更。');
    const next=await withProject(getDb(),project,async(tx,ref,live,prepared)=>{
      const {doc,snap}=prepared,old=snap.data();
      if(!snap.exists||snap.metadata?.fromCache||snap.metadata?.hasPendingWrites||!current(project,user)||!writable(getProj())||
        !ownDraft(old,user)||old.status!=='waiting-recipient'||old.updatedAt!==expectedUpdate||
        noticeSnapshot(old)!==expectedSnapshot||old.project!==live.name||old.projectCode!==(live.code||'')||
        !complete(old)||!imageSource(old.issuerInk))
        throw Error('行前告知已變更或不再等待回簽，請重新讀取。');
      const next={...old,status:'signed',confirmed:true,recipientInk:ink,updatedAt:Math.max(Date.now(),old.updatedAt+1)};
      if(new TextEncoder().encode(JSON.stringify(next)).length>930*1024)throw Error('簽名資料過大，無法歸檔。');
      tx.set(doc,next);return next;
    },false,async(tx,ref)=>{const doc=ref.collection('plans').doc(id);return {doc,snap:await tx.get(doc)};});
    if(current(project,user)){ent.plans=[next,...ent.plans.filter(x=>x.id!==id)];renderEnterpriseWorkspace();showToast('承攬商回簽已確認並歸檔','success');}
    return next;
  }
  const qr=createContractorNoticeQr({ent,getProj,getDb,writable,current,completeRemote,snapshot:noticeSnapshot});
  return {panel,edit,resume,view,pdf,buildPdf,completeRemote,qrReturn:qr.open};
}
