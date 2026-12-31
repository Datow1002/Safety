// Project-only reusable evidence ledger. Kept in plans for existing complete backup/deletion,
// with its own revision timestamp so the ordinary plan list is not displaced by ledger records.
const QUALIFICATION_KIND='qualification-ledger-v1';
const QUALIFICATION_TYPE='qualification-ledger';
const isQualificationDoc=row=>row?.kind===QUALIFICATION_KIND && row?.type===QUALIFICATION_TYPE;
const qualificationKeys=['name','company','detail','phone','cert1No','cert1Expiry','cert1Ref','cert2No','cert2Expiry','cert2Ref','cert3No','cert3Expiry','cert3Ref'];
const qualificationLabels=category=>category==='machine'
  ? ['機具有效檢查／合格證明','機具操作人員資格證明','吊掛／其他適用作業資格佐證'] : ['適用作業資格／訓練證明'];
function qualificationStatus(row,today=getLocalDateString()) {
  if(row.disabled)return {label:'已停用',tone:'slate',needsAttention:false};
  const relevant=qualificationLabels(row.category).map((label,index)=>{
    const key='cert'+(index+1),expiry=String(row[key+'Expiry']||'');
    const valid=/^\d{4}-\d{2}-\d{2}$/.test(expiry) && Number.isFinite(Date.parse(expiry)) && new Date(expiry+'T00:00:00Z').toISOString().slice(0,10)===expiry;
    if(valid&&expiry<today)return {label:'已過期',tone:'rose',needsAttention:true};
    if(!valid||!row[key+'No']||(!row[key+'Ref']&&!row.attachments?.length))return {label:'資料／效期待核對',tone:'amber',needsAttention:true};
    const days=(Date.parse(expiry)-Date.parse(today))/86400000;
    return days<=30 ? {label:'30 日內到期',tone:'amber',needsAttention:true}:{label:'效期尚未屆滿',tone:'teal',needsAttention:false};
  });
  return relevant.find(r=>r.tone==='rose')||relevant.find(r=>r.label==='資料／效期待核對')||relevant.find(r=>r.needsAttention)||relevant[0];
}
function qualificationRows(ent,category) {
  return (ent.qualifications||[]).filter(row=>isQualificationDoc(row)&&!row.disabled&&(!category||row.category===category));
}
function qualificationComplete(ent) {
  return !ent.loadingDetails && !ent.detailErrors?.includes('qualifications') && !ent.partialDetails?.includes('qualifications');
}
function qualificationCurrent(ent,project,getProj,user) {
  return !!(user&&project && ent.user?.uid===user.uid && ent.user?.email===user.email && getProj()?.id===project.id && window.isEnterprisePlanActive());
}
function createQualificationLedger({ent,getProj,getDb,withProject,isPmOrAdmin,isArchived,renderEnterpriseWorkspace}) {
  const esc=escapeHtml;
  const editable=project=>project&&!project.deleting&&!project.restoreInProgress&&!isArchived(project)&&ent.user&&window.isEnterprisePlanActive()&&isPmOrAdmin(project);
  const find=id=>(ent.qualifications||[]).find(row=>isQualificationDoc(row)&&row.id===id);
  const btn=(label,cmd,primary=false)=>'<button type="button" class="permit-action'+(primary?' primary':'')+'" onclick="'+cmd+'">'+esc(label)+'</button>';
  const status=row=>{
    const s=qualificationStatus(row);
    const style=s.tone==='rose'?'bg-rose-100 text-rose-800':s.tone==='amber'?'bg-amber-100 text-amber-900':s.tone==='teal'?'bg-teal-50 text-teal-800':'bg-slate-100 text-slate-700';
    return '<span class="rounded px-2 py-1 text-xs font-bold '+style+'">'+esc(s.label)+'</span>';
  };
  function panel(project){
    const rows=(ent.qualifications||[]).filter(isQualificationDoc);
    const attention=rows.filter(row=>qualificationStatus(row).needsAttention).length;
    const list=rows.map(row=>'<details class="plan-risk"><summary class="cursor-pointer"><strong>'+esc(row.category==='machine'?'機具':'人員')+'｜'+esc(row.name)+'</strong> '+status(row)+'</summary><div class="space-y-2 mt-2"><p>'+esc(row.company||'未登錄公司')+'｜'+esc(row.detail||'未登錄規格／職務')+'</p>'+
      (row.phone?'<p>工作聯絡：'+esc(row.phone)+'</p>':'')+
      qualificationLabels(row.category).map((label,index)=>{const key='cert'+(index+1);return '<div class="border-t pt-2"><strong>'+esc(label)+'</strong><p>編號：'+esc(row[key+'No']||'未填')+'｜到期日：'+esc(row[key+'Expiry']||'待確認')+'</p><p>佐證位置：'+esc(row[key+'Ref']||'未填')+'</p></div>'}).join('')+
      (Array.isArray(row.attachments)?row.attachments:[]).filter(isWorkPlanPdf).map((file,i)=>btn('下載 '+file.name,"workQualification.download('"+eventArg(row.id)+"','"+eventArg(file.fileId)+"')")).join(' ')+
      '<p class="text-xs text-slate-500">僅為已登錄資料與日期提示，須核對證明原件、適用範圍及實際作業人員。版本 '+esc(row.version)+'</p>'+
      (!isArchived(project)&&!project.deleting&&!project.restoreInProgress&&!row.disabled&&ent.user?btn('進場實際核對',"openProfessionalShortcut('formLibrary');workFieldForms.entryFromLedger('"+eventArg(row.id)+"')",true):'')+
      (editable(project)?btn('編輯台帳',"workQualification.edit('"+eventArg(row.category)+"','"+eventArg(row.id)+"')"):'')+'</div></details>');
    return '<div class="permit-panel"><h3>人員及機具資格台帳</h3><p>先登錄專案人員、機具識別、資格效期與 PDF 佐證；計畫書及許可可帶入基本資料，計畫書可引用原始 PDF。僅限有權限的專案成員使用。</p><p class="work-guide-banner">效期提示與附件份數不代表逐項證明有效，並非資格核准或進場許可。機具三項佐證供現場與業主逐項確認；不得以此認定所有工程均適用相同證明。</p>'+
      (editable(project)?'<div class="flex flex-wrap gap-2">'+btn('新增人員資格',"workQualification.edit('person')",true)+btn('新增機具／證明',"workQualification.edit('machine')",true)+'</div>':'<p>唯讀：限專案負責人或管理員異動，封存專案不可修改。</p>')+
      '<p class="text-xs">目前'+(qualificationComplete(ent)?'':'已載入')+' '+rows.length+' 筆，其中 '+attention+' 筆需要核對或留意期限。'+(!qualificationComplete(ent)?' 部分資料未確認，請先載入完整紀錄。':'')+'</p>'+
      '<label>搜尋台帳<input type="search" id="qualLedgerSearch" maxlength="100" placeholder="姓名、公司、機具識別、證明編號"></label><div class="space-y-2" id="qualLedgerList">'+(list.join('')||'<p>尚無資格台帳紀錄。</p>')+'</div></div>';
  }
  function edit(category,id=''){
    const project=getProj(),user=ent.user,prior=id?find(id):null;
    if(!editable(project)||!['person','machine'].includes(category)||(id&&(!prior||prior.category!==category)))return;
    const modal=document.createElement('dialog');modal.className='permit-dialog work-plan-dialog';modal.setAttribute('aria-label',id?'編輯資格台帳':'新增資格台帳');
    const input=(key,label,maxLength=160,type='text',required=false)=>'<label>'+esc(label)+'<input name="'+key+'" type="'+type+'" maxlength="'+maxLength+'" '+(required?'required':'')+' value="'+esc(prior?.[key]||'')+'"></label>';
    modal.innerHTML='<form class="permit-panel"><div class="permit-bar"><h3>'+esc(category==='person'?'人員資格台帳':'機具及證明台帳')+'</h3>'+btn('關閉',"this.closest('dialog').close()")+'</div><p>僅保存必要的工作資料，不填身分證字號、住址或其他不必要的個資。未填效期將顯示待核對。</p><div class="permit-grid">'+
      input('name',category==='person'?'人員姓名':'機具名稱／車號／識別',100,'text',true)+input('company','所屬公司（選填）',100)+input('detail',category==='person'?'資格類別／職務（選填）':'廠牌、型式及規格（選填）',250)+
      (category==='person'?input('phone','工作聯絡電話（選填）',40,'tel'):'')+'</div>'+
      qualificationLabels(category).map((label,index)=>{const key='cert'+(index+1);return '<fieldset class="plan-risk"><legend>'+esc(label)+'</legend><div class="permit-grid">'+input(key+'No','證明編號（不填身分證字號）',70)+input(key+'Expiry','效期截止日',10,'date')+input(key+'Ref','佐證識別／文件位置（選填）',200)+'</div></fieldset>'}).join('')+
      '<label>原始 PDF 佐證（最多 3 份，合計 5 MB）<input name="files" type="file" accept=".pdf,application/pdf" multiple></label>'+
      (Array.isArray(prior?.attachments)&&prior.attachments.length?'<p>原有：'+esc(prior.attachments.map(x=>x.name).join('、'))+'</p><label><input name="replaceFiles" type="checkbox"> 以新附件替換本筆台帳的附件（已引用的歷史文件不改動）</label>':'')+
      '<label><input type="checkbox" name="disabled" '+(prior?.disabled?'checked':'')+'> 停用此筆（歷史文件保留，不再提供帶入）</label><p role="alert" class="text-rose-700"></p><button type="submit" class="permit-action primary">儲存台帳</button></form>';
    document.body.appendChild(modal);modal.onclose=()=>modal.remove();modal.showModal();
    const form=modal.querySelector('form');
    form.onsubmit=async e=>{
      e.preventDefault();if(form.inert)return;form.inert=true;
      try{
        const current=()=>qualificationCurrent(ent,project,getProj,user)&&editable(getProj());
        if(!current())throw Error('帳號或專案已切換，請重新開啟');
        const d=new FormData(form),fields=Object.fromEntries(qualificationKeys.map(key=>[key,String(d.get(key)||'').trim()]));
        if(!fields.name)throw Error('請填人員姓名或機具識別');
        if(category==='person'&&fields.name.length>80)throw Error('人員姓名請勿超過80字');
        const newId=id||'QL-'+crypto.randomUUID().replaceAll('-','').toLowerCase();
        const files=d.getAll('files').filter(f=>f.size);
        if(files.some(file=>!(file.type==='application/pdf'||/\.pdf$/i.test(file.name))))throw Error('台帳佐證僅接受 PDF');
        const remove=d.has('replaceFiles');
        if((remove?0:prior?.attachments?.length||0)+files.length>3)throw Error('台帳附件最多3份');
        const prepared=await prepareWorkPlanAttachments(files,prior?.attachments,remove,user,newId);
        if(prepared.attachments.some(f=>!isWorkPlanPdf(f)))throw Error('台帳佐證必須為 PDF');
        const saved=await withProject(getDb(),project,async(tx,ref,live)=>{
          const collection=ref.collection('plans'),doc=collection.doc(newId),existing=(await tx.get(doc)).data();
          if(!current()||!isPmOrAdmin(live))throw Error('資格台帳僅限專案負責人或管理員修改');
          if(prior ? !isQualificationDoc(existing)||existing.version!==prior.version : !!existing)throw Error('此筆版本已變更，請重新整理');
          const row={id:newId,kind:QUALIFICATION_KIND,type:QUALIFICATION_TYPE,status:'qualification',category,...fields,
            version:(existing?.version||0)+1,revisedAt:Date.now(),disabled:d.has('disabled'),author:user.uid,submittedBy:user.email,attachments:prepared.attachments};
          tx.set(doc,row);for(const chunk of prepared.chunks)tx.set(collection.doc(chunk.id),chunk.data);
          return row;
        });
        if(current()){
          ent.qualifications=[saved,...(ent.qualifications||[]).filter(row=>row.id!==saved.id)];renderEnterpriseWorkspace();showToast('資格台帳已同步儲存','success');
        }
        modal.close();
      }catch(e){form.querySelector('[role=alert]').textContent=e.message;}
      finally{form.inert=false;}
    };
  }
  async function download(id,fileId){
    const project=getProj(),user=ent.user,current=()=>qualificationCurrent(ent,project,getProj,user);
    try{
      if(!current())throw Error('帳號或專案已變更');
      const collection=getDb().collection('projects').doc(project.id).collection('plans');
      const doc=await collection.doc(id).get({source:'server'}),row=doc.data();
      if(!current()||doc.metadata?.fromCache||doc.metadata?.hasPendingWrites||!isQualificationDoc(row))throw Error('無法確認伺服器資料');
      const file=row.attachments?.find(x=>x.fileId===fileId);
      const bytes=await decodeWorkPlanPdf(file,async partId=>{
        if(!current())throw Error('帳號或專案已變更');
        const part=await collection.doc(partId).get({source:'server'});
        if(part.metadata?.fromCache||part.metadata?.hasPendingWrites)throw Error('佐證尚未同步');
        return part.data();
      });
      if(!current())throw Error('帳號或專案已變更');
      triggerBlobDownload(new Blob([bytes],{type:'application/pdf'}),file.name);
    }catch(e){showToast('資格佐證下載失敗：'+e.message,'error');}
  }
  function bindPanel(){
    const search=byId('qualLedgerSearch'),list=byId('qualLedgerList');if(!search||!list)return;
    search.addEventListener('input',()=>{const q=search.value.trim().toLowerCase();for(const row of list.querySelectorAll('details'))row.hidden=!!q&&!row.textContent.toLowerCase().includes(q);});
  }
  return {panel,bindPanel,edit,download};
}

