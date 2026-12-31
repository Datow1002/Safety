// Optional project-specific emergency flow diagram. Only the existing emergency
// text field is stored; no new document properties or invented contacts.
const PLAN_EMERGENCY_START='【緊急應變流程圖 v1】';
const PLAN_EMERGENCY_END='【緊急應變流程圖結束】';
const PLAN_EMERGENCY_FIELDS=[
  ['site','現場通報人及電話',64,true,'例：工地主任／工安姓名、實際聯絡電話'],
  ['owner','業主／承攬窗口及電話',64,false,'依本專案通報對象填寫'],
  ['target','內部通知目標時間',30,false,'例如：立即；不得延後救援或法定通報'],
  ['rescue','急救／救援分工',64,true,'依現場編組填負責人與實際處置'],
  ['route','撤離集合點／救援送醫動線',80,true,'實際集合點、救護車進出動線及送醫安排'],
  ['branch','設備／事件／人員處置分工',70,true,'填各類異常處置人員、隔離及救援方式'],
  ['follow','調查改善及回報安排',64,true,'填實際調查人員、改善、回報及複核安排']
];
const PLAN_EMERGENCY_LEGAL='死亡、罹災三人以上、罹災一人以上且經醫療機構診斷需住院治療，或中央主管機關指定之職災，雇主應自明知或可得而知起八小時內向轄區勞動檢查機構通報。除必要急救、搶救外，法定通報災害未經司法機關或勞檢機構許可，不得移動或破壞現場。';
function planEmergencyParse(value){
  const raw=String(value??'').replace(/\r\n/g,'\n');
  const lines=raw.split('\n'), first=lines.indexOf(PLAN_EMERGENCY_START);
  if(first<0||first!==lines.lastIndexOf(PLAN_EMERGENCY_START))return null;
  const last=first+PLAN_EMERGENCY_FIELDS.length+1;
  if(lines[last]!==PLAN_EMERGENCY_END||last!==lines.lastIndexOf(PLAN_EMERGENCY_END))return null;
  const data={};
  for(let i=0;i<PLAN_EMERGENCY_FIELDS.length;i++){
    const [key,label,max]=PLAN_EMERGENCY_FIELDS[i],prefix=label+'：',line=lines[first+i+1]||'';
    if(!line.startsWith(prefix)||line.slice(prefix.length).length>max)return null;
    data[key]=line.slice(prefix.length);
  }
  // Remove the separator added for a generated block; any other text survives.
  const before=lines.slice(0,first).join('\n'),after=lines.slice(last+1).join('\n');
  const manual=before.replace(/\n$/,'')+(after?(before?'\n':'')+after:'');
  return {manual,data};
}
function planEmergencySerialize(manual,data){
  const clean=String(manual??'').replace(/\r\n/g,'\n');
  const block=[PLAN_EMERGENCY_START,...PLAN_EMERGENCY_FIELDS.map(([key,label])=>
    label+'：'+String(data[key]??'').replace(/[\r\n]/g,' ')),PLAN_EMERGENCY_END].join('\n');
  return clean?clean+'\n\n'+block:block;
}
function bindPlanEmergencyDiagram(form){
  const raw=form.elements.emergency;
  if(!raw||raw.dataset.planEmergencyBound)return;
  raw.dataset.planEmergencyBound='true';
  const original=raw.closest('label'),max=raw.maxLength>0?raw.maxLength:650;
  if(!original)return;
  const wrap=document.createElement('div');
  wrap.className='work-equipment-editor';
  wrap.dataset.planEmergencyEditor='true';
  wrap.style.cssText='border:1px solid #c9dce5;border-radius:10px;padding:12px;margin:10px 0 14px;min-width:0';
  wrap.innerHTML='<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap"><strong>緊急應變與事故通報流程圖（選用）</strong><button type="button" class="permit-action" data-plan-emergency-toggle>加入通用流程圖</button></div>'
    +'<small style="display:block;color:#50677b;margin:6px 0">可依實際工程填寫，套用後自動更新原緊急應變欄位及 A4。原手寫內容會保留；本圖不取代實際應變計畫或法定通報。</small>'
    +'<div data-plan-emergency-controls hidden><div class="permit-grid">'
    +PLAN_EMERGENCY_FIELDS.map(([key,label,limit,required,hint])=>'<label>'+escapeHtml(label)+(required?'（必填）':'（選填）')+'<input type="text" data-plan-emergency-field="'+key+'" maxlength="'+limit+'" placeholder="'+escapeHtml(hint)+'"></label>').join('')
    +'</div><label>補充緊急應變說明（保留原文字）<textarea rows="3" data-plan-emergency-manual></textarea></label>'
    +'<p style="font-size:12px;color:#50677b">固定流程：立即停止危險作業、急救、警戒與必要疏散；內部通報同步進行，不得延誤救援。法定通報另依 <a href="https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=N0060001" target="_blank" rel="noopener noreferrer">職業安全衛生法第37條</a> 及 <a href="https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=N0060002" target="_blank" rel="noopener noreferrer">施行細則</a> 辦理。</p></div>'
    +'<p role="status" aria-live="polite" style="font-size:12px;color:#50677b;margin:6px 0 0" data-plan-emergency-status></p>';
  original.after(wrap);
  const toggle=wrap.querySelector('[data-plan-emergency-toggle]'),controls=wrap.querySelector('[data-plan-emergency-controls]'),
    manual=wrap.querySelector('[data-plan-emergency-manual]'),status=wrap.querySelector('[data-plan-emergency-status]');
  const fields=Object.fromEntries([...wrap.querySelectorAll('[data-plan-emergency-field]')].map(el=>[el.dataset.planEmergencyField,el]));
  const oldDisplay=original.style.display;
  let active=false,syncing=false,accepted=null;
  const currentData=()=>Object.fromEntries(Object.entries(fields).map(([key,el])=>[key,el.value]));
  function show(parsed){
    active=!!parsed;controls.hidden=!active;controls.style.display=active?'':'none';
    original.style.display=active?'none':oldDisplay;
    toggle.textContent=active?'移除流程圖（保留補充說明）':'加入通用流程圖';
    toggle.setAttribute('aria-expanded',String(active));
    for(const [key,,limit,required] of PLAN_EMERGENCY_FIELDS){
      fields[key].required=active&&required;fields[key].disabled=!active;
      fields[key].value=parsed?.data[key]||'';fields[key].maxLength=limit;
    }
    manual.disabled=!active;manual.value=parsed?.manual||'';
    accepted=parsed;
    if(active){
      const blockLength=planEmergencySerialize('',parsed.data).length;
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
    const data=currentData(),text=planEmergencySerialize(manual.value,data);
    if(text.length>max||!planEmergencyParse(text)){
      // Never let an oversize or marker-like input silently destroy stored text.
      if(accepted)show(accepted);
      status.textContent='未更新：欄位超過 '+max+' 字或包含流程圖保留標記。請精簡或調整內容。';
      return;
    }
    write(text);accepted=planEmergencyParse(text);
    manual.maxLength=Math.max(0,max-planEmergencySerialize('',data).length-2);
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
    const data=Object.fromEntries(PLAN_EMERGENCY_FIELDS.map(([key])=>[key,'']));
    const text=planEmergencySerialize(raw.value,data),next=planEmergencyParse(text);
    if(text.length>max||!next){
      status.textContent='尚未加入：原內容過長或含流程圖保留標記。請先整理原欄位，總長度須不超過 '+max+' 字。';return;
    }
    write(text);show(next);fields.site.focus();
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
    +duo(card('04｜依事故類別啟動應變','人員、設備及事件之處置分工：'+filled('branch')),card('05｜法定通報・同步確認',esc(PLAN_EMERGENCY_LEGAL),true))+split
    +card('06｜調查、回報及改善複核','會同勞工代表調查、分析並作成紀錄。實際安排：'+filled('follow')+'<br>須依現場改善及適用核准程序確認復工條件，不代表已通報或准予復工。')
    +'<div style="margin-top:8px;color:#50677b;font-size:11px;line-height:1.4">法源：職業安全衛生法第37條、施行細則相關規定。流程圖為作業計畫附圖，須依實際工地、人員、聯絡電話及救援動線核對。</div></div></div>';
  return [...(parsed.manual.trim()?[line('補充緊急應變說明',parsed.manual)]:[]),flow];
}
