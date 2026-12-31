// Optional planning-only crane illustration. Supplementary rows use an existing
// machine ID; they never populate or modify actual capacity, rigging, or permit data.
const PLAN_CRANE_KEYS = {
  enabled:'cranePlanningEnabledV1', tonnage:'cranePlanningTonnageV1', scope:'cranePlanningScopeV1',
  radius:'cranePlanningRadiusV1', height:'cranePlanningHeightV1'
};
const PLAN_CRANE_LABELS = {
  enabled:'通用作業範圍示意（非荷重表）', tonnage:'概估吊車噸級（t）', scope:'預計施工範圍／吊運區域',
  radius:'概估水平作業半徑（m，選填）', height:'概估吊升高度（m，選填）'
};
function isPlanCranePlanningDetail(row){
  return row?.section==='machines' && /^M[0-9]{2,4}$/.test(row.id||'') &&
    Object.values(PLAN_CRANE_KEYS).includes(row.key);
}
function planCranePlanningGroups(details){
  const machines=new Map(),groups=new Map();
  for(const row of Array.isArray(details)?details:[]){
    if(row?.section==='machines'&&row.key==='name'&&/^M[0-9]{2,4}$/.test(row.id||'')&&!machines.has(row.id))machines.set(row.id,String(row.value??''));
    if(!isPlanCranePlanningDetail(row)||typeof row.value!=='string')continue;
    const field=Object.keys(PLAN_CRANE_KEYS).find(key=>PLAN_CRANE_KEYS[key]===row.key);
    if(!groups.has(row.id))groups.set(row.id,{});
    const group=groups.get(row.id);
    if(!Object.hasOwn(group,field))group[field]=row.value.slice(0,field==='scope'?180:32);
  }
  return new Map([...groups].filter(([id,group])=>machines.has(id)&&group.enabled==='1')
    .map(([id,group])=>[id,{...group,name:machines.get(id)}]));
}
function planCraneNumeric(value){
  const text=String(value??'').trim();
  if(!text||text.length>20||!/^\d+(?:\.\d+)?$/.test(text))return '';
  const n=Number(text);
  return Number.isFinite(n)&&n>0&&n<=99999?text:'';
}
function bindPlanCraneDiagram(form,previous){
  const transport=form.querySelector('[data-work-transport-type="lifting"]');
  if(!transport||form.querySelector('[data-plan-crane-editor]'))return;
  const initial=planCranePlanningGroups(previous?.details||[]);
  const panel=document.createElement('section');
  panel.className='work-transport-section';panel.dataset.planCraneEditor='';
  panel.innerHTML='<div class="work-transport-guide"><strong>吊車作業範圍通用示意圖（選用）</strong><p>填寫概略吊車噸級及預計施工範圍即可生成規劃示意；半徑、吊升高度可選填。圖形不按比例、不含荷重曲線或能力判定，不是原廠荷重表、配置圖或開工許可。</p><p>仍須另依實際機型、原廠荷重表及適用工況（臂長、半徑、支腿／地盤、實際吊重等）完成原有明細、配置圖及查核。</p></div><div data-plan-crane-list></div>';
  transport.after(panel);
  const list=panel.querySelector('[data-plan-crane-list]');
  const machineCards=()=>[...transport.querySelectorAll('[data-transport-card="machines"]')].filter(c=>/^M[0-9]{2,4}$/.test(c.dataset.transportId||''));
  const editorFor=id=>[...list.children].find(c=>c.dataset.planCraneMachine===id);
  const getValues=card=>Object.fromEntries([...card.querySelectorAll('[data-plan-crane-input]')].map(el=>[el.dataset.planCraneInput,el.value]));
  const setEnabled=(card,enabled,values={})=>{
    const area=card.querySelector('[data-plan-crane-fields]'),button=card.querySelector('[data-plan-crane-toggle]');
    card.dataset.planCraneEnabled=enabled?'1':'0';
    button.textContent=enabled?'移除通用示意圖':'加入通用示意圖';button.setAttribute('aria-expanded',String(enabled));
    if(!enabled){area.replaceChildren();return;}
    const num=(key,required=false)=>'<label class="work-guided-label">'+escapeHtml(PLAN_CRANE_LABELS[key])+'<input data-plan-crane-input="'+key+'" name="planCrane'+card.dataset.planCraneMachine+key+'" type="number" inputmode="decimal" min="0.001" max="99999" step="any" '+(required?'required ':'')+'placeholder="'+(key==='tonnage'?'例：50':'非實際值可留白')+'"></label>';
    area.innerHTML='<div class="permit-grid">'+num('tonnage',true)+
      '<label class="work-guided-label work-field-long">'+escapeHtml(PLAN_CRANE_LABELS.scope)+'<textarea data-plan-crane-input="scope" name="planCrane'+card.dataset.planCraneMachine+'scope" required maxlength="180" rows="2" placeholder="例：A區設備吊運，由卸貨區至預計安置點"></textarea></label>'+
      num('radius')+num('height')+'</div><p class="text-xs">此處數值為概估，不會帶入既有工況半徑、額定荷重或安全判定。</p>';
    for(const el of area.querySelectorAll('[data-plan-crane-input]')){
      const value=values[el.dataset.planCraneInput]||'';
      el.value=el.dataset.planCraneInput==='scope'?String(value).slice(0,180):planCraneNumeric(value);
    }
  };
  const refresh=()=>{
    const cards=machineCards(),ids=new Set(cards.map(c=>c.dataset.transportId));
    for(const existing of [...list.children])if(!ids.has(existing.dataset.planCraneMachine))existing.remove();
    for(const machine of cards){
      const id=machine.dataset.transportId;
      let card=editorFor(id);
      if(!card){
        card=document.createElement('div');card.className='work-transport-card';
        card.dataset.planCraneMachine=id;card.innerHTML='<div class="work-transport-body"><div class="work-transport-bar"><strong data-plan-crane-name></strong><button type="button" class="permit-action" data-plan-crane-toggle></button></div><div data-plan-crane-fields></div></div>';
        list.append(card);
        const old=initial.get(id);
        setEnabled(card,!!old,old||{});
        card.querySelector('[data-plan-crane-toggle]').onclick=()=>{
          const on=card.dataset.planCraneEnabled==='1';
          if(on&&Object.values(getValues(card)).some(v=>v.trim())&&!confirm('移除此機具通用作業範圍示意及其規劃資料？原機具、工況明細及配置圖不受影響。'))return;
          setEnabled(card,!on);
          form.dispatchEvent(new Event('input',{bubbles:true}));
        };
      }
      const heading=machine.querySelector('[data-transport-heading]')?.textContent||id;
      const el=card.querySelector('[data-plan-crane-name]');
      if(el.textContent!==heading)el.textContent=heading;
    }
  };
  refresh();
  const machineList=transport.querySelector('[data-transport-section="machines"] [data-transport-list]');
  const observer=new MutationObserver(refresh);
  if(machineList)observer.observe(machineList,{childList:true});
  form.addEventListener('work-equipment-added',refresh);
  transport.addEventListener('input',refresh);
  form.closest('dialog')?.addEventListener('close',()=>{
    observer.disconnect();form.removeEventListener('work-equipment-added',refresh);transport.removeEventListener('input',refresh);
  },{once:true});
}
// Returns only supplemental rows. Caller appends to current genuine transport
// details, after validating those details through the existing transport reader.
function planCranePlanningDetails(form,transportDetails,strict=false){
  const machines=new Set((transportDetails||[]).filter(r=>r?.section==='machines'&&r.key==='name'&&/^M[0-9]{2,4}$/.test(r.id||'')).map(r=>r.id));
  const out=[];
  for(const card of form.querySelectorAll('[data-plan-crane-machine][data-plan-crane-enabled="1"]')){
    const id=card.dataset.planCraneMachine;if(!machines.has(id))continue;
    const value=key=>String(card.querySelector('[data-plan-crane-input="'+key+'"]')?.value||'').trim();
    const scope=value('scope'),tonnage=value('tonnage'),radius=value('radius'),height=value('height');
    const valid=planCraneNumeric(tonnage),r=planCraneNumeric(radius),h=planCraneNumeric(height);
    if(strict&&(!valid||!scope||scope.length>180||(radius&&!r)||(height&&!h)))throw Error(id+'：通用示意請填有效概估噸級及施工範圍；選填半徑、高度如有填寫須為正數。');
    // Blank values intentionally survive draft save. Invalid values are never
    // interpreted as engineering measurements or estimates.
    const fields={enabled:'1',tonnage:valid,scope:scope.slice(0,180),radius:r,height:h};
    for(const [key,v] of Object.entries(fields))out.push({section:'machines',id,key:PLAN_CRANE_KEYS[key],label:id+'｜'+PLAN_CRANE_LABELS[key],value:v});
  }
  return out;
}
// A static, deliberately non-scale conceptual illustration with no capacity curve,
// axes, actual operating envelope, rated loads, or safe clearances.
function planCraneSketchSvg(){
  return '<svg viewBox="0 0 650 230" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="側視與施工區域概念圖，圖形非比例，無安全荷重或作業限制" style="width:100%;height:auto;display:block;background:#fff">'+
    '<rect x="4" y="4" width="316" height="220" rx="9" fill="#f4f8fa" stroke="#bacdd7"/><rect x="330" y="4" width="316" height="220" rx="9" fill="#f4f8fa" stroke="#bacdd7"/>'+
    '<g font-family="system-ui,sans-serif" font-size="14" fill="#17344a"><text x="20" y="25" font-weight="700">吊運側視概念｜非比例</text><text x="346" y="25" font-weight="700">平面施工區域概念｜非比例</text></g>'+
    '<g stroke="#8ea6b2" stroke-width="2"><path d="M19 181H304"/><path d="M346 204H630"/></g>'+
    '<g stroke="#18384b" stroke-width="2" stroke-linejoin="round">'+
    '<rect x="41" y="145" width="105" height="20" rx="4" fill="#647b8a"/><path d="M35 165v-20h16v-13h23l13 13v20z" fill="#d2dce0"/><path d="M53 148h22l-7-12H53z" fill="#e9f7fc"/>'+
    '<circle cx="57" cy="172" r="9" fill="#213443"/><circle cx="130" cy="172" r="9" fill="#213443"/><circle cx="57" cy="172" r="3" fill="#c7d2d8"/><circle cx="130" cy="172" r="3" fill="#c7d2d8"/>'+
    '<path d="M38 163H29v14h-7M145 163h13v14h8" fill="none" stroke-width="3"/>'+
    '<rect x="89" y="131" width="35" height="14" rx="4" fill="#e7a33b"/><path d="M99 132 112 135 212 64 204 56 99 128Z" fill="#e5a63d"/><path d="M142 105 205 61" fill="none" stroke="#8e5f19" stroke-width="4"/>'+
    '<circle cx="208" cy="62" r="5" fill="#415360"/><path d="M209 66v61q0 7 6 7" fill="none"/><rect x="194" y="139" width="30" height="24" rx="2" fill="#92b7c2"/><path d="M209 128l-15 11m15-11 15 11" fill="none"/>'+
    '<rect x="378" y="106" width="85" height="35" rx="5" fill="#d1dce0"/><rect x="378" y="113" width="15" height="21" rx="2" fill="#88abba"/><path d="M398 102v43m38-43v43" fill="none" stroke-width="4"/><path d="M392 102h12m26 0h12m-50 43h12m26 0h12" fill="none" stroke-width="3"/><circle cx="436" cy="124" r="7" fill="#e5a63d"/><path d="M436 124 527 78" stroke-width="10" stroke="#ba8530"/><path d="M436 124 527 78" stroke-width="6" stroke="#e5a63d"/>'+
    '<rect x="520" y="64" width="23" height="26" rx="2" fill="#92b7c2"/><rect x="558" y="140" width="38" height="30" rx="2" fill="#92b7c2" stroke-dasharray="4 3"/>'+
    '</g><rect x="493" y="48" width="123" height="140" rx="8" fill="none" stroke="#278b86" stroke-width="1.6" stroke-dasharray="6 4"/>'+
    '<g fill="none" stroke="#21817b" stroke-width="1.7" stroke-linecap="round"><path d="M108 188v12m101-12v12m-101-5h101m-101 0 6-4m-6 4 6 4m95-4-6-4m6 4-6 4"/><path d="M230 63h13m-13 100h13m-5-100v100m0-100-4 6m4-6 4 6m-4 94-4-6m4 6 4-6"/><path d="M541 95q26 14 38 39m0 0-7-4m7 4 2-7" stroke-dasharray="4 3"/></g>'+
    '<g font-family="system-ui,sans-serif" fill="#1e6965" font-size="12"><text x="113" y="215">水平半徑</text><text x="246" y="111">吊升</text><text x="246" y="126">高度</text><text x="505" y="105">預計吊運區</text><text x="351" y="219">區域、路徑與警戒位置須依現場另行確認</text></g></svg>';
}
function planCraneDiagramRows(row){
  if(row?.type!=='lifting')return [];
  const esc=escapeHtml,groups=planCranePlanningGroups(row.details);
  const number=(v,unit)=>planCraneNumeric(v)?esc(planCraneNumeric(v))+' '+unit:'未填／待確認';
  const cell=(caption,value)=>'<div style="padding:7px 10px;border:1px solid #d2dee8;background:#f8fbfc;min-width:0"><span style="display:block;color:#526a78;font-size:13px">'+esc(caption)+'</span><span style="font-weight:700;overflow-wrap:anywhere">'+value+'</span></div>';
  return [...groups].map(([id,g])=>
    '<div class="plan-image plan-crane-diagram" data-plan-crane-sheet="'+esc(id)+'" style="display:block">'+
      '<strong> '+esc(id)+'｜'+esc(g.name||'未命名機具')+'｜吊車作業範圍通用示意</strong>'+
      '<div style="padding:9px 11px;white-space:normal;overflow-wrap:anywhere">'+
      '<div style="padding:8px 10px;background:#fff5db;border:1px solid #d4aa5b;color:#704b13;font-weight:700;margin-bottom:8px">僅供規劃溝通｜圖形非比例・非機型荷重／作業能力圖・不得據以核准或吊掛</div>'+
      '<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-bottom:7px">'+
      cell('概估吊車噸級（非額定荷重）',number(g.tonnage,'t'))+
      cell('概估水平作業半徑',number(g.radius,'m'))+cell('概估吊升高度',number(g.height,'m'))+'</div>'+
      '<div style="padding:7px 10px;border:1px solid #d2dee8;background:#f8fbfc;margin-bottom:8px;white-space:pre-line"><span style="font-weight:700">預計施工範圍／吊運區域：</span>'+esc(g.scope||'未填／待確認')+'</div>'+
      planCraneSketchSvg()+
      '<p style="margin:8px 0 0;font-size:13px;color:#34505e">實際吊掛前應依實際機型及有效原廠荷重表，核對吊臂、半徑、支腿／地盤、吊具及總吊重、施工配置與相關查核；本示意不取代原計畫明細、實際配置圖，也不代表安全警戒距離。</p></div></div>');
}
