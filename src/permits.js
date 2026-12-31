const PERMIT_TYPES = {
  hotwork: {
    title: '動火作業許可單', icon: 'fa-fire-flame-curved',
    fields: ['動火種類（電焊、氣焊、切割、研磨等）', '動火人員', '監火人員', '滅火器材與位置', '氣體測定時間、位置、結果或免測依據', '火花隔離及完工監火安排'],
    checks: ['可燃物已移除或隔離，火花飛散範圍已防護', '已核對通風、氣體測定及滅火設備', '監火人員已到位並確認緊急聯絡方式'],
    during: '作業中監火、環境變化及異常處置紀錄',
    after: '完工監火起訖時間、復查人及餘火檢查結果',
  },
  lifting: {
    title: '吊掛作業許可單', icon: 'fa-truck-ramp-box',
    fields: ['吊物名稱及尺寸', '吊物重量（kg）', '起重機型式、規格及車號', '作業半徑（m）', '吊臂長度（m）', '該工況額定荷重（kg）', '含吊具總吊重（kg）', '吊索與吊具規格及檢查結果', '起重機操作人員', '吊掛人員', '指揮人員', '地面承載與支撐方式', '吊掛路徑、警戒範圍及指揮信號'],
    checks: ['已依實際工況查核荷重表、吊重及吊具', '已依適用法令及業主要求查驗一機三證、人機一致、支腿及地面承載', '已劃設警戒區並確認吊運路徑及指揮信號'],
  },
  height: {
    title: '高架作業許可單', icon: 'fa-helmet-safety',
    fields: ['作業高度與位置', '作業人員', '上下設備與防墜方式', '救援安排'],
    checks: ['已檢查工作台、護欄與開口防護', '已確認防墜設備、錨定點及救援安排'],
  },
  confined: {
    title: '局限空間作業許可單', icon: 'fa-shield-halved',
    fields: ['進入人員', '監視人員', '危害隔離及通風', '氣體測定時間、位置及結果', '持續監測、聯絡及救援安排'],
    checks: ['已完成隔離、通風及氣體測定', '監視、進出管制與救援設備已就緒'],
  },
  'panel-loto': {
    title: '停送電作業許可單（LOTO／設備維修）', icon: 'fa-bolt',
    fields: ['設備與迴路編號', '停送電負責人', '能源隔離點及上鎖掛牌紀錄', '驗電及殘餘能量確認', '復電程序與通知對象'],
    checks: ['已核對隔離點、個人鎖與掛牌', '已確認無電及殘餘能量處置'],
  },
  moving: {
    title: '大型設備搬運及定位許可單', icon: 'fa-truck-ramp-box',
    fields: ['設備名稱、尺寸與重心', '設備重量（kg）', '搬運機具與額定能力', '指揮人員', '路線、通道與臨邊防護', '定位與固定方式'],
    checks: ['已核對運輸路徑、承載能力及淨空', '已確認機具、重心、固定與防夾隔離區'],
  },
  excavation: {
    title: '開挖作業許可單', icon: 'fa-helmet-safety',
    fields: ['範圍、深度與土質', '作業主管', '地下管線確認', '擋土支撐與排水', '人車動線及出入口'],
    checks: ['已確認地下設施及防護措施', '已檢查支撐、排水、出入口及周邊警戒'],
  },
};

// Site-only supplementary evidence for the amended facility rules, effective 2027-01-01.
// Keep historical ordered equipment/permit fields intact. These rows are appended to
// details, never change signed snapshots, and plan text is reference-only for permits.
function isWorkSafetyDetail(row){return typeof row?.compliance==='string'&&/^s(57|116)-/.test(row.compliance);}
function workSafetyBaseDetails(rows){return (rows||[]).filter(row=>!isWorkSafetyDetail(row));}
function workSafetyPermitChecks(type,values,defaults){
  if(type!=='panel-loto'||values.scope!=='applicable'||values.electrical!=='mechanical')return defaults;
  if(values.mode==='running')return [
    '已核對非電氣機械運轉例外的實際安全防護及另行書面安全程序；本單不授權帶電電氣作業',
    '已核對不需運轉的相關能源隔離、蓄能殘壓及落下物防護措施'
  ];
  if(values.mode==='stopped')return ['已核對機械停機、停止送料、能源隔離與上鎖標示防誤啟動','已確認實際蓄能及殘壓處置'];
  return defaults;
}
function workSafetyStoredChecks(type,details,defaults){
  const values=Object.fromEntries((details||[]).filter(isWorkSafetyDetail).map(r=>[r.compliance.replace(/^s(57|116)-/,''),r.answer]));
  return workSafetyPermitChecks(type,values,defaults);
}
function workSafetyCompliance(type,stage,ownRows=[],sourceRows=[]){
  const clause=type==='panel-loto'?'57':type==='moving'?'116':'';
  if(!clause)return {html:'',bind(){},read(){return [];},baseChecks(form,defaults){return defaults;}};
  const esc=escapeHtml,prefix='s'+clause+'-',permit=stage==='permit';
  const own=new Map((ownRows||[]).filter(isWorkSafetyDetail).map(row=>[row.compliance,row]));
  const source=(sourceRows||[]).filter(r=>isWorkSafetyDetail(r)&&r.compliance.startsWith(prefix));
  const sourceScope=source.find(r=>r.compliance===prefix+'scope')?.answer;
  const yes=c=>c.scope==='applicable',no=c=>c.scope==='not-applicable';
  const fields=[];
  const select=(key,label,options,when=()=>true)=>fields.push({key,label,options,when});
  const text=(key,label,hint,when=()=>true)=>fields.push({key,label,hint,when});
  select('scope',clause==='57'?'第57條｜是否涉及可能危害勞工的機械／設備清潔、上油、檢查、修理或調整？':'第116條第15款｜車輛機械作業或移動，是否有撞擊工作者的風險？',
    [['applicable','適用（依現場實際危害評估）'],['not-applicable','不適用（須填判定依據）']],()=>true);
  text('notReason','不適用判定依據','填實際作業內容、機具種類、環境與人員暴露情形，不能僅填「無」或假定已安全。',no);
  if(clause==='57'){
    text('work','設備、配件及實際作業內容','列設備／配件識別、清潔、潤滑、檢查、修理或調整範圍，以及相關危害；與風險表交叉核對。',yes);
    select('electrical','本次是否涉及停送電、驗電隔離或電氣檢修？',[['electrical','涉及電氣作業｜保留原停送電、隔離及驗電要求'],['mechanical','純機械作業｜不包括帶電電氣檢修']],yes);
    text('electricalReason','純機械作業及非帶電檢修判定依據','說明實際機械作業範圍、能源種類及非暴露電氣檢修依據；涉及電氣作業須另按適用安全規定及專業程序。',c=>yes(c)&&c.electrical==='mechanical');

    select('mode','停機與運轉狀態判定',[['stopped','停機及停止送料後作業'],['running','確有必要在運轉狀態下作業（須評估例外防護）']],yes);
    text('stop','停止運轉／停止送料及防誤啟動措施','列實際停機、停料、隔離位置、上鎖標示、確認責任及紀錄。',c=>yes(c)&&c.mode==='stopped');
    text('energy','蓄能與殘壓辨識、處置及確認','依實際彈簧、液壓、氣壓、真空、電能等辨識；記錄釋壓、關斷、阻隔與驗證方式，無此能源須說明依據。',yes);
    text('falling','防止落下物危害的設備及措施','填防墜落物、固定支撐、隔離防護與檢查方式；無落下物風險須有現場依據。',yes);
    text('runningReason','必須於運轉中作業的必要性與安全防護','說明不能停機的實際理由、危險部分防護罩／護圍或適當足夠長度作業用具；不可僅以工期或方便當作安全確認。',c=>yes(c)&&c.mode==='running');
    select('continuous','是否為連續送料等機組，部分單元難以停機且危險部分不能設護罩／護圍？',[['yes','是｜適用特殊安全措施及現場監督'],['no','否｜仍須核對前述運轉狀態防護']],c=>yes(c)&&c.mode==='running');
    text('written','安全機能裝置／必要措施與書面安全確認','填實際安全裝置或其他必要措施、書面確認依據及查驗紀錄；不能用本表單取代實際防護。',c=>yes(c)&&c.mode==='running'&&c.continuous==='yes');
    text('supervisor','在場監督主管與監督安排','填實際主管姓名、指派紀錄、在場監督範圍與停工聯絡方式。',c=>yes(c)&&c.mode==='running'&&c.continuous==='yes');
    text('procedure',permit?'危害防止計畫／作業許可及周知實際紀錄':'危害防止計畫／作業許可程序與勞工周知安排',
      permit?'填實際計畫識別（可為已核准書面計畫）、本次許可程序、周知人員／時間及查核證據；參考計畫不能取代現場查驗。':'填風險辨識、作業方法與管制責任、審查許可順序、勞工周知方式、人員及時間安排。',yes);
    text('inspection',permit?'作業前安全檢點時間、查驗人與實際結果':'作業安全檢點方法、查核點及責任人',
      permit?'填本次實際查驗時間、人員、結果及證據位置；未確認或不符合應停工改善，不能自行勾選通過。':'逐項列查驗方法、標準、驗證紀錄位置、責任人，並說明未通過時停工處置。',yes);
  }else{
    text('route',permit?'本次車輛作業／移動區域、人車動線及管制查驗':'車輛作業／移動區域、撞擊風險與人車管制安排',
      '依實際車輛機械、行駛／作業半徑、視線死角、交叉動線及工作者暴露填寫；標明管制區、時段與停止條件。',yes);
    text('guide',permit?'管制引導人員姓名及安排（須核對本次實際到位）':'管制引導人員指派及工作分工',
      '填實際指定人員姓名、聯絡／指揮信號及站位，安排視線受阻、失聯或人員誤入即停止；不是吊掛指揮人員就自動適用。',yes);
    if(permit)text('inspection','管制實施及引導人員現場查驗時間、查驗人與實際結果','填本次實際確認人員、到位時間與管制查驗結果；未到位或管制失效不得作業。',yes);
  }
  const heading=clause==='57'?'機械／設備維修危害防止（第57條）':'車輛機械作業與撞擊風險管制（第116條第15款）';
  const notApplicableCheck='已依本次實際作業確認此補充條文不適用及其判定依據；條件變更時須重新評估。';
  const checkText=clause==='57'?'已依本次實際紀錄核對危害防止計畫、周知、停機／例外防護、蓄能、落下物與安全檢點；未符合不得作業。':
    '已依實際車輛作業與移動風險核對人車管制及引導人員到位；未到位或管制失效不得作業。';
  const initial=f=>{
    // Approved plan arrangements may seed editable inputs, never actual day-of
    // inspection/worker-notice evidence, signatures or confirmation state.
    const previous=own.get(prefix+f.key)||(permit&&!own.size&&!['inspection','procedure'].includes(f.key)?source.find(r=>r.compliance===prefix+f.key):null);
    return f.options?(previous?.answer||''):(previous?.value||'');
  };
  const fieldHtml=f=>'<div data-safety-detail="'+esc(f.key)+'"><label class="block work-field-long">'+esc(f.label)+
    (f.options?'<select required name="'+prefix+f.key+'" data-safety-input="'+f.key+'"><option value="">請選擇</option>'+f.options.map(([v,label])=>'<option value="'+v+'" '+(initial(f)===v?'selected':'')+'>'+esc(label)+'</option>').join('')+'</select>':
    '<textarea required class="work-doc-autogrow" rows="2" name="'+prefix+f.key+'" data-safety-input="'+f.key+'" maxlength="650" placeholder="'+esc(f.hint)+'">'+esc(initial(f))+'</textarea><small class="block text-xs">'+esc(f.hint)+'</small>')+'</label></div>';
  const html='<section class="work-guide-banner" data-work-safety="'+clause+'"><h3>'+heading+'</h3><p>2027年1月1日施行。按實際設備、作業條件與危害判斷；不適用請說明依據。輸入／勾選不等於法定合規、主管核准或准予開工。</p>'+
    (clause==='57'?'<p><strong>本表不是帶電電氣作業許可。</strong> 原停送電、隔離及驗電仍須依電氣安全規定辦理；機械必須運轉時，僅限實際非電氣檢修情境另有經核定的安全程序與現場防護，不得以本單授權帶電檢修。</p>':'')+
    '<p><a href="https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=N0060009&amp;flno='+clause+'" target="_blank" rel="noopener noreferrer">職業安全衛生設施規則第'+clause+'條（官方條文）</a></p>'+
    (permit&&source.length?'<details><summary>參考核准計畫資料（可沿用安排，仍須核對本次實況；實際查驗欄位不帶入）</summary>'+source.map(r=>'<p class="break-words"><strong>'+esc(r.label)+'</strong>：'+esc(r.value)+'</p>').join('')+'</details>':
    permit&&sourceRows?.length?'<p>原計畫未含新版適用項目；請核對是否另有完整的現場危害防止計畫及管制安排，條件不符應先修訂計畫。</p>':'')+
    fields.map(fieldHtml).join('')+
    (permit?'<div data-safety-confirm-row><label class="permit-check"><input type="checkbox" required data-safety-confirm><span data-safety-confirm-text>'+esc(checkText)+'</span></label>'+
      (own.get(prefix+'confirm')?.value?.includes('草稿曾')?'<small>草稿曾勾選，本次仍須重新查核。</small>':'')+'</div>':'')+'</section>';
  const find=form=>form.querySelector('[data-work-safety="'+clause+'"]');
  function values(form){return Object.fromEntries(fields.filter(f=>f.options).map(f=>[f.key,find(form).querySelector('[data-safety-input="'+f.key+'"]').value]));}
  function refresh(form){
    const section=find(form),v=values(form);
    for(const f of fields){
      const row=section.querySelector('[data-safety-detail="'+f.key+'"]'),el=row.querySelector('[data-safety-input]');
      const visible=f.when(v);row.hidden=!visible;el.disabled=!visible;el.required=visible;
    }
    if(permit){
      const row=section.querySelector('[data-safety-confirm-row]'),check=row.querySelector('input'),visible=yes(v)||no(v);
      row.hidden=!visible;check.disabled=!visible;check.required=visible;
      row.querySelector('[data-safety-confirm-text]').textContent=no(v)?notApplicableCheck:checkText;
      const generic=workSafetyPermitChecks(type,v,PERMIT_TYPES[type].checks);
      form.querySelectorAll('[data-permit-check]').forEach((box,i)=>{
        const label=box.closest('label').querySelector('[data-permit-check-label]');
        if(label&&label.textContent!==generic[i]){label.textContent=generic[i];box.checked=false;}
      });

    }
  }
  function validate(form,strict){
    const section=find(form),v=values(form);
    if(strict&&permit&&sourceScope&&sourceScope!==v.scope)throw Error('本次適用情況與核准計畫不同，請先修訂計畫及重新確認。');
    if(strict&&clause==='57'&&v.scope==='applicable'&&v.mode==='running'&&v.electrical!=='mechanical')throw Error('本單不可授權帶電電氣作業；涉及電氣檢修必須保留原停送電、隔離及驗電要求。')
    if(strict&&permit&&clause==='57'&&v.scope==='applicable'){
      const plannedElectrical=source.find(r=>r.compliance===prefix+'electrical')?.answer;
      const plannedMode=source.find(r=>r.compliance===prefix+'mode')?.answer;
      const plannedContinuous=source.find(r=>r.compliance===prefix+'continuous')?.answer;
      if((plannedElectrical&&plannedElectrical!==v.electrical)||(plannedMode&&plannedMode!==v.mode)||(plannedContinuous&&plannedContinuous!==v.continuous))throw Error('本次設備運轉條件與核准計畫不同，請先修訂計畫。');
    }
    const out=[];
    for(const f of fields){
      if(!f.when(v))continue;
      const el=section.querySelector('[data-safety-input="'+f.key+'"]'),value=el.value.trim();
      if(strict&&!value)throw Error('請完成'+heading+'：'+f.label);
      out.push({label:f.label,value:f.options?(f.options.find(([k])=>k===value)?.[1]||''):value,compliance:prefix+f.key,...(f.options?{answer:value}:{})});
    }
    if(permit&&(yes(v)||no(v))){
      const confirmed=section.querySelector('[data-safety-confirm]').checked;
      if(strict&&!confirmed)throw Error('請依當日實際結果查核並確認'+heading+'；未符合不得作業。');
      out.push({label:'本次補充安全查核',value:strict?(no(v)?notApplicableCheck:checkText):confirmed?'草稿曾勾選；本次須重新查核':'待查核／待紙本確認',compliance:prefix+'confirm'});
    }
    return out;
  }
  return {html,bind(form){
    refresh(form);
    const section=find(form);
    const reset=()=>{if(permit)section.querySelector('[data-safety-confirm]').checked=false;};
    section.addEventListener('input',e=>{if(e.target.hasAttribute('data-safety-input'))reset();});
    section.addEventListener('change',e=>{if(e.target.hasAttribute('data-safety-input')){reset();refresh(form);}});
  },read:validate,baseChecks(form,defaults){return workSafetyPermitChecks(type,values(form),defaults);},checks(form){const v=values(form);return permit&&(yes(v)||no(v))&&find(form).querySelector('[data-safety-confirm]').checked?[no(v)?notApplicableCheck:checkText]:[];}};
}

