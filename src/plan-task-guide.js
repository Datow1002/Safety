// Navigation and an explicit, session-only data review. Never changes form values,
// document approval, risk ratings, draft schema, or submit/permit requirements.
const WORK_PLAN_TASK_CONTEXT={
  lifting:['確認吊物、預定站位、吊運起終點、人車動線、警戒及地面條件。','已知物料可先登錄；未知實際吊車時選「預定規劃」，正式送審仍須完成原有查核。','依環境、吊物及作業方式辨識墜落、夾壓、傾倒及交叉作業等風險。','核對實際機具、人員資格、工況、原廠荷重表及支腿／地盤；預定規劃不代表查驗。'],
  confined:['描述空間、進出路線、出入口管制、監視與救援動線。','依空間實況調整通用工序，標示進入、作業、清點與撤離順序。','依現場辨識缺氧、有害氣體、能源及救援風險。','確認隔離、通風、測定方式、進出管制、人員與救援安排。'],
  height:['描述作業面、上下路線、開口、鄰近作業區與救援動線。','依施工位置及實際設備調整工序，附現場配置圖。','逐工序評估墜落、落物及設施或環境異常等危害。','確認作業面及防墜設施、人員、固定及檢查、救援條件。'],
  hotwork:['描述動火點、可燃物、火花影響區、監火位置與其他工班。','依作業範圍調整停工、隔離與完工復查工序。','評估火災、爆炸、灼傷及環境變動等實際危害。','確認動火／監火人員、消防器材、適用的測定與隔離、完工復查。'],
  'panel-loto':['確認設備、影響範圍、能源來源及施工與交接順序。','依實際設備的核定程序調整停機、隔離、驗證與復電工序。','評估觸電、殘留能源、設備意外啟動及共同作業風險。','確認負責人、能源隔離、驗證及解除管制條件；不可用套版代替實地查核。'],
  moving:['確認物件、進場與搬運路線、淨空、樓板承載及定位位置。','分段描述進場、移運、定位、固定及驗收，列實際物件資料。','依工序評估夾壓、傾倒、路徑及支承條件異常。','核對機具、物件、工況及指揮人員、承載、固定與實際查驗條件。'],
  excavation:['確認開挖範圍、地下設施、地質、鄰近構造與人車動線。','依核定方案描述分段開挖、支撐、排水、撤離與復原。','逐工項評估崩塌、湧水、管線、鄰近設施及人車危害。','核對實際地質、管線、支撐、排水及監測與查驗分工。'],
  article213:['核對已選列管工項，描述實際作業範圍、條件及共同作業分工。','依實際工項與現場調整，不將題庫視為已完成評估。','逐項評估危害、措施、原始與預估殘餘風險及責任人。','據實記錄措施查核狀態、停工條件、改善、複核與佐證。']
};
function bindWorkPlanTaskGuide(form,type,previous=null){
  if(!Object.hasOwn(WORK_PLAN_TASK_CONTEXT,type)||form.querySelector('[data-plan-task-guide]'))return;
  const context=WORK_PLAN_TASK_CONTEXT[type];
  const tasks=[
    ['工程基本資料','確認案名、作業名稱、地點、承攬／執行單位、施工期間及實際負責人。','可利用已帶入的專案資料，但務必核對本次作業、時段與送審對象。'],
    [type==='article213'?'作業範圍與分工':'施工流程與動線',context[0],context[1]],
    ['風險評估與防護',context[2],'逐個實際工項修訂題庫、填防護、責任人及前後風險。分數須自行確認，未確認不得當作合格。'],
    [type==='article213'?'措施查驗與改善':'人員、機具與作業條件',context[3],'先核對本階段適用資料；未確認可儲存草稿，依法或業主要求須事前完成的項目仍不可省略。'],
    ['緊急應變安排','填通報聯絡、救援分工、撤離集合點、救援動線及器材／支援安排。','可由本工種應變題庫與流程圖開始，逐項調整實際人員、電話、動線及現場處置。'],
    ['文件確認與送審','核對配置圖、佐證附件及完整 A4，確認資料後依法定及業主程序送審。','可先儲存草稿；確認後再親筆簽名送審。未核准前不代表開工許可。']
  ];
  const panel=document.createElement('section');
  panel.className='plan-task-guide';
  panel.dataset.planTaskGuide='';
  panel.setAttribute('aria-label','施工計畫書任務引導');
  panel.innerHTML='<div class="plan-task-header"><div><strong>施工計畫書｜任務引導</strong><p data-plan-task-progress role="status"></p><div class="plan-task-progress-bar" aria-label="本次資料核對進度" role="progressbar" aria-valuemin="0" aria-valuemax="6" aria-valuenow="0"><span></span></div></div><button type="button" class="permit-action" data-plan-task-toggle aria-expanded="true">完整表單</button></div>'+
    '<div data-plan-task-content><p class="plan-task-disclaimer">依現場資料完成各任務，核對僅表示本次編輯的資料確認，不代表安全查驗、法規符合或主管核准；可隨時儲存草稿。</p>'+
    '<div class="plan-task-cards" role="group" aria-label="六階段任務">'+tasks.map((task,i)=>'<button type="button" class="plan-task-card" data-plan-task-index="'+i+'" aria-pressed="false"><span class="plan-task-number">'+String(i+1).padStart(2,'0')+'</span><strong>'+escapeHtml(task[0])+'</strong><span class="plan-task-state" data-plan-task-state></span><small data-plan-task-recommend hidden>建議下一步</small></button>').join('')+'</div>'+
    '<div class="plan-task-detail" aria-live="polite"><h4 data-plan-task-title></h4><p><strong>要完成什麼：</strong><span data-plan-task-goal></span></p><p><strong>怎麼填：</strong><span data-plan-task-how></span></p><div data-plan-task-missing></div><details data-plan-task-missing-list hidden><summary>查看缺項並前往欄位</summary><div data-plan-task-missing-targets></div></details><p data-plan-task-note class="plan-task-note"></p><div class="plan-task-shortcuts"><button type="button" class="permit-action" data-plan-task-example>查看填寫範本</button><button type="button" class="permit-action" data-plan-task-special hidden></button></div><div class="plan-task-actions"><button type="button" class="permit-action primary" data-plan-task-jump>前往填寫</button><button type="button" class="permit-action" data-plan-task-review>本階段資料已核對</button><button type="button" class="permit-action" data-plan-task-next>下一個任務</button></div></div></div>';
  const completeness=form.querySelector('.work-plan-completeness');
  (completeness||form.querySelector('.work-guide-banner')||form.firstElementChild).after(panel);
  const content=panel.querySelector('[data-plan-task-content]'),toggle=panel.querySelector('[data-plan-task-toggle]'),progress=panel.querySelector('[data-plan-task-progress]');
  const jump=panel.querySelector('[data-plan-task-jump]'),review=panel.querySelector('[data-plan-task-review]'),next=panel.querySelector('[data-plan-task-next]'),special=panel.querySelector('[data-plan-task-special]');
  const cards=[...panel.querySelectorAll('[data-plan-task-index]')];
  let expanded=true,active=0,frame=0,reviewed=new Map(),visited=new Set(),states=[],missingKey='';
  try{expanded=localStorage.getItem('tbm_plan_task_guide_v1')!=='off';}catch{}
  const prelim=()=>type==='lifting'&&form.elements.planCranePhase?.value==='planning';
  const on=(el,cache)=>{
    if(el.disabled||el.type==='hidden'||el.closest('[hidden]'))return false;
    // Closed details still contain required fields. Cache ancestors per inspection.
    function displayed(e){
      if(!e||e===form)return true;
      if(cache.has(e))return cache.get(e);
      const result=e.style.display!=='none'&&getComputedStyle(e).display!=='none'&&displayed(e.parentElement);
      cache.set(e,result);return result;
    }
    return displayed(el);
  };
  const stageOf=el=>{
    const name=el.name||el.closest('[data-person-field]')?.querySelector('[data-person-value]')?.name||'';
    if(['task','location','contractor','period','manager','recipient','reason'].includes(name))return 0;
    if(name==='procedure'||name==='diagram'||el.closest('[data-transport-section=cargo]'))return 1;
    if(name==='controls')return type==='article213'?3:2;
    if(name==='riskStatus')return 3;
    if(name==='riskMethod'||name==='criteria'||el.closest('.risk-lines'))return 2;
    if(el.closest('[data-plan-emergency-editor]')||name==='emergency')return 4;
    if(name==='attachments'||name==='removeFiles'||el.matches('[data-qualification-file]'))return 5;
    if(el.closest('[data-work-transport-type],[data-plan-crane-editor],[data-work-safety],[data-person-field]')||/^(detail|item)\d+$/.test(name))return 3;
    return -1;
  };
  const labelFor=el=>{
    const label=el.closest('label'),text=label?[...label.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent.trim()).filter(Boolean).join(' '):'';
    let base=el.getAttribute('aria-label')||text||el.name||'未填資料';
    const role=el.closest('[data-person-role]')?.dataset.personRole;
    if(role)base=role+'－'+base;
    const card=el.closest('[data-transport-card]')?.dataset.transportId;
    if(card)base=card+'｜'+base;
    const row=el.closest('.risk-lines > fieldset');
    if(row)base='風險 '+([...form.querySelectorAll('.risk-lines > fieldset')].indexOf(row)+1)+'｜'+base;
    return base;
  };
  function inspect(){
    const groups=tasks.map(()=>({all:[],missing:[],notes:[],first:null,snapshot:''}));
    const cache=new WeakMap();
    const controls=[...form.querySelectorAll('input,textarea,select')].filter(e=>!panel.contains(e)&&on(e,cache));
    const isMissing=el=>{
      if(prelim()&&(el.name==='diagram'||el.closest('[data-transport-section=cargo]'))&&
        el.validity.valueMissing&&!el.value.trim()&&!el.validity.customError)return false;
      return !el.validity.valid||(el.required&&(!['checkbox','radio','file'].includes(el.type)&&!el.value.trim()));
    };
    for(const el of controls){
      const i=stageOf(el);if(i<0)continue;
      const state=groups[i];state.all.push(el);if(!state.first)state.first=el;
      if(isMissing(el))state.missing.push({label:labelFor(el),node:el});
    }
    const add=(i,label,node)=>{groups[i].missing.push({label,node});if(!groups[i].first)groups[i].first=node;};
    if(!form.querySelector('.risk-lines > fieldset'))add(2,'至少建立一個實際風險評估步驟',form.querySelector('.add-risk'));
    if(type==='lifting'&&prelim()){
      // Only the actual visible planning inputs belong to this review. The original
      // hidden formal crane fields are retained by the form and remain mandatory in formal mode.
      groups[3].notes.push('目前為預定規劃，只能儲存草稿／規劃 A4；正式明細及進場許可仍須查驗。');
      if(!groups[3].all.some(e=>e.matches('[data-plan-crane-input=tonnage]')))add(3,'登錄預定吊車噸級與範圍',form.querySelector('[data-plan-crane-add]')||form.querySelector('[data-crane-phase=planning]'));
    }
    if(form.elements.procedure&&type!=='article213'){
      const value=form.elements.procedure.value.trim();
      const template=type==='lifting'?PLAN_CRANE_PRELIM_FLOW:WORK_PLAN_FLOW_EXAMPLES[type];
      if(value&&value===template?.trim())groups[1].notes.push('目前仍為通用工序；請核對並按案場補實際時程、分工、動線及查驗點。');
    }
    if(type==='article213'){
      const pending=groups[3].all.filter(e=>e.name==='riskStatus'&&e.value==='尚未確認').length;
      if(pending)groups[3].notes.push('仍有 '+pending+' 項措施尚未查驗，資料核對不代表完成查驗。');
    }
    if(form.elements.riskMethod?.value==='matrix'){
      const residual=form.querySelectorAll('[data-stage=risk4] output[data-risk-level="中"],[data-stage=risk4] output[data-risk-level="高"]').length;
      if(residual)groups[2].notes.push('存在 '+residual+' 項中高殘餘風險；請依實際條件改善及複核，不將任務完成視為安全。');
    }
    if(form.elements.emergency&&!form.elements.emergency.value.trim()&&!groups[4].missing.length)add(4,'緊急應變說明',form.elements.emergency);
    const canvas=form.querySelector('#permit-planner');
    if(canvas&&!prelim()&&canvas.dataset.ink!=='true')add(5,'編製人／評估人親筆簽名',canvas);
    if(!groups[5].first)groups[5].first=form.elements.attachments||canvas||form.querySelector('[type=submit]');
    if(prelim())groups[5].notes.push('本階段僅核對規劃資料；請用儲存草稿／規劃 A4，不是核准計畫。');
    // File metadata and current signature presence are UI-only; never store this snapshot.
    groups.forEach((g,i)=>{
      g.snapshot=JSON.stringify([prelim(),g.all.map(el=>[el.name||labelFor(el),el.type==='file'?[...el.files].map(f=>[f.name,f.size,f.lastModified]):['checkbox','radio'].includes(el.type)?el.checked:el.value]),i===5?canvas?.dataset.ink:'']);
      if(reviewed.has(i)&&(reviewed.get(i)!==g.snapshot||g.missing.length))reviewed.delete(i);
      g.done=reviewed.has(i)&&!g.missing.length;g.visited=visited.has(i);
    });
    return groups;
  }
  function setText(el,value){if(el.textContent!==value)el.textContent=value;}
  const nextUnreviewed=()=>Array.from({length:5},(_,i)=>(active+i+1)%6).find(i=>!states[i]?.done)??-1;
  function render(){
    frame=0;states=inspect();
    const recommended=states.findIndex(s=>!s.done);
    const completed=states.filter(s=>s.done).length;
    setText(progress,'本次核對 '+completed+'／6'+(prelim()?'｜預定規劃草稿':''));
    const bar=panel.querySelector('[role=progressbar]');bar.setAttribute('aria-valuenow',String(completed));bar.firstElementChild.style.width=(completed/6*100)+'%';
    cards.forEach((b,i)=>{
      const state=states[i],pill=b.querySelector('[data-plan-task-state]'),flag=b.querySelector('[data-plan-task-recommend]');
      b.setAttribute('aria-pressed',String(i===active));
      b.dataset.state=state.done?'complete':!state.missing.length||state.visited?'editing':'incomplete';
      setText(pill,state.done?'資料已核對':state.missing.length?'待補 '+state.missing.length+' 項':'資料齊全・待核對');
      flag.hidden=i!==recommended;
    });
    const task=tasks[active],s=states[active];
    setText(panel.querySelector('[data-plan-task-title]'),String(active+1).padStart(2,'0')+'｜'+task[0]);
    setText(panel.querySelector('[data-plan-task-goal]'),task[1]);
    setText(panel.querySelector('[data-plan-task-how]'),active===5&&prelim()?'核對規劃 A4 後儲存草稿；實際進場後依適用程序確認正式資料。':task[2]);
    const summary=panel.querySelector('[data-plan-task-missing]');
    const names=s.missing.map(m=>m.label);
    const text=names.length?'待補：'+names.slice(0,5).join('、')+(names.length>5?' 等 '+names.length+' 項':''):'目前資料完整度未發現此階段必填缺項，仍須自行核對內容。';
    setText(summary,text);summary.className='plan-task-missing'+(names.length?' has-missing':'');
    const list=panel.querySelector('[data-plan-task-missing-list]'),targets=list.querySelector('[data-plan-task-missing-targets]');
    const key=JSON.stringify([active,names]);
    list.hidden=!names.length;
    if(missingKey!==key){
      missingKey=key;
      targets.replaceChildren(...s.missing.map((item,i)=>{
        const b=document.createElement('button');b.type='button';b.className='permit-action';b.dataset.planTaskMissingIndex=i;
        b.textContent=item.label;b.disabled=!item.node;
        b.onclick=()=>{render();focusTarget(states[active].missing[i]?.node);};
        return b;
      }));
    }
    setText(panel.querySelector('[data-plan-task-note]'),s.notes.join(' '));
    review.disabled=!!s.missing.length||s.done;setText(review,s.done?'已核對（變更會重置）':s.missing.length?'待補齊後核對':'本階段資料已核對');
    jump.disabled=!s.first&&!s.missing.some(m=>m.node);next.disabled=nextUnreviewed()<0;
    setText(next,recommended<0?'六階段已核對':next.disabled?'先完成本任務':'下一個未核對任務');
    special.hidden=!(type==='lifting'&&(active===1||active===3)||active===4);
    setText(special,active===4?'前往應變題庫':'選擇吊車填寫方式');
  }
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(render);};
  function select(i){active=i;visited.add(i);render();}
  function focusTarget(node){
    if(!node)return;
    for(let el=node.parentElement;el&&el!==form;el=el.parentElement)if(el.tagName==='DETAILS')el.open=true;
    node.scrollIntoView({block:'center',inline:'nearest',behavior:'auto'});
    if(node.matches('input:not([type=file]),textarea,select,button'))node.focus({preventScroll:true});
  }
  const returnButton=document.createElement('button');returnButton.type='button';returnButton.className='permit-action plan-task-return';returnButton.textContent='任務卡';returnButton.dataset.planTaskReturn='';
  returnButton.onclick=()=>{if(!expanded)setExpanded(true);panel.scrollIntoView({block:'start',behavior:'auto'});};
  form.querySelector('.permit-bar')?.append(returnButton);
  function setExpanded(value){
    expanded=value;content.hidden=!value;toggle.setAttribute('aria-expanded',String(value));toggle.textContent=value?'完整表單':'顯示任務引導';
    try{localStorage.setItem('tbm_plan_task_guide_v1',value?'on':'off');}catch{}
    if(value)render();
  }
  toggle.onclick=()=>setExpanded(!expanded);
  cards.forEach((b,i)=>b.onclick=()=>select(i));
  jump.onclick=()=>{render();const s=states[active];focusTarget(s.missing.find(m=>m.node)?.node||s.first);};
  review.onclick=()=>{render();const s=states[active];if(s.missing.length)return;reviewed.set(active,s.snapshot);render();};
  next.onclick=()=>{render();const i=nextUnreviewed();if(i>=0)select(i);};
  panel.querySelector('[data-plan-task-example]').onclick=()=>form.querySelector('.work-example-button')?.click();
  special.onclick=()=>{
    if(active===4){const bank=form.querySelector('[data-plan-emergency-bank]');if(bank)bank.open=true;focusTarget(bank?.querySelector('summary')||form.querySelector('[data-plan-emergency-toggle]'));}
    else focusTarget(form.querySelector('[data-crane-phase=planning]'));
  };
  const observer=new MutationObserver(records=>{if(records.some(r=>!panel.contains(r.target)))schedule();});
  observer.observe(form,{subtree:true,childList:true,attributes:true,attributeFilter:['data-ink','disabled','hidden','style','required']});
  form.addEventListener('input',schedule);form.addEventListener('change',schedule);
  const onInk=e=>{if(e.target.matches('#permit-planner')){reviewed.delete(5);schedule();}};
  form.addEventListener('pointerdown',onInk);
  form.closest('dialog')?.addEventListener('close',()=>{observer.disconnect();if(frame)cancelAnimationFrame(frame);form.removeEventListener('input',schedule);form.removeEventListener('change',schedule);form.removeEventListener('pointerdown',onInk);},{once:true});
  setExpanded(expanded);render();
}
