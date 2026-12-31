// Display-only examples. All names, values, identities and filenames are fictional.
// They are intentionally separate from the editable fields, submissions and approvals.
const WORK_PLAN_EXAMPLES = {
  lifting: {
    task:'AHU-01 空調箱吊運與定位',
    details:[
      'AHU-01；長 2.4 × 寬 1.2 × 高 1.8 m（示例設備資料）',
      '1,200（示例 kg；實際須核對銘牌或量測）',
      '示例起重機／機號 CR-EX01；實際填廠牌、型號及車號',
      '6.0（示例 m；以實際工況核對）',
      '17.0（示例 m）',
      '2,100（示例 kg；不是可供現場使用的荷重表數值）',
      '1,350（示例 kg；包含設備及吊具）',
      '依實際索具識別、額定能力及檢查紀錄逐項核對，異常不得使用。',
      '王○○；資格證明：示例-操作資格-001；電話：09XX-XXX-XXX',
      '陳○○；資格／訓練證明：示例-吊掛資格-001；電話：09XX-XXX-XXX',
      '林○○；指揮分工與聯絡方式於勤前確認。',
      '地面與樓板承載需有確認依據；由指定人員查驗支撐配置。',
      '依核定圖說標示吊運起訖點及警戒區；事前確認指揮信號。',
      '核對設備圖所示吊點、重心及適用索具配置，附實際查驗資料。',
      '附本次機具荷重表與實際工況對照；超出核定範圍即停止。',
      '依核定吊運計畫列出各階段查驗點、指揮分工及落位確認。'
    ],
    procedure:'進場核對機具、人員資格與配置圖 → 現場查驗承載、荷重、吊具及警戒 → 依核定計畫施作 → 落位、固定後檢查。各階段指定負責人及查驗紀錄。',
    controls:'機具、工況或現場條件不符核定資料、人員進入警戒區、天候或能見度影響安全時停止，重新評估及確認後方可依規定復工。',
    risks:[
      ['進場前查驗','承載或機具工況不符，可能造成傾倒','核對實際荷重表與支撐承載資料，指定人員查驗；不符即停工。'],
      ['吊運與定位','吊物移動可能撞擊、夾傷或墜落','依核定動線及警戒管制；確認指揮人員、隔離及異常停止安排。']
    ],
    emergency:'發現異常立即停止作業、維持警戒並通知現場負責人。依工地核定應變程序撤離與求援，填寫實際聯絡人、集合點及救援動線。',
    evidence:['現場吊掛配置圖（實際吊點、動線、警戒與支撐）','機具有效檢查及識別資料、適用荷重表','操作、吊掛／指揮人員適用的資格或訓練佐證 PDF']
  },
  confined: {
    task:'機房槽體內部檢修（示例）',
    details:[
      '王○○、陳○○；逐一登錄實際進入人員及適用訓練證明。',
      '林○○；外部監視人員，電話：09XX-XXX-XXX',
      '依隔離清冊確認能源與可能流入物，核對通風設備及現場查驗。',
      '填實際測定時間、測點、各氣體實測值、單位及適用判定標準；本範本不提供合格數值。',
      '填核定監測頻率、通訊試驗、撤離及救援安排與責任人。',
      '在配置圖標示出入口、空間範圍及進出登記管制。',
      '依作業計畫確認隔離與通風，依實際風險及適用規定填測定頻率。',
      '確認撤離條件、外部支援及救援人員分工，不進行未評估的救援。'
    ],
    procedure:'先確認適用範圍、隔離及進入管制 → 核對測定、通風、監視與救援準備 → 依核定許可進入 → 完工清點及撤除管制。',
    controls:'測定、通風、通訊、外部監視或救援條件未確認或異常時不得進入／立即撤離；重新評估並完成必要程序。',
    risks:[
      ['進入前確認','缺氧或有害氣體可能造成中毒或窒息','依現場測定及適用標準查驗，核對通風與隔離，未達條件不進入。'],
      ['作業期間','通訊或監視中斷、異常撤離困難','落實進出紀錄及監視；異常依核定撤離與救援程序處置。']
    ],
    emergency:'依核定救援計畫通知外部支援、撤離及管制，填實際救援聯絡人與設備配置；不得無準備進入救援。',
    evidence:['空間構造、出入口與通風配置圖','實際氣體測定與隔離查驗紀錄','進出人員、監視與救援分工資料']
  },
  height: {
    task:'機房高處風管檢修（示例）',
    details:[
      'A 棟機房上方作業區；填實際高度、臨邊與開口位置。',
      '王○○、陳○○；逐一核對實際作業人員與適用訓練。',
      '依現場條件選用適用進出設備及防墜設施，完成查驗。',
      '填實際救援人員、聯絡及集結點、核定救援方式。',
      '配置圖標示作業面及開口；附實際承載確認依據。',
      '依實際設計及查驗結果記錄防墜設施位置及責任人。',
      '標示適用上下動線；依核定程序填救援分工及聯絡。'
    ],
    procedure:'進場查驗作業面及進出設備 → 確認防墜與警戒配置、責任分工 → 依核定計畫施作 → 復查與點交流程。',
    controls:'作業面、防墜設備、進出方式或天候條件未確認或有異常即停止。現場變更須重新評估。',
    risks:[
      ['作業面確認','開口或臨邊可能導致墜落','核對防護配置與查驗紀錄、限制未授權人員進入。'],
      ['上下設備與施工','進出或工具材料可能造成人員墜落與落物','依核定動線、防墜與落物隔離安排，異常停止。']
    ],
    emergency:'依工地應變及高處救援計畫聯絡指定救援人員、管制區域及通報，填實際設備與路徑。',
    evidence:['作業面、臨邊開口及上下動線配置圖','防墜設施查驗紀錄、適用資格或訓練資料','現場救援分工及應變聯絡表']
  },
  hotwork: {
    task:'機房管路焊接（示例）',
    details:[
      '管路焊接；填實際動火方法、位置、時段與影響範圍。',
      '王○○；資格／訓練證明：示例-動火-001；電話：09XX-XXX-XXX',
      '林○○；填指定在場時段及電話：09XX-XXX-XXX。',
      '配置圖標註實際滅火設備、位置及查驗紀錄。',
      '如適用，填實際氣體測定時間、位置、數值及判定依據；免測需填適用依據。',
      '核對現場火花隔離、監火及完工復查安排。',
      '依現場查驗列出火源、鄰近可燃物及隔離方式。',
      '配置圖標示確認的影響範圍、隔離及警戒。',
      '填實際監火、完工復查人及時間，記錄異常處置。'
    ],
    procedure:'作業範圍與許可核對 → 現場可燃物、隔離、滅火與監火查驗 → 依核定許可施作 → 完工監火及復查。',
    controls:'隔離、通風、監火、氣體測定（適用時）及滅火配置未確認或條件變更即停止，依規定重新確認。',
    risks:[
      ['動火前查驗','火花與可燃物可能引發火災','依現場實況確認隔離、清除、滅火器材及監火安排。'],
      ['完工復查','餘火或未查驗區域可能引發後續火災','依核定時程進行監火及復查，填寫實際起訖與結果。']
    ],
    emergency:'依工地火災應變程序停工、警戒及通報；填實際聯絡人、疏散路徑與救援集合點。',
    evidence:['動火區域、隔離及滅火配置圖','動火人員資格、適用測定與查驗紀錄','監火及完工復查安排']
  },
  'panel-loto': {
    task:'空調箱清潔、潤滑／檢修與能源隔離（示例）',
    details:[
      '示例設備 AHU-01／盤號 DB-EX01；以實際圖說及設備識別核對。',
      '王○○；適用授權／資格證明：示例-LOTO-001；電話：09XX-XXX-XXX',
      '參照核定隔離清冊填實際隔離點、鎖牌識別及查驗紀錄。',
      '填依程序執行之實際驗證、量測與殘餘能量處置結果。',
      '填核定復電流程、清點人員及需通知之單位，記錄確認責任。',
      '列出本次實際能源來源及核定隔離順序。',
      '填驗證方法、實際結果、交接人及記錄位置。',
      '記錄解除管制依據、復電核准人及通知方式。'
    ],
    procedure:'辨識設備、配件及危害 → 訂定危害防止計畫與作業許可、周知人員 → 依核定程序停機停料、隔離、驗證殘壓及防落下物 → 安全檢點 → 依計畫施作 → 完工查驗、清點及核准後復原。確有須運轉的純機械作業例外應另有書面安全程序並核對法定防護，不得作為帶電電氣作業許可。',
    controls:'停機停料、防誤啟動、殘壓處置、防落下物或驗證結果未確認時不得作業；例外運轉狀態須依第57條適用條件另有實際防護及必要書面確認、監督，設備或程序變更重新評估。',
    risks:[
      ['能源辨識與隔離','未辨識、誤復電、誤送料或殘能可能造成電擊及機械傷害','核對設備圖說、隔離清冊、防誤啟動、殘壓處置及實際驗證。'],
      ['設備維修（如適用）','配件落下或機械運轉狀態防護不足','核對防落下物措施；確有必要運轉作業時，另核對適用安全設施、書面確認及現場監督。'],
      ['完工交接','未完成清點或未經核准復原可能危害作業人員','依核定交接與復原程序確認責任及通知。']
    ],
    emergency:'發生異常依核定能源隔離及工地應變程序停工通報，填實際聯絡人、管制區域與救援安排。',
    evidence:['設備與能源隔離清冊、配置或迴路圖','危害防止計畫、作業許可程序、安全檢點及勞工周知紀錄','殘壓處置、防落下物及適用運轉例外安全確認／主管監督紀錄','適用授權或資格證明']
  },
  moving: {
    task:'大型空調設備移運及定位（示例）',
    details:[
      'AHU-02；填實際外形尺寸與重心資料，附設備圖說。',
      '1,000（示例 kg；實際以設備文件核對）',
      '填實際搬運設備識別、適用工況及額定能力資料。',
      '王○○；填實際指揮責任及聯絡方式。',
      '核定圖說標示移運動線、淨空、障礙及臨邊防護。',
      '填實際定位及固定依據，確認完工查驗責任。',
      '附實際路徑、淨空量測及樓板承載確認資料。',
      '依核定程序列出適用機具、各階段查驗與防傾倒措施。',
      '填定位基準、固定依據、驗收查驗點及責任人。'
    ],
    procedure:'設備重量／重心復核 → 路徑、承載、機具與人員分工查驗 → 依核定計畫移運定位 → 固定、驗收及解除警戒。',
    controls:'路徑擁擠、機具或承載不符核定資料、失去指揮或現場條件變更即停止。車輛機械有撞擊工作者之虞時須指定管制引導人員；到位、動線管制或訊號未確認，不得作業。',
    risks:[
      ['移運前查驗','承載或淨空不符可能造成傾倒或撞擊','核對設備資料、路徑及實際承載，確認人員分工。'],
      ['移運與定位','設備移動可能造成夾傷或失穩','依核定移運與隔離安排查驗，位置或狀態異常停止。'],
      ['車輛機械作業／移動（如適用）','人車交叉、視線死角造成撞擊','確認管制引導人員、實際路線、信號及停工條件；不適用者有現場判定依據。']
    ],
    emergency:'依應變程序停止設備移動、維持警戒並通報，填實際應變聯絡、集合及救援路徑。',
    evidence:['設備尺寸、重心與移運配置圖','適用搬運機具能力及查驗資料','路徑、樓板承載與定位驗收依據','如有車輛撞擊風險：管制引導人員指派、動線與本次查驗紀錄']
  },
  excavation: {
    task:'室外管線開挖作業（示例）',
    details:[
      '示例：A 區管線路徑；填實際範圍、深度、面積及土質。',
      '王○○；適用作業主管資格證明：示例-開挖-001；電話：09XX-XXX-XXX',
      '依地下管線圖說、實際探查及相關單位確認紀錄填寫。',
      '依核定擋土、支撐與排水設計記錄現場配置及查驗。',
      '配置圖標示人車動線、出入口及管制安排。',
      '填實際調查之土質、地下水及鄰近設施，附影響評估。',
      '依核定開挖及支撐計畫記錄分段及各階段查驗點。',
      '填監測項目、異常停工及撤離條件與責任人。'
    ],
    procedure:'管線、地下水及周邊調查 → 核對支撐、排水與出入口等核定配置 → 依核定分段計畫施作及監測 → 完工查驗。',
    controls:'土質、地下水、鄰近設施或支撐條件異常、地下管線未確認或監測異常即停工並依核定應變程序處理。',
    risks:[
      ['開挖前查驗','未辨識地下設施、周邊條件可能導致危害','核對實際探查、圖說、評估及相關單位確認。'],
      ['分段施工','地層或支撐失穩可能導致崩塌','依核定支撐、排水與監測安排檢查；異常停工撤離。']
    ],
    emergency:'依核定撤離與救援計畫警戒、停止及通報；填實際集合點、救援路徑及聯絡人。',
    evidence:['實際開挖、支撐、排水及出入口配置圖','地質、地下水及地下管線調查確認資料','適用主管資格、查驗與監測紀錄']
  }
};

