// Optional enterprise workflow guidance. Navigation only: no submission, approval,
// inferred completion, or change to saved plans or local meeting until a user explicitly uses an existing action.
function createProfessionalWorkflowGuide({ent,getProj,isArchived,hasModule}){
  const esc=escapeHtml;
  const modes={
    'new':{label:'新工項或新承商進場',intro:'先把本次工作、承攬範圍及危害釐清，再依需要安排告知、協調和開工前文件。',
      steps:[
        ['釐清作業與風險','確認工作環境、作業內容、變更及危害；依適用要求完成自主評估、預防措施與計畫書。','plans'],
        ['承攬商與人員資格','交付承攬時依適用規定告知承攬商代表或授權代理人；另行確認實際人員與機具資格；需要時從資格台帳帶入現場核對，出租／出借場所或設備另辦事前告知。','notices','qualifications','formLibrary'],
        ['協調與許可','如有共同作業或交叉施工，確認介面、責任分工與防護安排；需要許可的作業應先完成相應查驗及審核。','coordination','permits'],
        ['現場工班勤前告知','針對今日實際條件向作業人員進行 TBM，逐項確認防護及實際簽名；這與承攬商行前告知是不同紀錄。','tbm'],
        ['施工紀錄與歸檔','施作中巡查，異常時處置、追蹤及依需要重評；完成施工日誌與報表，依要求送審及留存。','inspections','dailylog','report','archive'],
      ]},
    routine:{label:'每天正常施工',intro:'先核對前次資料是否仍適用，不必重複建立無需改版的文件，但不能直接假設今日條件與昨天相同。',
      steps:[
        ['開工前｜確認有無變更','核對今日工項、環境、工班、機具、防護、資格及有效許可。既有文件仍適用不必重填；新增承商、變更或特殊作業才回相應情境辦理，仍須完成適用的查驗與告知。','archive','qualifications','plans'],
        ['勤前｜開始／繼續今日 TBM','沿用昨日資料減少重打，實際確認今日危害、對策、勤前檢點及工班簽名；不沿用先前的確認結果或簽名。','tbm'],
        ['收工｜補充日誌、歸檔','施工中依實況巡視及處置；有異常先停下確認、必要時另開停工或事故紀錄。施工日誌可彙整簽到及稽查，補填實際進度，再依適用要求核備及歸檔。','dailylog','inspections','report','archive'],
      ]},
    dangerous:{label:'危險／特殊作業',intro:'依實際工作確認是否適用專項要求及法定列管；不可因系統已有紀錄就直接認定可以開工。',
      steps:[
        ['評估與作業計畫','依實際工項辦理風險評估及相應作業計畫，核對殘餘風險、防護、查驗、停工與應變條件；危險性機械維修及具撞擊危險的車輛機械另依相關要求確認。','plans'],
        ['依法另行通報（適用時）','法定列管危險作業應依適用規定於開工前完成評估、採取措施、另至主管機關指定平台辦理通報並保存所需紀錄。這裡只協助整理自主評估，不會送出政府通報。','plans'],
        ['行前告知與共同作業協調','依承攬及共同作業情境，確認承攬商告知紀錄、工序介面、防護措施與責任分工。','notices','coordination'],
        ['資格及作業許可','核對實際人員、機具、證明及現場條件；適用時確認許可版本、檢點、有效時段與主管審核。','qualifications','permits'],
        ['TBM、巡查及歸檔','施作前對現場工班告知並簽認；施工中持續確認控制措施，變更或不符應停下核對及依規定重新辦理。需要時另開停工、複查或事故表單。留存日誌、報表及紀錄。','tbm','inspections','formLibrary','dailylog','report','archive'],
      ]},
  };
  const moduleLabels={
    plans:'評估／作業計畫',notices:'承攬商行前告知',qualifications:'人員機具資格',coordination:'共同作業協調',
    permits:'作業許可',inspections:'現場稽查',formLibrary:'適用的工安表單',dailylog:'施工日誌',archive:'專案檔案室',
    team:'工程小組',handover:'負責人移交',settings:'專案設定',projectForm:'建立／加入工程',
  };
  let state=null;
  function context(){
    const p=getProj();
    if(!ent.user?.uid||!window.isEnterprisePlanActive()||!p?.id||p.id!==ent.selectedProjectId){state=null;return null;}
    const owner=ent.user.uid+'|'+ent.user.email+'|'+p.id;
    if(state?.owner!==owner)state={owner,scenario:'',opened:false,lastStep:-1};
    const loading=!!(ent.loadingDetails||ent.busy);
    const restricted=!!(isArchived(p)||p.deleting||p.restoreInProgress);
    const meeting=window.currentMeeting;
    const linked=!loading&&!restricted&&!!meeting?.docNo&&meeting.enterpriseProjectId===p.id&&meeting.date===getLocalDateString();
    return {p,loading,restricted,linked,owner};
  }
  function permitted(target,c){
    if(!c||c.loading)return false;
    if(c.restricted)return target==='archive';
    if(target==='tbm')return true;
    if(target==='report')return c.linked;
    return !!hasModule(target);
  }
  function actionLabel(target,c){
    return target==='tbm'?(c.linked?'繼續今日工具箱會議':'開立今日工具箱會議'):
      target==='report'?'查看今日報表':moduleLabels[target]||target;
  }
  function action(target,c,step){
    const ready=permitted(target,c);
    const label=actionLabel(target,c);
    const hint=!ready&&target==='report'?'（先確認今日本案單據）':!ready&&target==='coordination'&&!hasModule(target)?'（尚未開放）':'';
    return '<button type="button" class="workbench-action workflow-guide-action" data-guide-action="'+esc(target)+'" data-guide-step="'+esc(step)+'" onclick="professionalWorkflowGuide.go(this.dataset.guideAction,Number(this.dataset.guideStep))" '+(!ready?'disabled aria-disabled="true"':'')+'>'+esc(label+hint)+'</button>';
  }
  function render(){
    const c=context();if(!c)return '';
    const selected=state.scenario,mode=modes[selected];
    const last=mode?.steps[state.lastStep],next=last?mode.steps[state.lastStep+1]:null;
    const guidance=last?'<p><strong>上次前往：</strong>第 '+(state.lastStep+1)+' 項・'+esc(last[0])+'（僅開啟頁面，不代表完成）</p>'+
      '<p><strong>下一項參考：</strong>'+(next?esc(next[0])+'；請先確認上項是否適用及是否辦妥。':'如有尚待確認的事項，可返回前項核對。')+'</p>':'<p><strong>建議從第一項開始。</strong> 已辦妥或不適用的項目可跳過。</p>';
    const current=c.restricted?'此專案處於封存／清除／還原狀態；僅提供檔案查閱引導。':c.loading?'專案資料載入中，先等同步後再操作。':
      c.linked?'本機已開立本專案今日 TBM；簽認、查驗及歸檔仍需核對。':'本專案今日 TBM：待確認。本機目前未顯示本專案今日單據。';
    return '<section id="professionalWorkflowGuide" class="saas-card workflow-guide" aria-labelledby="workflowGuideTitle">'+
      '<div class="workflow-guide-heading"><div><h3 id="workflowGuideTitle">作業引導</h3><p>第一次使用？先選今天的工作情境。</p></div>'+(mode?'<button type="button" class="workbench-link workflow-guide-close" onclick="professionalWorkflowGuide.select(\''+selected+'\')">收合</button>':'')+'</div>'+
      '<div class="workflow-guide-modes" role="group" aria-label="選擇作業情境">'+Object.entries(modes).map(([key,row])=>
        '<button type="button" class="workbench-action workflow-guide-mode" data-guide-mode="'+key+'" aria-controls="workflowGuideSteps" aria-expanded="'+String(selected===key)+'" aria-pressed="'+String(selected===key)+'" onclick="professionalWorkflowGuide.select(this.dataset.guideMode)">'+esc(row.label)+'</button>').join('')+'</div>'+
      '<div id="workflowGuideSteps" '+(!mode?'hidden':'')+'>'+
      (mode?'<div class="workflow-guide-intro" role="status"><strong>'+esc(mode.label)+'</strong><p>'+esc(mode.intro)+'</p><p>'+esc(current)+'</p>'+guidance+'</div>'+
        '<p class="workflow-guide-tip">下列是可依工項選用的操作參考，不是固定法定流程。請由實際尚待確認的事項開始；本系統不會判定可開工或替你完成政府通報。</p>'+
        '<ol class="workflow-guide-steps">'+mode.steps.map(([title,description,...targets],i)=>
          '<li class="'+(i===state.lastStep?'workflow-guide-last':last&&i===state.lastStep+1?'workflow-guide-next':'')+'"><div class="workflow-guide-step-copy"><span class="workflow-guide-num" aria-hidden="true">'+(i+1)+'</span><div><strong>'+esc(title)+'</strong>'+(i===state.lastStep?'<span class="workflow-guide-mark">上次前往・待確認</span>':last&&i===state.lastStep+1?'<span class="workflow-guide-mark">下一項參考</span>':'')+'<p>'+esc(description)+'</p></div></div><div class="workflow-guide-actions">'+targets.map(target=>action(target,c,i)).join('')+'</div></li>').join('')+'</ol>':'')+'</div></section>';
  }
  function repaint(focus){
    const old=byId('professionalWorkflowGuide');if(old)old.outerHTML=render();
    if(focus)byId('professionalWorkflowGuide')?.querySelector('[data-guide-mode="'+focus+'"]')?.focus({preventScroll:true});
  }
  function select(mode){
    if(!context()||!Object.hasOwn(modes,mode))return;
    state.scenario=state.scenario===mode?'':mode;
    state.opened=false;state.lastStep=-1;
    repaint(mode);syncExternalBars();
  }
  function focus(){
    const c=context();if(!c)return;
    window.openProfessionalWorkbenchHome();
    requestAnimationFrame(()=>{
      if(!context()||state.owner!==c.owner)return;
      const section=byId('professionalWorkflowGuide');
      section?.scrollIntoView({block:'start',behavior:'auto'});
      (section?.querySelector('[aria-pressed=true]')||section?.querySelector('[data-guide-mode]'))?.focus({preventScroll:true});
    });
  }
  function go(target,step){
    const c=context();
    if(!c||!state.scenario||!Number.isInteger(step)||!modes[state.scenario].steps[step]?.slice(2).includes(target))return;
    if(!permitted(target,c)){showToast('請確認目前專案及適用資料後再操作','warning');return;}
    state.opened=true;state.lastStep=step;
    if(target==='tbm')window.openProfessionalShortcut(c.linked?'continue':'newDay');
    else if(target==='report')switchTab(3);
    else window.openProfessionalShortcut(target);
    syncExternalBars();
  }
  function moduleBar(active){
    const c=context();
    if(!c||!state.scenario||!state.opened)return '';
    const label=moduleLabels[active]||'專案功能';
    const step=modes[state.scenario].steps[state.lastStep];
    return '<div class="workflow-guide-return"><span>作業引導：'+esc(modes[state.scenario].label)+(step?' ／ 上次前往第 '+(state.lastStep+1)+' 項・'+esc(step[0]):'')+' ／ 目前：'+esc(label)+'</span><button type="button" class="workbench-action" onclick="professionalWorkflowGuide.focus()">‹ 返回作業引導</button></div>';
  }
  function syncExternalBars(){
    const c=context();
    const show=!!(c&&state.scenario&&state.opened&&!c.restricted);
    const labels={1:'工具箱會議',2:'現場簽名',3:'報表'};
    for(const [id,label] of Object.entries(labels)){
      const panel=byId('tabPanel-'+id);if(!panel)continue;
      let bar=byId('workflowGuideBack-'+id);
      if(!show){bar?.remove();continue;}
      if(!bar){bar=document.createElement('div');bar.id='workflowGuideBack-'+id;bar.className='workflow-guide-return';panel.prepend(bar);}
      const step=modes[state.scenario].steps[state.lastStep];
      const html='<span>作業引導：'+esc(modes[state.scenario].label)+(step?' ／ 上次前往第 '+(state.lastStep+1)+' 項・'+esc(step[0]):'')+' ／ 目前：'+esc(label)+'</span><button type="button" class="workbench-action" onclick="professionalWorkflowGuide.focus()">‹ 返回作業引導</button>';
      if(bar.innerHTML!==html)bar.innerHTML=html;
    }
  }
  return {render,select,focus,go,moduleBar,syncExternalBars};
}