// Repeat a complete equipment-specific set while keeping the existing flat, signed
// details schema (first item retains the original labels for legacy records/imports).
const WORK_EQUIPMENT_MAX=12;
const hasWorkEquipment=type=>type==='lifting'||type==='moving';
function workEquipmentGroups(details,labels){
  const rows=Array.isArray(details)?details:[];
  const group=n=>labels.map(label=>rows.find(item=>item.label===(n===1?label:'設備 '+n+'｜'+label))?.value||'');
  const numbers=[...new Set(rows.map(item=>Number(/^設備 (\d+)｜/.exec(item.label)?.[1]||1)))].sort((a,b)=>a-b);
  if(numbers.some((n,i)=>n!==i+1)||numbers.length>WORK_EQUIPMENT_MAX)throw Error('設備明細編號不完整，請核對原紀錄。');
  return Array.from({length:Math.max(1,numbers.length)},(_,i)=>group(i+1));
}
function workEquipmentDisplayDetails(details,type){
  if(!hasWorkEquipment(type)||!details.some(item=>/^設備 2｜/.test(item.label)))return details;
  return details.map(item=>isWorkSafetyDetail(item)||/^設備 \d+｜/.test(item.label)?item:{...item,label:'設備 1｜'+item.label});
}
function workEquipmentEditor(type,labels,prefix,details,field,locked=false){
  const groups=workEquipmentGroups(details,labels);
  const noun=type==='lifting'?'吊物':'搬運設備';
  let next=groups.length;
  const block=(key,values=[])=>`<fieldset class="work-equipment" data-work-equipment-item data-equipment-key="${key}">
    <legend data-equipment-heading>設備 ${key+1}｜${noun}</legend>
    <div class="permit-grid">${labels.map((label,i)=>field(prefix+(key*labels.length+i),label,values[i],/（kg|（m）/.test(label)?'number':'text')).join('')}</div>
    ${!locked?'<button type="button" class="permit-action" data-equipment-remove>移除此設備</button>':''}</fieldset>`;
  const add='<button type="button" class="permit-action primary" data-equipment-add>＋ 新增設備</button>';
  return {
    html:`<section class="work-equipment-editor" data-work-equipment-type="${type}" data-equipment-prefix="${prefix}" data-equipment-field-count="${labels.length}">
      <div class="work-equipment-toolbar"><strong data-equipment-count>共 ${groups.length} 項設備</strong>${locked?'':add}</div>
      <p class="text-xs">每項設備分開填寫名稱、重量、機具及工況。${locked?'本單沿用核准計畫的設備清單；增減設備請先修訂計畫。':'最多 '+WORK_EQUIPMENT_MAX+' 項，可自行新增或移除設備。'} 多項同時作業請另於施工順序及風險評估中確認交互影響；不得將不同工況能力相加視為安全。</p>
      <div data-work-equipment-list>${groups.map((values,i)=>block(i,values)).join('')}</div>${locked?'':add}</section>`,
    bind(form){
      const editor=form.querySelector('[data-work-equipment-type]'),list=editor.querySelector('[data-work-equipment-list]');
      const refresh=()=>{
        const items=[...list.children];
        items.forEach((item,i)=>item.querySelector('[data-equipment-heading]').textContent='設備 '+(i+1)+'｜'+noun);
        editor.querySelector('[data-equipment-count]').textContent='共 '+items.length+' 項設備';
        editor.querySelectorAll('[data-equipment-add]').forEach(btn=>btn.disabled=items.length>=WORK_EQUIPMENT_MAX);
        editor.querySelectorAll('[data-equipment-remove]').forEach(btn=>btn.disabled=items.length<=1);
      };
      editor.addEventListener('click',e=>{
        const addButton=e.target.closest('[data-equipment-add]'),remove=e.target.closest('[data-equipment-remove]');
        if(locked)return;
        if(addButton&&list.children.length<WORK_EQUIPMENT_MAX){
          list.insertAdjacentHTML('beforeend',block(next++));
          form.dispatchEvent(new Event('work-equipment-added'));
          refresh();
          list.lastElementChild.querySelector('textarea,input:not([type=hidden])')?.focus();
        }else if(remove){
          const item=remove.closest('[data-work-equipment-item]');
          if(list.children.length<=1)return;
          if([...item.querySelectorAll('input,textarea')].some(el=>el.value.trim())&&!confirm('移除此設備及其已填內容？'))return;
          item.remove();refresh();
        }
      });
      refresh();
    },
    read(data,form){
      const items=[...form.querySelectorAll('[data-work-equipment-item]')];
      if(!items.length||items.length>WORK_EQUIPMENT_MAX)throw Error('請確認設備項目數量');
      return items.flatMap((item,index)=>{
        const key=Number(item.dataset.equipmentKey);
        const values=labels.map((label,i)=>String(data.get(prefix+(key*labels.length+i))??'').trim());
        if(values.some(v=>!v))throw Error('設備 '+(index+1)+'：請完整填寫設備資料');
        if(type==='lifting' && (!(Number(values[6])>=Number(values[1]))||!(Number(values[6])<=Number(values[5]))))
          throw Error('設備 '+(index+1)+'：請核對吊物重量、總吊重與該工況額定荷重');
        return labels.map((label,i)=>({label:index?'設備 '+(index+1)+'｜'+label:label,value:values[i]}));
      });
    }
  };
}