// Populate explicit selections into the existing editable controls; no signature,
// eligibility assessment, safety checks, or work-condition figures are imported.
function bindQualificationReuse(form,ent,getProj,{includeEvidence=false}={}) {
  const project=getProj(),user=ent.user;
  const current=()=>qualificationCurrent(ent,project,getProj,user);
  const esc=escapeHtml;
  const makePicker=(category,rows)=>{
    const fragment=document.createElement('label');fragment.className='work-field-long text-xs';
    fragment.innerHTML='從資格台帳帶入（選填）<select data-qualification-pick="'+category+'"><option value="">請選擇</option>'+
      rows.map(row=>'<option value="'+esc(row.id)+'">'+esc(row.name+'｜'+(row.detail||'未填類別')+'｜'+qualificationStatus(row).label)+'</option>').join('')+'</select>';
    return fragment;
  };
  const populate=()=>{
    if(!current())return;
    const people=qualificationRows(ent,'person'),machines=qualificationRows(ent,'machine');
    if(people.length)for(const row of form.querySelectorAll('[data-person-row]'))if(!row.querySelector('[data-qualification-pick]'))row.prepend(makePicker('person',people));
    if(machines.length)for(const card of form.querySelectorAll('[data-transport-card=machines]'))if(!card.querySelector('[data-qualification-pick=machine]')){
      const body=card.querySelector('.work-transport-body > .permit-grid');body?.prepend(makePicker('machine',machines));
    }
  };
  populate();
  if(!qualificationComplete(ent)&&qualificationRows(ent).length){
    const hint=document.createElement('p');hint.className='work-guide-banner';hint.textContent='資格選單僅含已載入紀錄；請至資格台帳載入完整資料。';form.querySelector('.permit-bar')?.after(hint);
  }
  const set=(el,value)=>{if(el){el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));}};
  const showQualFeedback=(container,row,s,undo)=>{
    container.querySelector('.plan-qual-feedback')?.remove();
    const pdfs=includeEvidence&&Array.isArray(row.attachments)?row.attachments.filter(validWorkPlanPdf):[];
    const bar=document.createElement('div');bar.className='plan-qual-feedback';bar.setAttribute('role','status');
    bar.innerHTML='<span>已帶入「'+esc(row.name)+'」'+(s.needsAttention?'（提醒：'+esc(s.label)+'）':'')+'，實際資格及效期仍須查驗。</span>'+
      '<button type="button" class="plan-chip" data-qual-undo>復原</button>'+
      (pdfs.length?'<button type="button" class="plan-chip" data-qual-quick-attach="'+esc(row.id)+'">一併引用 '+pdfs.length+' 份 PDF 佐證</button>':'');
    bar.querySelector('[data-qual-undo]').onclick=()=>{undo();bar.remove();};
    const attachBtn=bar.querySelector('[data-qual-quick-attach]');
    if(attachBtn){
      attachBtn.onclick=()=>{
        const boxes=[...form.querySelectorAll('[data-qualification-file][data-qualification-id="'+row.id+'"]')];
        if(!boxes.length)return;
        const allChecked=boxes.every(b=>b.checked);
        for(const b of boxes){b.checked=!allChecked;b.dispatchEvent(new Event('change',{bubbles:true}));}
        attachBtn.setAttribute('aria-pressed',String(!allChecked));
        attachBtn.textContent=!allChecked?'已引用 '+boxes.length+' 份 PDF 佐證（點此取消）':'一併引用 '+boxes.length+' 份 PDF 佐證';
      };
    }
    container.append(bar);
  };
  form.addEventListener('change',event=>{
    if(event.target.matches('[data-qualification-file]')){for(const canvas of form.querySelectorAll('canvas[data-ink=true]'))clearPad(canvas);return;}
    const picker=event.target.closest('[data-qualification-pick]');
    if(!picker||!picker.value)return;
    const row=qualificationRows(ent,picker.dataset.qualificationPick).find(x=>x.id===picker.value);picker.value='';
    if(!current()||!row)return showToast('帳號或台帳資料已變更，請重新開啟','warning');
    const s=qualificationStatus(row,form.elements.date?.value||getLocalDateString());
    for(const canvas of form.querySelectorAll('canvas[data-ink=true]'))clearPad(canvas);
    if(row.category==='person'){
      const target=picker.closest('[data-person-row]');
      const nameEl=target.querySelector('[data-person-part=name]'),credEl=target.querySelector('[data-person-part=credential]'),phoneEl=target.querySelector('[data-person-part=phone]');
      const prev=[nameEl?.value||'',credEl?.value||'',phoneEl?.value||''];
      set(nameEl,row.name);
      // Don't auto-insert an expired or incomplete credential as if valid.
      set(credEl,['已過期','資料／效期待核對'].includes(s.label)?'':[row.cert1No,row.cert1Expiry?'（效期 '+row.cert1Expiry+'）':''].join('').slice(0,100));
      set(phoneEl,row.phone||'');
      showQualFeedback(target,row,s,()=>{set(nameEl,prev[0]);set(credEl,prev[1]);set(phoneEl,prev[2]);});
    }else{
      const target=picker.closest('[data-transport-card=machines]'),inputs=[...target.querySelectorAll('input[name],textarea[name]')];
      const nameEl=inputs.find(el=>/TransportM\d+Name$/.test(el.name));
      const spec=inputs.find(el=>/^((detail|permit|item)\d+)$/.test(el.name)&&el.type==='textarea');
      const prev=[nameEl?.value||'',spec?.value||''];
      set(nameEl,row.name);
      // Specifications are descriptive only; leave load and operating parameters untouched.
      set(spec,row.detail||row.name);
      showQualFeedback(target.querySelector('.work-transport-body > .permit-grid')||target,row,s,()=>{set(nameEl,prev[0]);set(spec,prev[1]);});
    }
  });
  const observer=new MutationObserver(populate);observer.observe(form,{childList:true,subtree:true});
  const modal=form.closest('dialog');modal?.addEventListener('close',()=>observer.disconnect(),{once:true});
  if(includeEvidence){
    const rows=qualificationRows(ent).filter(row=>Array.isArray(row.attachments)&&row.attachments.some(validWorkPlanPdf));
    if(rows.length){
      const block=document.createElement('details');block.className='plan-risk';
      block.innerHTML='<summary class="cursor-pointer font-bold">引用資格台帳 PDF 佐證（選填）</summary><p class="text-xs">僅引用已選檔案，不視為證照合格。與本單附件合計最多 6 份、PDF 5 MB。</p>'+
        rows.map(row=>'<fieldset><legend>'+esc(row.name+'｜'+qualificationStatus(row).label)+'</legend>'+
          row.attachments.filter(validWorkPlanPdf).map(file=>'<label><input type="checkbox" data-qualification-file="'+esc(file.fileId)+'" data-qualification-id="'+esc(row.id)+'" data-qualification-version="'+esc(row.version)+'" data-qualification-size="'+esc(file.size)+'"> '+esc(file.name)+'（'+esc(workPlanPdfSize(file.size))+'）</label>').join('')+'</fieldset>').join('');
      const attachment=form.querySelector('[name=attachments]');attachment?.closest('label')?.after(block);
    }
  }
}
async function getQualificationEvidence(form,ent,getProj,getDb,project,user) {
  const checked=[...form.querySelectorAll('[data-qualification-file]:checked')];
  if(!checked.length)return [];
  const current=()=>qualificationCurrent(ent,project,getProj,user);
  if(!current())throw Error('帳號或專案已切換，不能引用佐證');
  const collection=getDb().collection('projects').doc(project.id).collection('plans'),files=[],seen=new Set();
  for(const input of checked){
    const {qualificationId:id,qualificationVersion:version,qualificationFile:fileId}=input.dataset;
    const doc=await collection.doc(id).get({source:'server'}),row=doc.data();
    if(!current()||doc.metadata?.fromCache||doc.metadata?.hasPendingWrites||!isQualificationDoc(row)||row.disabled||row.version!==Number(version))
      throw Error('資格台帳或附件已有異動，請重新開啟計畫書核對');
    const file=row.attachments?.find(x=>x.fileId===fileId);
    if(!validWorkPlanPdf(file))throw Error('資格佐證資料有異，請重新整理');
    if(seen.has(file.fileId))continue;
    await decodeWorkPlanPdf(file,async partId=>{
      if(!current())throw Error('帳號或專案已切換');
      const part=await collection.doc(partId).get({source:'server'});
      if(part.metadata?.fromCache||part.metadata?.hasPendingWrites)throw Error('資格佐證尚未同步');
      return part.data();
    });
    seen.add(file.fileId);files.push({...file});
  }
  if(!current())throw Error('帳號或專案已切換，不能引用佐證');
  return files;
}
