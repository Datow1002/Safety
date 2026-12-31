// Site-only verification and inspection tracking. Existing independently signed
// field form records are the evidence; a ledger's expiry is never an entry decision.
const SITE_PERSON_ENTRY='builtin-site-person-entry',SITE_MACHINE_ENTRY='builtin-site-machine-entry';
const SITE_INSPECTION_SCHEDULE='builtin-site-inspection-schedule',SITE_INSPECTION_RESULT='builtin-site-inspection-result';
const siteEntryCategory=id=>id===SITE_PERSON_ENTRY?'person':id===SITE_MACHINE_ENTRY?'machine':'';
const siteDateValid=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
function siteLedgerRef(row){
 const lines=[row.id+'@v'+row.version,'台帳參考快照（未核對實際原件）',...qualificationLabels(row.category).map((label,i)=>{const key='cert'+(i+1);return label+'：'+[row[key+'No']||'編號未填',row[key+'Expiry']||'效期待查',row[key+'Ref']||'位置未填'].join('｜');})];
 const pdfs=(row.attachments||[]).filter(isWorkPlanPdf);if(pdfs.length)lines.push('PDF 佐證識別：'+pdfs.map(x=>x.fileId+' '+x.name).join('；'));
 const snapshot=lines.join('\n');return snapshot.length<=1500?snapshot:snapshot.slice(0,1483)+'…（部分參考過長）';
}
const siteLedgerRefParse=ref=>/^(QL-[a-f0-9]{32})@v([1-9]\d*)$/.exec(String(ref||'').split('\n')[0]);
const siteTemplateMatches=(row,id)=>{const t=FIELD_FORM_TEMPLATES.find(x=>x.id===id);return !!t&&isFieldRecord(row)&&row.templateId===id&&row.templateVersion===t.version&&row.title===t.title&&row.category===t.category&&Array.isArray(row.values)&&row.values.length===t.fields.length&&row.values.every(v=>typeof v==='string')&&JSON.stringify({labels:row.labels,kinds:row.kinds,required:row.required})===JSON.stringify(fieldSchema(t));};
const isSiteSchedule=row=>siteTemplateMatches(row,SITE_INSPECTION_SCHEDULE)&&siteDateValid(row.date)&&siteDateValid(row.values[4])&&row.values[4]>=row.date&&row.values.every(v=>v.trim());
const isSiteResult=row=>siteTemplateMatches(row,SITE_INSPECTION_RESULT)&&siteDateValid(row.date);
function siteResultForSchedule(result,schedule,today=getLocalDateString()){
 return isSiteResult(result)&&isSiteSchedule(schedule)&&schedule.status==='approved'&&
   result.values[0]===schedule.id&&result.values[1]===schedule.values[0]&&result.values[2]===schedule.values[1]&&result.values[3]===schedule.values[4]&&
   result.date>=schedule.date&&result.date<=today&&!!result.values[4]?.trim()&&!!result.values[5]?.trim()&&FIELD_RESULTS.includes(result.values[6])&&
   (result.values[6]===FIELD_RESULTS[0]||!!result.notes?.trim())&&!!result.confirmed&&/^data:image\/png;base64,/.test(result.ink||'');
}
function siteInspectionTracking(schedule,rows,complete,today=getLocalDateString()){
 const due=schedule.values[4],timing=due<today?'排程日期已過':due===today?'今日排定':'尚未到排程日期';
 if(schedule.status!=='approved')return {label:'排程尚未核備',timing};
 const found=rows.filter(r=>siteResultForSchedule(r,schedule,today)).sort((a,b)=>String(b.date).localeCompare(String(a.date))||b.formAt-a.formAt);
 // Most recent dated evidence first. Never infer inspection completion from a schedule,
 // a draft, a pending review, a ledger, or a partial query.
 const actual=found.find(r=>r.status==='approved'&&r.reviewInk&&r.reviewer);
 if(actual){const latest=found[0],label=actual.values[6]===FIELD_RESULTS[0]?'已有核備檢查紀錄（非安全許可）':actual.values[6]===FIELD_RESULTS[1]?'已有核備紀錄・待改善':'已有核備紀錄・記錄不適用理由';return {label:(latest!==actual&&latest.status==='pending'?'有較新檢查待核備；舊：':latest!==actual&&latest.status==='rejected'?'有較新檢查退回；舊：':'')+label+(!complete?'（資料尚未完整）':''),timing:timing+(actual.date>due?'｜實際檢查晚於原排程':''),actual};}
 if(!complete)return {label:'紀錄未載入完整，尚待核對',timing};
 if(found.some(r=>r.status==='pending'))return {label:'已有檢查送審，尚未核備',timing};
 return {label:'尚無已核備的對應檢查紀錄',timing};
}
function siteCompliancePanel(ent,canWrite){
 const esc=escapeHtml,rows=(ent.formLibrary||[]).filter(isFieldRecord),complete=!ent.loadingDetails&&!ent.detailErrors?.includes('formLibrary')&&!ent.partialDetails?.includes('formLibrary');
 const button=(label,action)=>'<button type="button" class="permit-action" onclick="'+action+'">'+esc(label)+'</button>';
 const schedules=rows.filter(isSiteSchedule),standalone=rows.filter(r=>isSiteResult(r)&&!r.values[0]);
 return '<details class="plan-risk site-compliance-summary"><summary><strong>進場實際核對及定期檢查追蹤</strong></summary><p class="work-guide-banner">資格台帳只是參考資料。請當日核對本人／機具、實際原始文件、適用工項及現場條件；核備僅表示已記錄主管審核，不等於進場許可。檢查週期依實際適用規定、設備及業主要求自行確認。無論核對結果為何，都應留存原始佐證、簽認紀錄與完整備份；本系統不替代法定保存或自動核准。</p>'+
   (canWrite?'<div class="flex flex-wrap gap-2">'+button('人員進場實際核對',"workFieldForms.open('"+SITE_PERSON_ENTRY+"')")+button('機具進場實際核對',"workFieldForms.open('"+SITE_MACHINE_ENTRY+"')")+button('建立檢查排程',"workFieldForms.open('"+SITE_INSPECTION_SCHEDULE+"')")+button('直接記錄實際檢查',"workFieldForms.open('"+SITE_INSPECTION_RESULT+"')")+'</div>':'')+
   '<h4>檢查排程與完成紀錄</h4><p>'+(!complete?'目前資料未完整；載入完整紀錄後再核對。':'依本案已核備之檢查表單比對；仍須確認現場及文件。')+' 若採排程追蹤，每個週期另行建立；亦可直接留存實際檢查。不會因到期或排程核備自動生成檢查結果。</p>'+
   (schedules.length?schedules.map(row=>{const s=siteInspectionTracking(row,rows,complete);return '<div class="permit-row"><div class="record-card-copy"><strong>'+esc(row.values[0]+'｜'+row.values[1])+'</strong><small>'+esc('預定 '+row.values[4]+'｜'+s.timing)+'</small><small>'+esc(s.label)+'</small>'+(s.actual?'<small>實際 '+esc(s.actual.date)+'｜'+esc(s.actual.values[4])+'｜'+esc(s.actual.values[6])+'</small>':'')+'</div>'+button('查看排程',"workFieldForms.view('"+eventArg(row.id)+"')")+(s.actual?button('查看檢查紀錄',"workFieldForms.view('"+eventArg(s.actual.id)+"')"):'')+(canWrite&&row.status==='approved'?button('新增實際檢查',"workFieldForms.inspectSchedule('"+eventArg(row.id)+"')"):'')+'</div>';}).join(''):'<p>尚無已載入的檢查排程。</p>')+'<h4>未連結排程的實際檢查</h4><p>可直接記錄實際檢查，不必先建立或核備排程；不會自動抵銷任何原排程。</p>'+(standalone.length?standalone.map(r=>'<div class="permit-row"><div class="record-card-copy"><strong>'+esc(r.values[1]+'｜'+r.values[2])+'</strong><small>'+esc(r.date+'｜'+fieldFormState(r)+'｜'+(r.values[6]||'尚未填結果'))+'</small><small>下次預定：'+esc(r.values[8]||'未填／待確認')+'</small></div>'+button('查看紀錄',"workFieldForms.view('"+eventArg(r.id)+"')")+'</div>').join(''):'<p>尚無已載入的獨立檢查紀錄。</p>')+'</details>';
}
function bindSiteComplianceEditor(form,t,ent,seed=''){
 const cat=siteEntryCategory(t.id),isResult=t.id===SITE_INSPECTION_RESULT;
 if(!cat&&!isResult)return;
 const fields=form.querySelector('.field-form-fields'),esc=escapeHtml,box=document.createElement('div');box.className='site-compliance-picker';
 const change=(i,v)=>{const el=form.elements['v'+i];el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));};
 if(cat){
   const ledger=qualificationRows(ent,cat);const ref=form.elements.v3;ref.readOnly=true;
   box.innerHTML='<label>選用專案資格台帳（選填）<select data-site-ledger><option value="">不引用台帳，直接核對原件</option>'+ledger.map(r=>'<option value="'+esc(r.id)+'">'+esc([r.name,r.company,qualificationStatus(r).label].filter(Boolean).join('｜'))+'</option>').join('')+'</select></label><button type="button" class="permit-action" data-site-clear-ledger>清除台帳參考</button><p role="status" data-site-ledger-status>選擇帶入台帳識別、證明參考快照、姓名／機具及公司；實際證明、日期、查驗及結果均須現場核對。</p>';
   fields.prepend(box);const picker=box.querySelector('select'),status=box.querySelector('[role=status]'),prior=siteLedgerRefParse(ref.value);
   const describe=row=>row?('台帳參考：'+qualificationStatus(row).label+'。證明類別：'+qualificationLabels(row.category).join('、')+'。仍須逐項核對實際文件及適用工項。'):'不引用台帳；仍需填實際文件與核對結果。';
   picker.onchange=()=>{const row=ledger.find(r=>r.id===picker.value);if(row){change(0,row.name);if(row.company)change(1,row.company);change(3,siteLedgerRef(row));}else change(3,'');status.textContent=describe(row);};
   box.querySelector('[data-site-clear-ledger]').onclick=()=>{picker.value='';picker.onchange();};
   if(prior){const row=ledger.find(r=>r.id===prior[1]&&String(r.version)===prior[2]);if(row){picker.value=row.id;status.textContent=describe(row);}else status.textContent='原草稿的台帳版本待重新核對；請重新選擇或清除參考。';}
   if(seed){const row=ledger.find(r=>r.id===seed);if(row){picker.value=row.id;picker.onchange();}}
 }else{
   const schedules=(ent.formLibrary||[]).filter(r=>isSiteSchedule(r)&&r.status==='approved');
   form.elements.v0.readOnly=true;form.elements.v3.readOnly=true;form.elements.v1.readOnly=!!form.elements.v0.value;form.elements.v2.readOnly=!!form.elements.v0.value;
   box.innerHTML='<label>選擇已核備檢查排程（選填）<select data-site-schedule><option value="">不連結排程，直接記錄實際檢查</option>'+schedules.map(r=>'<option value="'+esc(r.id)+'">'+esc(r.values[0]+'｜'+r.values[1]+'｜'+r.values[4])+'</option>').join('')+'</select></label><button type="button" class="permit-action" data-site-clear-schedule>清除原排程參考</button><p role="status">可直接填寫實際對象與類別，不必先有排程；僅在選擇原排程時帶入識別及預定日期，不代表已完成檢查。</p>';
   fields.prepend(box);const picker=box.querySelector('select');picker.onchange=()=>{const row=schedules.find(r=>r.id===picker.value),wasLinked=!!form.elements.v0.value;change(0,row?.id||'');change(3,row?.values[4]||'');if(row||wasLinked){change(1,row?.values[0]||'');change(2,row?.values[1]||'');}form.elements.v1.readOnly=form.elements.v2.readOnly=!!row;};
   box.querySelector('[data-site-clear-schedule]').onclick=()=>{picker.value='';picker.onchange();};
   if(form.elements.v0.value&&schedules.some(r=>r.id===form.elements.v0.value))picker.value=form.elements.v0.value;
   if(seed&&schedules.some(r=>r.id===seed)){picker.value=seed;picker.onchange();}
 }
}
function validateSiteForm(t,values,date,notes,final,today=getLocalDateString()){
 if(!final)return;
 const cat=siteEntryCategory(t.id);
 if(!cat&&![SITE_INSPECTION_SCHEDULE,SITE_INSPECTION_RESULT].includes(t.id))return;
 if(!siteDateValid(date)||date>today)throw Error('請填實際核對／檢查／排程建立日期，不可填未來日期。');
 if(cat){
   if(values[3]&&!siteLedgerRefParse(values[3]))throw Error('台帳參考格式不符，請重新選擇。');
   // Blank expiry may be appropriate only if the actual document has no fixed
   // expiry or the reviewer records the reason. An expired document cannot be
   // represented as a conforming evidence check.
   const expiryIndices=cat==='person'?[5]:[5,7],resultIndex=cat==='person'?6:9;
   for(const i of expiryIndices){
     if(values[i]&&!siteDateValid(values[i]))throw Error('請填有效的證明截止日期。');
     if(!values[i]&&!notes.trim())throw Error('證明未填有效期限，請於補充說明記錄原因及核對結果。');
     if(values[i]&&values[i]<date&&values[resultIndex]===FIELD_RESULTS[0])throw Error('證明於實際核對日已到期，不得選符合。');
   }
 }
 if(t.id===SITE_INSPECTION_SCHEDULE&&(!siteDateValid(values[4])||values[4]<date))throw Error('排程日期不得早於實際建立日。');
 if(t.id===SITE_INSPECTION_RESULT){if(values[0]&&(!/^FF-[a-f0-9]{32}$/.test(values[0])||!siteDateValid(values[3])))throw Error('請重新選擇原核備排程，或不連結排程。');if(!values[0]&&values[3])throw Error('未連結排程，不可填原排程日期。');if(values[8]&&(!siteDateValid(values[8])||values[8]<date))throw Error('下次預定日期不得早於實際檢查日。');if(!values[8]&&!notes.trim())throw Error('未確認下次預定日期，請寫明適用週期或原因。');}
}
async function verifySiteFormRefs(t,values,date,final,tx,col){
 if(!final)return;
 const cat=siteEntryCategory(t.id),ref=cat&&values[3]&&siteLedgerRefParse(values[3]);
 if(ref){
   const row=(await tx.get(col.doc(ref[1]))).data();
   if(!isQualificationDoc(row)||row.disabled||row.category!==cat||String(row.version)!==ref[2]||siteLedgerRef(row)!==values[3]||row.name!==values[0]||(row.company&&row.company!==values[1]))throw Error('引用的台帳版本、姓名／機具或公司已變更，請重新核對後選擇。');
 }
 if(t.id===SITE_INSPECTION_RESULT&&values[0]){
   const row=(await tx.get(col.doc(values[0]))).data();
   if(!isSiteSchedule(row)||row.status!=='approved'||row.values[0]!==values[1]||row.values[1]!==values[2]||row.values[4]!==values[3]||date<row.date)throw Error('排程紀錄或檢查日期不符，請重新選擇。');
 }
}
