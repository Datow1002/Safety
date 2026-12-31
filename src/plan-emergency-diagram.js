// Optional project-specific emergency flow diagram, with editable trade-specific
// scenario question bank. Existing v1 records remain readable and unchanged.
const PLAN_EMERGENCY_START='【緊急應變流程圖 v1】';
const PLAN_EMERGENCY_END='【緊急應變流程圖結束】';
const PLAN_EMERGENCY_START_V2='【緊急應變流程圖 v2】';
const PLAN_EMERGENCY_FIELDS=[
  ['site','現場通報人及電話',64,true,'例：工地主任／工安姓名、實際聯絡電話'],
  ['owner','業主／承攬窗口及電話',64,false,'依本專案通報對象填寫'],
  ['target','內部通知目標時間',30,false,'例如：立即；不得延後救援或法定通報'],
  ['rescue','急救／救援分工',64,true,'依現場編組填負責人與實際處置'],
  ['route','撤離集合點／救援送醫動線',80,true,'實際集合點、救護車進出動線及送醫安排'],
  ['branch','設備／事件／人員處置分工',70,true,'填各類異常處置人員、隔離及救援方式'],
  ['follow','調查改善及回報安排',64,true,'填實際調查人員、改善、回報及複核安排']
];
const PLAN_EMERGENCY_FIELDS_V2=[...PLAN_EMERGENCY_FIELDS,
  ['scenario','工項應變情境與處置要點',600,true,'依本次風險評估增刪、編輯適用情境與處置'],
  ['resources','救援器材、支援及演練安排',160,true,'填實際器材位置、支援窗口及演練或現場驗證規劃；未執行不得聲稱完成']
];
// Original short scenario prompts synthesized from official guidance, not
// copied company procedures or approval criteria. They never fill actual contacts,
// measured values, rescue assignments, or evidence of completed drills.
const PLAN_EMERGENCY_BANK={
  lifting:{title:'吊掛作業',prompts:[
    '吊物墜落、擺動或索具異常：立即停吊、警戒並通知指揮及機具人員。',
    '機具傾斜、支腿／地盤異常：停止作業、撤至安全處，由適任人員評估處置。',
    '夾壓、打擊或觸電：禁止進入未隔離危區，聯絡救援及權責人員。']},
  confined:{title:'局限空間作業',prompts:[
    '缺氧、有害氣體或監測警報：停止進入並立即撤離、清點人員。',
    '人員失聯、昏迷或受困：禁止未受訓者擅入，啟動既定救援及外部支援。',
    '通風／監視聯繫失效：維持入口管制，依現場程序重新評估。']},
  height:{title:'高處作業',prompts:[
    '墜落或人員懸吊受困：停止作業、隔離下方，啟動預先規劃之專業救援。',
    '架台、護欄或防墜設備異常：撤離危險區，由適任人員檢查。',
    '強風、雷雨或落物危害：停止暴露作業及下方通行，依現場條件處置。']},
  hotwork:{title:'動火作業',prompts:[
    '冒煙、火警或火花引燃：停止動火、示警並啟動工地火災應變。',
    '可燃氣體警報、氣瓶或管路異常：撤離危區，通知權責人員安全隔離。',
    '火勢失控或有人受傷：撤離、清點並聯絡外部消防救護，禁止冒險處置。']},
  'panel-loto':{title:'停送電／能源隔離作業',prompts:[
    '感電、電弧或設備意外啟動：停止作業、退避，通知授權人員隔離能源。',
    '壓力、熱能或殘留能源釋放：隔離危區，禁止接觸未確認安全之設備。',
    '隔離失效或標示異常：維持停工，依既定程序核對，未經確認禁止復電。']},
  excavation:{title:'開挖作業',prompts:[
    '崩塌、裂縫、支撐異常：立即撤離開挖區，禁止擅自入坑搶救。',
    '湧水、豪雨或地盤變位：停止作業、清點人員，通知專業人員評估。',
    '地下管線受損、漏氣或觸電：撤離警戒，聯絡管線權責單位與救援。']},
  moving:{title:'大型設備搬運及定位',prompts:[
    '設備偏移、傾倒或頂升異常：停止移運、撤離可能傾倒範圍。',
    '夾壓、拖拉或機具故障：隔離危區，依適任人員指揮及救援程序處置。',
    '地面、樓板或路徑條件異常：停工並由權責人員核對支承、動線與重啟條件。']},
  collapse:{title:'倒塌／崩塌',prompts:[
    '構件變形、支承異常或倒塌危害：停止作業、撤離並管制現場。',
    '人員受困：禁止冒險進入不穩定區域，由專業救援與權責人員處置。']},
  water:{title:'溺水／水域',prompts:[
    '落水、急流或水位突變：停止作業、示警並聯絡救援，禁止盲目下水。',
    '人員失聯或受困：依既定水域救援計畫、清點並請求外部支援。']},
  generic:{title:'自主風險評估',prompts:[
    '依已辨識的緊急情境立即停工、警戒及撤離，啟動對應救援。',
    '事故或異常情形未排除：維持管制，依權責確認後續處置與復工。']}
};
const PLAN_EMERGENCY_REFERENCES=[
  ['職安署緊急應變措施指引（115.10.27）','https://www.osha.gov.tw/48110/48417/48423/214855/post'],
  ['台積電承攬商環安衛藍皮書 2025','https://esg.tsmc.com.tw/zh-Hant/file/public/ESH_Contractors_BlueBook_c.pdf'],
  ['中鼎工程 2022 永續報告','https://www.ctci.com/WWW/ESG/2022-ESG-C.pdf#page=160'],
  ['中華工程安衛與環保','https://www.bes.com.tw/environment.php'],
  ['水利署施工規範職業安全衛生','https://www.wra.gov.tw/wralaw/Law_Content.aspx?n=9334&s=10178&sms=9191']
];
function planEmergencyTemplate(type,presets=[]){
  if(type!=='article213')return PLAN_EMERGENCY_BANK[type]||null;
  const groups=new Set();
  for(const p of Array.isArray(presets)?presets:[]){
    const g=typeof p==='object'?p.group:null,id=typeof p==='object'?p.id:null;
    if(g==='fall')groups.add('height');
    if(g==='collapse')groups.add(id==='deep-excavation'?'excavation':'collapse');
    if(g==='fire')groups.add('hotwork');
    if(g==='confined'||id==='confined-space')groups.add('confined');
    if(g==='water')groups.add('water');
    if(['tower-crane','derrick-assembly'].includes(id))groups.add('lifting');
  }
  if(!groups.size)groups.add('generic');
  const chosen=[...groups].map(key=>PLAN_EMERGENCY_BANK[key]);
  return {title:'自主風險評估｜'+chosen.map(x=>x.title).join('、'),prompts:[...new Set(chosen.flatMap(x=>x.prompts))]};
}
function planEmergencyVersionFields(version){return version===2?PLAN_EMERGENCY_FIELDS_V2:PLAN_EMERGENCY_FIELDS;}
const PLAN_EMERGENCY_LEGAL='死亡、罹災三人以上、罹災一人以上且經醫療機構診斷需住院治療，或中央主管機關指定之職災，雇主應自明知或可得而知起八小時內向轄區勞動檢查機構通報。除必要急救、搶救外，法定通報災害未經司法機關或勞檢機構許可，不得移動或破壞現場。';
function planEmergencyParse(value){
  const raw=String(value??'').replace(/\r\n/g,'\n'),lines=raw.split('\n');
  const marks=lines.map((line,i)=>[line,i]).filter(([line])=>[PLAN_EMERGENCY_START,PLAN_EMERGENCY_START_V2].includes(line));
  if(marks.length!==1)return null;
  const [marker,first]=marks[0],version=marker===PLAN_EMERGENCY_START_V2?2:1,fields=planEmergencyVersionFields(version);
  const last=first+fields.length+1;
  if(lines[last]!==PLAN_EMERGENCY_END||last!==lines.lastIndexOf(PLAN_EMERGENCY_END))return null;
  const data={};
  for(let i=0;i<fields.length;i++){
    const [key,label,max]=fields[i],prefix=label+'：',line=lines[first+i+1]||'';
    if(!line.startsWith(prefix)||line.slice(prefix.length).length>max)return null;
    data[key]=line.slice(prefix.length);
  }
  const before=lines.slice(0,first).join('\n'),after=lines.slice(last+1).join('\n');
  const manual=before.replace(/\n$/,'')+(after?(before?'\n':'')+after:'');
  return {manual,data,version};
}
function planEmergencySerialize(manual,data,version=Object.hasOwn(data,'scenario')?2:1){
  const clean=String(manual??'').replace(/\r\n/g,'\n');
  const block=[version===2?PLAN_EMERGENCY_START_V2:PLAN_EMERGENCY_START,...planEmergencyVersionFields(version).map(([key,label])=>
    label+'：'+String(data[key]??'').replace(/\r?\n|\r/g,key==='scenario'?'；':' ')),PLAN_EMERGENCY_END].join('\n');
  return clean?clean+'\n\n'+block:block;
}
function validatePlanEmergencyTemplate(value){
  const parsed=planEmergencyParse(value);
  if(!parsed&&String(value??'').split(/\r?\n/).includes(PLAN_EMERGENCY_START_V2))throw Error('緊急應變套版格式不完整，請重新套用或整理內容。');
  if(!parsed||parsed.version!==2)return;
  const missing=PLAN_EMERGENCY_FIELDS_V2.filter(([key,, ,required])=>required&&!parsed.data[key]?.trim());
  if(missing.length)throw Error('請填寫緊急應變實際資料：'+missing.map(x=>x[1]).join('、'));
}
function bindPlanEmergencyDiagram(form,type='',presets=[],ctx={}){
  const raw=form.elements.emergency;
  if(!raw||raw.dataset.planEmergencyBound)return;
  raw.dataset.planEmergencyBound='true';
  const original=raw.closest('label'),max=raw.maxLength>0?raw.maxLength:650,template=planEmergencyTemplate(type,presets);
  if(!original)return;
  const hasProjectCtx=!!(ctx?.project?.id && ctx?.user?.uid && typeof getProjectEmergencyBaseline==='function');
  const wrap=document.createElement('div');
  wrap.className='work-equipment-editor';
  wrap.dataset.planEmergencyEditor='true';
  wrap.style.cssText='border:1px solid #c9dce5;border-radius:10px;padding:12px;margin:10px 0 14px;min-width:0';
  const toggleLabel=template?'帶入本工項流程圖及題庫':'加入通用流程圖';
  const presetBar=hasProjectCtx?'<div class="plan-quick-bar" style="margin-bottom:8px"><span class="plan-quick-label">本專案常用應變底稿（聯絡人／集合點／救援動線，免重複輸入）：</span><button type="button" class="plan-chip" data-plan-emergency-load-preset>帶入本專案應變底稿</button><button type="button" class="plan-chip" data-plan-emergency-save-preset>存為本專案常用底稿</button></div>':'';
  const bank=template?'<details class="risk-matrix-guide" data-plan-emergency-bank><summary>查看／選擇 '+escapeHtml(template.title)+' 應變題庫</summary><p class="text-xs">按本次風險評估選擇，帶入後仍可自由編輯情境及處置文字。</p>'+template.prompts.map((text,i)=>'<label class="permit-check"><input type="checkbox" data-plan-emergency-prompt="'+i+'" checked> '+escapeHtml(text)+'</label>').join('')+'<p><button type="button" class="permit-action" data-plan-emergency-apply>帶入選定題庫</button></p><details><summary>套版參考來源（非原廠／業主核准）</summary>'+PLAN_EMERGENCY_REFERENCES.map(([name,url])=>'<p><a href="'+escapeHtml(url)+'" target="_blank" rel="noopener noreferrer">'+escapeHtml(name)+'</a></p>').join('')+'</details></details>':'';
  wrap.innerHTML='<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap"><strong>'+escapeHtml(template?template.title+'｜專屬緊急應變流程':'緊急應變與事故通報流程圖（選用）')+'</strong><button type="button" class="permit-action primary" data-plan-emergency-toggle>'+escapeHtml(toggleLabel)+'</button></div>'
    +'<small style="display:block;color:#50677b;margin:6px 0">套用後自動更新緊急應變欄位及 A4；實際人員、電話、動線、器材與演練安排仍須填寫。原手寫內容會保留；範本不取代現場應變計畫或法定通報。</small>'+bank
    +'<div data-plan-emergency-controls hidden>'+presetBar+'<div class="permit-grid">'
    +PLAN_EMERGENCY_FIELDS_V2.map(([key,label,limit,required,hint])=>'<label data-plan-emergency-label="'+key+'"'+(['scenario','resources'].includes(key)?' class="work-field-long"':'')+'>'+escapeHtml(label)+(required?'（必填）':'（選填）')+(['scenario','resources'].includes(key)?'<textarea rows="3" data-plan-emergency-field="'+key+'" maxlength="'+limit+'" placeholder="'+escapeHtml(hint)+'"></textarea>':'<input type="text" data-plan-emergency-field="'+key+'" maxlength="'+limit+'" placeholder="'+escapeHtml(hint)+'">')+'</label>').join('')
    +'</div><label>補充緊急應變說明（保留原文字）<textarea rows="3" data-plan-emergency-manual></textarea></label>'
    +'<p style="font-size:12px;color:#50677b">固定流程：立即停止危險作業、急救、警戒與必要疏散；內部通報同步進行，不得延誤救援。法定通報另依 <a href="https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=N0060001" target="_blank" rel="noopener noreferrer">職業安全衛生法第37條</a> 及 <a href="https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=N0060002" target="_blank" rel="noopener noreferrer">施行細則</a> 辦理。</p></div>'
    +'<p role="status" aria-live="polite" style="font-size:12px;color:#50677b;margin:6px 0 0" data-plan-emergency-status></p>';
  original.after(wrap);
  const toggle=wrap.querySelector('[data-plan-emergency-toggle]'),controls=wrap.querySelector('[data-plan-emergency-controls]'),
    manual=wrap.querySelector('[data-plan-emergency-manual]'),status=wrap.querySelector('[data-plan-emergency-status]');
  const fields=Object.fromEntries([...wrap.querySelectorAll('[data-plan-emergency-field]')].map(el=>[el.dataset.planEmergencyField,el]));
  const oldDisplay=original.style.display;
  let active=false,syncing=false,accepted=null,version=1;
  const selectedPrompts=()=>template?Array.from(wrap.querySelectorAll('[data-plan-emergency-prompt]:checked')).map(el=>template.prompts[Number(el.dataset.planEmergencyPrompt)]).filter(Boolean).join('；'):'';
  const currentData=()=>Object.fromEntries(planEmergencyVersionFields(version).map(([key])=>[key,key==='scenario'?fields[key].value.replace(/\r?\n|\r/g,'；'):fields[key].value]));
  function show(parsed){
    active=!!parsed;version=parsed?.version||1;controls.hidden=!active;controls.style.display=active?'':'none';
    original.style.display=active?'none':oldDisplay;
    toggle.textContent=active?'移除流程圖（保留補充說明）':toggleLabel;
    toggle.setAttribute('aria-expanded',String(active));
    const applicable=new Set(planEmergencyVersionFields(version).map(([key])=>key));
    for(const [key,,limit,required] of PLAN_EMERGENCY_FIELDS_V2){
      const visible=active&&applicable.has(key),label=wrap.querySelector('[data-plan-emergency-label="'+key+'"]');
      if(label){label.hidden=!visible;label.style.display=visible?'':'none';}
      fields[key].required=visible&&required;fields[key].disabled=!visible;
      fields[key].value=key==='scenario'?(parsed?.data[key]||'').replace(/；/g,'\n'):parsed?.data[key]||'';fields[key].maxLength=limit;
    }
    if(parsed?.version===2&&template)wrap.querySelectorAll('[data-plan-emergency-prompt]').forEach(el=>{el.checked=parsed.data.scenario.includes(template.prompts[Number(el.dataset.planEmergencyPrompt)]);});
    manual.disabled=!active;manual.value=parsed?.manual||'';
    accepted=parsed;
    if(active){
      const blockLength=planEmergencySerialize('',parsed.data,version).length;
      manual.maxLength=Math.max(0,max-blockLength-2);
      status.textContent='已加入流程圖｜原緊急應變欄位 '+raw.value.length+'／'+max+' 字。請核對實際人員、電話及動線後送審。';
    }else status.textContent='';
  }
  function write(value){
    syncing=true;
    try{raw.value=value;raw.dispatchEvent(new Event('input',{bubbles:true}));}
    finally{syncing=false;}
  }
  const sync=()=>{
    if(!active||form.inert)return;
    const data=currentData(),text=planEmergencySerialize(manual.value,data,version);
    if(text.length>max||!planEmergencyParse(text)){
      // Never let an oversize or marker-like input silently destroy stored text.
      if(accepted)show(accepted);
      status.textContent='未更新：欄位超過 '+max+' 字或包含流程圖保留標記。請精簡或調整內容。';
      return;
    }
    write(text);accepted=planEmergencyParse(text);
    manual.maxLength=Math.max(0,max-planEmergencySerialize('',data,version).length-2);
    status.textContent='流程圖已更新｜'+text.length+'／'+max+' 字，請依實際現場確認。';
  };
  controls.addEventListener('input',sync);
  toggle.addEventListener('click',()=>{
    if(form.inert)return;
    const parsed=planEmergencyParse(raw.value);
    if(parsed){
      if(Object.values(parsed.data).some(v=>v.trim())&&!confirm('移除本流程圖及其已填流程資料？原補充說明仍會保留。'))return;
      write(parsed.manual);show(null);status.textContent='流程圖已移除，補充說明已保留。';return;
    }
    const startVersion=template?2:1,data=Object.fromEntries(planEmergencyVersionFields(startVersion).map(([key])=>[key,'']));
    if(template){data.scenario=selectedPrompts();if(!data.scenario){status.textContent='請先選擇適用題庫。';return;}}
    const text=planEmergencySerialize(raw.value,data,startVersion),next=planEmergencyParse(text);
    if(text.length>max||!next){
      status.textContent='尚未加入：原內容過長或含流程圖保留標記。請先整理原欄位，總長度須不超過 '+max+' 字。';return;
    }
    write(text);show(next);fields.site.focus();
  });
  wrap.querySelector('[data-plan-emergency-apply]')?.addEventListener('click',()=>{
    if(form.inert)return;
    if(!active){toggle.click();return;}
    const scenario=selectedPrompts();if(!scenario){status.textContent='請先選擇適用題庫。';return;}
    const old=currentData();
    if(old.scenario?.trim()&&old.scenario!==scenario&&!confirm('以選定題庫取代目前應變情境文字？其他已填資料不變。'))return;
    const data={...old,scenario,resources:old.resources||''},text=planEmergencySerialize(manual.value,data,2),next=planEmergencyParse(text);
    if(text.length>max||!next){status.textContent='未帶入：內容超過欄位容量或格式不符，原資料完整保留。';return;}
    write(text);show(next);status.textContent='已導入題庫，請依現場編輯並填寫實際應變資料。';fields.scenario.focus();
  });
  wrap.querySelector('[data-plan-emergency-load-preset]')?.addEventListener('click',()=>{
    if(form.inert||!active||!hasProjectCtx||ctx.ent?.user?.uid!==ctx.user?.uid||ctx.ent?.user?.email!==ctx.user?.email||ctx.ent?.selectedProjectId!==ctx.project?.id||window.switchingWorkspace)return;
    const baseline=getProjectEmergencyBaseline(ctx.project,ctx.user,ctx.ent);
    if(!baseline){status.textContent='本專案尚無可帶入的應變底稿；填完後可按「存為本專案常用底稿」。';return;}
    const keys=['site','owner','target','rescue','route','branch','follow',...(version===2?['resources']:[])];
    const hasExisting=keys.some(k=>fields[k]?.value.trim());
    if(hasExisting&&!confirm('從「'+baseline.label+'」帶入聯絡與動線資料，將覆蓋目前已填的應變欄位？'))return;
    const nextData={...currentData()};
    for(const k of keys){
      if(baseline.data[k]){
        const limit=fields[k]?.maxLength>0?fields[k].maxLength:160;
        nextData[k]=String(baseline.data[k]).slice(0,limit);
      }
    }
    const text=planEmergencySerialize(manual.value,nextData,version),next=planEmergencyParse(text);
    if(text.length>max||!next){status.textContent='未帶入：合併後超過字數上限，原內容保留。';return;}
    write(text);show(next);status.textContent='已從「'+baseline.label+'」帶入聯絡與動線底稿，請確認本次有無異動。';
  });
  wrap.querySelector('[data-plan-emergency-save-preset]')?.addEventListener('click',()=>{
    if(form.inert||!active||!hasProjectCtx||ctx.ent?.user?.uid!==ctx.user?.uid||ctx.ent?.user?.email!==ctx.user?.email||ctx.ent?.selectedProjectId!==ctx.project?.id||window.switchingWorkspace)return;
    const ok=saveProjectEmergencyBaseline(ctx.project,ctx.user,currentData());
    status.textContent=ok?'已存為本專案常用應變底稿，下次在本專案新開計畫可一鍵帶入。':'請先填寫至少一項聯絡或動線欄位再儲存底稿。';
  });
  // Importing a different approved source or editing the raw field must keep
  // the optional editor synchronized, without modifying the imported data.
  const reload=()=>{if(!syncing)show(planEmergencyParse(raw.value));};
  raw.addEventListener('input',reload);raw.addEventListener('change',reload);
  show(planEmergencyParse(raw.value));
}