// A signed flat details list remains the source of truth. Each row also carries its
// stable group/id/key so later revisions and permits can reconstruct relationships.
function workTransportLayout(type,labels) {
  const machine=type==='lifting'?[2,8,9,10]:[2,3];
  return {machine, cargo:[0,1], op:labels.map((_,i)=>i).filter(i=>!machine.includes(i)&&i!==0&&i!==1)};
}
function workTransportInitial(type,labels,details=[],draft=false) {
  const layout=workTransportLayout(type,labels),groups={machines:[],cargo:[],operations:[]};
  const blank=(section,id)=>({id,values:{},links:[],name:'',qty:'1',kind:'設備',dimensions:'',machine:''});
  if(details.some(x=>x.section)) {
    for(const row of details){
      if(!Object.hasOwn(groups,row.section)||!new RegExp('^'+({machines:'M',cargo:'L',operations:'W'})[row.section]+'[0-9]{2,4}$').test(row.id))throw Error('機具關聯資料格式不完整，請核對原單');
      let item=groups[row.section].find(x=>x.id===row.id);
      if(!item){item=blank(row.section,row.id);groups[row.section].push(item);}
      if(row.key==='name')item.name=row.value;
      else if(row.key==='quantity')item.qty=row.value;
      else if(row.key==='kind')item.kind=row.value;
      else if(row.key==='dimensions')item.dimensions=row.value;
      else if(row.key==='machineRef')item.machine=row.ref;
      else if(row.key==='cargoRef')item.links.push({cargo:row.ref,qty:row.qty});
      else item.values[row.key]=row.value;
    }
    if(Object.values(groups).some(g=>!g.length||g.length>WORK_EQUIPMENT_MAX)||groups.operations.some(o=>!o.links.length||(!draft&&(!groups.machines.some(m=>m.id===o.machine)||o.links.some(l=>!groups.cargo.some(c=>c.id===l.cargo))))))throw Error('原單機具與物件關聯不完整，請核對資料');
    return groups;
  }
  const old=workEquipmentGroups(details,labels);
  for(const [index,values] of old.entries()){
    const suffix=String(index+1).padStart(2,'0'),m=blank('machines','M'+suffix),c=blank('cargo','L'+suffix),o=blank('operations','W'+suffix);
    const hasOld=details.length>0;
    m.name=hasOld?'原設備 '+(index+1)+' 機具':'';
    c.name=values[0]||'';c.dimensions=hasOld?values[0]||'':'';
    c.values[labels[1]]=values[1]||'';
    for(const i of layout.machine)m.values[labels[i]]=values[i]||'';
    for(const i of layout.op)o.values[labels[i]]=values[i]||'';
    o.name=hasOld?'原設備 '+(index+1)+' 工況':'';
    o.machine=m.id;o.links=[{cargo:c.id,qty:'1'}];
    groups.machines.push(m);groups.cargo.push(c);groups.operations.push(o);
  }
  return groups;
}
function workTransportEditor(type,labels,prefix,details,field,locked=false,draft=false) {
  const esc=escapeHtml, layout=workTransportLayout(type,labels), initial=workTransportInitial(type,labels,details||[],draft);
  const names={machines:type==='lifting'?'吊運機具':'搬運機具',cargo:type==='lifting'?'吊運物件':'搬運物件',operations:type==='lifting'?'吊運工況':'搬運工況'};
  const stems={machines:'M',cargo:'L',operations:'W'};
  const counters=Object.fromEntries(Object.keys(initial).map(k=>[k,Math.max(...initial[k].map(o=>Number(o.id.slice(1))))]));
  const extra=(id,name)=>prefix+'Transport'+id+name;
  const detailName=(id,i)=>prefix+((Number(id.slice(1))-1)*labels.length+i);
  const fieldAt=(item,i)=>field(detailName(item.id,i),labels[i],item.values[labels[i]]||'',/（kg|（m）/.test(labels[i])?'number':'text');
  const idLabel=x=>x.id+'｜'+(x.name||'尚未命名');
  const qty=(name,label,value)=>'<label>'+esc(label)+'<input required type="number" min="1" step="1" inputmode="numeric" data-transport-quantity name="'+name+'" value="'+esc(draft?(value??'1'):(value||'1'))+'"></label>';
  const select=(name,label,group,wanted,options,lock=false)=>'<label>'+esc(label)+'<select required name="'+name+'" data-transport-ref="'+group+'" '+(lock?'disabled':'')+'><option value="">請選擇</option>'+options.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===wanted?'selected':'')+'>'+esc(idLabel(x))+'</option>').join('')+'</select>'+(lock?'<input type="hidden" name="'+name+'" value="'+esc(wanted)+'">':'')+'</label>';
  const link=(item,i,entry,options)=>'<div class="work-transport-link" data-transport-link="'+i+'"><div class="permit-grid">'+select(extra(item.id,'Cargo'+i),'選擇已建立的物件','cargo',entry.cargo,options,locked)+qty(extra(item.id,'Qty'+i),'單次實際數量（件）',entry.qty)+'</div>'+(!locked?'<button type="button" class="permit-action" data-transport-unlink>移除此關聯</button>':'')+'</div>';
  const nameField=(item,label)=>field(extra(item.id,'Name'),label,item.name||'','text');
  const card=(group,item,options,open=true)=>{
    let content='';
    if(group==='machines')content=nameField(item,'機具名稱／識別')+layout.machine.map(i=>fieldAt(item,i)).join('');
    else if(group==='cargo')content=field(detailName(item.id,0),'物件名稱／設備編號',item.name||'','text')+
      '<label>物件種類<select name="'+extra(item.id,'Kind')+'" required>'+['設備','物料','其他'].map(k=>'<option '+(item.kind===k?'selected':'')+'>'+k+'</option>').join('')+'</select></label>'+
      qty(extra(item.id,'PlannedQty'),'預計數量（件）',item.qty)+fieldAt(item,1)+
      workGuidedLabel('尺寸與重心資料','<textarea required name="'+extra(item.id,'Dimensions')+'" maxlength="650" rows="2" placeholder="依實際設備圖填尺寸、單位與重心資料">'+esc(item.dimensions||'')+'</textarea>',true);
    else content=nameField(item,'工況名稱／識別')+select(extra(item.id,'Machine'),'選擇已建立的機具','machines',item.machine,options.machines,locked)+
      '<div class="work-transport-links work-field-long"><strong>單次實際作業物件</strong><p class="text-xs">分次作業請建立各工況；同次多物件須核對實際總重及適用安全條件。</p><div data-transport-link-list>'+item.links.map((x,i)=>link(item,x.index??i,x,options.cargo)).join('')+'</div>'+(!locked?'<button type="button" class="permit-action" data-transport-link-add>＋ 新增關聯物件</button>':'')+'</div>'+layout.op.map(i=>fieldAt(item,i)).join('');
    return '<details class="work-transport-card" data-transport-card="'+group+'" data-transport-id="'+item.id+'" '+(open?'open':'')+'><summary><strong data-transport-heading>'+esc(idLabel(item))+'</strong><span>填寫／收合</span></summary><div class="work-transport-body"><div class="permit-grid">'+content+'</div>'+(!locked?'<button type="button" class="permit-action work-transport-remove" data-transport-remove>移除此項</button>':'')+'</div></details>';
  };
  const groupHtml=(key,index)=>'<section class="work-transport-section" data-transport-section="'+key+'"><div class="work-transport-bar"><strong>'+index+' '+names[key]+' <span data-transport-count></span></strong>'+(!locked?'<button type="button" class="permit-action primary" data-transport-add="'+key+'">＋ 新增'+names[key]+'</button>':'')+'</div><p class="text-xs">'+({machines:'同一台機具及其人員資料只填一次。',cargo:'設備、物料分項登錄；重量填單件重量（kg），每次實際數量另於工況確認。',operations:'每項工況選擇已建立的機具及實際物件，不需重複登錄機具規格。'})[key]+'</p><div data-transport-list>'+initial[key].map(x=>card(key,x,initial)).join('')+'</div></section>';
  let editor,form;
  const cards=k=>[...editor.querySelectorAll('[data-transport-card="'+k+'"]')];
  const getName=(k,c)=>form.elements[k==='cargo'?detailName(c.dataset.transportId,0):extra(c.dataset.transportId,'Name')]?.value.trim()||'';
  const options=k=>cards(k).map(c=>({id:c.dataset.transportId,name:getName(k,c)}));
  const sync=()=>{
    for(const key of Object.keys(initial)){
      for(const c of cards(key)){
        const heading=c.querySelector('[data-transport-heading]'),value=c.dataset.transportId+'｜'+(getName(key,c)||'尚未命名');
        if(heading.textContent!==value)heading.textContent=value;
      }
      const sec=editor.querySelector('[data-transport-section="'+key+'"]'),count=cards(key).length;
      const label=sec.querySelector('[data-transport-count]'),value='（'+count+' 項）';
      if(label.textContent!==value)label.textContent=value;
      const add=sec.querySelector('[data-transport-add]');
      if(add&&add.disabled!==(count>=WORK_EQUIPMENT_MAX))add.disabled=count>=WORK_EQUIPMENT_MAX;
      sec.querySelectorAll('[data-transport-remove]').forEach(b=>{if(b.disabled!==(count<=1))b.disabled=count<=1;});
    }
    for(const s of editor.querySelectorAll('select[data-transport-ref]')){
      const val=s.value,opts=options(s.dataset.transportRef),desired=[['','請選擇'],...opts.map(o=>[o.id,idLabel(o)])];
      // Do not mutate an unchanged control on a text field blur. Replacing select
      // children during pointer down can shift the next button out of the hit area.
      if(JSON.stringify([...s.options].map(o=>[o.value,o.textContent]))!==JSON.stringify(desired)){
        s.replaceChildren(...desired.map(([id,label])=>new Option(label,id)));
        s.value=opts.some(o=>o.id===val)?val:'';
      }
    }
    for(const o of cards('operations')){
      const rows=o.querySelectorAll('[data-transport-link]');
      o.querySelectorAll('[data-transport-unlink]').forEach(b=>{if(b.disabled!==(rows.length<=1))b.disabled=rows.length<=1;});
      const add=o.querySelector('[data-transport-link-add]');if(add&&add.disabled!==(rows.length>=WORK_EQUIPMENT_MAX))add.disabled=rows.length>=WORK_EQUIPMENT_MAX;
    }
  };
  const dataRows=(data,strict)=>{
    const out=[],objects=new Map(),machineNames=new Map(),used=new Set();
    const val=n=>String(data.get(n)??'').trim(),nval=n=>Number(val(n));
    const add=(section,id,key,label,value,extraData={})=>out.push({section,id,key,label:id+'｜'+label,value:String(value),...extraData});
    const positive=(v)=>Number.isFinite(v)&&v>0;
    const integer=(v)=>Number.isSafeInteger(v)&&v>0;
    for(const c of cards('machines')){
      const id=c.dataset.transportId,m=val(extra(id,'Name'));
      if(strict&&!m)throw Error(id+'：請填寫機具識別');
      machineNames.set(id,m);add('machines',id,'name','機具名稱／識別',m);
      for(const i of layout.machine)add('machines',id,labels[i],labels[i],val(detailName(id,i)));
    }
    for(const c of cards('cargo')){
      const id=c.dataset.transportId,name=val(detailName(id,0)),kind=val(extra(id,'Kind')),q=nval(extra(id,'PlannedQty')),w=nval(detailName(id,1)),size=val(extra(id,'Dimensions'));
      if(strict&&(!name||!size||!integer(q)||!positive(w)||!['設備','物料','其他'].includes(kind)))throw Error(id+'：請核對物件名稱、數量、單件重量及尺寸');
      objects.set(id,{name,q,w});
      add('cargo',id,'name','物件名稱／設備編號',name);
      add('cargo',id,'kind','物件種類',kind);add('cargo',id,'quantity','預計數量（件）',strict?q:val(extra(id,'PlannedQty')));
      add('cargo',id,labels[1],'單件重量（kg）',val(detailName(id,1)));add('cargo',id,'dimensions','尺寸與重心資料',size);
    }
    for(const c of cards('operations')){
      const id=c.dataset.transportId,name=val(extra(id,'Name')),machine=val(extra(id,'Machine'));
      if(strict&&(!name||!machineNames.has(machine)))throw Error(id+'：請填工況名稱並選擇機具');
      add('operations',id,'name','工況名稱／識別',name);add('operations',id,'machineRef','選用機具',machine+'｜'+(machineNames.get(machine)||''),{ref:machine});
      let weight=0;const linked=new Set();
      for(const row of c.querySelectorAll('[data-transport-link]')){
        const j=row.dataset.transportLink,ref=val(extra(id,'Cargo'+j)),q=nval(extra(id,'Qty'+j)),object=objects.get(ref);
        if(strict&&(!object||!integer(q)||q>object.q||linked.has(ref)))throw Error(id+'：請確認單次物件、不重複選擇及數量不超過預計數量');
        if(object&&integer(q)){weight+=object.w*q;used.add(ref);}
        linked.add(ref);add('operations',id,'cargoRef','單次作業物件',ref+'｜'+(object?.name||'')+'｜'+q+' 件',{ref,qty:strict?String(q):val(extra(id,'Qty'+j))});
      }
      if(type==='lifting'){
        const rated=nval(detailName(id,5)),combined=nval(detailName(id,6));
        if(strict&&(!positive(rated)||!positive(combined)||!positive(weight)||combined+Math.max(1,weight)*1e-9<weight||combined>rated))
          throw Error(id+'：請核對本次物件重量、含吊具總吊重與該工況額定荷重');
      }
      for(const i of layout.op)add('operations',id,labels[i],labels[i],val(detailName(id,i)));
    }
    if(strict&&[...objects.keys()].some(id=>!used.has(id)))throw Error('有物件尚未關聯至作業工況，請先確認各物件的作業安排');
    if(strict&&out.some(x=>!x.value.trim()))throw Error('請完整填寫機具、物件與工況明細');
    return out;
  };
  return {
    html:'<section class="work-transport-editor" data-work-transport-type="'+type+'"><div class="work-transport-guide"><strong>機具、物件、工況分開填寫</strong><p>同一台機具可供多項工況選用；逐次確認實際載重，不將分次作業重量相加。'+(locked?'沿用核准計畫的關聯；增減機具或物件、變更核准範圍請先修訂計畫。':details?.length&&!details.some(x=>x.section)?'舊資料按原設備項保留，預設數量 1；請重新核對每項資料及關聯。':'初始項目為單件及單次關聯，請按現場實況調整。')+'</p></div>'+Object.keys(initial).map((key,i)=>groupHtml(key,['①','②','③'][i])).join('')+'</section>',
    bind(f){
      form=f;editor=form.querySelector('[data-work-transport-type]');
      editor.addEventListener('input',e=>{const c=e.target.closest('[data-transport-card]');if(!c)return;const id=c.dataset.transportId;if(e.target.name===extra(id,'Name')||c.dataset.transportCard==='cargo'&&e.target.name===detailName(id,0))sync();});
      form.addEventListener('invalid',e=>{const card=e.target.closest('[data-transport-card]');if(card)card.open=true;},true);
      editor.addEventListener('click',e=>{
        const add=e.target.closest('[data-transport-add]'),remove=e.target.closest('[data-transport-remove]'),addLink=e.target.closest('[data-transport-link-add]'),unlink=e.target.closest('[data-transport-unlink]');
        if(locked)return;
        if(add){
          const key=add.dataset.transportAdd;if(cards(key).length>=WORK_EQUIPMENT_MAX)return;
          const item={id:stems[key]+String(++counters[key]).padStart(2,'0'),name:'',kind:'設備',qty:'1',dimensions:'',values:{},machine:'',links:[{cargo:'',qty:'1'}]};
          const list=editor.querySelector('[data-transport-section="'+key+'"] [data-transport-list]');
          list.insertAdjacentHTML('beforeend',card(key,item,{machines:options('machines'),cargo:options('cargo')}));
          form.dispatchEvent(new Event('work-equipment-added'));sync();
          form.dispatchEvent(new Event("change",{bubbles:true}));
          list.lastElementChild.querySelector('input:not([type=hidden]),textarea')?.focus();
        }else if(remove){
          const c=remove.closest('[data-transport-card]'),key=c.dataset.transportCard,id=c.dataset.transportId;
          if(cards(key).length<=1)return;
          if([...editor.querySelectorAll('select[data-transport-ref]')].some(s=>s.value===id)){showToast('已有工況關聯此項，請先調整工況','warning');return;}
          if(!confirm('移除此項及已填資料？'))return;c.remove();sync();form.dispatchEvent(new Event('change',{bubbles:true}));
        }else if(addLink){
          const c=addLink.closest('[data-transport-card]'),list=c.querySelector('[data-transport-link-list]');
          if(list.children.length>=WORK_EQUIPMENT_MAX)return;
          const next=Math.max(...[...list.children].map(x=>Number(x.dataset.transportLink)))+1;
          list.insertAdjacentHTML('beforeend',link({id:c.dataset.transportId},next,{cargo:'',qty:'1'},options('cargo')));sync();form.dispatchEvent(new Event('change',{bubbles:true}));
        }else if(unlink){
          const row=unlink.closest('[data-transport-link]');if(row.parentElement.children.length<=1)return;row.remove();sync();form.dispatchEvent(new Event('change',{bubbles:true}));
        }
      });
      form.workTransportSnapshot=()=>Object.fromEntries(Object.keys(initial).map(key=>[key,cards(key).map(c=>({
        id:c.dataset.transportId,links:[...c.querySelectorAll('[data-transport-link]')].map(row=>Number(row.dataset.transportLink))
      }))]));
      form.workTransportRestore=topology=>{
        if(locked||!topology||typeof topology!=='object')throw Error('機具草稿格式不完整');
        const restored={};
        for(const key of Object.keys(initial)){
          const list=topology[key];
          if(!Array.isArray(list)||!list.length||list.length>WORK_EQUIPMENT_MAX||new Set(list.map(x=>x?.id)).size!==list.length)throw Error('機具草稿項目不完整');
          restored[key]=list.map(x=>{
            if(!new RegExp('^'+stems[key]+'[0-9]{2,4}$').test(x?.id||''))throw Error('機具草稿編號無效');
            const links=x.links;
            if(key==='operations'&&(!Array.isArray(links)||!links.length||links.length>WORK_EQUIPMENT_MAX||new Set(links).size!==links.length||links.some(i=>!Number.isSafeInteger(i)||i<0||i>9999)))throw Error('工況草稿關聯無效');
            return {id:x.id,name:'',kind:'設備',qty:'1',dimensions:'',values:{},machine:'',links:key==='operations'?links.map(index=>({index,cargo:'',qty:'1'})):[]};
          });
        }
        for(const key of Object.keys(initial)){
          editor.querySelector('[data-transport-section="'+key+'"] [data-transport-list]').innerHTML=restored[key].map(x=>card(key,x,restored)).join('');
          counters[key]=Math.max(...restored[key].map(x=>Number(x.id.slice(1))));
        }
        form.dispatchEvent(new Event('work-equipment-added'));sync();
      };
      form.workTransportSync=sync;
      form.workTransportWarnings=()=>{
        if(type!=='lifting')return [];
        const data=new FormData(form),warnings=[],num=n=>Number(data.get(n)||0);
        for(const c of cards('operations')){
          const id=c.dataset.transportId,rated=num(detailName(id,5)),combined=num(detailName(id,6));
          let total=0,complete=true;
          for(const row of c.querySelectorAll('[data-transport-link]')){
            const i=row.dataset.transportLink,ref=String(data.get(extra(id,'Cargo'+i))||''),q=num(extra(id,'Qty'+i));
            if(!cards('cargo').some(x=>x.dataset.transportId===ref)||q<=0){complete=false;break;}
            const w=num(detailName(ref,1));if(w<=0){complete=false;break;}total+=q*w;
          }
          if(complete&&total>0&&rated>0&&combined>0&&(combined+Math.max(1,total)*1e-9<total||combined>rated))
            warnings.push(id+'：請核對本次物件重量、含吊具總吊重及該工況額定荷重。');
        }
        return warnings;
      };
      sync();
    },
    read(data,strict=true){return dataRows(data,strict);}
  };
}

