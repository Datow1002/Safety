// Independent joint-work coordination meeting under OSH Act Art. 27.
// Notice sources are references to signed project records, never signatures or approvals.
const COORDINATION_KIND='contractor-coordination-v1';
const COORDINATION_TYPE='coordination-meeting';
const COORDINATION_TITLE='共同作業協調（協議組織會議）';
const isCoordinationDoc=row=>row?.kind===COORDINATION_KIND&&row?.type===COORDINATION_TYPE;
const COORDINATION_THEMES={
  management:'安全衛生管理與協議組織分工',
  workers:'作業人員安全衛生管理與教育指導',
  dangerous:'動火、高處、開挖、爆破及帶電等危險作業協調',
  environment:'局限空間、有害物及作業環境之協調',
  changes:'製程、物料、機械設備及作業變更管理',
  signals:'統一信號、標示、容器、警報、撤離與訓練',
  machinery:'共用機械、電氣、焊接、通風、通道及施工架等設備安全',
  weather:'高低溫及不良天候之預防措施',
  other:'其他共同作業相關災害預防事項'
};
function createCoordinationMeetings({ent,getProj,getDb,withProject,writable,renderEnterpriseWorkspace,dialog,action,signature}){
  const esc=escapeHtml,find=id=>ent.plans.find(r=>r.id===id&&isCoordinationDoc(r));
  const maxPeople=4,maxSources=2;
  const personKeys=['company','name','role','ink'],decisionKeys=['theme','decision','company','owner','due','followup'];
  // Compact named columns let Firestore compare every required list and validate
  // all signature images without exceeding its rule-expression budget.
  const unpack=(cols,keys)=>Array.isArray(cols)?cols:((cols?.[keys[0]]||[]).map((_,i)=>Object.fromEntries(keys.map(k=>[k,cols[k]?.[i]||'']))));
  const pack=(rows,keys)=>Object.fromEntries(keys.map(k=>[k,rows.map(r=>r[k]||'')]));
  const peopleOf=row=>unpack(row.participants,personKeys);
  const decisionsOf=row=>unpack(row.decisions,decisionKeys);

  const fieldLabels={meetingDate:'實際會議日期',meetingTime:'實際會議時間',location:'實際會議地點',hostCompany:'主辦事業單位',organizer:'主持／召集人',siteLead:'工作場所負責人',scope:'共同作業範圍、工項及交錯時段',sourceContext:'所參考之危害、措施與作業條件',notes:'其他協調與追蹤事項'};
  const longFields=['scope','sourceContext','notes'];
  const status=row=>row.status==='signed'?'完成簽認紀錄':'未簽認草稿';
  const current=(p,u)=>!!p&&!!u&&getProj()?.id===p.id&&ent.user?.uid===u.uid&&ent.user?.email===u.email&&window.isEnterprisePlanActive()&&!window.switchingWorkspace;
  const own=(row,u)=>row?.status==='draft'&&row.author===u?.uid&&row.submittedBy===u?.email;
  const sourceValid=(s,id)=>!!s&&s.id===id&&isContractorNotice(s)&&s.status==='signed'&&Number.isFinite(s.updatedAt);
  const idValid=id=>typeof id==='string'&&/^CN-[a-f0-9]{32}$/.test(id);
  const sourceSnapshot=s=>({id:s.id,updatedAt:s.updatedAt});
  const sourceRefText=r=>noticeDisplayCode(r.id)+'｜版本 '+r.updatedAt;
  const freshSnapshot=s=>s.exists&&!s.metadata?.fromCache&&!s.metadata?.hasPendingWrites;
  function panel(p){
    const rows=ent.plans.filter(isCoordinationDoc);
    return '<div class="permit-panel"><h3>'+COORDINATION_TITLE+'</h3><p class="work-guide-banner">獨立於行前危害告知及每日 TBM。共同作業應依職業安全衛生法第27條、施行細則第38條及現場實況辦理協議、聯繫調整、巡視及共同預防措施。本紀錄僅供實際協議與追蹤留存，不代表法律義務已完成或可開工。<a href="https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=N0060002" target="_blank" rel="noopener noreferrer">施行細則參考</a></p>'+
      (writable(p)?action('建立共同作業協調會議','workPermits.coordination.start()',true):'')+
      '<h3>共同作業協調歷次紀錄</h3>'+
      (ent.detailErrors?.includes('plans')?'<p role="alert">讀取失敗，請重新整理。</p>':rows.map(row=>{
        const id=eventArg(row.id);
        return '<div class="permit-row'+(writable(p)&&own(row,ent.user)?' draft-delete-card':'')+'">'+(writable(p)&&own(row,ent.user)?draftDeleteButton('coordination',row.id):'')+'<div class="record-card-copy"><strong>'+esc(row.meetingDate||'日期未填')+'｜'+esc(row.location||'地點未填')+'</strong><small>'+esc(row.scope||'作業範圍未填')+'</small><small>'+esc(status(row))+'｜'+esc(row.id)+'</small></div>'+
          action('檢視',"workPermits.coordination.view('"+id+"')")+action('預覽 A4',"workPermits.coordination.pdf('"+id+"',true)")+action(row.status==='signed'?'A4 PDF':'下載 A4（紙本）',"workPermits.coordination.pdf('"+id+"')")+
          (writable(p)&&own(row,ent.user)?action('繼續編輯',"workPermits.coordination.resume('"+id+"')",true):'')+'</div>';
      }).join('')||'<p>尚無共同作業協調紀錄。</p>')+
      (ent.partialDetails?.includes('plans')?action('載入完整紀錄','loadAllProjectDetails()'):'')+'</div>';
  }
  let opening=false;
  function start(seed=''){
    const p=getProj(),u=ent.user;
    if(opening||!current(p,u)||!writable(p))return;
    const notices=ent.plans.filter(r=>sourceValid(r,r.id));
    if(seed&&!notices.some(r=>r.id===seed))return showToast('選取的行前告知已變更，請重新整理。','warning');
    const form=dialog('選擇共同作業協調資料來源','<p>可選取本專案已完成雙方簽認的行前告知（最多 '+maxSources+' 份），帶入實際承攬範圍、承攬商代表、危害及措施，原文件不會變更。新會議應由實際出席人重新確認及親簽。</p>'+
      (ent.partialDetails?.includes('plans')?'<p class="work-guide-banner">目前僅顯示已載入告知，若需較早紀錄請先關閉並載入完整紀錄。</p>':'')+
      (ent.detailErrors?.includes('plans')?'<p role="status">告知讀取失敗，請重新整理。</p>':notices.map(r=>'<label class="permit-check"><input type="checkbox" data-coord-source value="'+esc(r.id)+'" '+(r.id===seed?'checked':'')+'><span>'+esc([r.contractor,r.recipientName,r.task,noticeDisplayCode(r.id)].join('｜'))+'</span></label>').join('')||'<p>目前沒有已簽認的行前告知，可建立空白會議。</p>')+
      '<div class="permit-bar"><button type="button" class="permit-action primary" data-coord-import>帶入所選告知並建立</button><button type="button" class="permit-action" data-coord-empty>建立空白會議</button></div>');
    form.querySelector('[data-coord-empty]').onclick=()=>{if(opening||!current(p,u))return;form.closest('dialog').close();window.openProfessionalShortcut('coordination');edit(p,u,[]);};
    form.querySelector('[data-coord-import]').onclick=async()=>{
      if(opening||!current(p,u))return;
      const ids=[...form.querySelectorAll('[data-coord-source]:checked')].map(x=>x.value);
      if(!ids.length||ids.length>maxSources||new Set(ids).size!==ids.length||ids.some(id=>!idValid(id))){
        form.querySelector('[role=alert]').textContent='請選擇 1–'+maxSources+' 份已簽認告知。';return;
      }
      opening=true;form.inert=true;
      try{
        const ref=getDb().collection('projects').doc(p.id);
        const docs=await Promise.all(ids.map(id=>ref.collection('plans').doc(id).get({source:'server'})));
        const rows=docs.map((snap,i)=>{const row=snap.data();if(!freshSnapshot(snap)||!sourceValid(row,ids[i]))throw Error('行前告知已變更，請重新整理。');return row;});
        if(!current(p,u)||!writable(getProj()))throw Error('帳號或專案已切換。');
        form.closest('dialog').close();window.openProfessionalShortcut('coordination');edit(p,u,rows);
      }catch(e){form.querySelector('[role=alert]').textContent=e.message;}
      finally{opening=false;form.inert=false;}
    };
  }
  async function resume(id){
    const p=getProj(),u=ent.user;
    if(opening||!current(p,u)||!writable(p))return;
    opening=true;
    try{
      const snap=await getDb().collection('projects').doc(p.id).collection('plans').doc(id).get({source:'server'}),row=snap.data();
      if(!freshSnapshot(snap)||!isCoordinationDoc(row)||row.id!==id||!own(row,u)||!current(p,u)||!writable(getProj()))throw Error('草稿或權限已變更。');
      edit(p,u,[],row);
    }catch(e){showToast('無法開啟協調草稿：'+e.message,'error');}
    finally{opening=false;}
  }
  function edit(p,u,sources,draft=null){
    const id=draft?.id||'CM-'+crypto.randomUUID().replaceAll('-','').toLowerCase();
    const refs=draft?.sourceRefs||sources.map(sourceSnapshot);
    const importedPeople=[];
    for(const s of sources) if(!importedPeople.some(x=>x.company===s.contractor&&x.name===s.recipientName))
      importedPeople.push({company:s.contractor,name:s.recipientName,role:s.recipientRole});
    const initial=draft?{...draft,participants:peopleOf(draft),decisions:decisionsOf(draft)}:{meetingDate:getLocalDateString(),meetingTime:getLocalTimeString(),location:'',
      hostCompany:window.brandProfile?.name||'',organizer:u.name||'',siteLead:'',
      scope:sources.map(s=>s.contractor+'：'+s.task+'\n'+s.scope).join('\n\n'),
      sourceContext:sources.map(s=>[sourceRefText(sourceSnapshot(s)),s.contractor+'｜'+s.recipientName+'｜'+s.recipientRole,s.location+'｜'+s.task,'危害因素：'+s.hazards,'防護措施：'+s.controls,'環境：'+s.environment].join('\n')).join('\n\n'),
      notes:'',participants:importedPeople,decisions:[]};
    const value=k=>esc(initial[k]||'');
    const input=(k,type='text')=>'<label>'+fieldLabels[k]+'<input type="'+type+'" name="'+k+'" maxlength="160" value="'+value(k)+'" required></label>';
    const area=(k,max,required=true)=>'<label class="work-guided-label">'+fieldLabels[k]+'<textarea class="work-doc-autogrow" rows="3" name="'+k+'" maxlength="'+max+'" '+(required?'required':'')+'>'+value(k)+'</textarea></label>';
    let seq=0;
    const peopleRow=r=>{
      const key='coord-person-'+(++seq);
      return '<fieldset class="plan-risk" data-coord-person data-key="'+key+'"><div class="permit-bar"><strong>實際出席人員</strong><button type="button" class="permit-action" data-remove-person>移除此人員</button></div><div class="permit-grid"><label>承攬／參與單位<input data-person="company" required maxlength="120" value="'+esc(r?.company)+'"></label><label>實際姓名<input data-person="name" required maxlength="80" value="'+esc(r?.name)+'"></label><label>身分／職務<input data-person="role" required maxlength="100" value="'+esc(r?.role)+'"></label></div>'+signature(key,'出席人員本人簽名')+'</fieldset>';
    };
    const decisionRow=(key,label)=>{
      const prior=(initial.decisions||[]).find(x=>x.theme===key);
      return '<fieldset class="plan-risk" data-coord-theme="'+key+'"><label class="permit-check"><input type="checkbox" data-coord-theme-check '+(prior?'checked':'')+'>'+esc(label)+'</label><div data-coord-decision '+(prior?'':'hidden')+'>'+
        '<label>本次實際協調決議<textarea data-decision="decision" class="work-doc-autogrow" rows="2" maxlength="650">'+esc(prior?.decision)+'</textarea></label><div class="permit-grid"><label>負責單位<input data-decision="company" maxlength="120" value="'+esc(prior?.company)+'"></label><label>負責人<input data-decision="owner" maxlength="80" value="'+esc(prior?.owner)+'"></label><label>辦理期限<input type="date" data-decision="due" value="'+esc(prior?.due)+'"></label></div><label>追蹤／複核方法或實際結果<textarea data-decision="followup" class="work-doc-autogrow" rows="2" maxlength="500">'+esc(prior?.followup)+'</textarea></label></div></fieldset>';
    };
    const form=dialog(COORDINATION_TITLE,'<p>'+esc([p.code,p.name].filter(Boolean).join('｜'))+' ｜ '+esc(id)+'</p><p class="work-guide-banner">僅帶入資料，未認定合格。請核對是否同一工作期間、場所及適用的承攬／共同作業關係，實際召集協調、逐項決議及追蹤，不以勾選代表合格。依實況指定工作場所負責人。</p>'+
      (refs.length?'<details open><summary>參考的已簽認行前告知（'+refs.length+' 份）</summary><p>'+refs.map(sourceRefText).map(esc).join('<br>')+'</p></details>':'<p>無帶入行前告知；請自行確認作業範圍及實際參與單位。</p>')+
      '<details><summary>查看填寫範例（唯讀）</summary><p>例如：空調管線吊運與鄰近動火交錯，會議決議分隔動線、調整時段；由實際指定現場負責人核對區隔與必要查驗，依實際期限複核。請填實際單位、姓名、日期、措施及查核結果，不得直接套用示例。</p></details>'+
      '<h3>一、會議及共同作業</h3><div class="permit-grid">'+input('meetingDate','date')+input('meetingTime','time')+input('location')+input('hostCompany')+input('organizer')+input('siteLead')+'</div>'+
      area('scope',6000)+area('sourceContext',20000)+
      '<h3>二、實際出席承攬商及代表</h3><p>帶入姓名不代表出席；請依本次實際出席者調整。每位人員均須親簽；未實際出席者須移除，不得代簽。實際出席超過系統上限時，請使用紙本並另附完整簽到，不能以部分電子簽認代替全體。工作場所負責人若與主持人不同，請列為實際出席人員並親簽。</p><div data-coord-people>'+((initial.participants||[]).length?initial.participants:[{}]).map(peopleRow).join('')+'</div><button type="button" class="permit-action" data-add-person>＋ 新增出席人員（最多 '+maxPeople+' 人）</button>'+
      '<h3>三、共同作業協調議題及決議</h3><p>僅勾選實際討論議題，不預設完成或合格。請逐項紀錄決議、執行責任及期限，不適用項目不勾選。</p>'+Object.entries(COORDINATION_THEMES).map(([k,v])=>decisionRow(k,v)).join('')+
      area('notes',2000,false)+
      '<h3>四、出席確認與簽認</h3><p>確認本次會議實際協議內容、執行分工及追蹤安排。簽認不免除法定責任，也不是開工許可。</p><label class="permit-check"><input type="checkbox" name="confirmed" value="yes">確認本次實際會議紀錄及出席人員</label>'+signature('coord-organizer','主持／召集人本人簽名')+
      '<div class="permit-bar"><button type="button" class="permit-action" data-coord-save>儲存未簽草稿</button><button type="button" class="permit-action" data-coord-paper>一鍵下載 A4（紙本）</button></div>',
      '確認並簽認歸檔',async(data,ink)=>{
        if(data.get('confirmed')!=='yes')throw Error('請確認本次實際會議紀錄及出席人員。');
        const row=read(data,true);row.organizerInk=ink('coord-organizer');
        row.participants.forEach((person,i)=>{person.ink=ink([...form.querySelectorAll('[data-coord-person]')][i].dataset.key);});
        row.status='signed';row.confirmed=true;await persist(row);
      });
    const people=form.querySelector('[data-coord-people]');
    const clearSignatures=()=>{
      const pads=[...form.querySelectorAll('canvas')];
      if(pads.some(c=>c.dataset.ink==='true')){pads.forEach(clearPad);form.elements.confirmed.checked=false;showToast('會議資料變更，請所有出席人及主持人重新簽認。','warning');}
      else form.elements.confirmed.checked=false;
    };
    const refresh=()=>{
      const list=people.querySelectorAll('[data-coord-person]');
      form.querySelector('[data-add-person]').disabled=list.length>=maxPeople;
      list.forEach(row=>row.querySelector('[data-remove-person]').disabled=list.length<=1);
      for(const item of form.querySelectorAll('[data-coord-theme]')){
        const on=item.querySelector('[data-coord-theme-check]').checked;
        const section=item.querySelector('[data-coord-decision]');section.hidden=!on;
        section.querySelectorAll('input,textarea').forEach(el=>{el.disabled=!on;el.required=on;});
      }
    };
    form.addEventListener('input',e=>{if(e.target.matches('input,textarea,select')&&e.target.name!=='confirmed')clearSignatures();});
    form.addEventListener('change',e=>{if(e.target.matches('[data-coord-theme-check]'))refresh();});
    form.querySelector('[data-add-person]').onclick=()=>{
      if(people.querySelectorAll('[data-coord-person]').length>=maxPeople)return;
      clearSignatures();people.insertAdjacentHTML('beforeend',peopleRow({}));
      const c=people.lastElementChild.querySelector('canvas');bindPad(c,c.id.replace('permit-','hint-'),()=>'#13283c',has=>c.dataset.ink=String(has),false);refresh();
    };
    people.addEventListener('click',e=>{
      const btn=e.target.closest('[data-remove-person]');if(!btn||btn.disabled)return;
      clearSignatures();btn.closest('[data-coord-person]').remove();refresh();
    });refresh();
    // Empty notes are intentionally optional; omit the name from FormData so the
    // shared dialog's all-fields validation doesn't require it.
    const notes=form.elements.notes;notes.removeAttribute('name');notes.dataset.coordNotes='true';
    function read(data,required){
      const row={id,kind:COORDINATION_KIND,type:COORDINATION_TYPE,status:'draft',project:p.name,projectCode:p.code||'',
        author:u.uid,submittedBy:u.email,submittedAt:draft?.submittedAt||new Date().toISOString(),updatedAt:Math.max(Date.now(),(draft?.updatedAt||0)+1),
        sourceRefs:refs,participants:[],decisions:[],organizerInk:'',confirmed:false};
      for(const k of Object.keys(fieldLabels)){
        const val=String(k==='notes'?notes.value:data.get(k)||'').trim();
        if(required&&k!=='notes'&&!val)throw Error('請完整填寫：'+fieldLabels[k]);
        if(val.length>({scope:6000,sourceContext:20000,notes:2000}[k]||160))throw Error('欄位內容過長：'+fieldLabels[k]);
        row[k]=val;
      }
      for(const person of people.querySelectorAll('[data-coord-person]')){
        const item={...Object.fromEntries([...person.querySelectorAll('[data-person]')].map(el=>[el.dataset.person,el.value.trim()])),ink:''};
        if(required&&(!item.company||!item.name||!item.role))throw Error('請填妥每位實際出席人員。');
        if(item.company.length>120||item.name.length>80||item.role.length>100)throw Error('人員欄位過長。');row.participants.push(item);
      }
      if(row.participants.length>maxPeople||!row.participants.length)throw Error('請確認實際出席人員。');
      if(required&&new Set(row.participants.map(x=>JSON.stringify([x.company,x.name]))).size!==row.participants.length)throw Error('出席名單不可重複，請確認各實際出席人。');
      if(required&&row.siteLead!==row.organizer&&!row.participants.some(x=>x.name===row.siteLead))throw Error('工作場所負責人若非主持人，須列入實際出席名單並親簽。');
      for(const theme of form.querySelectorAll('[data-coord-theme]')){
        if(!theme.querySelector('[data-coord-theme-check]').checked)continue;
        const item={theme:theme.dataset.coordTheme,...Object.fromEntries([...theme.querySelectorAll('[data-decision]')].map(el=>[el.dataset.decision,el.value.trim()]))};
        if(required&&Object.values(item).some(v=>!v))throw Error('請完整填寫所選協調議題的決議、責任、期限及追蹤。');
        if(item.decision.length>650||item.company.length>120||item.owner.length>80||item.followup.length>500||item.due.length>10)throw Error('決議欄位過長。');
        row.decisions.push(item);
      }
      if(required&&!row.decisions.length)throw Error('請確認並記錄實際協調議題及決議。');
      return row;
    }
    async function persist(row){
      if(!current(p,u)||!writable(getProj()))throw Error('帳號或專案已切換。');
      const stored={...row,participants:pack(row.participants,personKeys),decisions:pack(row.decisions,decisionKeys)};
      if(refs.length>maxSources||refs.some(r=>!idValid(r.id)||!Number.isFinite(r.updatedAt))||new Set(refs.map(r=>r.id)).size!==refs.length)
        throw Error('來源告知參考資料不完整，請重新建立。');
      if([row.organizerInk,...row.participants.map(x=>x.ink)].some(v=>v.length>90000)||new TextEncoder().encode(JSON.stringify(stored)).length>930*1024)
        throw Error('簽名資料過大，請重新簽認較精簡的筆跡。');
      await withProject(getDb(),p,async(tx,ref,live)=>{
        const doc=ref.collection('plans').doc(id),old=await tx.get(doc);
        if(!current(p,u)||!writable(getProj())||live.name!==p.name||(live.code||'')!==(p.code||''))throw Error('專案或帳號已變更。');
        if(draft){if(!old.exists||!isCoordinationDoc(old.data())||!own(old.data(),u)||old.data().updatedAt!==draft.updatedAt)throw Error('草稿已在其他裝置異動或完成簽認。');}
        else if(old.exists)throw Error('文件已建立，請重新整理。');
        for(const src of refs){
          const snap=await tx.get(ref.collection('plans').doc(src.id)),val=snap.data();
          if(!freshSnapshot(snap)||!sourceValid(val,src.id)||val.updatedAt!==src.updatedAt)throw Error('來源行前告知版本已變更，請重新確認。');
        }
        tx.set(doc,stored);
      });
      if(current(p,u)){ent.plans=[stored,...ent.plans.filter(x=>x.id!==id)];renderEnterpriseWorkspace();showToast(row.status==='signed'?'共同作業協調紀錄已歸檔':'共同作業協調草稿已儲存','success');}
    }
    form.querySelector('[data-coord-save]').onclick=async()=>{
      if(form.inert)return;form.inert=true;
      try{if([...form.querySelectorAll('canvas')].some(c=>c.dataset.ink==='true'))throw Error('草稿不保留簽名。若尚未全部完成，請先清除簽名後儲存；已完成請直接簽認歸檔。');
        await persist(read(new FormData(form),false));form.closest('dialog').close();}
      catch(e){form.querySelector('[role=alert]').textContent=e.message;}finally{form.inert=false;}
    };
    bindLiveWorkDocumentPreview(form,COORDINATION_TITLE,currentPreview=>buildPdf(read(new FormData(form),false),currentPreview,true),()=>current(p,u)&&writable(getProj()));
    form.querySelector('[data-coord-paper]').onclick=async()=>{
      if(form.inert)return;form.inert=true;
      try{const row=read(new FormData(form),false),blob=await buildPdf(row,()=>current(p,u)&&form.isConnected);if(current(p,u)&&form.isConnected)triggerBlobDownload(blob,id+'-待紙本簽認.pdf');}
      catch(e){form.querySelector('[role=alert]').textContent=e.message;}finally{form.inert=false;}
    };
  }
  function sections(row){
    const line=(label,value)=>'<div><strong>'+esc(label)+'</strong><span>'+esc(value||'＿＿＿＿＿＿')+'</span></div>';
    const sign=(label,value)=>'<div><strong>'+esc(label)+'</strong>'+(row.status==='signed'&&imageSource(value)?'<img alt="'+esc(label)+'" style="max-height:75px;max-width:100%" src="'+imageSource(value)+'">':'<span style="min-height:65px;display:block">紙本親簽：________________　日期：________________</span>')+'</div>';
    return [line('工程專案',[row.projectCode,row.project].filter(Boolean).join('｜')),line('紀錄狀態',row.status==='signed'?'本系統完成簽認':'未完成全體簽認，僅供紙本確認及留存'),
      ...Object.entries(fieldLabels).map(([k,v])=>line(v,k==='sourceContext'?displayNoticeRefs(row[k]):row[k])),line('參考行前告知',(row.sourceRefs||[]).map(sourceRefText).join('\n')||'未帶入行前告知；按實況填寫'),
      ...decisionsOf(row).flatMap((d,i)=>[line('議題 '+(i+1),COORDINATION_THEMES[d.theme]||d.theme),line('協調決議',d.decision),line('負責單位／負責人',[d.company,d.owner].filter(Boolean).join('｜')),line('辦理期限',d.due),line('追蹤／複核',d.followup)]),
      line('確認說明','本紀錄不等於所有職安法定義務已完成，也不是開工許可；實際安全措施及追蹤須另行確認。'),
      ...peopleOf(row).flatMap((person,i)=>[line('出席人員 '+(i+1),[person.company,person.name,person.role].filter(Boolean).join('｜')),sign('出席人員 '+(i+1)+' 本人簽名',person.ink)]),
      sign('主持／召集人本人簽名',row.organizerInk),line('建立時間',row.submittedAt),line('文件版本時間',row.updatedAt?new Date(row.updatedAt).toISOString():'未記錄')];
  }
  function view(id){const p=getProj(),u=ent.user,row=find(id);if(!row||!current(p,u))return;dialog(COORDINATION_TITLE,'<p>'+esc(id)+'｜'+esc(status(row))+'</p><article class="permit-sheet">'+sections(row).join('')+'</article>'+action('A4 PDF',"workPermits.coordination.pdf('"+eventArg(id)+"')"));}
  async function buildPdf(row,stillCurrent,preview=false){
    const stage=document.createElement('div');stage.className='plan-print';document.body.appendChild(stage);
    const pages=[],addPage=()=>{const p=document.createElement('section');p.innerHTML='<header>'+COORDINATION_TITLE+'｜'+esc(row.id)+'</header><h2>'+COORDINATION_TITLE+'（'+(row.status==='signed'?'完成簽認紀錄':'待紙本簽認・未完成')+'）</h2><article class="permit-sheet"></article><footer></footer>';stage.append(p);pages.push(p);return p.querySelector('article');};
    try{
      await document.fonts.ready;let sheet=addPage();
      for(const html of sections(row)){
        const tpl=document.createElement('template');tpl.innerHTML=html;const el=tpl.content.firstElementChild,span=el.querySelector(':scope > span'),parts=[];
        if(span&&(span.textContent.length>350||(span.textContent.match(/\n/g)||[]).length>14)){
          let text='',lines=0;const flush=()=>{const b=el.cloneNode(true);b.querySelector('span').textContent=text;if(parts.length)b.querySelector('strong').textContent+='（續）';parts.push(b);text='';lines=0;};
          for(const ch of span.textContent){if(text.length>=350||lines>=14)flush();text+=ch;if(ch==='\n')lines++;}if(text)flush();
        }else parts.push(el);
        for(const item of parts){if(!stillCurrent())throw Error('帳號或專案已切換。');sheet.append(item);
          await Promise.all([...item.querySelectorAll('img')].map(img=>img.decode()));
          if(sheet.offsetHeight>900){item.remove();sheet=addPage();sheet.append(item);if(sheet.offsetHeight>900)throw Error('內容過長，請分段整理。');}}
      }
      // Paper-only supplemental blank attendance sheet: for meetings above the
      // electronic attendee limit, print this attached page as many times as
      // necessary and retain the actual paper original. It never changes status.
      if(row.status!=='signed'){
        const extra=addPage();
        const block=document.createElement('div');
        block.innerHTML='<strong>附頁｜其他實際出席人員（紙本）</strong><span>本頁屬 '+esc(row.id)+' 共同作業協調會議。請按實際出席人數增印本頁，完整留存親簽；本系統紀錄仍為未完成電子簽認。</span>';
        extra.append(block);
        for(let i=1;i<=8;i++){
          const blank=document.createElement('div');
          blank.innerHTML='<strong>附頁出席人員 '+i+'</strong><span style="min-height:70px;display:block">參與單位：________________　實際姓名：________________<br>身分／職務：________________　本人親簽：________________　日期：________</span>';
          extra.append(blank);
        }
      }
      if(preview){
        if(!stillCurrent())throw Error('帳號或專案已切換。');
        pages.forEach((p,i)=>p.querySelector('footer').textContent=row.id+' ｜ 編輯預覽 ｜ '+(i+1)+' / '+pages.length);
        return livePreviewPaperPages(pages);
      }
      const pdf=new window.jspdf.jsPDF({unit:'mm',format:'a4'});
      pdf.setProperties({subject:'SafeSite Coordination ID: '+row.id+' | Notice refs: '+(row.sourceRefs||[]).map(r=>r.id+'@'+r.updatedAt).join(', ')});
      for(const [i,p] of pages.entries()){if(!stillCurrent())throw Error('帳號或專案已切換。');p.querySelector('footer').textContent=row.id+' ｜ '+row.updatedAt+' ｜ '+(i+1)+' / '+pages.length;
        const canvas=await html2canvas(p,{scale:1.6,backgroundColor:'#fff',logging:false});if(i)pdf.addPage();pdf.addImage(canvas.toDataURL('image/jpeg',.93),'JPEG',0,0,210,297);canvas.width=canvas.height=0;}
      if(!stillCurrent())throw Error('帳號或專案已切換。');return pdf.output('blob');
    }finally{stage.remove();}
  }
  async function pdf(id,preview=false){const p=getProj(),u=ent.user;if(!current(p,u))return;try{
    const snap=await getDb().collection('projects').doc(p.id).collection('plans').doc(id).get({source:'server'}),row=snap.data();
    if(!freshSnapshot(snap)||!isCoordinationDoc(row)||!['draft','signed'].includes(row.status)||!current(p,u))throw Error('未取得最新協調紀錄。');
    if(preview)return openWorkPaperPreview(COORDINATION_TITLE,valid=>buildPdf(row,valid,true),()=>current(p,u),()=>pdf(id));
    const blob=await buildPdf(row,()=>current(p,u));if(current(p,u))triggerBlobDownload(blob,id+(row.status==='signed'?'':'-待紙本簽認')+'.pdf');
  }catch(e){showToast('共同作業協調匯出失敗：'+e.message,'error');}}
  return {panel,start,resume,view,pdf,buildPdf};
}