function planEmergencyDiagramRows(row){
  const esc=escapeHtml,parsed=planEmergencyParse(row?.emergency);
  const line=(label,value)=>'<div><strong>'+esc(label)+'</strong><span>'+esc(value??'')+'</span></div>';
  if(!parsed)return [line('緊急應變',row?.emergency)];
  const d=parsed.data,filled=(key)=>d[key]?.trim()?esc(d[key]):'<span style="color:#9b3d17">尚待確認</span>';
  const card=(title,content,alert=false)=>'<div style="border:1px solid '+(alert?'#d49a70':'#b8ced8')+';border-radius:8px;background:'+(alert?'#fff5e8':'#f3f8fa')+';padding:9px 11px;min-width:0;overflow-wrap:anywhere"><div style="font-weight:700;color:'+(alert?'#873619':'#123f53')+';margin-bottom:3px">'+title+'</div><div style="font-size:13px;line-height:1.42;white-space:normal">'+content+'</div></div>';
  const duo=(left,right)=>'<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;align-items:stretch">'+left+right+'</div>';
  const arrow='<div aria-hidden="true" style="text-align:center;height:20px;line-height:20px;color:#006b61;font-size:17px;font-weight:700">↓</div>';
  const split='<div aria-hidden="true" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));text-align:center;height:20px;line-height:20px;color:#006b61;font-size:17px;font-weight:700"><div>↓</div><div>↓</div></div>';
  const flow='<div class="plan-image" data-plan-emergency-diagram style="display:block"><strong>緊急應變與事故通報流程圖</strong><div style="padding:9px 10px;line-height:1.4;white-space:normal;font-size:13px">'
    +card('01｜事故發現・立即停止危險作業','發現事故或立即危險時，先停止作業、通知周遭人員、啟動緊急應變。需要時立即撥 119；不得等待內部通報。',true)+split
    +duo(card('02｜急救、搶救與現場管制','救援分工：'+filled('rescue')+'<br>撤離及送醫動線：'+filled('route')),card('03｜同步通知負責人／工安','現場：'+filled('site')+'<br>業主／承攬：'+filled('owner')+'<br>內部目標：'+(d.target?.trim()?filled('target'):'立即通知（實際目標待填）')+'<br>不得延誤救援或法定通報。'))+split
    +duo(card('04｜依事故類別啟動應變',(parsed.version===2?'依前列工項情境與處置要點啟動，':'')+'人員、設備及事件之實際分工：'+filled('branch')),card('05｜法定通報・同步確認',esc(PLAN_EMERGENCY_LEGAL),true))+split
    +card('06｜調查、回報及改善複核','會同勞工代表調查、分析並作成紀錄。實際安排：'+filled('follow')+'<br>須依現場改善及適用核准程序確認復工條件，不代表已通報或准予復工。')
    +'<div style="margin-top:8px;color:#50677b;font-size:11px;line-height:1.4">法源：職業安全衛生法第37條、施行細則相關規定。流程圖為作業計畫附圖，須依實際工地、人員、聯絡電話及救援動線核對。</div></div></div>';
  return [...(parsed.manual.trim()?[line('補充緊急應變說明',parsed.manual)]:[]),...(parsed.version===2?[
    line('工項應變情境與處置要點（依現場確認）',(d.scenario||'尚待確認').replace(/；/g,'；\n')),
    line('救援器材、支援及演練安排',d.resources||'尚待確認'),
    line('套版版次與參考', 'SafeSite 工項應變套版 v2｜職安署緊急應變措施指引（115.10.27）、台積電承攬商環安衛藍皮書 2025、中鼎／中工公開安衛資料。依實際工程調整，非主管機關或業主核准。')
  ]:[]),flow];
}
