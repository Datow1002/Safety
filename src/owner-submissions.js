// Manual owner-submission register. An event records a human's evidence reference,
// never sends a file, validates an external signature, or approves a safety permit.
const OWNER_SUBMISSION_KIND='owner-submission-v1';
const isOwnerSubmission=row=>row?.kind===OWNER_SUBMISSION_KIND&&row?.type==='owner-submission'&&row?.status==='submission-tracking';
const ownerSubmissionLabel=row=>({sent:row?.version>1?'已補件／待業主回覆':'已送件／待業主回覆',returned:'業主退件／待補正',accepted:'業主回覆同意（人工登錄）'})[row?.state]||'資料待核對';
function ownerSubmissionReminders(rows,today=getLocalDateString()){
  return (rows||[]).filter(row=>isOwnerSubmission(row)&&!row.successorId&&row.state!=='accepted'&&
    (row.state==='returned'||row.dueDate&&row.dueDate<=today));
}
function createOwnerSubmissions({ent,getProj,getDb,withProject,isPmOrAdmin,isArchived,renderEnterpriseWorkspace}){
  const esc=escapeHtml,idOk=id=>typeof id==='string'&&/^OS-[a-f0-9]{32}$/.test(id);
  const makeId=()=> 'OS-'+crypto.randomUUID().replaceAll('-','').toLowerCase();
  const current=(p,u)=>!!p&&!!u&&getProj()?.id===p.id&&ent.user?.uid===u.uid&&ent.user?.email===u.email&&window.isEnterprisePlanActive()&&!window.switchingWorkspace&&!window.__tbmWipingLocalData;
  const writable=(p,u)=>current(p,u)&&!p.deleting&&!p.restoreInProgress&&!isArchived(p);
  const canEdit=(row,p,u)=>writable(p,u)&&(isPmOrAdmin(p)||row.ownerUid===u.uid&&row.ownerEmail===u.email);
  const latest=row=>row?.kind===OWNER_SUBMISSION_KIND&&row.type==='owner-submission'&&row.status==='submission-tracking'&&idOk(row.id)&&['sent','returned','accepted'].includes(row.state)&&!row.successorId;
  const statusRow=row=>'<div class="permit-row" data-owner-submission="'+esc(row.id)+'"><div class="record-card-copy"><strong>'+esc(row.title)+'</strong><small>'+esc(ownerSubmissionLabel(row)+' ｜ 第 '+row.version+' 次紀錄 ｜ '+row.eventDate)+'</small><small>'+esc(row.sourceRef)+'</small>'+
    (row.dueDate?'<small>'+esc((row.dueDate<getLocalDateString()?'已逾期：':row.dueDate===getLocalDateString()?'今日期限：':'追蹤期限：')+row.dueDate)+'</small>':'')+
    (row.state==='returned'?'<small>退件原因：'+esc(row.reason)+'</small>':'')+'</div>'+
    '<button type="button" class="permit-action" onclick="workOwnerSubmissions.history(\''+eventArg(row.id)+'\')">歷程／追蹤</button>'+
    (canEdit(row,getProj(),ent.user)&&row.state!=='accepted'?'<button type="button" class="permit-action primary" onclick="workOwnerSubmissions.edit(\''+eventArg(row.id)+'\')">'+(row.state==='returned'?'登錄補件':'登錄業主回覆')+'</button>':'')+'</div>';
  function panel(p){
    const u=ent.user;if(!current(p,u))return '';
    const rows=(ent.ownerSubmissions||[]).filter(latest).sort((a,b)=>b.trackingAt-a.trackingAt);
    return '<section class="permit-panel"><h3>業主送審追蹤</h3><p class="work-guide-banner">整合送審包只供下載。送件後才由工程師據實登錄；業主回覆須有實際佐證，並保留修訂歷程。此紀錄不會發送文件、通知業主、代簽或核准開工。</p>'+
      (writable(p,u)?'<div><button type="button" class="permit-action primary" onclick="workOwnerSubmissions.edit()">登錄實際送件</button></div>':'<p>專案唯讀。</p>')+
      (ent.loadingDetails?'<p role="status">載入追蹤中…</p>':'')+
      (ent.detailErrors?.includes('ownerSubmissions')?'<p role="alert">追蹤資料讀取失敗，請重新整理。</p>':'')+
      (ent.partialDetails?.includes('ownerSubmissions')?'<p>目前僅載入近期紀錄，清單／提醒可能不完整。</p><button class="permit-action" onclick="loadAllProjectDetails()">載入完整送審歷程</button>':'')+
      (rows.map(statusRow).join('')||'<p>目前沒有送審追蹤紀錄。</p>')+'</section>';
  }
  function showDialog(title,html){
    const d=document.createElement('dialog');d.className='permit-dialog work-plan-dialog';d.setAttribute('aria-label',title);d.dataset.ownerSubmissionScope=ent.user.uid+':'+getProj().id;
    d.innerHTML='<form class="permit-panel"><div class="permit-bar"><h3>'+esc(title)+'</h3><button type="button" class="permit-action" data-os-close>關閉</button></div>'+html+'<p role="alert"></p></form>';
    const close=d.querySelector('[data-os-close]');close.onclick=()=>d.close();close.setAttribute('autofocus','');
    document.body.append(d);d.showModal();const release=bindWorkPlanViewport(d,d.querySelector('form'));
    d.onclose=()=>{release();d.remove();};return d;
  }
  const input=(name,label,value='',max=180)=>'<label>'+esc(label)+'<input required type="text" name="'+name+'" maxlength="'+max+'" value="'+esc(value)+'"></label>';
  const area=(name,label,value='',required=true)=>'<label>'+esc(label)+'<textarea '+(required?'required':'')+' rows="3" name="'+name+'" maxlength="1000">'+esc(value)+'</textarea></label>';
  const date=(name,label,value='',required=true)=>'<label>'+esc(label)+'<input '+(required?'required':'')+' type="date" name="'+name+'" value="'+esc(value)+'"></label>';
  let opening=false;
  async function fresh(p,id){
    if(!idOk(id))throw Error('紀錄識別碼不符。');
    const snap=await getDb().collection('projects').doc(p.id).collection('plans').doc(id).get({source:'server'}),row=snap.data();
    if(!snap.exists||snap.metadata?.fromCache||snap.metadata?.hasPendingWrites||row?.kind!==OWNER_SUBMISSION_KIND||row.id!==id)throw Error('未取得最新送審追蹤紀錄。');
    return row;
  }
  async function edit(id=''){
    const p=getProj(),u=ent.user;if(!writable(p,u)||opening)return;
    opening=true;
    try{
      const old=id?await fresh(p,id):null;
      if(!writable(p,u)||old&&(!latest(old)||!canEdit(old,p,u)||old.state==='accepted'))throw Error('已有後續紀錄或無編輯權限，請重新整理。');
      const delivery=!old||old.state==='returned';
      const title=old?(delivery?'登錄補件／再送審':'登錄業主實際回覆'):'登錄實際送件';
      const d=showDialog(title,'<p class="work-guide-banner">僅在事實已發生後登錄。佐證請填實際公文／Email／簽核單號或附件保存位置；不會代替業主簽章。</p>'+
        (old?'<p>上一筆：'+esc(ownerSubmissionLabel(old)+'｜'+old.eventDate)+'<br>文件版本：'+esc(old.sourceRef)+'</p>':'')+
        (!old?input('title','送審案名／批次名稱'):'')+
        (delivery?input('recipient','送審對象（業主／監造單位）',old?.recipient||p.client||'')+area('sourceRef','實際送出的文件單號、版次或 ZIP 檔名（需可追溯）',old?.sourceRef||''):
         '<label>業主回覆結果<select required name="state"><option value="">請選擇實際回覆</option><option value="returned">退件／要求補正</option>'+(isPmOrAdmin(p)?'<option value="accepted">業主已實際回覆同意</option>':'')+'</select></label><p>業主回覆以本次送審版次為準。不同文件請另建追蹤；同意須由專案負責人／管理員登錄。</p>')+
        date('eventDate',delivery?'實際送件日期':'實際回覆日期',getLocalDateString())+
        date('dueDate','下次追蹤／補件期限（退件必填）','',false)+
        (delivery?'':area('reason','退件原因／補正項目（退件必填）','',false))+
        area('evidenceRef','實際送件／回覆佐證編號或保存位置')+area('note','備註／修訂說明（選填）','',false)+
        '<label class="permit-check"><input required type="checkbox" name="confirmed">已核對實際送件或回覆及其佐證，並非僅下載文件包。</label><button type="submit" class="permit-action primary">儲存追蹤紀錄</button>');
      const f=d.querySelector('form');
      if(!delivery){
        const sync=()=>{const returned=f.elements.state.value==='returned';f.elements.reason.required=returned;f.elements.dueDate.required=returned;f.elements.reason.disabled=!returned;f.elements.dueDate.disabled=!returned;};
        f.elements.state.addEventListener('change',sync);sync();
      }
      f.onsubmit=async e=>{
        e.preventDefault();if(f.inert||!writable(p,u))return;
        const vals=Object.fromEntries(new FormData(f));const text=key=>String(vals[key]||'').trim();
        const state=delivery?'sent':text('state'),eventDate=text('eventDate'),dueDate=text('dueDate'),sourceRef=delivery?text('sourceRef'):old.sourceRef;
        const alert=f.querySelector('[role=alert]');
        f.inert=true;
        try{
          if(!vals.confirmed||!text('evidenceRef')||!sourceRef||eventDate>getLocalDateString()||old&&eventDate<old.eventDate||dueDate&&dueDate<eventDate)throw Error('請確認實際日期、文件版本及佐證資料。');
          if(state==='returned'&&(!text('reason')||!dueDate))throw Error('退件必須填寫退件原因及補件期限。');
          if(delivery&&old&&sourceRef===old.sourceRef)throw Error('補件請記錄實際新送出的版次／文件識別，避免沿用舊版。');
          if(state==='accepted'&&!isPmOrAdmin(p))throw Error('僅專案負責人或管理員可登錄業主回覆同意。');
          const nextId=makeId();
          const row={id:nextId,kind:OWNER_SUBMISSION_KIND,type:'owner-submission',status:'submission-tracking',state,rootId:old?.rootId||nextId,previousId:old?.id||'',successorId:'',
            version:(old?.version||0)+1,trackingAt:Math.max(Date.now(),(old?.trackingAt||0)+1),ownerUid:old?.ownerUid||u.uid,ownerEmail:old?.ownerEmail||u.email,actorUid:u.uid,actorEmail:u.email,
            title:old?.title||text('title'),recipient:delivery?text('recipient'):old.recipient,sourceRef,eventDate,dueDate:state==='accepted'?'':dueDate,reason:state==='returned'?text('reason'):'',evidenceRef:text('evidenceRef'),note:text('note')};
          if(!row.title||!row.recipient)throw Error('請填完整送審案名及對象。');
          const result=await withProject(getDb(),p,async(tx,ref,live)=>{
            const col=ref.collection('plans'),next=col.doc(nextId),ns=await tx.get(next),ps=old?await tx.get(col.doc(old.id)):null;
            if(ns.exists||!writable(p,u)||!isPmOrAdmin(live)&&!live.memberEmails?.includes(u.email))throw Error('專案或帳號已變更。');
            if(old){
              const prev=ps.data();
              if(!ps.exists||ps.metadata?.fromCache||ps.metadata?.hasPendingWrites||!latest(prev)||prev.kind!==OWNER_SUBMISSION_KIND||prev.version!==old.version||prev.trackingAt!==old.trackingAt||
                 !(isPmOrAdmin(live)||prev.ownerUid===u.uid&&prev.ownerEmail===u.email)||state==='accepted'&&!isPmOrAdmin(live))throw Error('已有後續紀錄或權限已變更，請重新整理。');
              tx.set(col.doc(old.id),{...prev,successorId:nextId});
            }
            tx.set(next,row);return row;
          });
          if(!current(p,u))throw Error('已切換專案，請重新整理確認紀錄是否已儲存。');
          ent.ownerSubmissions=[result,...(ent.ownerSubmissions||[]).map(r=>r.id===old?.id?{...r,successorId:nextId}:r)];
          d.close();renderEnterpriseWorkspace();showToast('送審追蹤已儲存；未對外發送文件。','success');
        }catch(err){alert.textContent=err.message||'儲存失敗';}finally{f.inert=false;}
      };
    }catch(e){showToast('無法開啟送審紀錄：'+e.message,'error');}finally{opening=false;}
  }
  const HISTORY_FIELDS={id:'紀錄識別碼',rootId:'追蹤案識別碼',previousId:'前版識別碼',successorId:'後續版識別碼',title:'案名',recipient:'送審對象',sourceRef:'文件識別／版次',eventDate:'實際日期',dueDate:'追蹤／補件期限',reason:'退件原因',evidenceRef:'佐證參照（人工登錄）',note:'修訂備註',actorEmail:'登錄人',ownerEmail:'原建立人'};
  const caution='人工登錄追蹤／非業主簽章、非開工許可';
  function historyRows(row){
    return [['第 '+row.version+' 次紀錄',ownerSubmissionLabel(row)],...Object.entries(HISTORY_FIELDS).map(([key,label])=>[label,row[key]||'—']),['登錄時間',new Date(row.trackingAt).toISOString()]];
  }
  async function loadHistory(p,u,id,requireLatest=false){
    const rows=[],seen=new Set();let row=await fresh(p,id);
    if(requireLatest&&!latest(row))throw Error('已有後續紀錄，請返回清單載入最新追蹤再匯出。');
    while(row&&!seen.has(row.id)&&rows.length<100){
      if(!current(p,u))throw Error('帳號或專案已切換。');
      rows.push(row);seen.add(row.id);if(!row.previousId)break;
      const prev=await fresh(p,row.previousId);if(prev.successorId!==row.id||prev.rootId!==row.rootId||prev.version!==row.version-1)throw Error('歷程連結不完整，請重新確認來源。');row=prev;
    }
    if(!rows.length||rows.at(-1).previousId||rows.at(-1).version!==1||rows.at(-1).rootId!==rows.at(-1).id)throw Error('歷程超出100筆或連結不完整，請先核對原始紀錄。');
    return rows;
  }
  async function buildHistoryPdf(p,u,rows,stillCurrent,preview=false){
    const stage=document.createElement('div');stage.className='plan-print';document.body.append(stage);
    const pages=[],root=rows[0].rootId;
    const addPage=()=>{const page=document.createElement('section');page.innerHTML='<header>業主送審追蹤歷程｜'+esc(p.code||'')+' '+esc(p.name)+'</header><h2 style="font-size:20px;color:#9f1239">'+caution+'</h2><article class="permit-sheet"></article><footer></footer>';stage.append(page);pages.push(page);return page.querySelector('article');};
    const chunks=(label,value)=>{
      const result=[];let part='',lines=0;
      const flush=()=>{const el=document.createElement('div');el.innerHTML='<strong>'+esc(label+(result.length?'（續）':''))+'</strong><span>'+esc(part)+'</span>';result.push(el);part='';lines=0;};
      for(const c of String(value??'—')){if(part.length>=350||lines>=14)flush();part+=c;if(c==='\n')lines++;}
      if(part||!result.length)flush();return result;
    };
    try{
      await document.fonts.ready;let sheet=addPage();
      const fits=()=>sheet.offsetHeight<=850&&sheet.getBoundingClientRect().bottom<=sheet.parentElement.getBoundingClientRect().bottom-74;
      for(const row of rows.slice().reverse())for(const [label,value] of historyRows(row))for(const el of chunks(label,value)){
        if(!stillCurrent())throw Error('帳號或專案已切換。');
        sheet.append(el);if(!fits()){el.remove();sheet=addPage();sheet.append(el);if(!fits())throw Error('單項過長，無法安全分頁。');}
      }
      if(preview){if(!stillCurrent())throw Error('帳號或專案已切換。');pages.forEach((page,i)=>page.querySelector('footer').textContent='人工登錄，非核准 ｜ '+root+' ｜ '+(i+1)+' / '+pages.length);return livePreviewPaperPages(pages);}
      const pdf=new window.jspdf.jsPDF({unit:'mm',format:'a4'});
      pdf.setProperties({title:'SafeSite owner submission history '+root,subject:'Manual tracking only - NOT an owner signature or work permit'});
      for(const [i,page] of pages.entries()){
        if(!stillCurrent())throw Error('帳號或專案已切換。');
        page.querySelector('footer').textContent='人工登錄，非核准 ｜ '+root+' ｜ '+(i+1)+' / '+pages.length;
        const canvas=await html2canvas(page,{scale:1.6,backgroundColor:'#fff',logging:false});
        try{if(i)pdf.addPage();pdf.addImage(canvas.toDataURL('image/jpeg',.93),'JPEG',0,0,210,297);}finally{canvas.width=canvas.height=0;}
      }
      if(!stillCurrent())throw Error('帳號或專案已切換。');return pdf.output('blob');
    }finally{stage.remove();}
  }
  async function history(id){
    const p=getProj(),u=ent.user;if(!current(p,u)||opening)return;opening=true;
    try{
      const rows=await loadHistory(p,u,id);
      if(!current(p,u))return;
      const d=showDialog('業主送審歷程','<p class="work-guide-banner">顯示選定紀錄及其前版（最多100筆）。所有業主回覆由人工據實登錄，非電子業主簽章，非開工許可。</p>'+
        '<button type="button" class="permit-action" data-os-preview>預覽 A4 送審追蹤歷程</button> <button type="button" class="permit-action primary" data-os-pdf>下載 A4 送審追蹤歷程</button>'+ 
        rows.map(r=>'<article class="permit-sheet">'+historyRows(r).map(([label,value])=>'<div><strong>'+esc(label)+'</strong><span>'+esc(value)+'</span></div>').join('')+'</article>').join(''));
      const button=d.querySelector('[data-os-pdf]');
      d.querySelector('[data-os-preview]').onclick=()=>openWorkPaperPreview('業主送審追蹤歷程',async valid=>{
        const freshRows=await loadHistory(p,u,id,true);
        return buildHistoryPdf(p,u,freshRows,valid,true);
      },()=>d.isConnected&&d.open&&current(p,u),()=>button.onclick());

      button.onclick=async()=>{
        const stillCurrent=()=>d.isConnected&&d.open&&current(p,u);
        if(button.disabled||!stillCurrent())return;button.disabled=true;
        const alert=d.querySelector('[role=alert]');alert.textContent='正在讀取完整歷程及產生 A4 PDF…';
        try{
          const freshRows=await loadHistory(p,u,id,true);
          const blob=await buildHistoryPdf(p,u,freshRows,stillCurrent);
          // Recheck the latest row after rasterization; immutable preceding events
          // are linked to that head, and no newer event should be hidden in the PDF.
          const head=await fresh(p,id);
          if(!stillCurrent()||!latest(head)||head.version!==freshRows[0].version||head.trackingAt!==freshRows[0].trackingAt)throw Error('歷程已更新，請返回清單重新匯出。');
          triggerBlobDownload(blob,freshRows[0].rootId+'-業主送審追蹤歷程-人工登錄.pdf');
          alert.textContent='A4 下載完成（僅人工登錄紀錄）。';
        }catch(e){alert.textContent='A4 匯出失敗：'+e.message;}finally{button.disabled=false;}
      };
    }catch(e){showToast('歷程讀取失敗：'+e.message,'error');}finally{opening=false;}
  }
  function syncScope(){
    const scope=ent.user?.uid+':'+getProj()?.id;
    for(const d of document.querySelectorAll('dialog[data-owner-submission-scope]'))if(d.dataset.ownerSubmissionScope!==scope||!window.isEnterprisePlanActive())d.close();
  }
  return {panel,edit,history,syncScope};
}