// Guidance is display-only, never a value or a completed safety check.
const WORK_FIELD_GUIDANCE = {
  "作業內容": "例：空調箱吊運與機房定位；填本次實際作業。",
  "作業名稱": "例：AHU-01 搬運定位；填本次工作範圍。",
  "作業地點": "例：A 棟 3 樓機房／設備編號；具體到區域。",
  "承攬廠商": "填實際承攬公司全銜。",
  "承攬／執行單位": "填本次執行單位或各承攬人全銜。",
  "申請人": "填實際申請人姓名及必要聯絡資料。",
  "預定施工期間": "填計畫起訖日期與時段，並核對實際進度。",
  "現場負責人": "填現場指揮及協調負責人姓名；核對指派。",
  "送審單位": "填業主或負責核備的單位名稱。",
  "改版原因及變更範圍": "例：作業範圍、工具、天候或人員變更；說明哪些內容須重評。",
  "吊物名稱及尺寸": "例：AHU-01；依設備圖填長×寬×高與單位。",
  "吊物重量（kg）": "依設備銘牌、出貨資料或量測紀錄填實際重量 kg。",
  "起重機型式、規格及車號": "填實際型式、廠牌型號、車號／機號及規格；核對適用檢查證明，記錄其編號及效期。",
  "作業半徑（m）": "依吊裝計畫與實際工況核對作業半徑 m，不以目測猜填。",
  "吊臂長度（m）": "依實際吊機配置及荷重表資料填 m。",
  "該工況額定荷重（kg）": "依設備荷重表核對半徑、臂長及實際配置對應額定荷重 kg；非吊車名目噸數。",
  "含吊具總吊重（kg）": "核對吊物與實際吊具等各項重量合計 kg，按適用荷重表定義計算。",
  "吊索與吊具規格及檢查結果": "填實際索具型式、識別、額定能力及查驗紀錄；未查驗不得填合格。",
  "起重機操作人員": "填實際指派操作人員姓名，核對其資格與有效證明。",
  "吊掛人員": "填實際吊掛人員姓名，核對訓練或資格。",
  "指揮人員": "填實際指揮人員姓名，核對指派及聯繫方式。",
  "地面承載與支撐方式": "填地面／樓板承載確認依據、實際支撐配置與查驗人。",
  "吊掛路徑、警戒範圍及指揮信號": "填路徑起終點、警戒與人員管制範圍、已約定指揮信號。",
  "吊點、重心與索具配置": "填依設備／吊裝圖核對的吊點、重心及索具配置，附圖說或查驗依據。",
  "荷重表依據、作業半徑與限制": "填實際使用設備荷重表版本、工況與限制；由適任人員核對。",
  "吊運順序、試吊及落位方式": "填實際核定步驟、試吊查驗點、落位及異常停止安排。",
  "動火種類（電焊、氣焊、切割、研磨等）": "例：管路焊接；填實際動火方法、範圍與時段。",
  "動火人員": "填實際動火人員姓名及資格確認。",
  "監火人員": "填指定監火人姓名、在場時段及聯絡方式。",
  "滅火器材與位置": "填現場配置之種類、位置及確認紀錄。",
  "氣體測定時間、位置、結果或免測依據": "填實際測定時間、位置、數值、單位與判定依據；免測須有適用依據。",
  "火花隔離及完工監火安排": "填隔離措施、監火方式、完工復查及責任人。",
  "火源及可燃物分布": "填動火區周邊可燃物、火源及查核結果。",
  "火花飛散範圍及防火隔離": "填依現場評估之影響範圍、隔離設施與管制。",
  "監火分工與復查時程": "指定監火及完工復查人、預定時段及異常處置。",
  "作業高度與位置": "填實際高度及位置、臨邊或開口狀況；使用實測或圖說。",
  "作業人員": "填實際施作人員名單及資格／訓練確認。",
  "上下設備與防墜方式": "填實際進出設備、選用防墜措施及查驗依據。",
  "救援安排": "填實際救援人員、設備、聯絡及救援路徑。",
  "作業面、開口與屋面承載": "填現場作業面、開口、屋面材料與承載確認依據。",
  "防墜設施配置與檢查": "填選用防墜設施、位置、查驗紀錄與責任人。",
  "上下動線及墜落救援": "填進出路徑、墜落救援方式、責任與聯繫。",
  "進入人員": "填實際進入人員名單及資格／訓練確認。",
  "監視人員": "填指定外部監視人姓名及聯絡方式。",
  "危害隔離及通風": "填能源、物料、流入隔離及通風查驗紀錄。",
  "氣體測定時間、位置及結果": "填實際時間、測點、各氣體測值及單位，依適用標準判定。",
  "持續監測、聯絡及救援安排": "填監測、通訊、撤離與救援分工及設備確認。",
  "空間構造、出入口及進出管制": "填實際空間、出入口、進出人員與管制方式。",
  "能源隔離、通風與測定頻率": "填各項隔離、通風、依計畫之測定頻率與確認依據。",
  "異常撤離與救援分工": "填撤離條件、救援計畫、責任人及外部支援。",
  "設備與迴路編號": "填實際設備識別、盤號、迴路及圖說依據。",
  "停送電負責人": "填實際授權停送電負責人姓名與聯絡方式。",
  "能源隔離點及上鎖掛牌紀錄": "填實際停機、停料、各能源隔離點、鎖牌及查驗紀錄；第57條純機械運轉例外須另有經核定安全程序，不能替代電氣隔離。",
  "驗電及殘餘能量確認": "依實際設備辨識電能及各種殘能；記錄驗證及處置方式，非電能或不適用項目說明依據。",
  "復電程序與通知對象": "填核定復電程序、人員清點及應通知單位。",
  "能源清冊及隔離順序": "填實際各能源來源、隔離點與核定順序。",
  "驗證方式與交接程序": "填實際驗證方式、結果、交接與確認責任。",
  "解除管制、復電及通知": "填解除管制依據、核准人與相關通知。",
  "設備名稱、尺寸與重心": "例：AHU-01；依設備圖填實際尺寸及重心資料。",
  "設備重量（kg）": "填設備文件或量測確認的實際重量 kg。",
  "搬運機具與額定能力": "填實際機具識別、適用工況額定能力及確認依據。",
  "路線、通道與臨邊防護": "填實際搬運路線、淨空、障礙及臨邊防護。",
  "定位與固定方式": "填設計定位及固定依據、完工查驗方式。",
  "搬運路線、淨空及樓板承載依據": "填路徑及圖說、實測淨空、樓板承載查驗資料。",
  "頂升、移運與防傾倒措施": "填核定作業順序、適用機具與防傾倒查驗。",
  "定位、固定及驗收程序": "填定位基準、固定依據與驗收責任。",
  "範圍、深度與土質": "填實際開挖區域、深度、面積與地質資料。",
  "作業主管": "填依法適用的作業主管姓名及資格確認。",
  "地下管線確認": "填管線探查、圖說及相關單位確認結果。",
  "擋土支撐與排水": "填核定設計、現場支撐／排水及查驗結果。",
  "人車動線及出入口": "填人車區分、管制及安全進出位置。",
  "地質、地下水及鄰近設施": "填實際調查資料、鄰近設施與可能影響。",
  "分段開挖與支撐順序": "依核定開挖及支撐計畫記錄各階段查驗點。",
  "監測、異常及撤離條件": "填核定監測項目、判定／停工條件及撤離責任。",
  "施工順序、各階段負責人與查驗點": "按實際步驟分段填寫，列每段負責人、檢查紀錄及停工條件。",
  "現場防護措施與停工條件": "填本次核定措施、改善追蹤、異常停工與復查，不以範例當現場已完成。",
  "風險分級依據及可接受標準": "填公司評估標準、文件版本及可接受條件。",
  "風險分級依據／可接受標準（公司準則或評估指引）": "填適用公司準則名稱、版本及可接受標準。",
  "實際作業條件、範圍及共同作業分工": "填實際工項、區域、環境、時段、相關承攬人及協調分工。",
  "停工條件、改善／複核及執行佐證說明": "填未通過項目、改善責任／期限、複查及證據編號。",
  "緊急應變、通報聯絡人及救援動線": "填本次應變人員、聯絡方式、集合點與救援動線。",
  "緊急應變與救援安排": "填本次緊急聯絡、撤離與救援人員設備安排。",
  "作業步驟": "例：進場、搬運、定位；按實際施工拆成可評估的步驟。",
  "作業步驟／工項": "填本次具體步驟；可拆分一個工項的不同危害。",
  "危害因素": "填該步驟可能的事故及後果，確認題庫是否適用。",
  "原始風險": "依公司準則填可能性、嚴重度、分數及等級。",
  "防護措施": "填依現場規劃的具體控制措施及執行方式。",
  "防護措施（可修改）": "題庫只供起點，填實際可行的措施、驗證及查驗依據。",
  "殘餘風險": "依實際控制成效重評可能性與嚴重度，不自動降低。",
  "預估殘餘風險": "依預定措施評估成效，不等同已實施或安全確認。",
  "負責人": "填該風險措施實際負責者姓名。",
  "防護責任人": "填執行及查驗防護措施的指定人員。",
  "審核意見": "填核備依據、應改善事項及須複核條件。",
  "作業中監火、環境變化及異常處置紀錄": "填實際巡視時間、異常及處置，不預設無異常。",
  "完工監火起訖時間、復查人及餘火檢查結果（結案時填寫）": "填實際時間、復查人員及結果。",
  "作業中檢查及異常處置": "填實際查驗、異常、停工或改善處置。",
  "完工復查結果（結案時填寫）": "填實際查驗結果及復查人；未完成不得勾結案。"
};
function workFieldHint(label) {
  return WORK_FIELD_GUIDANCE[label] || '填寫本次實際資料並核對相關紀錄，不確定時請向負責人確認。';
}
function workGuidedLabel(label, control, longField=false) {
  const hint=escapeHtml(workFieldHint(label));
  return `<label class="work-guided-label${longField?' work-field-long':''}">${escapeHtml(label)}${control}<small class="work-field-help" aria-hidden="true">填寫提示：${hint}</small></label>`;
}
function workHintAttributes(label, displayHint=workFieldHint(label)) {
  const hint=escapeHtml(workFieldHint(label));
  return `placeholder="${escapeHtml(displayHint)}" title="${hint}" aria-description="${hint}"`;
}
// Printable owner/supervisor review is intentionally blank and never changes the record status.
function workPaperReviewHtml() {
  return `<div class="work-paper-review"><strong>業主／監造紙本簽核（留白）</strong>
    <span>審查結果：□ 同意　□ 補正　□ 退回
審查意見：_______________________________
　
簽章：________________　日期：_______________
僅供列印後親簽；不代表系統核准或已完成政府通報。</span></div>`;
}
function permitTitle(row) {
  return row.title || (row.type === 'lifting' ? '吊掛作業計畫書' : PERMIT_TYPES[row.type].title);
}

const PERMIT_DRAFT_KIND='work-permit-draft-v1';
const isPermitDraft=row=>row?.kind===PERMIT_DRAFT_KIND||row?.status==='draft';

function permitUsable(row, today = getLocalDateString()) {
  return !isPermitDraft(row) && row.status === 'approved' && row.date === today && row.end > getLocalTimeString();
}

function applyMeetingPermits(meeting, rows) {
  if (!rows.length || rows.some(row => !permitUsable(row) || !Object.hasOwn(PERMIT_TYPES, row.type)))
    throw Error('請重新載入並選取今日已核准且尚未到期的許可');
  const unique = items => [...new Set(items)];
  const ids = unique(rows.map(row => row.type==='moving' ? 'chiller-rigging' : row.type));
  const presets = ids.map(id => HAZARD_PRESETS.find(preset => preset.id === id));
  meeting.selectedPresets = ids;
  meeting.permitRefs = rows.map(row => row.planId ? row.id+'（計畫 '+row.planId+'）' : row.id);
  meeting.permitChecks = unique(rows.flatMap(row => row.checks));
  for (const key of ['hazards', 'measures', 'ppe']) {
    meeting[key] = unique([...meeting[key], ...presets.flatMap(preset => preset[key])]);
  }
  const risks = rows.flatMap(row=>row.planRisks || []);
  meeting.hazards = unique([...meeting.hazards,...risks.map(item=>item.hazard)]);
  meeting.measures = unique([...meeting.measures, ...rows.map(row => row.controls), ...risks.map(item=>item.control)]);
  meeting.workSummary = unique(rows.map(row => row.task)).join('、');
  meeting.customSummary = true;
  meeting.location = unique(rows.map(row => row.location)).join('、');
  meeting.contractor = unique(rows.map(row => row.contractor)).join('、');
}

// Keep the plan editor inside the visible mobile viewport while the keyboard is open.
// Do not change the global viewport meta or reset a user's intentional pinch zoom.
function bindWorkPlanViewport(modal,form) {
  const mobile = matchMedia('(max-width: 760px), (pointer: coarse) and (max-width: 960px) and (max-height: 560px)');
  const viewport=window.visualViewport;
  const header=form.querySelector('.permit-bar');
  let raf=0, reveal=false;
  const update=()=>{
    raf=0;
    const shouldReveal=reveal;reveal=false;
    if(!modal.open || !mobile.matches) {
      for(const key of ['top','left','width','height'])modal.style.removeProperty('--work-plan-'+key);
      return;
    }
    // At deliberate magnification, leave the existing size alone and let the browser pan.
    if(viewport && Math.abs(viewport.scale-1)>0.05)return;
    const rect={top:viewport?.offsetTop||0,left:viewport?.offsetLeft||0,width:viewport?.width||innerWidth,height:viewport?.height||innerHeight};
    for (const key of Object.keys(rect)) modal.style.setProperty('--work-plan-'+key,Math.round(rect[key])+'px');
    if(!shouldReveal)return;
    const active=document.activeElement;
    if(!form.contains(active) || !active.matches('input:not([type=checkbox]):not([type=file]), textarea, select'))return;
    const item=active.getBoundingClientRect(), frame=modal.getBoundingClientRect();
    const top=Math.max(frame.top,header?.getBoundingClientRect().bottom||frame.top)+8;
    const footer=form.querySelector('.field-form-footer');
    const footTop=footer&&getComputedStyle(footer).position==='sticky'?footer.getBoundingClientRect().top:frame.bottom;
    const bottom=Math.max(top+45,Math.min(frame.bottom-14,footTop-8));
    // Scroll only the dialog, not the underlying TBM or the browser viewport.
    if(item.bottom>bottom)modal.scrollTop+=item.bottom-bottom;
    else if(item.top<top)modal.scrollTop+=item.top-top;
  };
  const schedule=(ensure=false)=>{reveal ||= ensure;if(!raf)raf=requestAnimationFrame(update);};
  const resize=()=>schedule(true), scroll=()=>schedule(false);
  // Explicit pointer/scroll actions take precedence over revealing the earlier
  // focused field. Never reposition the dialog during a button press.
  const userNavigation=()=>{reveal=false;};
  for(const n of form.querySelectorAll('input[type=number]')) n.inputMode='decimal';
  form.addEventListener('pointerdown',userNavigation,true);
  modal.addEventListener('wheel',userNavigation,{passive:true});
  modal.addEventListener('touchmove',userNavigation,{passive:true});
  form.addEventListener('focusin',resize);
  window.addEventListener('resize',resize);
  viewport?.addEventListener('resize',resize);
  viewport?.addEventListener('scroll',scroll);
  mobile.addEventListener?.('change',resize);
  schedule();
  return ()=>{
    if(raf)cancelAnimationFrame(raf);
    form.removeEventListener('focusin',resize);
    form.removeEventListener('pointerdown',userNavigation,true);
    modal.removeEventListener('wheel',userNavigation);
    modal.removeEventListener('touchmove',userNavigation);
    window.removeEventListener('resize',resize);
    viewport?.removeEventListener('resize',resize);
    viewport?.removeEventListener('scroll',scroll);
    mobile.removeEventListener?.('change',resize);
  };
}