function planExampleRiskRows(type,presets){
  if(type==='article213'){
    return presets.map(p=>{
      return [p.name,p.hazards?.[0]||'依現場辨識危害',
        p.measures?.[0]||'依實際風險評估規劃預防措施'];
    });
  }
  return WORK_PLAN_EXAMPLES[type]?.risks||[];
}
function createWorkPlanExampleDialog(type,presets=[]){
  if(type!=='article213' && !Object.hasOwn(WORK_PLAN_EXAMPLES,type))return;
  const esc=escapeHtml,example=WORK_PLAN_EXAMPLES[type],quick=type==='article213';
  const title=WORK_PLANS[type][0];
  const grid=rows=>`<dl class="work-example-grid">${rows.map(([label,value])=>
    `<div class="work-example-row"><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`;
  const heading=(label,rows)=>`<section><h3>${esc(label)}</h3>${grid(rows)}</section>`;
  const labels=quick?[]:[...PERMIT_TYPES[type].fields,...WORK_PLANS[type].slice(1)];
  const basic=[
    ['作業名稱',quick?'示例：'+presets.map(p=>p.name).join('、'):example.task],
    ['作業地點','示例工地 A 棟 3 樓機房／明確作業區域'],
    ['承攬／執行單位','示例工程有限公司（虛構）'],
    ['預定施工期間','示例：2027/01/05 08:00–17:00；填實際起訖'],
    ['現場負責人','王○○；電話：09XX-XXX-XXX（示例）'],
    ...(!quick?[['送審單位','示例業主／監造單位（虛構）']]:[])
  ];
  const details=quick?presets.map(p=>[p.name,p.scope]):labels.map((label,i)=>[label,example.details[i]||'依實際條件、量測及查驗紀錄填寫']);
  const risks=planExampleRiskRows(type,presets).map(([step,hazard,control],i)=>
    `<article class="work-example-risk"><h4>${i+1}. ${esc(step)}</h4>${grid([
      ['危害因素',hazard],
      ['原始風險','示例 L2 × S3 = 6（高）；僅展示評分格式'],
      ['防護措施',control],
      ['殘餘風險','示例 L1 × S3 = 3（中）；須在實際措施與查驗後重新評估，非自動降低'],
      ['負責人','指定實際查驗責任人；示例 王○○'],
      ...(quick?[['措施執行查核','示例：尚未確認；未通過或未確認須改善並複核']]:[])
    ])}</article>`).join('');
  const evidence=quick?['實際作業範圍、現場照片或配置圖','評估與確認人員資料、適用防護查驗及改善佐證','另依官方規定完成通報並保存相關紀錄']:example.evidence;
  const modal=document.createElement('dialog');
  modal.className='work-example-dialog';
  modal.setAttribute('aria-label',title+'填寫範本');
  modal.innerHTML=`<div class="work-example-content">
    <header class="work-example-header"><h2>${esc(title)}｜填寫範本</h2><button type="button" class="permit-action" data-example-close autofocus>返回填寫</button></header>
    <p class="work-example-warning"><strong>示範專用・不是正式計畫書。</strong> 以下名稱、數值、編號與風險評分為虛構示例，只供參考欄位寫法；不得直接沿用，須依現場實況、適用規定與業主要求確認。關閉範本不會修改你的單據。</p>
    ${heading('基本資料',basic)}
    ${hasWorkEquipment(type)?'<p class="work-example-note">多項設備進場：機具、人員與物件分開登錄，於各作業工況選取機具及單次物件、實際數量，再核對工況。此範本展示單項欄位格式，不自動帶入或認定合格。</p>':''}
    ${heading(quick?'適用工項及現場範圍示例':'施工方法與人員配置',details)}
    ${heading('程序、風險依據與停工條件',[
      ['施工順序／範圍及分工',quick?'先核對實際列管範圍與共同作業分工；逐項辨識、評估與規劃措施，危害或條件變更時重評。':example.procedure],
      ['風險分級依據','示例：職安署營造工程風險評估技術指引第三版表 7、9、12（3×3 參考矩陣）；依公司準則及實況評定。'],
      ['防護與停工條件',quick?'防護未落實或查核未確認／未通過時不得以本評估代替現場確認；改善並複核後依規定處理。':example.controls]
    ])}
    <section><h3>原始與殘餘風險填寫示例</h3><p class="work-example-note">下列只展示如何寫出危害、措施與責任；數字不是此工地的評估結果。</p>${risks}</section>
    ${heading('緊急應變與送審佐證',[
      ['緊急應變與救援',quick?'填實際應變責任人、通報聯絡、撤離及救援方式；符合規定後才能依程序開工。':example.emergency],
      ['建議準備的佐證（依工項及業主要求）',evidence.map((v,i)=>(i+1)+'. '+v).join('\n')],
      ['簽名／核備','編製人與主管應依實際資料親簽；紙本業主簽核另行辦理。']
    ])}
    <button type="button" class="permit-action primary" data-example-close>返回填寫</button>
  </div>`;
  document.body.appendChild(modal);
  for(const close of modal.querySelectorAll('[data-example-close]'))close.onclick=()=>modal.close();
  modal.onclose=()=>modal.remove();
  modal.showModal();
}
function bindWorkPlanExample(form,type,presets=[]){
  bindReadOnlyWorkExample(form,()=>createWorkPlanExampleDialog(type,presets));
}
function bindReadOnlyWorkExample(form,openExample){
  const header=form.querySelector('.permit-bar'),close=header?.querySelector('button');
  if(!header || !close)return;
  const tools=document.createElement('div');tools.className='work-plan-toolbar';
  const button=document.createElement('button');
  button.type='button';button.className='permit-action work-example-button';button.textContent='填寫範本';
  button.setAttribute('aria-haspopup','dialog');
  button.onclick=openExample;
  header.appendChild(tools);tools.append(button,close);
}
