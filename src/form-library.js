// Independent, project-scoped forms. Original examples, not regulatory certification.
const FIELD_TEMPLATE_KIND='field-form-template-v1', FIELD_RECORD_KIND='field-form-record-v1';
const isFieldTemplate=r=>r?.kind===FIELD_TEMPLATE_KIND&&r?.type==='field-form-template';
const isFieldRecord=r=>r?.kind===FIELD_RECORD_KIND&&r?.type==='field-form-record';
const FIELD_TYPES={short:'短文字',long:'多行敘述',date:'日期',result:'檢查結果（符合／待改善／不適用）'};
const FIELD_RESULTS=['符合（現場確認）','不符合／待改善','不適用（請說明）'];
const fieldSpec=(label,kind='short',required=true)=>({label,kind,required});
const FIELD_FORM_TEMPLATES=[
 ['scaffold','施工架及作業平台使用前檢點','高處作業',[fieldSpec('施工架位置／識別'),fieldSpec('工作平台、踏板及開口','result'),fieldSpec('扶手、踢腳板及防墜設施','result'),fieldSpec('基礎、連結與上下設備','result'),fieldSpec('異常、改善措施及限制','long'),fieldSpec('檢查人員姓名')]],
 ['ladder','梯具及移動式工作平台檢點','高處作業',[fieldSpec('梯具／平台編號及位置'),fieldSpec('踏階、防滑及支撐','result'),fieldSpec('鎖定、固定及使用環境','result'),fieldSpec('安全動線及防護','result'),fieldSpec('異常、改善措施及限制','long'),fieldSpec('檢查人員姓名')]],
 ['electric','臨時用電自主檢查','機電工程',[fieldSpec('配電盤／迴路識別'),fieldSpec('配線、插頭及防護','result'),fieldSpec('漏電保護及接地核對','result'),fieldSpec('積水、可燃物及動線','result'),fieldSpec('實測或查核依據','long'),fieldSpec('異常及處置','long')]],
 ['tools','手持電動工具及機具檢查','機電工程',[fieldSpec('工具／機具識別'),fieldSpec('外觀、防護罩及控制開關','result'),fieldSpec('電源線、接地及附件','result'),fieldSpec('工作環境及個人防護','result'),fieldSpec('異常及處置','long'),fieldSpec('檢查人員姓名')]],
 ['ppe','個人防護具配發及使用確認','人員管理',[fieldSpec('工班及作業人員'),fieldSpec('工作內容及適用防護具','long'),fieldSpec('外觀、規格及穿戴狀態','result'),fieldSpec('說明、配發或更換紀錄','long'),fieldSpec('異常及後續處置','long'),fieldSpec('確認人員姓名')]],
 ['housekeeping','現場整理整頓及通道巡查','現場管理',[fieldSpec('巡查區域'),fieldSpec('出入口及緊急撤離通道','result'),fieldSpec('材料堆置及廢棄物','result'),fieldSpec('地面積水、突出物及照明','result'),fieldSpec('改善事項、責任人及期限','long'),fieldSpec('巡查人員姓名')]],
 ['fire','動火後防火複查紀錄','現場管理',[fieldSpec('相關動火許可／作業位置'),fieldSpec('停火及實際複查時間'),fieldSpec('餘火、可燃物及鄰接空間','result'),fieldSpec('滅火設備及現場警戒','result'),fieldSpec('採取措施及再次複查安排','long'),fieldSpec('複查人員姓名')]],
 ['weather','高溫及不良天候作業前檢視','現場管理',[fieldSpec('作業區域、工項及時段'),fieldSpec('實際天候及測量／資訊來源','long'),fieldSpec('休息、飲水及遮蔽安排','result'),fieldSpec('異常天候停工／撤離安排','long'),fieldSpec('現場實施措施及責任人','long'),fieldSpec('確認人員姓名')]],
 ['handoff','施工區域及交接介面檢核','承攬協作',[fieldSpec('交接單位與工項'),fieldSpec('實際交接位置與時段'),fieldSpec('隔離、警示及動線','result'),fieldSpec('相鄰作業及剩餘危害','long'),fieldSpec('交接條件、改善及責任人','long'),fieldSpec('確認人員姓名')]],
 ['lending','場所／設備出租出借事前危害告知（第26條第3項）','場所及設備交付',[fieldSpec('出租／出借方式及標的類型'),fieldSpec('出租／出借單位及實際告知人姓名／職務','long'),fieldSpec('承租／借用單位及受告知人姓名／職務','long'),fieldSpec('場所／設備名稱、識別編號及實際位置','long'),fieldSpec('實際事前告知日期時間'),fieldSpec('交付日期時間'),fieldSpec('交付時點性質（預定／實際）'),fieldSpec('可能危害因素及受影響範圍','long'),fieldSpec('依法應採安全衛生措施與注意事項','long'),fieldSpec('使用限制、交付點檢及異常處置','long'),fieldSpec('告知方式及書面／電子文件識別','long'),fieldSpec('雙方收悉／紙本簽認佐證或保存位置','long')]],
 ['entry','承攬商進場文件自主核對','承攬協作',[fieldSpec('承攬商、工班及聯絡窗口'),fieldSpec('作業範圍與場地'),fieldSpec('事前告知及協調紀錄','result'),fieldSpec('適用資格及文件核對','result'),fieldSpec('業主要求及待補件','long'),fieldSpec('實際核對人員')]],
 ['training','教育訓練／安全宣導紀錄','人員管理',[fieldSpec('宣導主題與時段'),fieldSpec('實際授課／宣導人員'),fieldSpec('參與人員或簽到佐證','long'),fieldSpec('實際內容、提問及確認','long'),fieldSpec('後續補充／改善','long')]],
 ['near-miss','虛驚事件及異常回報','現場管理',[fieldSpec('事件日期與時間'),fieldSpec('事件位置及工項'),fieldSpec('實際經過與已知事實','long'),fieldSpec('當下安全處置及通知','long'),fieldSpec('待查原因、後續措施與責任人','long')]],
 ['stop-work','現場停工及危害隔離紀錄','異常及事故',[fieldSpec('停工日期、時間及位置'),fieldSpec('停工範圍、作業及涉入單位','long'),fieldSpec('危害、異常及停工依據','long'),fieldSpec('實際停止、撤離及隔離情形','long'),fieldSpec('通報對象、時間及責任人','long'),fieldSpec('改善事項、限制及複查安排','long'),fieldSpec('實際填寫及確認人員')]],
 ['restart-work','停工後改善複查與復工作業紀錄','異常及事故',[fieldSpec('原停工紀錄編號／可追溯識別'),fieldSpec('複查實際時間、區域及範圍'),fieldSpec('原危害與改善措施／完成佐證','long'),fieldSpec('重新風險評估與變更告知紀錄','long'),fieldSpec('適用措施及安全條件實際複核','result'),fieldSpec('實際復工決定或持續停工理由','long'),fieldSpec('適用核准／解除停工依據及授權人','long'),fieldSpec('通知工班及重新檢點情形','long'),fieldSpec('實際複查人員姓名')]],
 ['incident','職業災害初報及調查改善紀錄','異常及事故',[fieldSpec('事件實際發生日期、時間及地點'),fieldSpec('雇主知悉或可得而知日期及時間'),fieldSpec('作業區域、工項及涉入承攬單位'),fieldSpec('已知事件事實及受影響情形（避免非必要個資）','long'),fieldSpec('實際急救、搶救、停工及現場保全','long'),fieldSpec('法定通報適用判斷及依據','long'),fieldSpec('實際通報機關、方式、日期時間及回執','long'),fieldSpec('勞工代表及調查參與人員','long',false),fieldSpec('調查分析與原因／待查事項','long',false),fieldSpec('改善措施、責任、期限及複查安排','long',false),fieldSpec('相關紀錄／後續補充編號','long',false)]],
 ['incident-followup','職業災害調查補充與改善複查紀錄','異常及事故',[fieldSpec('原事件紀錄編號／可追溯識別'),fieldSpec('實際調查及複查日期時間'),fieldSpec('參與調查人員及勞工代表','long'),fieldSpec('已確認事實、原因與分析依據','long'),fieldSpec('改善措施、責任及完成證據','long'),fieldSpec('改善複查結果','result'),fieldSpec('未完成措施、期限與限制','long'),fieldSpec('實際追蹤確認人員')]],
 ['site-person-entry','人員進場資格實際核對紀錄','進場管理',[fieldSpec('本人姓名（實際核對）'),fieldSpec('所屬承攬商'),fieldSpec('實際進場區域及作業範圍','long'),fieldSpec('資格台帳識別／版本及證明參考快照','long',false),fieldSpec('實際證明類別、發證單位、證明編號及適用範圍','long'),fieldSpec('實際證明有效截止日','date',false),fieldSpec('本人及原件、效期與適用資格核對結果','result'),fieldSpec('現場告知、教育及業主進場條件核對','result'),fieldSpec('實際核對人姓名'),fieldSpec('核對結論與待補文件／處置（不代表進場許可）','long')]],
 ['site-machine-entry','機具進場資格實際核對紀錄','進場管理',[fieldSpec('機具名稱／車號或識別'),fieldSpec('所屬承攬商'),fieldSpec('實際進場區域及作業範圍','long'),fieldSpec('資格台帳識別／版本及證明參考快照','long',false),fieldSpec('實際機具檢查證明類別、發證單位、編號及範圍','long'),fieldSpec('實際機具證明有效截止日','date',false),fieldSpec('實際操作人姓名及證明類別、編號、適用範圍','long'),fieldSpec('實際操作資格有效截止日','date',false),fieldSpec('其他適用佐證、業主要求或不適用原因','long'),fieldSpec('機具、操作人與原件、效期及適用性核對結果','result'),fieldSpec('實際核對人姓名'),fieldSpec('核對結論、待補及處置（不代表進場許可）','long')]],
 ['site-inspection-schedule','定期檢查排程紀錄','定期檢查',[fieldSpec('檢查機具／設施／區域識別'),fieldSpec('檢查類別及範圍'),fieldSpec('週期及適用規定／業主要求依據','long'),fieldSpec('預定負責人／檢查人'),fieldSpec('預定檢查日期','date'),fieldSpec('檢查方式及須留存的原始佐證','long')]],
 ['site-inspection-result','定期檢查實際紀錄','定期檢查',[fieldSpec('對應已核備排程識別','short',false),fieldSpec('檢查機具／設施／區域識別'),fieldSpec('檢查類別及範圍'),fieldSpec('原排程預定檢查日期','date',false),fieldSpec('實際檢查人員姓名'),fieldSpec('適用依據、實際檢查項目、方法、測值及原始佐證識別','long'),fieldSpec('實際檢查結果','result'),fieldSpec('異常處置、責任人、複查及下次排程安排','long'),fieldSpec('下次預定檢查日期','date',false)]]
].map(([id,title,category,fields])=>({id:'builtin-'+id,title,category,version:1,fields}));
// This built-in is a separate pre-lending notification, not the contractor
// notice, TBM, equipment inspection certificate, or work permit.
const isLendingNotice=t=>(t?.templateId||t?.id)==='builtin-lending';
const LENDING_CAUTION='僅適用事業單位出租／出借工作場所或設備。應於交付前以書面或電子文件告知實際危害及依法應採措施；本表不取代承攬告知、TBM、設備查驗或作業許可。填寫人及主管簽名不代表雙方親簽。雙方紙本簽認或外部電子收悉紀錄須另留佐證；未完成請存草稿並先下載 A4。';
const LENDING_LEGAL_LINKS='<p class="text-xs">法源：<a href="https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=N0060001&amp;flno=26" target="_blank" rel="noopener noreferrer">職安法第26條第3項</a> ｜ <a href="https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=N0060002" target="_blank" rel="noopener noreferrer">施行細則第36-1條</a></p>';
const fieldSchema=t=>({labels:t.fields.map(f=>f.label),kinds:t.fields.map(f=>f.kind),required:t.fields.map(f=>f.required)});
const validFieldSchema=d=>Array.isArray(d?.labels)&&d.labels.length>=1&&d.labels.length<=12&&Array.isArray(d.kinds)&&Array.isArray(d.required)&&d.kinds.length===d.labels.length&&d.required.length===d.labels.length&&d.labels.every(x=>typeof x==='string'&&x.trim()&&x.length<=70)&&d.kinds.every(k=>Object.hasOwn(FIELD_TYPES,k))&&d.required.every(x=>typeof x==='boolean');
const fieldTemplateView=r=>({id:r.id,title:r.title,category:r.category,version:r.version,fields:r.labels.map((label,i)=>fieldSpec(label,r.kinds[i],r.required[i]))});
// This optional reference uses modeled outdoor conditions, not a station or on-site reading.
const WEATHER_REFERENCE_LABEL='實際天候及測量／資訊來源';
const isWeatherReference=(t,field)=>t?.id==='builtin-weather'&&field?.label===WEATHER_REFERENCE_LABEL&&field.kind==='long';
const taiwanDate=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,10);
function formatFieldWeatherReference(data,now=Date.now()){
 const c=data?.current,u=data?.current_units;
 const stamp=typeof c?.time==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(c.time)?Date.parse(c.time+':00+08:00'):NaN;
 if(data?.utc_offset_seconds!==28800||!Number.isFinite(stamp)||stamp>now+15*60000||now-stamp>60*60000||u?.temperature_2m!=='°C'||!Number.isFinite(c.temperature_2m)||c.temperature_2m< -90||c.temperature_2m>60)throw Error('氣象資料不完整或時間過舊，請手動填寫。');
 const num=(k,unit,min,max)=>u[k]===unit&&Number.isFinite(c[k])&&c[k]>=min&&c[k]<=max?c[k].toFixed(1)+unit:'未提供';
 const code=Number.isInteger(c.weather_code)?c.weather_code:-1;
 const desc=({0:'晴朗',1:'大致晴朗',2:'局部多雲',3:'陰天',45:'霧',48:'霧淞',51:'小毛毛雨',53:'毛毛雨',55:'強毛毛雨',56:'凍毛毛雨',57:'凍毛毛雨',61:'小雨',63:'中雨',65:'大雨',66:'凍雨',67:'凍雨',71:'小雪',73:'雪',75:'大雪',77:'雪粒',80:'小陣雨',81:'陣雨',82:'強陣雨',85:'陣雪',86:'強陣雪',95:'雷雨',96:'雷雨伴冰雹',99:'雷雨伴冰雹'})[code]||'未提供';
 const interval=Number.isInteger(c.interval)&&c.interval>0&&c.interval<=3600?c.interval/60:0;
 const precipitation=interval?('前'+interval+'分鐘降水 '+num('precipitation','mm',0,500)):'降水時段未提供';
 return ['【Open-Meteo 戶外氣象模式參考，非現場實測】','資料時間：'+c.time.replace('T',' ')+'（台灣時間）','天候：'+desc+'｜氣溫 '+num('temperature_2m','°C',-90,60)+'｜相對濕度 '+num('relative_humidity_2m','%',0,100),'10m 風速 '+num('wind_speed_10m','m/s',0,150)+'｜陣風 '+num('wind_gusts_10m','m/s',0,150)+'｜'+precipitation,'來源：https://open-meteo.com/ （CC BY 4.0，數值已格式化）','請另記錄現場實際天候及適用之量測（含必要之 WBGT），不得以此判定作業安全。'].join('\n');
}
function bindFieldWeatherReference(d,f,stillCurrent){
 const btn=f.querySelector('[data-field-weather]');if(!btn)return;
 const field=f.elements[btn.dataset.fieldWeather],status=f.querySelector('[data-field-weather-state]');
 let controller=null,revision=0;
 field.addEventListener('input',()=>revision++);
 f.elements.date.addEventListener('input',()=>revision++);
 f.elements.date.addEventListener('change',()=>revision++);
 const active=()=>d.open&&f.isConnected&&!f.inert&&stillCurrent();
 const unsigned=()=>!f.elements.confirmed.checked&&f.querySelector('canvas')?.dataset.ink!=='true';
 d.addEventListener('close',()=>controller?.abort(),{once:true});
 btn.onclick=async()=>{
   if(btn.disabled||!active())return;
   if(!unsigned()){status.textContent='請先清除簽名及核對確認，再取得資料。';return;}
   const date=f.elements.date.value;
   if(date!==taiwanDate()){status.textContent='即時氣象僅限今日。請先確認實際填寫日期；其他日期請手動填寫當時紀錄。';return;}
   if(!navigator.geolocation){status.textContent='此裝置不支援定位，請手動填寫。';return;}
   const initial=field.value,seq=revision;
   const relevant=()=>active()&&unsigned()&&field.value===initial&&f.elements.date.value===date&&date===taiwanDate()&&seq===revision;
   btn.disabled=true;status.textContent='定位中…';
   let timer;
   try{
     const pos=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:false,timeout:10000,maximumAge:60000}));
     if(!relevant())return;
     const {latitude,longitude}=pos.coords;
     if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)throw Error('定位資料不完整。');
     status.textContent='取得氣象資料中…';controller=new AbortController();timer=setTimeout(()=>controller.abort(),12000);
     const query=new URLSearchParams({latitude:latitude.toFixed(2),longitude:longitude.toFixed(2),current:'temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,wind_gusts_10m,precipitation',temperature_unit:'celsius',wind_speed_unit:'ms',precipitation_unit:'mm',timezone:'Asia/Taipei'});
     const response=await fetch('https://api.open-meteo.com/v1/forecast?'+query,{signal:controller.signal,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
     if(!response.ok)throw Error('氣象服務暫時無法連線。');
     const ref=formatFieldWeatherReference(await response.json());
     if(!relevant())return;
     const text=(initial.trimEnd()?initial.trimEnd()+'\n\n':'')+ref;
     if(text.length>field.maxLength){status.textContent='欄位空間不足，請先整理原文字，再重新取得資料。';return;}
     field.value=text;field.dispatchEvent(new Event('input',{bubbles:true}));
     status.textContent='已加入參考資料，原文字保留。請補充現場實測及核對結果。';
   }catch(e){
     if(relevant())status.textContent=e?.code===1?'未授權定位，請手動填寫。':e?.name==='AbortError'?'氣象服務逾時，請重試或手動填寫。':'無法取得氣象資料，請重試或手動填寫。';
   }finally{
     clearTimeout(timer);controller=null;btn.disabled=false;
     if(active()&&['定位中…','取得氣象資料中…'].includes(status.textContent))status.textContent='資料未帶入（填寫內容或狀態已變更）。';
   }
 };
}
// Incident paperwork never delays emergency response, constitutes official reporting, or authorizes restarting work.
function fieldSafetyNotice(t){
 const id=t?.templateId||t?.id;
 if(id==='builtin-incident'||id==='builtin-incident-followup')return '<p class="work-guide-banner" role="alert"><strong>先救援、通報及保全現場，不等待本系統存檔或主管核備。</strong> 職安法第37條所定死亡、罹災三人以上、至少一人經診斷需住院治療或其他指定職災，雇主應自明知或可得而知起八小時內向轄區勞檢機構通報。除必要急救、搶救外，法定通報事件現場未經司法機關或勞檢機構許可不得移動或破壞。此表不會對外送件；請另依規定通報並留存回執。<a href="https://www.osha.gov.tw/48110/48461/48463/48511/56440/" target="_blank" rel="noopener noreferrer">職安署官方通報方式</a>。涉及敏感個資或醫療資料，僅填必要現場事實，另由權責單位限制存取保存完整資料。</p>';
 if(id==='builtin-stop-work')return '<p class="work-guide-banner" role="alert"><strong>有立即危險之虞，先依職安法第18條停止作業、退避與通報。</strong> 不待本表填妥或主管核備；系統只留存已發生之處置，不控制實際工地。</p>';
 if(id==='builtin-restart-work')return '<p class="work-guide-banner" role="alert"><strong>核備此表不等於復工許可。</strong> 危害未消除、尚未完成查驗或依法須經主管機關解除停工而尚未獲准時，應維持停工及管制。依實際權責確認後再記錄結果。</p>';
 return '';
}
const fieldFormState=r=>({draft:'草稿（未簽認）',pending:'待主管核備',approved:'已核備紀錄',rejected:'已退回紀錄'}[r.status]||'未知狀態');
function createFieldFormLibrary({ent,getProj,getDb,withProject,isPmOrAdmin,isArchived,compressInspectionPhoto,renderEnterpriseWorkspace}){
 const esc=escapeHtml,uid=()=>ent.user?.uid,rows=()=>ent.formLibrary||[];
 const find=id=>rows().find(r=>r.id===id),own=(r,u)=>r?.author===u?.uid&&r?.submittedBy===u?.email;
 const current=(p,u)=>!!p&&!!u&&getProj()?.id===p.id&&uid()===u.uid&&ent.user?.email===u.email&&window.isEnterprisePlanActive()&&!window.switchingWorkspace;
 const writable=p=>p&&!p.deleting&&!p.restoreInProgress&&!isArchived(p)&&window.isEnterprisePlanActive()&&ent.user;
 const templates=()=>[...FIELD_FORM_TEMPLATES,...rows().filter(r=>isFieldTemplate(r)&&validFieldSchema(r)).map(fieldTemplateView)];
 const button=(label,cmd,primary=false)=>'<button type="button" class="permit-action'+(primary?' primary':'')+'" onclick="'+cmd+'">'+esc(label)+'</button>';
 function sync(row,p,u){if(current(p,u)){ent.formLibrary=[row,...rows().filter(r=>r.id!==row.id)];renderEnterpriseWorkspace();}}
 function panel(p){
   const custom=isPmOrAdmin(p)&&writable(p),docs=rows().filter(isFieldRecord);
   const myDrafts=docs.filter(r=>r.status==='draft'&&own(r,ent.user));
   const history=docs.filter(r=>!myDrafts.includes(r));
   const recordCard=r=>'<div class="permit-row'+(writable(p)&&r.status==='draft'&&own(r,ent.user)?' draft-delete-card':'')+'">'+(writable(p)&&r.status==='draft'&&own(r,ent.user)?draftDeleteButton('form',r.id):'')+'<div class="record-card-copy"><strong>'+esc(r.title)+'</strong><small>'+esc(r.date||'日期未填')+'｜'+esc(fieldFormState(r))+'｜'+esc(r.submittedBy)+'</small></div>'+button('檢視',"workFieldForms.view('"+eventArg(r.id)+"')")+
     (writable(p)&&r.status==='draft'&&own(r,ent.user)?button('繼續編輯',"workFieldForms.resume('"+eventArg(r.id)+"')",true):'')+
     (writable(p)&&r.status==='pending'&&isPmOrAdmin(p)?button('審核',"workFieldForms.review('"+eventArg(r.id)+"')",true):'')+
     (writable(p)&&r.status==='rejected'&&own(r,ent.user)?button('另開草稿',"workFieldForms.revise('"+eventArg(r.id)+"')"):'')+
     button('預覽 A4',"workFieldForms.pdf('"+eventArg(r.id)+"',true)")+button('A4 PDF',"workFieldForms.pdf('"+eventArg(r.id)+"')")+'</div>';
   return '<div class="permit-panel field-form-library"><h3>工安表單範本庫</h3><p class="work-guide-banner">選擇要檢查的項目，依現場實際結果填寫。可先儲存草稿，再簽名送審或輸出 A4。核備不代表開工許可；請勿上傳非必要個資。</p>'+
     (ent.detailErrors?.includes('formLibrary')?'<p role="alert">部分表單未讀取，請重新整理。</p>':ent.partialDetails?.includes('formLibrary')?'<p>僅顯示已載入紀錄。'+button('載入完整資料','loadAllProjectDetails()')+'</p>':'')+
     siteCompliancePanel(ent,writable(p))+
     '<section class="field-library-drafts"><h3>我的草稿（'+myDrafts.length+' 筆已載入）</h3><p>尚未送審，可以繼續編輯。</p>'+(myDrafts.length?myDrafts.map(recordCard).join(''):'<p>目前沒有已載入的草稿。</p>')+'</section>'+
     '<h3>選擇表單開始填寫</h3><p class="text-xs text-slate-600">突發異常請先停止危險作業、急救與通知，再選擇「異常及事故」類別留存紀錄；填表不取代官方通報。</p><label>搜尋範本名稱或分類<input type="search" maxlength="100" placeholder="例如 臨時用電、機電工程" oninput="workFieldForms.search(this.value)"></label><p data-field-search-count role="status" class="text-xs text-slate-600"></p><div class="field-form-cards">'+templates().map(t=>'<div class="permit-row"><div class="record-card-copy"><strong>'+esc(t.title)+'</strong><small>'+esc(t.category)+'｜'+(t.id.startsWith('builtin-')?'內建參考範本':'專案自訂 v'+t.version)+'</small></div>'+(writable(p)?button('填寫',"workFieldForms.open('"+eventArg(t.id)+"')",true):'')+(custom?button('另存自訂版',"workFieldForms.custom('"+eventArg(t.id)+"')"):'')+'</div>').join('')+'</div>'+
     (custom?'<div class="permit-bar">'+button('建立自訂範本','workFieldForms.custom()')+button('從其他專案複製範本','workFieldForms.copyFromProject()')+'</div>':'')+'<h3>本專案其他表單紀錄</h3>'+
      (history.length?history.map(recordCard).join(''):'<p>尚無其他表單紀錄。</p>')+'</div>';
 }
 function modal(title,markup){
   const d=document.createElement('dialog');d.className='permit-dialog work-plan-dialog field-form-modal';d.setAttribute('aria-label',title);
   d.innerHTML='<form class="permit-panel"><div class="permit-bar"><h3>'+esc(title)+'</h3><button class="permit-action" type="button" data-field-close>關閉</button></div>'+markup+'<p role="alert" class="text-rose-700"></p></form>';
   document.body.append(d);const f=d.querySelector('form');d.querySelector('[data-field-close]').onclick=()=>d.close();
   let release=()=>{};d.onclose=()=>{release();d.remove();};d.showModal();if(typeof bindWorkPlanViewport==='function')release=bindWorkPlanViewport(d,f);return {d,f};
 }
 function schemaEditor(f,initial){
   const list=f.querySelector('[data-schema-fields]');const add=item=>{
     if(list.children.length>=12)return;
     const row=document.createElement('div');row.className='field-schema-row';row.innerHTML='<label>欄位名稱<input data-schema-label maxlength="70" value="'+esc(item?.label||'')+'"></label><label>欄位型態<select data-schema-kind>'+Object.entries(FIELD_TYPES).map(([k,v])=>'<option value="'+k+'" '+(k===item?.kind?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label><label class="permit-check"><input data-schema-required type="checkbox" '+(item?.required===false?'':'checked')+'>必填</label><button type="button" class="permit-action" data-schema-remove>移除</button>';row.querySelector('[data-schema-remove]').onclick=()=>row.remove();list.append(row);
   };for(const field of initial)add(field);f.querySelector('[data-schema-add]').onclick=()=>add();
   return ()=>[...list.children].map(r=>({label:r.querySelector('[data-schema-label]').value.trim(),kind:r.querySelector('[data-schema-kind]').value,required:r.querySelector('[data-schema-required]').checked}));
 }
 function custom(id='',copied=null){
   const p=getProj(),u=ent.user,t=copied?.template||templates().find(x=>x.id===id);if(!current(p,u)||!writable(p)||!isPmOrAdmin(p)||(id&&!t))return;
   const {d,f}=modal('另存專案自訂範本','<p>可編輯欄位名稱、型態及必填設定，最多 12 欄。儲存為新版本，舊版及已簽認表單保持不變。</p>'+(copied?'<p class="work-guide-banner">來源：'+esc(copied.source)+'｜v'+esc(t.version)+'。只複製範本欄位，不包含已填紀錄、簽名、照片或附件。本案另建 v1，來源後續改版不會自動覆蓋。</p>':'')+'<label>範本名稱<input name="title" maxlength="100" value="'+esc(t?(copied?t.title:(t.title+'（自訂）').slice(0,100)):'')+'" required></label><label>分類<input name="category" maxlength="40" value="'+esc(t?.category||'自訂')+'" required></label><div data-schema-fields></div><button type="button" class="permit-action" data-schema-add>新增欄位</button><button type="submit" class="permit-action primary">儲存新範本</button>');
   const read=schemaEditor(f,t?.fields||[fieldSpec('作業位置')]);f.onsubmit=async e=>{
     e.preventDefault();if(f.inert)return;f.inert=true;
     try{const data=new FormData(f),title=String(data.get('title')||'').trim(),category=String(data.get('category')||'').trim(),schema=fieldSchema({fields:read()});if(!title||!category||!validFieldSchema(schema))throw Error('請填齊範本名稱、分類及欄位。');
       const id='FT-'+crypto.randomUUID().replaceAll('-','').toLowerCase(),prev=copied?'':t?.id||'',version=copied?1:(t?.id.startsWith('FT-')?t.version:0)+1;
       const row={id,kind:FIELD_TEMPLATE_KIND,type:'field-form-template',status:'template',title,category,previousId:prev,version,formAt:Date.now(),author:u.uid,submittedBy:u.email,...schema};
       await withProject(getDb(),p,async(tx,ref,live)=>{const doc=ref.collection('plans').doc(id);if(!current(p,u)||!isPmOrAdmin(live)||(await tx.get(doc)).exists)throw Error('專案權限或版本變更');if(prev.startsWith('FT-')){const old=(await tx.get(ref.collection('plans').doc(prev))).data();if(!isFieldTemplate(old)||old.version!==t.version)throw Error('範本已變更');}tx.set(doc,row);});
       sync(row,p,u);d.close();showToast('自訂範本已儲存（保留原版本）','success');
     }catch(e){f.querySelector('[role=alert]').textContent=e.message;}finally{f.inert=false;}
   };
 }
 // Explicit reuse between projects managed by the current user. No organization
 // membership is inferred from names, and no records or access rights transfer.
 function copyFromProject(){
   const p=getProj(),u=ent.user;
   if(!current(p,u)||!writable(p)||!isPmOrAdmin(p))return;
   const sources=(ent.projects||[]).filter(source=>source.id!==p.id&&isPmOrAdmin(source)&&!source.deleting&&!source.restoreInProgress);
   const options=sources.map(source=>'<option value="'+esc(source.id)+'">'+esc([source.code,source.name].filter(Boolean).join(' ｜ '))+'</option>').join('');
   const {d,f}=modal('從其他專案複製範本','<p class="work-guide-banner">從本人具有管理權限的工程專案選擇自訂範本，複製空白欄位到目前專案。請確認範本允許跨案使用；不會複製紀錄、附件或人員權限。</p><p>目標：<strong>'+esc([p.code,p.name].filter(Boolean).join(' ｜ '))+'</strong></p>'+(sources.length?'<label>來源專案<select name="sourceProject"><option value="">請選擇來源專案</option>'+options+'</select></label><p data-template-status role="status">先選擇來源專案。</p><div data-template-sources></div>':'<p>目前沒有其他可管理的專案。可將公司常用範本集中於有權管理的工程，再按需複製。</p>'));
   if(!sources.length)return;
   const picker=f.elements.sourceProject,list=f.querySelector('[data-template-sources]'),status=f.querySelector('[data-template-status]');
   let request=0;
   const active=(seq,sourceId)=>d.open&&current(p,u)&&picker.value===sourceId&&request===seq;
   const server=async ref=>{const snap=await ref.get({source:'server'});if(!snap.exists||snap.metadata?.fromCache||snap.metadata?.hasPendingWrites)throw Error('尚未取得來源最新資料');return snap.data();};
   const checkSource=async ref=>{const live=await server(ref);if(!isPmOrAdmin(live)||live.deleting||live.restoreInProgress)throw Error('來源專案管理權限已變更');};
   const validSource=row=>isFieldTemplate(row)&&row.status==='template'&&/^FT-[a-f0-9]{32}$/.test(row.id)&&Number.isInteger(row.version)&&row.version>=1&&typeof row.title==='string'&&row.title.trim()&&row.title.length<=100&&typeof row.category==='string'&&row.category.trim()&&row.category.length<=40&&validFieldSchema(row);
   picker.onchange=async()=>{
     const seq=++request,sourceId=picker.value,source=sources.find(x=>x.id===sourceId);list.replaceChildren();status.textContent=source?'正在讀取來源自訂範本…':'先選擇來源專案。';if(!source)return;
     try {
       const ref=getDb().collection('projects').doc(sourceId);await checkSource(ref);if(!active(seq,sourceId))return;
       const page=await ref.collection('plans').where('kind','==',FIELD_TEMPLATE_KIND).limit(101).get({source:'server'});
       if(!active(seq,sourceId))return;if(page.metadata?.fromCache||page.metadata?.hasPendingWrites)throw Error('尚未取得來源最新範本');
       const available=page.docs.slice(0,100).map(doc=>({...doc.data(),id:doc.id})).filter(validSource);
       status.textContent=available.length?'讀取 '+available.length+' 份自訂範本'+(page.docs.length>100?'（最多顯示 100 份）':'')+'；請選擇後核對內容。':'來源尚無有效自訂範本。';
       for(const row of available){const card=document.createElement('div');card.className='permit-row';const info=document.createElement('div');info.className='record-card-copy';const title=document.createElement('strong');title.textContent=row.title;const subtitle=document.createElement('small');subtitle.textContent=row.category+'｜v'+row.version+'｜'+row.labels.length+' 欄';info.append(title,subtitle);const b=document.createElement('button');b.type='button';b.className='permit-action';b.textContent='複製並編輯';card.append(info,b);list.append(card);
         b.onclick=async()=>{if(!active(seq,sourceId)||b.disabled)return;b.disabled=true;status.textContent='正在核對來源範本…';try{
           await checkSource(ref);if(!active(seq,sourceId))return;
           const fresh=await server(ref.collection('plans').doc(row.id));
           if(!active(seq,sourceId))return;
           if(!validSource(fresh)||fresh.id!==row.id||fresh.version!==row.version||JSON.stringify(fieldSchema(fieldTemplateView(fresh)))!==JSON.stringify(fieldSchema(fieldTemplateView(row)))||fresh.title!==row.title||fresh.category!==row.category)throw Error('來源範本已變更，請重新選擇');
           d.close();custom('',{source:[source.code,source.name].filter(Boolean).join(' ｜ '),template:fieldTemplateView(fresh)});
         }catch(e){if(active(seq,sourceId))status.textContent=e.message;}finally{b.disabled=false;}};
       }
     }catch(e){if(active(seq,sourceId))status.textContent=e.message;}
   };
 }
 function signMarkup(label){return '<div class="permit-sign"><strong>'+esc(label)+'</strong><button type="button" class="permit-action" data-field-clear>清除</button><canvas id="field-library-pad" aria-label="'+esc(label)+'"></canvas><span id="field-library-hint">請親筆簽名</span></div>';}
 function bindInk(f){const c=f.querySelector('canvas');bindPad(c,'field-library-hint',()=> '#13283c',ink=>c.dataset.ink=String(ink),false);f.querySelector('[data-field-clear]').onclick=()=>clearPad(c);return ()=>{const v=c.dataset.ink==='true'?cropSignatureCanvasToDataUrl(c):'';if(!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(v||'')||v.length>90000)throw Error('請完成親筆簽名（圖檔過大請重新簽名）。');return v;};}
 function open(id){const t=templates().find(x=>x.id===id);if(t)editor(t);}
 async function getFresh(p,u,id){const snap=await getDb().collection('projects').doc(p.id).collection('plans').doc(id).get({source:'server'});if(!current(p,u)||!snap.exists||snap.metadata?.fromCache||snap.metadata?.hasPendingWrites)throw Error('尚未取得最新表單');const r=snap.data();if(!isFieldRecord(r)||!validFieldSchema(r))throw Error('表單格式不符');return r;}
 async function resume(id){const p=getProj(),u=ent.user;try{const row=await getFresh(p,u,id);if(row.status!=='draft'||!own(row,u))throw Error('限原填寫者續填草稿');editor({id:row.templateId,title:row.title,category:row.category,version:row.templateVersion,fields:row.labels.map((label,i)=>fieldSpec(label,row.kinds[i],row.required[i]))},row);}catch(e){showToast(e.message,'error');}}
 async function revise(id){const p=getProj(),u=ent.user;try{const row=await getFresh(p,u,id);if(row.status!=='rejected'||!own(row,u))throw Error('限原填寫者另開草稿');editor({id:row.templateId,title:row.title,category:row.category,version:row.templateVersion,fields:row.labels.map((label,i)=>fieldSpec(label,row.kinds[i],row.required[i]))},null,row);}catch(e){showToast(e.message,'error');}}
 function guideFieldEditor(d,f,t,schema){
   const date=f.querySelector('[name=date]').closest('label'), fields=f.querySelector('.field-form-fields'), notes=f.querySelector('[name=notes]').closest('label'), attachments=f.querySelector('[name=attachments]').closest('label'), signature=f.querySelector('.permit-sign'), confirmation=f.querySelector('[name=confirmed]').closest('label');
   const actionBar=f.querySelector('[data-field-draft]').parentElement, alert=f.querySelector('[role=alert]');
   const extra=[];for(let el=attachments.nextElementSibling;el&&el!==signature;el=el.nextElementSibling)extra.push(el);
   const groups=[['基本資料',date],['檢查內容',fields,notes],['附件（選填）',attachments,...extra],['簽名與送審',signature,confirmation]];
   const sections=groups.map(([title,...nodes],index)=>{
     const section=document.createElement('section');section.className='field-editor-step';section.dataset.fieldStep=String(index);
     const heading=document.createElement('h4');heading.tabIndex=-1;heading.textContent=(index+1)+'．'+title;section.append(heading);
     nodes[0].before(section);section.append(...nodes);return section;
   });
   // Preserve the native select and schema values, but present touch-friendly choices.
   // "待確認" is a blank draft value, never a newly valid/approved result.
   for(const sel of fields.querySelectorAll('select')){
     if(t.fields[Number(sel.name.slice(1))]?.kind!=='result')continue;
     const label=sel.closest('label'),wrapper=document.createElement('div');wrapper.className='field-result-wrap';
     label.before(wrapper);wrapper.append(label);
     const group=document.createElement('div');group.className='field-result-choices';group.setAttribute('role','group');
     const name=t.fields[Number(sel.name.slice(1))].label;group.setAttribute('aria-label',name+'：實際檢查結果');
     group.setAttribute('aria-describedby',sel.getAttribute('aria-describedby'));
     const choices=[[FIELD_RESULTS[0],'符合'],[FIELD_RESULTS[1],'不符合／待改善'],[FIELD_RESULTS[2],'不適用'],['','待確認（先留白）']];
     const refresh=()=>{for(const b of group.querySelectorAll('button'))b.setAttribute('aria-pressed',String(!!sel.value&&b.dataset.value===sel.value));};
     for(const [value,text] of choices){
       const b=document.createElement('button');b.type='button';b.className='permit-action field-result-choice';b.textContent=text;b.setAttribute('aria-label',text);b.dataset.value=value;
       b.onclick=()=>{sel.value=value;sel.dispatchEvent(new Event('change',{bubbles:true}));};group.append(b);
     }
     sel.classList.add('field-choice-source');sel.tabIndex=-1;sel.setAttribute('aria-hidden','true');wrapper.append(group);
     sel.addEventListener('change',refresh);refresh();
   }
   const footer=document.createElement('div');footer.className='field-form-footer';
   footer.innerHTML='<p class="field-form-progress" role="status"></p><nav class="field-step-nav" aria-label="前往填寫區段"></nav><div class="field-footer-actions"></div>';
   const nav=footer.querySelector('nav'),actions=footer.querySelector('.field-footer-actions'),progress=footer.querySelector('.field-form-progress');
   const draft=actionBar.querySelector('[data-field-draft]'),submit=actionBar.querySelector('[type=submit]');
   const next=document.createElement('button');next.type='button';next.className='permit-action';next.dataset.fieldNext='';
   const state=document.createElement('p');state.className='field-form-state';state.textContent='尚未送審｜可隨時儲存草稿';
   const live=document.createElement('p');live.className='sr-only';live.setAttribute('role','status');live.setAttribute('aria-live','polite');d.append(live);
   const setState=text=>{state.textContent=text;live.textContent=text;};
   actionBar.before(footer);actions.append(draft,next,submit);footer.append(state,alert);actionBar.remove();
   let active=0;
   const jump=(index,target)=>{active=Math.max(0,Math.min(3,index));const node=target||sections[active].querySelector('h4');node.focus({preventScroll:true});node.scrollIntoView({block:'start',behavior:'auto'});refresh();};
   groups.forEach(([title],i)=>{const b=document.createElement('button');b.type='button';b.className='permit-action';b.textContent=(i+1)+' '+title;b.onclick=()=>jump(i);nav.append(b);});
   next.onclick=()=>jump(Math.min(3,active+1));
   function refresh(){
     const requiredCount=1+schema.required.filter(Boolean).length,done=Number(!!f.elements.date.value)+schema.required.reduce((n,req,i)=>n+Number(req&&!!String(f.elements['v'+i].value).trim()),0);
     progress.textContent='必填資料 '+done+'／'+requiredCount+' 項已填（不代表檢點完成）';
     for(const [i,b] of [...nav.children].entries())b.setAttribute('aria-current',i===active?'step':'false');
     next.textContent=active===3?'回到第一段':'下一段：'+groups[active+1][0];next.onclick=()=>jump(active===3?0:active+1);
   }
   f.addEventListener('change',refresh);f.addEventListener('input',refresh);
   // Track manual scrolling without forcing any position or changing the document.
   d.addEventListener('scroll',()=>{const top=Math.max(d.getBoundingClientRect().top,f.querySelector('.permit-bar').getBoundingClientRect().bottom)+18;
     const at=sections.reduce((n,el,i)=>el.getBoundingClientRect().top<=top?i:n,0);if(at!==active){active=at;refresh();}
   },{passive:true});
   refresh();
   return {setState,alert,jump,sections,refresh};
 }
 function editor(t,prior=null,rejected=null,siteSeed=''){
   const p=getProj(),u=ent.user;if(!current(p,u)||!writable(p))return;
   const base=prior||rejected,initial=i=>esc(base?.values?.[i]||''),schema=fieldSchema(t);
   const guideId='field-guide-'+crypto.randomUUID().replaceAll('-','');
   const fields=t.fields.map((field,i)=>{
     const guide=fieldFormGuide(t,field,i),helpId=guideId+'-'+i;
     const example=guide.example.replace(/^示例[：:]?\s*/, '').split('\n')[0];
     const place=field.kind==='date'||field.kind==='result'?'':' placeholder="'+esc('例：'+example)+'"';
     const described=' aria-describedby="'+helpId+'"';
     const control=isLendingNotice(t)&&[4,5].includes(i)?'<input name="v'+i+'" type="datetime-local" value="'+initial(i)+'"'+described+'>':
       isLendingNotice(t)&&i===6?'<select name="v6"'+described+'><option value="">請選擇預定或實際交付</option>'+['預定','實際'].map(v=>'<option '+(base?.values?.[i]===v?'selected':'')+'>'+v+'</option>').join('')+'</select>':
       field.kind==='long'?'<textarea name="v'+i+'" maxlength="1500" rows="3"'+place+described+'>'+initial(i)+'</textarea>':
       field.kind==='result'?'<select name="v'+i+'"'+described+'><option value="">請依實際情況選擇</option>'+FIELD_RESULTS.map(x=>'<option '+(base?.values?.[i]===x?'selected':'')+'>'+esc(x)+'</option>').join('')+'</select>':
       '<input name="v'+i+'" type="'+(field.kind==='date'?'date':'text')+'" maxlength="1500" value="'+initial(i)+'"'+place+described+'>';
     const label='<label>'+esc(field.label)+(field.required?'（必填）':'（選填）')+control+'<small class="field-form-guide" id="'+helpId+'">'+esc(guide.help)+'</small></label>';
     if(!isWeatherReference(t,field))return label;
     return '<div class="field-weather-reference"><div class="flex flex-wrap items-center justify-between gap-2"><strong class="text-sm">戶外氣象參考（選用）</strong><button type="button" class="permit-action" data-field-weather="v'+i+'">定位取得氣象資料</button></div><p class="text-xs">主動定位時，將約 1 公里精度的位置傳送給 <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>；不儲存座標。模式資料非氣象站或現場實測，不能取代實際查驗。<br>免費 API 僅供非商業用途，商用前須確認授權。</p><p data-field-weather-state role="status" class="text-xs"></p>'+label+'</div>';
   }).join('');
   const {d,f}=modal(t.title,fieldSafetyNotice(t)+'<p class="work-guide-banner">範本 v'+esc(t.version)+'｜灰字為填寫提示，可點右上角「填寫範本」查看完整虛構示例。實際核對內容再填；不符合、不適用或尚未確認請於補充說明記錄原因及處置。草稿可續填，送審需重新親筆簽名。'+(rejected?' 此為退回紀錄的另開草稿，不複製簽名或附件。':'')+'</p>'+(isLendingNotice(t)?'<p class="work-guide-banner">'+esc(LENDING_CAUTION)+'</p>'+LENDING_LEGAL_LINKS:'')+'<label>實際檢查／填寫日期<input type="date" name="date" value="'+esc(base?.date||'')+'"><small class="field-form-guide">填實際檢查或填寫的日期，不以預定日期代替。</small></label><div class="field-form-fields">'+fields+'</div><label>補充說明、異常處置及責任（如適用）<textarea name="notes" rows="3" maxlength="1500" placeholder="例：異常位置、處置方式、責任人、期限及複查結果">'+esc(base?.notes||'')+'</textarea><small class="field-form-guide">若有不符合、待確認或不適用，請依實際情況寫明原因及後續安排。</small></label><label>現場照片或 PDF（最多2份、PDF合計5 MB）<input type="file" name="attachments" accept="image/*,application/pdf,.pdf" multiple><small class="field-form-guide">可附現場照片、實際查驗紀錄或 PDF 原件；勿上傳與本次作業無關的個資。</small></label>'+(prior?.attachments?.length?'<p>原附件 '+prior.attachments.length+' 份</p><label class="permit-check"><input name="replace" type="checkbox">移除原附件並替換</label>':'')+signMarkup('填寫人簽名')+'<label class="permit-check"><input name="confirmed" type="checkbox">我已實際核對填寫內容及附件</label><div class="flex flex-wrap gap-2"><button type="button" class="permit-action" data-field-draft>儲存草稿</button><button type="submit" class="permit-action primary">簽認並送審</button></div>');
   bindReadOnlyWorkExample(f,()=>openFieldFormExample(t));
   const guided=guideFieldEditor(d,f,t,schema);
   bindSiteComplianceEditor(f,t,ent,siteSeed);guided.refresh();
   const ink=bindInk(f),id=prior?.id||'FF-'+crypto.randomUUID().replaceAll('-','').toLowerCase();
   bindFieldWeatherReference(d,f,()=>current(p,u)&&writable(getProj()));
   let dirty=false;const markDirty=()=>{dirty=true;guided.setState('有尚未儲存的編輯');};f.addEventListener('input',markDirty);f.addEventListener('change',markDirty);f.querySelector('canvas').addEventListener('pointerdown',markDirty);
   const inkObserver=new MutationObserver(markDirty);inkObserver.observe(f.querySelector('canvas'),{attributes:true,attributeFilter:['data-ink']});d.addEventListener('close',()=>inkObserver.disconnect(),{once:true});
   const close=()=>!f.inert&&(!dirty||confirm('尚未儲存本次編輯，確定關閉？可先儲存草稿。'));f.querySelector('[data-field-close]').onclick=()=>{if(close())d.close();};d.addEventListener('cancel',e=>{if(!close())e.preventDefault();});
   async function save(final){
     if(f.inert)return;
     let invalid=null;guided.alert.textContent='';guided.setState(final?'正在送審，請稍候…':'正在儲存草稿，請稍候…');
     f.inert=true;try{
       const data=new FormData(f),values=t.fields.map((_,i)=>String(data.get('v'+i)||'').trim()),date=String(data.get('date')||''),notes=String(data.get('notes')||'').trim();
       if(final){
         if(!date){invalid=[0,f.elements.date];throw Error('請填寫實際檢查／填寫日期。');}
         const missing=values.findIndex((v,i)=>schema.required[i]&&!v);
         if(missing>=0){const el=f.elements['v'+missing];invalid=[1,el.classList.contains('field-choice-source')?el.closest('.field-result-wrap').querySelector('button'):el];throw Error('尚未填寫：'+t.fields[missing].label);}
         if(isLendingNotice(t)){
           const time=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
           const now=getLocalDateString()+'T'+getLocalTimeString();
           if(!time.test(values[4])||!time.test(values[5])||date<values[4].slice(0,10)||date>getLocalDateString()||values[4]>=values[5]||values[4]>now||!['預定','實際'].includes(values[6])||values[6]==='實際'&&values[5]>now){
             invalid=[1,f.elements.v4];throw Error('請確認填寫日期不早於實際告知日，且實際告知早於交付時間；未發生的交付請選「預定」。');
           }
         }
         if(values.some((v,i)=>schema.kinds[i]==='result'&&v&&v!==FIELD_RESULTS[0])&&!notes){invalid=[1,f.elements.notes];throw Error('請於補充說明填寫異常／不適用原因及處置。');}
         if(!data.has('confirmed')){invalid=[3,f.elements.confirmed];throw Error('請確認已實際核對內容及附件。');}
       }
       validateSiteForm(t,values,date,notes,final);
       if(values.some((v,i)=>v.length>1500||(schema.kinds[i]==='result'&&v&&!FIELD_RESULTS.includes(v))))throw Error('欄位格式不符');
       let signature='';if(final){try{signature=ink();}catch(e){invalid=[3,f.querySelector('[data-field-clear]')];throw e;}}
       const files=data.getAll('attachments').filter(x=>x.size),keep=!data.has('replace');
       if((keep?prior?.attachments?.length||0:0)+files.length>2)throw Error('附件最多2份');
       const prepared=await prepareWorkPlanAttachments(files,prior?.attachments,!keep,u,id,compressInspectionPhoto);
       if(!current(p,u))throw Error('帳號或專案已切換');
       const row={id,kind:FIELD_RECORD_KIND,type:'field-form-record',status:final?'pending':'draft',title:t.title,category:t.category,templateId:t.id,templateVersion:t.version,...schema,
         values,date,notes,attachments:prepared.attachments,author:u.uid,submittedBy:u.email,submittedAt:prior?.submittedAt||new Date().toISOString(),project:prior?.project??String(p.name||''),projectCode:prior?.projectCode??String(p.code||''),formAt:Math.max(Date.now(),(prior?.formAt||0)+1),
         previousId:prior?.previousId||rejected?.id||'',confirmed:final,ink:signature,review:'',reviewInk:'',reviewer:''};
       await withProject(getDb(),p,async(tx,ref)=>{
         const col=ref.collection('plans'),doc=col.doc(id),old=(await tx.get(doc)).data();
         if(!current(p,u)||(prior?(!isFieldRecord(old)||old.status!=='draft'||!own(old,u)||old.formAt!==prior.formAt):!!old))throw Error('草稿版本已變更，請重新開啟');
         if(t.id.startsWith('FT-')){const tpl=(await tx.get(col.doc(t.id))).data();if(!isFieldTemplate(tpl)||tpl.version!==t.version||tpl.title!==t.title||tpl.category!==t.category||JSON.stringify(fieldSchema(fieldTemplateView(tpl)))!==JSON.stringify(schema))throw Error('自訂範本版本不符');}
         await verifySiteFormRefs(t,values,date,final,tx,col);
         tx.set(doc,row);for(const chunk of prepared.chunks)tx.set(col.doc(chunk.id),chunk.data);
       });
       sync(row,p,u);dirty=false;d.close();showToast(final?'已送主管核備':'草稿已儲存，可由原填寫者續填','success');
     }catch(e){guided.alert.textContent=e.message;guided.setState('尚未完成儲存，請確認下方提示後再試。');}finally{f.inert=false;if(invalid&&d.open)guided.jump(...invalid);}
   }
   bindLiveWorkDocumentPreview(f,t.title,async currentPreview=>{
     const data=new FormData(f),values=t.fields.map((_,i)=>String(data.get('v'+i)||'').trim());
     const row={id,kind:FIELD_RECORD_KIND,type:'field-form-record',status:'draft',title:t.title,category:t.category,templateId:t.id,templateVersion:t.version,...schema,
       values,date:String(data.get('date')||''),notes:String(data.get('notes')||'').trim(),attachments:data.has('replace')?[]:prior?.attachments||[],previewFiles:livePreviewFiles(data),previewPhotos:await livePreviewPhotos(data,compressInspectionPhoto,2),
       submittedBy:u.email,project:prior?.project??String(p.name||''),projectCode:prior?.projectCode??String(p.code||''),confirmed:false,ink:'',review:'',reviewInk:'',reviewer:''};
     return buildFieldFormPdf(row,currentPreview,true);
   },()=>current(p,u)&&writable(getProj()));
   f.querySelector('[data-field-draft]').onclick=()=>save(false);f.onsubmit=e=>{e.preventDefault();void save(true);};
 }
 function content(r,paper=false){
   const line=(k,v)=>'<div><strong>'+esc(k)+'</strong><span>'+esc(v||'未填')+'</span></div>';
   const notice=fieldSafetyNotice(r); const warning=document.createElement('template');warning.innerHTML=notice;
   const scope=notice?line('適用注意事項',warning.content.textContent):'';

   return [line('表單範本／版本',r.title+'｜v'+r.templateVersion),...(scope?[scope]:[]),line('實際日期',r.date),...r.labels.map((l,i)=>line(l,r.values[i])),line('補充說明及處置',r.notes),...(paper?[]:[line('填寫帳號',r.submittedBy)]),line('附件',(r.attachments||[]).map((x,i)=>isWorkPlanPdf(x)?x.name:'現場照片 '+(i+1)).join('、')||'無'),...(r.previewFiles||[]).map(name=>line('本次選取的附件（尚未儲存）',name)),
    ...(isLendingNotice(r)?[line('第26條第3項｜告知紀錄提示',LENDING_CAUTION),
      '<div><strong>出租／出借方告知人紙本簽認（留白）</strong><span style="display:block;min-height:76px">實際告知人親簽：________________　日期時間：________________</span></div>',
      '<div><strong>承租／借用方受告知人紙本簽認（留白）</strong><span style="display:block;min-height:76px">實際受告知人親簽：________________　日期時間：________________</span></div>']:[]),
    '<div><strong>填寫人簽名</strong>'+(imageSource(r.ink)?'<img style="max-height:90px;max-width:100%" src="'+imageSource(r.ink)+'" alt="填寫人簽名">':'<span>草稿未簽認</span>')+'</div>',
    line('審核結果',fieldFormState(r)),line('主管審核備註',r.review),...(paper?[]:[line('主管審核帳號',r.reviewer)]),
    '<div><strong>主管審核簽名</strong>'+(imageSource(r.reviewInk)?'<img style="max-height:90px;max-width:100%" src="'+imageSource(r.reviewInk)+'" alt="主管審核簽名">':'<span>尚未審核</span>')+'</div>',
    ...[...r.attachments,...(r.previewPhotos||[])].filter(x=>typeof x==='string'&&imageSource(x)).map(x=>'<div class="plan-image"><strong>現場佐證照片</strong><img src="'+imageSource(x)+'" alt="現場佐證照片"></div>')];
 }
 async function view(id){const p=getProj(),u=ent.user;try{const r=await getFresh(p,u,id);modal(r.title,'<p>'+esc(fieldFormState(r))+'｜'+esc(r.id)+'</p><article class="permit-sheet">'+content(r).join('')+'</article>'+r.attachments.filter(isWorkPlanPdf).map(x=>button('下載 '+x.name,"workFieldForms.attachment('"+eventArg(id)+"','"+eventArg(x.fileId)+"')")).join(''));}catch(e){showToast(e.message,'error');}}
 async function review(id){
   const p=getProj(),u=ent.user;try{const prior=await getFresh(p,u,id);if(!writable(p)||!isPmOrAdmin(p)||prior.status!=='pending')throw Error('限主管審核待核備紀錄');
   const {d,f}=modal('主管審核｜'+prior.title,'<p class="work-guide-banner">請核對實際內容與原始附件。核備不代表現場安全、法規認證或開工許可。</p><article class="permit-sheet">'+content(prior).join('')+'</article>'+prior.attachments.filter(isWorkPlanPdf).map(x=>button('下載 '+x.name,"workFieldForms.attachment('"+eventArg(id)+"','"+eventArg(x.fileId)+"')")).join('')+'<label>審核結果<select name="result"><option value="">請選擇</option><option value="approved">核備</option><option value="rejected">退回</option></select></label><label>審核意見／退回原因<textarea name="review" maxlength="1500" rows="3"></textarea></label>'+signMarkup('主管審核簽名')+'<button type="submit" class="permit-action primary">確認審核結果</button>');
   const ink=bindInk(f);f.onsubmit=async e=>{e.preventDefault();if(f.inert)return;f.inert=true;try{const data=new FormData(f),status=data.get('result'),review=String(data.get('review')||'').trim();if(!['approved','rejected'].includes(status)||!review)throw Error('請選擇審核結果並說明');const reviewInk=ink(),row={...prior,status,review,reviewInk,reviewer:u.email,formAt:Math.max(Date.now(),prior.formAt+1)};
      await withProject(getDb(),p,async(tx,ref,live)=>{const doc=ref.collection('plans').doc(id),old=(await tx.get(doc)).data();if(!current(p,u)||!isPmOrAdmin(live)||!isFieldRecord(old)||old.status!=='pending'||old.formAt!==prior.formAt)throw Error('表單或權限已變更');tx.set(doc,row);});sync(row,p,u);d.close();showToast('已記錄主管審核結果','success');
   }catch(e){f.querySelector('[role=alert]').textContent=e.message;}finally{f.inert=false;}};
   }catch(e){showToast(e.message,'error');}
 }
 async function attachment(id,fileId){
   const p=getProj(),u=ent.user;try{const r=await getFresh(p,u,id),file=r.attachments.find(x=>isWorkPlanPdf(x)&&x.fileId===fileId),col=getDb().collection('projects').doc(p.id).collection('plans');
    const bytes=await decodeWorkPlanPdf(file,async partId=>{if(!current(p,u))throw Error('帳號或專案已切換');const s=await col.doc(partId).get({source:'server'});if(s.metadata?.fromCache||s.metadata?.hasPendingWrites)throw Error('附件尚未同步');return s.data();});
    if(current(p,u))triggerBlobDownload(new Blob([bytes],{type:'application/pdf'}),file.name);
   }catch(e){showToast(e.message,'error');}
 }
 async function buildFieldFormPdf(r,stillCurrent,preview=false){
   let stage;try{stage=document.createElement('div');stage.className='plan-print';document.body.append(stage);const pages=[];
    const addPage=()=>{const page=document.createElement('section');page.innerHTML='<header>工安表單範本庫｜'+esc(r.projectCode||'')+' '+esc(r.project||'')+'</header><h2>'+esc(r.title)+'（'+esc(fieldFormState(r))+'）</h2>'+(r.status==='draft'?'<p style="font-size:18px;font-weight:800;color:#9a3412">草稿：未簽認、非正式核備</p>':'')+(isLendingNotice(r)?'<p style="font-size:14px;font-weight:750;color:#9a3412">第26條第3項｜非開工許可・系統內部簽名非雙方簽認</p>':'')+'<article class="permit-sheet"></article><footer></footer>';stage.append(page);pages.push(page);return page.querySelector('article');};
    await document.fonts.ready;let sheet=addPage();
    const fits=()=>sheet.offsetHeight<=(isLendingNotice(r)?800:900)&&(!isLendingNotice(r)||sheet.getBoundingClientRect().bottom<=sheet.parentElement.getBoundingClientRect().bottom-74);
    for(const html of content(r,true)){const t=document.createElement('template');t.innerHTML=html;const el=t.content.firstElementChild,span=el.querySelector(':scope > span'),parts=[];
      if(span&&(span.textContent.length>350||(span.textContent.match(/\n/g)||[]).length>14)){let part='',lines=0;const flush=()=>{const b=el.cloneNode(true);b.querySelector('span').textContent=part;if(parts.length)b.querySelector('strong').textContent+='（續）';parts.push(b);part='';lines=0;};for(const ch of span.textContent){if(part.length>=350||lines>=14)flush();part+=ch;if(ch==='\n')lines++;}if(part)flush();}else parts.push(el);
      for(const item of parts){if(!stillCurrent())throw Error('帳號或專案已切換');sheet.append(item);await Promise.all([...item.querySelectorAll('img')].map(img=>img.decode()));if(!fits()){item.remove();sheet=addPage();sheet.append(item);if(!fits())throw Error('單項內容過長');}}
    }
    if(preview){if(!stillCurrent())throw Error('帳號或專案已切換');pages.forEach((section,i)=>section.querySelector('footer').textContent=fieldFormState(r)+'｜A4 預覽｜'+(i+1)+' / '+pages.length+'｜非開工許可');return livePreviewPaperPages(pages);}
    const out=new window.jspdf.jsPDF({unit:'mm',format:'a4'});for(const [i,section] of pages.entries()){section.querySelector('footer').textContent=fieldFormState(r)+'｜'+(i+1)+' / '+pages.length+'｜核備不等於開工許可';const canvas=await html2canvas(section,{scale:1.5,backgroundColor:'#fff',logging:false});if(!stillCurrent())throw Error('帳號或專案已切換');if(i)out.addPage();out.addImage(canvas.toDataURL('image/jpeg',.93),'JPEG',0,0,210,297);canvas.width=canvas.height=0;}
    if(!stillCurrent())throw Error('帳號或專案已切換');return out.output('blob');
   }finally{stage?.remove();}
 }
 async function pdf(id,preview=false){const p=getProj(),u=ent.user;try{const r=await getFresh(p,u,id);if(preview)return openWorkPaperPreview(r.title,valid=>buildFieldFormPdf(r,valid,true),()=>current(p,u),()=>pdf(id));const out=await buildFieldFormPdf(r,()=>current(p,u));if(current(p,u))triggerBlobDownload(out,r.id+'-'+fieldFormState(r)+'.pdf');}catch(e){showToast('PDF 產生失敗：'+e.message,'error');}}
 function search(value){const q=String(value||'').trim().toLowerCase(),cards=[...document.querySelectorAll('.field-form-library .field-form-cards .permit-row')];let n=0;for(const card of cards){card.hidden=!!q&&!card.querySelector('.record-card-copy').textContent.toLowerCase().includes(q);if(!card.hidden)n++;}const count=document.querySelector('[data-field-search-count]');if(count)count.textContent=q?'符合 '+n+' 份範本':'';}
 function entryFromLedger(id){const r=qualificationRows(ent).find(x=>x.id===id);const t=templates().find(x=>x.id===(r?.category==='person'?SITE_PERSON_ENTRY:SITE_MACHINE_ENTRY));if(r&&t)editor(t,null,null,id);}
 function inspectSchedule(id){const r=rows().find(x=>x.id===id&&isSiteSchedule(x)&&x.status==='approved'),t=templates().find(x=>x.id===SITE_INSPECTION_RESULT);if(r&&t)editor(t,null,null,id);}
 return {panel,search,custom,copyFromProject,open,resume,revise,view,review,attachment,pdf,entryFromLedger,inspectSchedule};
}