function createWorkPermits({ent, getProj, getDb, withProject, isPmOrAdmin, isArchived, compressInspectionPhoto, renderEnterpriseWorkspace, addCanvasPaginatedToPdf}) {
  const labels = {pending:'待審核', approved:'已核准', rejected:'已退回', closed:'已結案'};
  const esc = escapeHtml;
  let filter = 'all';
  const writable = p => p && !p.deleting && !p.restoreInProgress && !isArchived(p) && ent.user && window.isEnterprisePlanActive();
  const ownDraft=(row,u=ent.user)=>row?.kind===PERMIT_DRAFT_KIND&&row.status==='draft'&&row.author===u?.uid&&row.submittedBy===u?.email;
  const samePermitAccount=(p,u)=>!!p&&!!u&&writable(getProj())&&getProj()?.id===p.id&&ent.user?.uid===u.uid&&ent.user?.email===u.email&&!window.switchingWorkspace&&!window.__tbmWipingLocalData;
  const action = (label, handler, primary = false) =>
    `<button type="button" class="permit-action ${primary ? 'primary' : ''}" onclick="${handler}">${label}</button>`;

  function approvedPlanPicker() {
    if (ent.loadingDetails) return '<p class="text-xs">正在載入核准計畫…</p>';
    if (ent.detailErrors?.includes('plans')) return '<p role="alert">核准計畫讀取失敗，請重新整理。</p>';
    const rows=(ent.plans || []).filter(row=>row.status==='approved' && Object.hasOwn(PERMIT_TYPES,row.type));
    return `<section class="work-guide-banner">
      <h3>從核准作業計畫直接開許可</h3>
      <p>帶入工程資料、作業條件、防護措施與配置圖；仍須逐項核對當日實況、有效時段、勤前檢點及簽核。</p>
      ${rows.length ? `<div class="permit-bar">
        <label class="flex-1">選擇已核准的作業計畫<select id="permitPlanSource"><option value="">請選擇計畫</option>
        ${rows.map(row=>`<option value="${esc(row.id)}">${esc(row.task)}｜${esc(row.location)}｜${esc(row.id)}</option>`).join('')}</select></label>
        ${action('從核准計畫帶入','workPermits.fromPlan()',true)}</div>` :
        `<p>目前無可帶入的核准計畫。</p>${action('前往作業計畫書',"setEnterpriseSubTab('plans')")}`}
      ${ent.partialDetails?.includes('plans') ? action('載入完整計畫紀錄','loadAllProjectDetails()') : ''}
    </section>`;
  }
  let openingPlan=false;
  async function fromPlan() {
    const p=getProj(),user=ent.user,id=byId('permitPlanSource')?.value;
    if (openingPlan || !writable(p)) return;
    const chosen=(ent.plans || []).find(row=>row.id===id && row.status==='approved' && Object.hasOwn(PERMIT_TYPES,row.type));
    if(!chosen) return showToast('請選擇已核准的作業計畫','warning');
    openingPlan=true;
    try {
      const ref=getDb().collection('projects').doc(p.id);
      const doc=await ref.collection('plans').doc(chosen.id).get({source:'server'});
      const fresh=doc.data();
      if (!writable(getProj()) || getProj().id!==p.id || ent.user?.uid!==user.uid ||
          !doc.exists || fresh?.status!=='approved' || fresh.type!==chosen.type)
        throw Error('核准版本或專案已變更，請重新整理');
      open(fresh.type,{...fresh,id:chosen.id});
    } catch(e) { showToast('帶入計畫失敗：'+e.message,'error'); }
    finally { openingPlan=false; }
  }
  function panel(p) {
    const rows = ent.permits || [];
    const visible = rows.filter(row => !isPermitDraft(row) && ['pending','approved','rejected','closed'].includes(row.status) && Object.hasOwn(PERMIT_TYPES, row.type) && (filter === 'all' || filter === row.status));
    const drafts=rows.filter(row=>isPermitDraft(row)&&Object.hasOwn(PERMIT_TYPES,row.type));
    const own= drafts.filter(row=>ownDraft(row));
    const cards = Object.keys(WORK_PLANS).filter(type=>Object.hasOwn(PERMIT_TYPES,type)).map(type=>[type,PERMIT_TYPES[type]]).map(([type,spec]) =>
      `<button type="button" onclick="workPermits.open('${type}')"><i class="fa-solid ${spec.icon}"></i>${spec.title}<span>＋</span></button>`).join('');
    return `<div class="permit-panel">
      ${writable(p) ? `${approvedPlanPicker()}<h3>未有計畫時：手動新增作業許可</h3><div class="permit-types plan-types">${cards}</div>` : ''}
      <section class="work-guide-banner"><h3>未送審草稿（我的草稿 ${own.length}）</h3>
        <p>草稿隸屬此工程專案，成員具有專案讀取權限；只有原建立人可續填及送審。草稿不代表已查驗、不進入待審核或作業許可紀錄。</p>
        ${own.map(row=>'<div class="permit-row'+(writable(p)?' draft-delete-card':'')+'">'+(writable(p)?draftDeleteButton('permit',row.id):'')+'<div class="record-card-copy"><strong>'+esc(permitTitle(row))+'｜'+esc(row.task||'尚未填寫作業內容')+'</strong><small>'+esc(row.id)+' ｜ 草稿未送審</small></div>'+
          (writable(p)?action('續填草稿',"workPermits.resume('"+eventArg(row.id)+"')",true):'<small>專案已封存／唯讀</small>')+action('預覽 A4',"workPermits.draftPdf('"+eventArg(row.id)+"',true)")+action('下載 A4（草稿紙本）',"workPermits.draftPdf('"+eventArg(row.id)+"')")+'</div>').join('')||'<p>尚無我的許可草稿。</p>'}
        ${ent.partialDetails?.includes('permits')?action('載入完整許可及草稿','loadAllProjectDetails()'):''}</section>
      <div class="permit-bar"><h3>許可紀錄</h3>
        <p class="text-xs">A4 PDF 可列印，文件末尾預留業主／監造紙本簽核欄。</p>
        <select aria-label="篩選許可狀態" onchange="workPermits.filter(this.value)">
        ${Object.entries({all:'全部狀態',...labels}).map(([key,label])=>`<option value="${key}" ${key===filter?'selected':''}>${label}</option>`).join('')}
        </select>
      </div>
      ${writable(p) ? `<div class="permit-bar"><span>勾選今日有效或稍後生效的許可，可合併開單。</span>${action('帶入今日工具箱會議','workPermits.start()',true)}</div>` : ''}
      ${ent.detailErrors?.includes('permits') ? '<p role="alert">許可紀錄讀取失敗，請確認專案權限後重新整理。</p>' : ''}
      ${visible.map(row => {
        const id = eventArg(row.id);
        const expired = row.status === 'approved' && (row.date < getLocalDateString() || (row.date === getLocalDateString() && !permitUsable(row)));
        return `<div class="permit-row"><label>
          ${writable(p) && permitUsable(row) ? `<input type="checkbox" name="tbmPermit" value="${esc(row.id)}">` : ''}
          <span><strong>${esc(permitTitle(row))} · ${esc(row.task)}</strong>
          <small>${esc(row.date)}　${esc(row.start)}–${esc(row.end)} ｜ ${esc(row.location)} ｜ ${esc(row.contractor)}</small>
          <small>${esc(row.id)}${row.planId?' ｜ '+esc(row.planId):''}</small></span></label>
          <b>${expired ? '已到期' : esc(labels[row.status] || '待確認')}</b>
          ${action(row.status==='pending' && isPmOrAdmin(p) && writable(p) ? '檢視與審核' : '檢視紀錄',`workPermits.view('${id}')`)}
          ${action('預覽 A4',`workPermits.pdf('${id}',true)`)}${action('A4 PDF',`workPermits.pdf('${id}')`)}
        </div>`;
      }).join('') || '<p>目前沒有符合條件的許可紀錄。</p>'}
    </div>`;
  }

  const workPersonSpecs = {
    '現場負責人':{parts:['phone']}, '申請人':{parts:['phone']},
    '起重機操作人員':{parts:['credential','phone']}, '吊掛人員':{parts:['credential','phone'],multiple:true},
    '指揮人員':{parts:['credential','phone']}, '動火人員':{parts:['credential','phone'],multiple:true},
    '監火人員':{parts:['shift','phone']}, '作業人員':{parts:['credential','phone'],multiple:true},
    '進入人員':{parts:['credential','phone'],multiple:true}, '監視人員':{parts:['phone']},
    '停送電負責人':{parts:['credential','phone']}, '作業主管':{parts:['credential','phone']}
  };
  const personPartLabels={name:'姓名',credential:'作業資格／證明編號',phone:'聯絡電話',shift:'在場時段'};
  const personKeys=spec=>['name',...spec.parts];
  function parseWorkPeople(value,spec) {
    const original=String(value||'');
    const keys=personKeys(spec), blocks=original.split(/\n\s*\n/);
    const parsed=blocks.map(block=>{
      const lines=block.split(/\r?\n/), row={};
      for(const line of lines) {
        const key=keys.find(k=>line.startsWith(personPartLabels[k]+'：'));
        if(!key || Object.hasOwn(row,key))return null;
        row[key]=line.slice(personPartLabels[key].length+1);
      }
      return row.name?row:null;
    });
    if (parsed.length<=(spec.multiple?10:1) && parsed.every(Boolean))return {rows:parsed,legacy:false};
    return {rows:[{name:original.replace(/[\r\n]+/g,' ')}],legacy:/[\r\n]|證號|電話|資格|聯絡/.test(original)};
  }
  function personRow(spec, value={}) {
    return `<div class="work-person-row" data-person-row><div class="work-person-fields">${personKeys(spec).map(key=>
      `<label>${personPartLabels[key]}${key==='name'?'':'（選填）'}<input data-person-part="${key}" type="${key==='phone'?'tel':'text'}" autocomplete="off" maxlength="${key==='credential'?100:80}" ${key==='name'?'required':''}
        value="${esc(value[key]||'')}" placeholder="${key==='name'?'填實際姓名':key==='credential'?'適用的資格證明編號':key==='phone'?'可供作業聯絡的電話':'例：08:00–17:00'}"></label>`).join('')}</div>
      ${spec.multiple?'<button class="permit-action work-person-remove" type="button" data-person-remove>移除此人員</button>':''}</div>`;
  }
  function personField(name,label,value,spec) {
    const parsed=parseWorkPeople(value,spec);
    return `<fieldset class="work-person-field work-field-long" data-person-field data-person-role="${esc(label)}"><legend>${esc(label)}</legend>
      <input type="hidden" data-person-value name="${name}" value="${esc(value)}">
      ${parsed.legacy?'<small class="work-person-hint">舊版文字已保留，請按需要拆分核對。</small>':''}
      <div data-person-rows>${parsed.rows.map(row=>personRow(spec,row)).join('')}</div>
      ${spec.multiple?'<button class="permit-action" type="button" data-person-add>＋ 新增人員</button>':''}
      <small class="work-person-hint">${esc(workFieldHint(label))}${spec.parts.includes('credential')?'（請勿填身分證字號）':''}</small>
      </fieldset>`;
  }
  function readPersonRows(group) {
    return [...group.querySelectorAll('[data-person-row]')].map(row=>Object.fromEntries(
      [...row.querySelectorAll('[data-person-part]')].map(input=>[input.dataset.personPart,input.value.trim()])));
  }
  function syncWorkPeople(form,strict=false) {
    for(const group of form.querySelectorAll('[data-person-field]')) {
      const rows=readPersonRows(group), hidden=group.querySelector('[data-person-value]');
      if(strict && rows.some(row=>!row.name))throw Error(group.dataset.personRole+'：請填寫每位人員的姓名');
      // Preserve unchanged legacy values verbatim. New entries are readable, labelled text in the same old schema.
      const value=JSON.stringify(rows)===group.dataset.personInitial
        ? group.dataset.personOriginal
        : rows.length===1 && Object.keys(rows[0]).every(key=>key==='name'||!rows[0][key]) ? rows[0].name
        : rows.map(row=>Object.entries(row).filter(([,v])=>v).map(([key,v])=>personPartLabels[key]+'：'+v).join('\n')).join('\n\n');
      if(strict && value.length>650)throw Error(group.dataset.personRole+'：人員資訊超過650字，請精簡並附完整名冊');
      hidden.value=value;
    }
  }
  function bindWorkPeople(form) {
    const enableRemove=group=>{
      const rows=group.querySelectorAll('[data-person-row]');
      for (const btn of group.querySelectorAll('[data-person-remove]'))btn.disabled=rows.length<=1;
      const add=group.querySelector('[data-person-add]');if(add)add.disabled=rows.length>=10;
    };
    const initialize=()=>{
      for(const g of form.querySelectorAll('[data-person-field]')) {
        if(Object.hasOwn(g.dataset,'personInitial'))continue;
        g.dataset.personInitial=JSON.stringify(readPersonRows(g));
        g.dataset.personOriginal=g.querySelector('[data-person-value]').value;
        enableRemove(g);
      }
    };
    initialize();form.addEventListener('work-equipment-added',initialize);
    form.addEventListener('input',e=>{if(e.target.closest('[data-person-field]'))syncWorkPeople(form);});
    form.addEventListener('click',e=>{
      const button=e.target.closest('[data-person-add],[data-person-remove]');if(!button)return;
      const group=button.closest('[data-person-field]'), spec=workPersonSpecs[group.dataset.personRole];
      if(!spec?.multiple)return;
      if(button.hasAttribute('data-person-add') && group.querySelectorAll('[data-person-row]').length<10){
        const rows=group.querySelector('[data-person-rows]');
        rows.insertAdjacentHTML('beforeend',personRow(spec));rows.lastElementChild.querySelector('[data-person-part=name]').focus();
      } else if(button.hasAttribute('data-person-remove') && group.querySelectorAll('[data-person-row]').length>1)button.closest('[data-person-row]').remove();
      enableRemove(group);syncWorkPeople(form);form.dispatchEvent(new Event('change',{bubbles:true}));
    });
  }
  const compactNumericHints={
    '吊物重量（kg）':'依量測填實際重量（kg）','設備重量（kg）':'依量測填實際重量（kg）',
    '作業半徑（m）':'依吊裝計畫填半徑（m）','吊臂長度（m）':'依配置填實際臂長（m）',
    '該工況額定荷重（kg）':'依荷重表填額定荷重（kg）','含吊具總吊重（kg）':'填含吊具總吊重（kg）'
  };
  function field(name, label, value = '', type = 'text') {
    if (type==='text' && Object.hasOwn(workPersonSpecs,label))return personField(name,label,value,workPersonSpecs[label]);
    // Multi-line values survive saving, plan revision and plan-to-permit import with line breaks intact.
    const isLong = type==='text' && (['task','location','reason','criteria','risk0','risk1','risk3'].includes(name) ||
      /^(detail|item)\d+$/.test(name));
    if(isLong) return workGuidedLabel(label,`<textarea required class="work-doc-autogrow" rows="2" name="${name}" maxlength="650" ${workHintAttributes(label)}>${esc(value)}</textarea>`,true);
    const positive = type === 'number' ? 'min="0.001" step="any" inputmode="decimal"' : '';
    return workGuidedLabel(label,`<input required name="${name}" type="${type}" ${positive} maxlength="180" value="${esc(value)}" ${workHintAttributes(label,compactNumericHints[label]||workFieldHint(label))}>`);
  }
  function signature(key, label) {
    return `<div class="permit-sign"><strong>${label}</strong>
      ${action('清除',`clearPad(byId('permit-${key}'))`)}
      <canvas id="permit-${key}" aria-label="${label}"></canvas><span id="hint-${key}">請親筆簽名</span></div>`;
  }
  function bindWorkPlanCompleteness(form) {
    if(!form.querySelector('[name=riskMethod]'))return ()=>{};
    const panel=document.createElement('div');panel.className='work-plan-completeness';
    panel.innerHTML='<div class="work-completeness-bar"><strong>送審前資料自檢</strong><span data-work-progress aria-live="polite"></span><button type="button" class="permit-action" data-work-next>前往下一個未填</button></div><small>僅核對填寫完整度，不等同作業資格、風險或業主核准。</small><p data-work-review-warning class="work-review-warning" hidden></p>';
    form.querySelector('.work-guide-banner')?.after(panel);
    const progress=panel.querySelector('[data-work-progress]'),next=panel.querySelector('[data-work-next]'),warning=panel.querySelector('[data-work-review-warning]');
    const attachment=form.elements.attachments, fileList=form.querySelector('[data-work-file-list]');
    let frame=0;let missing=[];
    const update=()=>{
      frame=0;
      let fileWarning='', attachmentCount=0;
      if(attachment) {
        const removed=!!form.elements.removeFiles?.checked;
        const oldCount=removed?0:Number(attachment.dataset.oldCount||0),
          oldBytes=removed?0:Number(attachment.dataset.oldPdfBytes||0),
          oldImages=removed?0:Number(attachment.dataset.oldImages||0);
        const files=[...attachment.files], pdfs=files.filter(f=>f.type==='application/pdf'||/\.pdf$/i.test(f.name||''));
        const oldIds=new Set(removed?[]:(attachment.dataset.oldPdfIds||'').split(','));
        const refs=new Map([...form.querySelectorAll('[data-qualification-file]:checked')]
          .filter(el=>!oldIds.has(el.dataset.qualificationFile)).map(el=>[el.dataset.qualificationFile,Number(el.dataset.qualificationSize||0)]));
        attachmentCount=oldCount+files.length+refs.size;
        if(attachmentCount>6)fileWarning='附件超過6份，請精簡或勾選移除原附件。';
        else if(oldImages+files.length-pdfs.length>2)fileWarning='照片附件最多2張，其餘佐證可使用 PDF。';
        else if(oldBytes+[...refs.values()].reduce((a,b)=>a+b,0)+pdfs.reduce((total,f)=>total+f.size,0)>5*1024*1024)fileWarning='PDF 附件合計超過5 MB，請壓縮。';
        attachment.setCustomValidity(fileWarning);
        const description=(oldCount?'已保留原附件 '+oldCount+' 份。':'')+
          (files.length?'已選：'+files.map(f=>f.name).join('、'):'')+(refs.size?' 已引用 '+refs.size+' 份資格台帳 PDF。':'');
        if(fileList && fileList.textContent!==description)fileList.textContent=description;
      }
      const planning=form.elements.planCranePhase?.value==='planning';
      const required=[...form.querySelectorAll('input[required],textarea[required],select[required]')]
        .filter(el=>!el.disabled && !(planning&&(el.closest('[data-work-transport-type="lifting"]')||el.name==='diagram')) && (el.getClientRects().length||el.closest('[data-transport-card]')));
      const signatures=planning?[]:[...form.querySelectorAll('canvas')];
      missing=required.filter(el=>!el.validity.valid || (!['file','checkbox','radio'].includes(el.type)&&!el.value.trim()));
      missing.push(...signatures.filter(el=>el.dataset.ink!=='true'));
      const total=required.length+signatures.length;
      const text=planning?`規劃填寫 ${total-missing.length}/${total}（非查驗）`:`必填項目 ${total-missing.length}/${total}`;
      if(progress.textContent!==text)progress.textContent=text;
      next.disabled=missing.length===0;
      const warnings=[];
      if(fileWarning)warnings.push(fileWarning);
      const credentials=planning?[]:[...form.querySelectorAll('[data-person-part=credential]')];
      if(planning)warnings.push('預定機具尚未查驗；實際一機三證、工況及原廠荷重表須於進場確認。');
      if(credentials.some(el=>!el.value.trim()))warnings.push('有資格證明編號未填；適用時請補登或附有效資格文件。');
      if(credentials.length && attachmentCount===0)warnings.push('尚未附機具或人員資格佐證；請依業主及實際作業要求檢附。');
      const editor=form.querySelector('[data-work-equipment-type="lifting"]');
      if(editor)for(const [index,item] of [...editor.querySelectorAll('[data-work-equipment-item]')].entries()){
        const key=Number(item.dataset.equipmentKey),size=Number(editor.dataset.equipmentFieldCount),prefix=editor.dataset.equipmentPrefix;
        const weights=[1,5,6].map(offset=>form.elements[prefix+(key*size+offset)]);
        if(weights.every(el=>el?.type==='number' && el.value && Number(el.value)>0)){
          const [object,rated,combined]=weights.map(el=>Number(el.value));
          if(combined<object || combined>rated)warnings.push('設備 '+(index+1)+'：請先核對吊物重量、含吊具總吊重及該工況額定荷重。');
        }
      }
      if(form.workTransportWarnings)warnings.push(...form.workTransportWarnings());
      const residual=form.querySelectorAll('[data-stage=risk4] output[data-risk-level="中"],[data-stage=risk4] output[data-risk-level="高"]');
      if(form.elements.riskMethod?.value==='matrix' && residual.length)warnings.push('仍有 '+residual.length+' 項中高殘餘風險，須依現場改善及複核。');
      const message=warnings.join(' ');
      if(warning.textContent!==message)warning.textContent=message;
      warning.hidden=!message;
    };
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(update);};
    const observer=new MutationObserver(events=>{if(events.some(e=>!panel.contains(e.target)&&!(fileList&&fileList.contains(e.target))))schedule();});
    observer.observe(form,{childList:true,subtree:true,attributes:true,attributeFilter:['data-ink','disabled','hidden']});
    form.addEventListener('input',schedule);form.addEventListener('change',schedule);
    next.onclick=()=>{
      update();const target=missing[0];if(!target)return;
      const card=target.closest('[data-transport-card]');if(card)card.open=true;
      target.scrollIntoView({block:'center',inline:'nearest',behavior:'auto'});
      if(target.tagName!=='CANVAS' && target.type!=='file')target.focus({preventScroll:true});
    };
    schedule();
    return ()=>{
      if(frame)cancelAnimationFrame(frame);observer.disconnect();
      form.removeEventListener('input',schedule);form.removeEventListener('change',schedule);
    };
  }
  // Support older mobile browsers without field-sizing:content, including Safari.
  function bindWorkDocumentGrowth(form) {
    let frame=0;
    const fitted=new WeakMap();
    const fit=el=>{
      if(!el.getClientRects().length)return;
      el.classList.add('work-doc-autogrow');
      const style=getComputedStyle(el);
      // Unchanged fields must not collapse/re-expand when another field blurs or the
      // completeness panel updates. This keeps the scroll anchor and signature pad stable.
      const key=JSON.stringify([el.clientWidth,el.value,el.placeholder,style.fontSize,style.lineHeight]);
      if(fitted.get(el)===key)return;
      el.style.height='auto';
      const border=(parseFloat(style.borderTopWidth)||0)+(parseFloat(style.borderBottomWidth)||0);
      el.style.height=Math.ceil(el.scrollHeight+border)+'px';
      fitted.set(el,key);
    };
    const all=()=>{frame=0;for(const el of form.querySelectorAll('textarea'))fit(el);};
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(all);};
    const input=e=>{if(e.target.matches('textarea'))fit(e.target);};
    const observer=new MutationObserver(schedule);
    observer.observe(form,{childList:true,subtree:true});
    form.addEventListener('input',input);
    form.addEventListener('change',schedule);
    window.addEventListener('resize',schedule);
    window.visualViewport?.addEventListener('resize',schedule);
    all();
    return ()=>{
      if(frame)cancelAnimationFrame(frame);
      observer.disconnect();
      form.removeEventListener('input',input);
      form.removeEventListener('change',schedule);
      window.removeEventListener('resize',schedule);
      window.visualViewport?.removeEventListener('resize',schedule);
    };
  }
  // Navigation only. Long paper-style forms stay fully visible and retain their
  // existing validation, source pickers, draft buttons, signatures and PDF output.
  function bindLongDocumentSectionLinks(form){
    const headings=[...form.querySelectorAll(':scope > h3')],submit=form.querySelector(':scope > button[type=submit]');
    if(headings.length<2||!submit)return;
    const sections=document.createElement('details');sections.className='long-doc-navigation';
    sections.innerHTML='<summary>長表單：快速前往各區段</summary><nav aria-label="填寫區段"></nav>';
    const nav=sections.querySelector('nav');
    const first=form.querySelector(':scope > .permit-grid');
    const go=(label,node)=>{
      if(!node)return;const b=document.createElement('button');b.type='button';b.className='permit-action';b.textContent=label;
      b.onclick=()=>{sections.open=false;node.scrollIntoView({block:'start',behavior:'auto'});if(node.matches('h3,div'))node.tabIndex=-1;node.focus({preventScroll:true});};
      nav.append(b);
    };
    if(first&&first.compareDocumentPosition(headings[0])&Node.DOCUMENT_POSITION_FOLLOWING)go('前往：基本資料',first);
    for(const h of headings)go('前往：'+h.textContent.trim(),h);
    go('前往：儲存／送審',submit);
    form.querySelector('.permit-bar').after(sections);
  }
  function dialog(title, content, submitLabel, save, workPlan=false) {
    const modal = document.createElement('dialog');
    modal.className = workPlan ? 'permit-dialog work-plan-dialog' : 'permit-dialog';
    modal.setAttribute('aria-label', title);
    modal.innerHTML = `<form class="permit-panel"><div class="permit-bar"><h3>${esc(title)}</h3>
      ${action('關閉',"this.closest('dialog').close()")}</div>${save ? '<p class="work-guide-banner">欄位下方灰字為填寫提示；選取欄位時加亮顯示，不會自動帶入資料或判定合格。</p>' : ''}${content}
      <p role="alert" class="text-rose-700"></p>
      ${save ? `<button type="submit" class="permit-action primary">${submitLabel}</button>` : ''}</form>`;
    document.body.appendChild(modal);
    const form = modal.querySelector('form');
    let releaseViewport=()=>{},releaseGrowth=()=>{},releaseChecklist=()=>{};
    modal.onclose = () => {releaseViewport();releaseGrowth();releaseChecklist();modal.remove();};
    if(workPlan && matchMedia('(max-width:760px), (pointer:coarse) and (max-width:960px) and (max-height:560px)').matches)
      form.querySelector('.permit-bar button')?.setAttribute('autofocus','');
    modal.showModal();
    if(workPlan)releaseViewport=bindWorkPlanViewport(modal,form);
    releaseGrowth=bindWorkDocumentGrowth(form);
    bindWorkPeople(form);
    if(workPlan)releaseChecklist=bindWorkPlanCompleteness(form);
    if(save)bindLongDocumentSectionLinks(form);
    for (const canvas of form.querySelectorAll('canvas')) {
      bindPad(canvas, canvas.id.replace('permit-', 'hint-'), ()=>'#13283c', ink=>canvas.dataset.ink=String(ink), false);
    }
    const ink = key => {
      const canvas = form.querySelector('#permit-' + key);
      if (canvas.dataset.ink !== 'true') throw Error('請完成' + canvas.getAttribute('aria-label'));
      const url = cropSignatureCanvasToDataUrl(canvas);
      if (!url) throw Error('請重新簽名');
      return url;
    };
    form.onsubmit = async event => {
      event.preventDefault();
      if (!save || form.inert) return;
      let values;
      try {syncWorkPeople(form,true);values=new FormData(form);}
      catch(e){form.querySelector('[role=alert]').textContent=e.message;return;}
      form.inert = true;
      try {
        for (const [key,value] of values) {
          const optionalCraneEstimate=/^planCraneM[0-9]{2,4}(radius|height)$/.test(key)&&form.elements[key]?.hasAttribute('data-crane-optional-estimate');
          if (key !== 'result' && !optionalCraneEstimate && typeof value === 'string' && !value.trim()) throw Error('請填妥所有欄位');
        }
        await save(values, ink);
        modal.close();
      } catch(e) {
        form.querySelector('[role=alert]').textContent = e.message;
      } finally { form.inert = false; }
    };
    return form;
  }

  async function write(p, user, id, prior, change) {
    const current = () => samePermitAccount(p,user);
    if (!current()) throw Error('登入或專案已變更，請重新開啟');
    const saved = await withProject(getDb(), p, async (tx, ref, live) => {
      const doc = ref.collection('permits').doc(id);
      const snap=await tx.get(doc),row=snap.data();
      if (!current() || live.name !== p.name || snap.metadata?.fromCache || snap.metadata?.hasPendingWrites ||
          (prior ? !row || row.version !== prior.version || row.status !== prior.status || (isPermitDraft(prior)&&row.updatedAt!==prior.updatedAt) : !!row))
        throw Error('紀錄已變更，請重新整理');
      if (!isPmOrAdmin(live) && !live.memberEmails?.includes(user.email)) throw Error('專案成員權限已變更');
      if (isPermitDraft(prior)&&(!ownDraft(row,user)||row.type!==change.type||row.planId!==(change.planId||'')))
        throw Error('僅原建立者可續填或送審，計畫關聯不得自行變更。');
      if (prior?.status === 'pending' && !isPmOrAdmin(live)) throw Error('僅專案負責人或管理員可審核');
      if (prior?.status === 'approved' && !isPmOrAdmin(live) && row.author !== user.uid) throw Error('限申請人或主管辦理');
      // Draft-only state must never be carried into a submitted/approved permit.
      const next = {...(isPermitDraft(prior)?{}:row), ...change, version:(row?.version || 0)+1, updatedAt:Math.max(Date.now(),Number(row?.updatedAt||0)+1)};
      if (next.status!=='draft' && next.planId && (!prior || isPermitDraft(prior) || change.status==='approved')) {
        await requireCurrentPlan(tx,ref,next.planId,next.type);
      }
      if (new TextEncoder().encode(JSON.stringify(next)).length > 940*1024) throw Error('檔案過大，請縮小配置圖或簽名');
      tx.set(doc, next);
      return {...next,id};
    });
    if (!current()) throw Error('帳號或專案已變更，請重新整理以確認是否儲存成功。');
    ent.permits = [saved,...(ent.permits || []).filter(row=>row.id!==id)];
    ent.activeSubTab = 'permits';
    filter = 'all';
    renderEnterpriseWorkspace();
    showToast(saved.status==='draft'?'草稿已儲存，尚未送審':'已儲存作業文件','success');
    return saved;
  }

  const permitDraftFields=['task','location','contractor','applicant','date','start','end','controls'];
  function capturePermitDraftPeople(form){
    return [...form.querySelectorAll('[data-person-field]')].map(group=>({field:group.querySelector('[data-person-value]').name,rows:readPersonRows(group)}));
  }
  function restorePermitDraftPeople(form,people){
    const map=new Map((Array.isArray(people)?people:[]).map(item=>[item.field,item.rows]));
    for(const group of form.querySelectorAll('[data-person-field]')){
      const hidden=group.querySelector('[data-person-value]'),spec=workPersonSpecs[group.dataset.personRole],rows=map.get(hidden.name);
      if(!spec||!Array.isArray(rows)||!rows.length||rows.length>(spec.multiple?10:1)||
        rows.some(row=>!row||!personKeys(spec).every(k=>typeof row[k]==='string'&&row[k].length<=(k==='credential'?100:80))))continue;
      group.querySelector('[data-person-rows]').innerHTML=rows.map(row=>personRow(spec,row)).join('');
      group.dataset.personInitial=JSON.stringify(readPersonRows(group));
      group.dataset.personOriginal=hidden.value;
      group.querySelectorAll('[data-person-remove]').forEach(btn=>btn.disabled=rows.length<=1);
      const add=group.querySelector('[data-person-add]');if(add)add.disabled=rows.length>=10;
    }
    form.dispatchEvent(new Event('work-equipment-added'));
  }
  function permitDetails(data,form,spec,equipment,strict){
    if(!equipment)return spec.fields.map((label,i)=>({label,value:String(data.get('item'+i)||'').trim()}));
    if(form.querySelector('[data-work-transport-type]'))return equipment.read(data,strict);
    if(strict)return equipment.read(data,form);
    // Historical flat equipment requirements remain structurally locked to the source plan;
    // an incomplete draft retains every item, including unfilled values.
    return [...form.querySelectorAll('[data-work-equipment-item]')].flatMap((item,index)=>{
      const key=Number(item.dataset.equipmentKey);
      return spec.fields.map((label,i)=>({label:index?'設備 '+(index+1)+'｜'+label:label,value:String(data.get('item'+(key*spec.fields.length+i))||'').trim()}));
    });
  }
  let resuming=false;
  async function resume(id){
    const p=getProj(),user=ent.user;
    if(resuming||!samePermitAccount(p,user))return;
    resuming=true;
    try{
      const ref=getDb().collection('projects').doc(p.id),snap=await ref.collection('permits').doc(id).get({source:'server'}),row=snap.data();
      if(!samePermitAccount(p,user)||!snap.exists||snap.metadata?.fromCache||snap.metadata?.hasPendingWrites||!ownDraft(row,user)||!Object.hasOwn(PERMIT_TYPES,row.type))
        throw Error('草稿不存在、資料尚未同步或非原建立人。');
      let plan=null,stale=false;
      if(row.planId){
        try{
          const source=await ref.collection('plans').doc(row.planId).get({source:'server'}),data=source.data();
          if(!source.exists||source.metadata?.fromCache||source.metadata?.hasPendingWrites||data?.status!=='approved'||data.type!==row.type)stale=true;
          else plan={...data,id:row.planId};
        }catch{stale=true;}
      }
      if(!samePermitAccount(p,user))throw Error('帳號或專案已切換。');
      open(row.type,plan,{...row,id},stale);
    }catch(e){showToast('無法續填草稿：'+e.message,'error');}
    finally{resuming=false;}
  }

  function open(type, plan = null, draft = null, stalePlan=false, preliminary=null) {
    const p = getProj(), user = ent.user;
    if (!samePermitAccount(p,user) || !Object.hasOwn(PERMIT_TYPES,type) || (draft&&!ownDraft(draft,user))) return;
    const spec = PERMIT_TYPES[type],title=draft?.title||spec.title,planId=draft?.planId||plan?.id||'',base=draft||plan||(type==='lifting'&&preliminary?{task:preliminary.task,location:preliminary.location,contractor:preliminary.contractor}:{});
    const id = draft?.id || (type === 'hotwork' ? 'HW' : type === 'lifting' ? 'LT' : 'WP') + '-' + generateMeetingKey();
    const fields = spec.fields.map((label,i)=>field('item'+i,label,base.details?.find(item=>item.label===label)?.value || '',/（kg|（m）/.test(label)?'number':'text')).join('');
    const sourceDetails=workSafetyBaseDetails(base.details);
    const compliance=workSafetyCompliance(type,'permit',draft?.details||[],plan?.details||[]);
    const equipment=hasWorkEquipment(type)?(planId&&sourceDetails.length&&!sourceDetails.some(x=>x.section)?workEquipmentEditor(type,spec.fields,'item',sourceDetails,field,true):workTransportEditor(type,spec.fields,'item',sourceDetails,field,!!planId,!!draft)):null;
    const originalDiagram=planId?(plan?.diagram||draft?.diagram||''):(draft?.diagram||'');
    let prior=draft;
    const form=dialog(title, `
      <p>${esc(p.name)} ｜ ${esc(id)}</p>
      ${draft?'<p class="work-guide-banner">未送審草稿。上次填寫內容已帶回；任何簽名不會沿用，需重新親簽。先前的檢點選項只供參考，請重新逐項核對。</p>':''}
      ${planId ? `<strong>依據核准計畫 ${esc(planId)}</strong><p>此表沿用計畫資料，不代表已查驗。請核對當日實際人員、機具、數值與條件；不符核准範圍時應先修訂評估及計畫，再送審許可。</p>` : ''}
      ${stalePlan?'<p class="work-guide-banner">原計畫尚未確認為現行核准版本，本草稿可繼續保存，但不可送審。請先確認最新核准計畫；必要時從新版計畫另開許可。</p>':''}
      ${type==='lifting'&&preliminary&&!planId?`<section class="work-guide-banner" data-preliminary-permit-reference><strong>預定規劃參考 ${esc(preliminary.id)}｜獨立吊掛許可（非核准計畫帶入）</strong><p style="white-space:pre-line">${esc(preliminary.summary)}</p><p>只帶入基本作業資料；不帶入或推算實際吊車、額定荷重、工況、資格或檢點結果。依適用法令或業主要求須先核准正式計畫者，仍應先完成。</p></section>`:''}
      <div class="permit-grid">${field('task','作業內容',base.task)}${field('location','作業地點',base.location)}
      ${field('contractor','承攬廠商',draft?base.contractor:(base.contractor||p.contractors?.[0]||''))}${field('applicant','申請人',draft?base.applicant:user.name)}
      ${field('date','作業日期',draft?base.date:getLocalDateString(),'date')}
      ${field('start','有效起始時間',draft?base.start:'','time')}${field('end','有效截止時間（同日）',draft?base.end:'','time')}</div>
      <h3>作業條件及人員</h3>
      ${type==='lifting'?'<section class="work-guide-banner"><strong>進場實際查核｜一機三證</strong><p>依適用法令及業主要求，查驗有效機具檢查合格證（適用時）、起重機操作人員資格及吊掛作業人員訓練／資格證明。核對原件、人機與效期，再填實際車號、規格、人員、工況及下方檢點。另確認原廠荷重表、總吊重、吊具與地盤支腿。未查驗或不符不得勾選合格。</p><p class="text-xs"><a href="https://www.wra.gov.tw/wralaw/Law_Content.aspx?n=9334&amp;s=10178&amp;sms=9191" target="_blank" rel="noopener noreferrer">參考：水利署施工規範第01574章</a>；依現場契約與法令適用。</p></section>':''}
      ${equipment?equipment.html:`<div class="permit-grid">${fields}</div>`}
      ${compliance.html}
      ${type==='lifting' && !planId ? `<label>吊掛配置圖（拍照或上傳）<input ${originalDiagram?'':'required'} type="file" accept="image/*" name="diagram"></label>${imageSource(originalDiagram)?'<p>已保留草稿配置圖；可選擇新圖替換。</p><img alt="已保存草稿配置圖" style="max-height:180px;max-width:100%" src="'+imageSource(originalDiagram)+'">':''}` : ''}
      ${workGuidedLabel('現場防護措施與停工條件',`<textarea required name="controls" maxlength="650" rows="3" ${workHintAttributes('現場防護措施與停工條件')}>${esc(base.controls)}</textarea>`)}
      <h3>作業前檢點</h3>
      ${spec.checks.map((check,i)=>`<label class="permit-check"><input required type="checkbox" data-permit-check="${i}"><span><span data-permit-check-label>${esc(check)}</span>${draft?.draftChecks?.includes(i)&&(type!=='panel-loto'||draft.details?.some(isWorkSafetyDetail))?'<small class="block">草稿曾勾選；本次須重新確認</small>':''}</span></label>`).join('')}
      <div class="permit-grid">${signature('applicant','申請人簽名')}${type==='hotwork'?signature('watch','監火人簽名'):''}</div>
      <p>可在資料未填完整或未簽名時先儲存。草稿會保留欄位、配置圖及先前檢點參考，簽名不儲存。</p>
      <div class="permit-bar"><button type="button" class="permit-action" data-permit-save-draft>儲存草稿</button><button type="button" class="permit-action" data-permit-paper>下載待紙本簽核 A4</button></div>`, '送交主管審核',
      async (data, ink) => {
        if(stalePlan)throw Error('原核准計畫尚未確認，請重新整理或從最新版本另開許可。');
        const {diagram,...v} = Object.fromEntries(data);
        if (v.start >= v.end || v.date < getLocalDateString() || (v.date === getLocalDateString() && v.end <= getLocalTimeString()))
          throw Error('請確認同日有效時間，截止時間須晚於現在與開始時間');
        if([...form.querySelectorAll('[data-permit-check]')].some(el=>!el.checked))throw Error('請重新核對作業前檢點');
        const details = [...permitDetails(data,form,spec,equipment,true),...compliance.read(form,true)];
        const row = {type,title,status:'pending',project:p.name,author:user.uid,submittedBy:user.email,submittedAt:new Date().toISOString(),
          task:v.task.trim(),location:v.location.trim(),contractor:v.contractor.trim(),applicant:v.applicant.trim(),
          date:v.date,start:v.start,end:v.end,controls:v.controls.trim(),details,checks:compliance.baseChecks(form,spec.checks),
          applicantInk:ink('applicant'),watchInk:type==='hotwork'?ink('watch'):'',
          ...(planId ? {planId,planRisks:(typeof workPlanRiskRows==='function'?workPlanRiskRows(plan):plan.risks).map(risk=>({hazard:risk[1],control:risk[3]}))} : {}),
          diagram:planId?(plan.diagram||''):(diagram?.size?await compressInspectionPhoto(diagram):originalDiagram)};
        if(type==='lifting'&&!row.diagram)throw Error('請提供吊掛配置圖');
        await write(p,user,id,prior,row);
      },!!equipment);
    equipment?.bind(form);
    compliance.bind(form);
    if(draft)restorePermitDraftPeople(form,draft.people);
    bindQualificationReuse(form,ent,getProj);
    const save=form.querySelector('[data-permit-save-draft]'),paper=form.querySelector('[data-permit-paper]');
    async function captureDraft(preview=false){
      syncWorkPeople(form,false);const data=new FormData(form);
      const values=Object.fromEntries(permitDraftFields.map(key=>[key,String(data.get(key)||'').trim()]));
      const diagram=data.get('diagram'),image=planId?originalDiagram:preview?await livePreviewImage(diagram,originalDiagram,compressInspectionPhoto):(diagram?.size?await compressInspectionPhoto(diagram):originalDiagram);
      if(image&&!imageSource(image))throw Error('配置圖格式錯誤，請重新上傳。');
      const row={kind:PERMIT_DRAFT_KIND,status:'draft',type,title,project:p.name,author:user.uid,submittedBy:user.email,
        draftCreatedAt:prior?.draftCreatedAt||new Date().toISOString(),planId,...values,details:[...permitDetails(data,form,spec,equipment,false),...compliance.read(form,false)],
        people:capturePermitDraftPeople(form),draftChecks:[...form.querySelectorAll('[data-permit-check]:checked')].map(el=>Number(el.dataset.permitCheck)),diagram:image};
      if(row.details.length>420||row.people.length>100)throw Error('草稿明細過多，請分單後再儲存。');
      return row;
    }
    bindLiveWorkDocumentPreview(form,title,async currentPreview=>{
      const row={...await captureDraft(true),id,unsaved:true};
      return buildPermitDraftPdfBlob(row,currentPreview,true);
    },()=>samePermitAccount(p,user));
    save.onclick=async()=>{
      if(form.inert||save.disabled||!samePermitAccount(p,user))return;
      form.inert=true;save.disabled=true;const alert=form.querySelector('[role=alert]');alert.textContent='';
      try{
        await write(p,user,id,prior,await captureDraft());
        form.closest('dialog').close();
      }catch(e){alert.textContent='草稿未儲存：'+e.message;}
      finally{form.inert=false;save.disabled=false;}
    };
    paper.onclick=async()=>{
      const current=()=>samePermitAccount(p,user)&&form.isConnected&&form.closest('dialog')?.open;
      if(form.inert||paper.disabled||!current())return;
      form.inert=true;paper.disabled=true;const alert=form.querySelector('[role=alert]');alert.textContent='';
      try{
        const row={...await captureDraft(),id,unsaved:true};
        const blob=await buildPermitDraftPdfBlob(row,current);
        if(current())triggerBlobDownload(blob,id+'-未儲存草稿-待紙本簽核.pdf');
      }catch(e){alert.textContent='草稿 A4 匯出失敗：'+e.message;}
      finally{form.inert=false;paper.disabled=false;}
    };
  }

  // Draft paper path is intentionally separate from formal permit output/ZIP.
  function draftPaperLines(row){
    const spec=PERMIT_TYPES[row.type],blank='＿＿＿＿＿＿＿＿';
    const rows=[];
    const line=(key,value)=>{const raw=String(value??'').trim()||blank;let part='',newlines=0,parts=0;
      const flush=()=>{rows.push('<div><strong>'+esc(key+(parts++?'（續）':''))+'</strong><span>'+esc(part)+'</span></div>');part='';newlines=0;};
      for(const ch of raw){if(part.length>=350||newlines>=14)flush();part+=ch;if(ch==='\n')newlines++;}
      if(part)flush();};
    line('工程專案',row.project);line('草稿識別',row.id);
    line('版本',row.unsaved?'本次未儲存編輯內容，非雲端版本':'已儲存草稿 v'+row.version+' ｜ '+new Date(row.updatedAt).toISOString());
    if(row.planId)line('參考計畫單號（須重新查核）',row.planId);
    for(const [k,label] of Object.entries({task:'作業內容',location:'作業地點',contractor:'承攬廠商',applicant:'申請人',date:'作業日期',start:'有效起始時間',end:'有效截止時間（同日）'}))line(label,row[k]);
    for(const d of workEquipmentDisplayDetails(Array.isArray(row.details)?row.details:[],row.type)){
      const value=d.key==='machineRef'&&!d.ref?'':d.key==='cargoRef'?(d.ref?String(d.value).split('｜').slice(0,2).join('｜'):blank)+'｜數量：'+(d.qty||blank):d.value;
      line(d.label,value);
    }
    line('現場防護措施與停工條件',row.controls);
    if(row.type==='lifting'){
      if(imageSource(row.diagram))rows.push('<div><strong>吊掛配置圖（待現場核對）</strong><img alt="草稿配置圖" style="max-height:380px;max-width:100%;object-fit:contain" src="'+imageSource(row.diagram)+'"></div>');
      else line('吊掛配置圖','尚未附圖，請補附並查核。');
    }
    line('作業前檢點','下列各項須依現況重新查核並於紙本勾選，草稿勾選僅供參考。');
    workSafetyStoredChecks(row.type,row.details,spec.checks).forEach((item,i)=>line('□ '+item,row.draftChecks?.includes(i)?'先前草稿曾勾選／本次待確認':'待確認'));
    line('注意','未送審草稿，不能作為系統核准許可或直接開工依據。列印後須實際查核、補全資料，按工程規定審查及本人親簽，另行保存紙本正本；系統狀態不會因匯出改變。');
    const sign=label=>rows.push('<div><strong>'+esc(label)+'</strong><span style="display:block;min-height:90px">本人親簽：________________　日期／時間：________________</span></div>');
    sign('申請人簽名（留白）');if(row.type==='hotwork')sign('監火人簽名（留白）');
    line('主管紙本審查（留白）','審查結果：□ 同意　□ 補正　□ 退回\n審查意見：_______________________________');sign('主管簽名（留白）');
    rows.push(workPaperReviewHtml());
    return rows;
  }
  async function buildPermitDraftPdfBlob(row,current,preview=false){
    if(!current()||!isPermitDraft(row)||row.kind!==PERMIT_DRAFT_KIND||row.status!=='draft'||!Object.hasOwn(PERMIT_TYPES,row.type))throw Error('無法取得待列印草稿。');
    const stage=document.createElement('div');stage.className='plan-print';document.body.appendChild(stage);
    const pages=[],heading='未送審草稿／待紙本簽核';
    const addPage=()=>{const page=document.createElement('section');page.innerHTML='<header>'+esc(permitTitle(row))+'｜'+esc(row.id)+'</header><h2 style="color:#9f1239">'+heading+'</h2><article class="permit-sheet"></article><footer></footer>';stage.append(page);pages.push(page);return page.querySelector('article');};
    try{
      await document.fonts.ready;let sheet=addPage();
      for(const html of draftPaperLines(row)){
        if(!current())throw Error('帳號或專案已切換。');
        const temp=document.createElement('template');temp.innerHTML=html;const el=temp.content.firstElementChild;
        sheet.append(el);await Promise.all([...el.querySelectorAll('img')].map(img=>img.decode()));
        if(sheet.offsetHeight>870){el.remove();sheet=addPage();sheet.append(el);if(sheet.offsetHeight>870)throw Error('單項內容過長，請分段填寫。');}
      }
      if(preview){
        if(!current())throw Error('帳號或專案已切換。');
        pages.forEach((page,i)=>page.querySelector('footer').textContent=heading+' ｜ 編輯預覽 ｜ '+(i+1)+' / '+pages.length);
        return livePreviewPaperPages(pages);
      }
      const pdf=new window.jspdf.jsPDF({unit:'mm',format:'a4'});
      pdf.setProperties({title:row.id+' draft',subject:'SafeSite Permit DRAFT: '+row.id});
      for(const [i,page] of pages.entries()){
        if(!current())throw Error('帳號或專案已切換。');
        page.querySelector('footer').textContent=heading+' ｜ '+(i+1)+' / '+pages.length;
        const canvas=await html2canvas(page,{scale:1.6,backgroundColor:'#fff',logging:false});
        try{if(i)pdf.addPage();pdf.addImage(canvas.toDataURL('image/jpeg',.93),'JPEG',0,0,210,297);}finally{canvas.width=canvas.height=0;}
      }
      if(!current())throw Error('帳號或專案已切換。');
      return pdf.output('blob');
    }finally{stage.remove();}
  }
  async function draftPdf(id,preview=false){
    const p=getProj(),u=ent.user;
    const current=()=>!!p&&!!u&&getProj()?.id===p.id&&ent.user?.uid===u.uid&&ent.user?.email===u.email&&window.isEnterprisePlanActive()&&!window.switchingWorkspace&&!window.__tbmWipingLocalData;
    if(!current())return;
    try{
      const snap=await getDb().collection('projects').doc(p.id).collection('permits').doc(id).get({source:'server'}),row=snap.data();
      if(!snap.exists||snap.metadata?.fromCache||snap.metadata?.hasPendingWrites||!ownDraft(row,u)||!current())throw Error('未取得原建立人最新草稿。');
      if(preview)return openWorkPaperPreview(permitTitle(row),valid=>buildPermitDraftPdfBlob({...row,id},valid,true),current,()=>draftPdf(id));
      const blob=await buildPermitDraftPdfBlob({...row,id},current);
      if(current())triggerBlobDownload(blob,id+'-未送審草稿-待紙本簽核.pdf');
    }catch(e){showToast('草稿 A4 匯出失敗：'+e.message,'error');}
  }

  function documentHtml(row) {
    const data = [
      ['工程名稱',row.project],['單號',row.id],['核准計畫',row.planId],['狀態',labels[row.status]],['作業內容',row.task],
      ['作業時間',row.date+' '+row.start+' – '+row.end],['地點',row.location],['承攬廠商',row.contractor],
      ['申請人',row.applicant],['送件紀錄',row.submittedBy+' · '+row.submittedAt],
      ...workEquipmentDisplayDetails(row.details,row.type).map(item=>[item.label,item.value]),['現場防護與停工條件',row.controls],
      ['作業前檢點',row.checks.map(item=>'✓ '+item).join('、')],
      ['審核紀錄',row.review],...(row.during || '').split('\n').map(line=>['作業中紀錄',line]),['完工復查',row.after],
    ];
    const images = [['配置圖',row.diagram],['申請人',row.applicantInk],['監火人',row.watchInk],['審核主管',row.reviewInk],['完工確認',row.closeInk]];
    return `<article class="permit-sheet">${data.filter(([,value])=>value).map(([key,value])=>
      `<div><strong>${esc(key)}</strong><span>${esc(value)}</span></div>`).join('')}
      ${images.filter(([,url])=>imageSource(url)).map(([name,url])=>
        `<div><strong>${name}</strong><img alt="${name}" style="max-height:${name==='配置圖'?380:62}px" src="${imageSource(url)}"></div>`).join('')}${workPaperReviewHtml()}</article>`;
  }

  function view(id) {
    const p = getProj(), user = ent.user;
    const row = ent.permits.find(item=>item.id===id);
    if (!row || !user || !window.isEnterprisePlanActive()) return;
    if(isPermitDraft(row)){if(ownDraft(row,user)&&writable(p))return resume(id);return;}
    const spec = PERMIT_TYPES[row.type];
    const title = permitTitle(row);
    const sheet = documentHtml(row);
    if (writable(p) && row.status==='pending' && isPmOrAdmin(p)) {
      dialog(title, sheet + `<label>審核結果<select required name="decision"><option value="">請選擇</option>
        <option value="approved">核准</option><option value="rejected">退回</option></select></label>
        ${field('comment','審核意見')}${signature('review','主管簽名')}`, '確認審核', async (data,ink)=>{
          const status = data.get('decision');
          if (status==='approved' && (row.date<getLocalDateString() || (row.date===getLocalDateString() && row.end<=getLocalTimeString())))
            throw Error('許可時間已過，請退回並重新申請');
          await write(p,user,id,row,{status,reviewInk:ink('review'),review:user.email+' · '+new Date().toISOString()+' '+data.get('comment')});
        });
    } else if (writable(p) && row.status==='approved' && (user.uid===row.author || isPmOrAdmin(p))) {
      dialog(title, sheet + `<h3>作業追蹤</h3>
        ${workGuidedLabel(spec.during || '作業中檢查及異常處置',`<textarea name="note" required maxlength="500" ${workHintAttributes(spec.during || '作業中檢查及異常處置')}></textarea>`)}
        ${workGuidedLabel((spec.after || '完工復查結果')+'（結案時填寫）',`<textarea name="result" maxlength="500" ${workHintAttributes((spec.after || '完工復查結果')+'（結案時填寫）')}></textarea>`)}
        ${signature('close','完工確認簽名')}<label class="permit-check"><input type="checkbox" name="close">完成復查並結案</label>`,
        '儲存追蹤紀錄', async (data,ink)=>{
          const stamp = user.email+' · '+new Date().toISOString()+' ';
          const change = {during:[row.during,stamp+data.get('note')].filter(Boolean).join('\n')};
          if (data.has('close')) {
            if (!data.get('result')?.trim()) throw Error('請填寫完工復查結果');
            Object.assign(change,{status:'closed',after:stamp+data.get('result'),closeInk:ink('close')});
          } else if (data.get('result')) throw Error('填寫復查結果後請勾選結案');
          await write(p,user,id,row,change);
        });
    } else dialog(title,sheet);
  }

  async function buildPermitPdfBlob(row,current=()=>true,preview=false) {
    if(!current())throw Error('帳號或專案已切換。');
    if(isPermitDraft(row)||!['pending','approved','rejected','closed'].includes(row?.status))throw Error('草稿不是正式作業許可，不可匯出許可單。');
    const id=row.id;
    const stage = document.createElement('div');
    stage.style.cssText='position:fixed;left:-10000px;top:0;background:white;color:#13283c;width:794px;padding:36px;font-size:14px';
    stage.innerHTML=`<h2 style="font-size:22px;font-weight:bold;margin-bottom:12px">${esc(permitTitle(row))}</h2>${documentHtml(row)}`;
    document.body.appendChild(stage);
    try {
      await Promise.all([...stage.querySelectorAll('img')].map(img=>img.decode()));
      const doc = preview?null:new window.jspdf.jsPDF({unit:'mm',format:'a4'}),pages=[];
      const sheet = stage.querySelector('article');
      const lines = [...sheet.children];
      sheet.replaceChildren();
      let first = true;
      async function renderPage() {
        if(!current())throw Error('帳號或專案已切換。');
        if(preview){
          const page=stage.cloneNode(true);page.style.position='relative';page.style.left='';page.style.top='';page.style.minHeight='1123px';page.style.overflowWrap='anywhere';page.classList.add('work-live-paper');pages.push(page.outerHTML);
        }else{
          const canvas = await html2canvas(stage,{scale:2,backgroundColor:'#ffffff'});
          try{addCanvasPaginatedToPdf(doc,canvas,first);}finally{canvas.width=canvas.height=0;}
        }
        first = false;
        sheet.replaceChildren();
        stage.querySelector('h2').textContent = permitTitle(row)+' · '+id+'（續）';
      }
      for (const line of lines) {
        sheet.appendChild(line);
        if (stage.offsetHeight > 1120 && sheet.childElementCount > 1) {
          line.remove();
          await renderPage();
          sheet.appendChild(line);
        }
      }
      await renderPage();
      if(!current())throw Error('帳號或專案已切換。');
      return preview?pages:doc.output('blob');
    } finally { stage.remove(); }
  }
  async function pdf(id,preview=false) {
    const row=ent.permits.find(item=>item.id===id),p=getProj(),u=ent.user;
    const current=()=>!!p&&!!u&&ent.user?.uid===u.uid&&ent.user?.email===u.email&&getProj()?.id===p.id&&window.isEnterprisePlanActive()&&!window.switchingWorkspace;
    if(!row||!current())return;
    if(isPermitDraft(row))return showToast('草稿尚未送審，不能匯出正式許可單。','warning');
    try{
      if(preview)return openWorkPaperPreview(permitTitle(row),valid=>buildPermitPdfBlob(row,valid,true),current,()=>pdf(id));
      const blob=await buildPermitPdfBlob(row,current);
      if(current())triggerBlobDownload(blob,id+'.pdf');
    }catch(e){showToast('許可單匯出失敗：'+e.message,'error');}
  }

  function start() {
    const ids = [...document.querySelectorAll('input[name="tbmPermit"]:checked')].map(input=>input.value);
    if (!ids.length) return showToast('請勾選今日已核准的許可','info');
    window.startWorkDay('project','',ids);
  }
  const plans = createWorkPlans({ent,getProj,getDb,withProject,isPmOrAdmin,writable,compressInspectionPhoto,
    renderEnterpriseWorkspace,field,dialog:(title,content,submitLabel,save)=>dialog(title,content,submitLabel,save,true),action,signature,openPermit:open});
  const notices=createContractorNotices({ent,getProj,getDb,withProject,writable,isPmOrAdmin,renderEnterpriseWorkspace,
    dialog:(title,content,submitLabel,save)=>dialog(title,content,submitLabel,save,true),action,signature});
  const coordination=createCoordinationMeetings({ent,getProj,getDb,withProject,writable,renderEnterpriseWorkspace,dialog:(title,content,submitLabel,save)=>dialog(title,content,submitLabel,save,true),action,signature});
  const submission=createEnterpriseSubmissionPack({ent,getProj,getDb,dialog:(title,content)=>dialog(title,content),plans,notices,buildPermitPdfBlob});
  return {panel,open,resume,fromPlan,view,pdf,draftPdf,start,plans,notices,coordination,submission,filter(value){filter=value;renderEnterpriseWorkspace();}};
}
