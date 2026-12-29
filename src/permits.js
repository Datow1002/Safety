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
    checks: ['已依實際工況查核荷重表、吊重及吊具', '已查驗機具、人員資格、支腿及地面承載', '已劃設警戒區並確認吊運路徑及指揮信號'],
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
    title: '停送電作業許可單（LOTO）', icon: 'fa-bolt',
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

function permitTitle(row) {
  return row.title || (row.type === 'lifting' ? '吊掛作業計畫書' : PERMIT_TYPES[row.type].title);
}

function permitUsable(row, today = getLocalDateString()) {
  return row.status === 'approved' && row.date === today && row.end > getLocalTimeString();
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

function createWorkPermits({ent, getProj, getDb, withProject, isPmOrAdmin, isArchived, compressInspectionPhoto, renderEnterpriseWorkspace, addCanvasPaginatedToPdf}) {
  const labels = {pending:'待審核', approved:'已核准', rejected:'已退回', closed:'已結案'};
  const esc = escapeHtml;
  let filter = 'all';
  const writable = p => p && !p.deleting && !isArchived(p) && ent.user && window.isEnterprisePlanActive();
  const action = (label, handler, primary = false) =>
    `<button type="button" class="permit-action ${primary ? 'primary' : ''}" onclick="${handler}">${label}</button>`;

  function panel(p) {
    const rows = ent.permits || [];
    const visible = rows.filter(row => Object.hasOwn(PERMIT_TYPES, row.type) && (filter === 'all' || filter === row.status));
    const cards = Object.entries(PERMIT_TYPES).map(([type, spec]) =>
      `<button type="button" onclick="workPermits.open('${type}')"><i class="fa-solid ${spec.icon}"></i>${spec.title}<span>＋</span></button>`).join('');
    return `<div class="permit-panel">
      ${writable(p) ? `<h3>新增作業文件</h3><div class="permit-types">${cards}</div>` : ''}
      <div class="permit-bar"><h3>許可紀錄</h3>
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
          ${action('A4 PDF',`workPermits.pdf('${id}')`)}
        </div>`;
      }).join('') || '<p>目前沒有符合條件的許可紀錄。</p>'}
    </div>`;
  }

  function field(name, label, value = '', type = 'text') {
    const positive = type === 'number' ? 'min="0.001" step="any"' : '';
    return `<label>${esc(label)}<input required name="${name}" type="${type}" ${positive} maxlength="180" value="${esc(value)}"></label>`;
  }
  function signature(key, label) {
    return `<div class="permit-sign"><strong>${label}</strong>
      ${action('清除',`clearPad(byId('permit-${key}'))`)}
      <canvas id="permit-${key}" aria-label="${label}"></canvas><span id="hint-${key}">請親筆簽名</span></div>`;
  }
  function dialog(title, content, submitLabel, save) {
    const modal = document.createElement('dialog');
    modal.className = 'permit-dialog';
    modal.setAttribute('aria-label', title);
    modal.innerHTML = `<form class="permit-panel"><div class="permit-bar"><h3>${esc(title)}</h3>
      ${action('關閉',"this.closest('dialog').close()")}</div>${content}
      <p role="alert" class="text-rose-700"></p>
      ${save ? `<button type="submit" class="permit-action primary">${submitLabel}</button>` : ''}</form>`;
    document.body.appendChild(modal);
    modal.onclose = () => modal.remove();
    modal.showModal();
    const form = modal.querySelector('form');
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
      const values = new FormData(form);
      form.inert = true;
      try {
        for (const [key,value] of values) if (key !== 'result' && typeof value === 'string' && !value.trim()) throw Error('請填妥所有欄位');
        await save(values, ink);
        modal.close();
      } catch(e) {
        form.querySelector('[role=alert]').textContent = e.message;
      } finally { form.inert = false; }
    };
    return form;
  }

  async function write(p, user, id, prior, change) {
    const current = () => writable(getProj()) && p.id === getProj().id && ent.user?.uid === user.uid;
    if (!current()) throw Error('登入或專案已變更，請重新開啟');
    const saved = await withProject(getDb(), p, async (tx, ref, live) => {
      const doc = ref.collection('permits').doc(id);
      const row = (await tx.get(doc)).data();
      if (!current() || live.name !== p.name || (prior ? !row || row.version !== prior.version || row.status !== prior.status : !!row))
        throw Error('紀錄已變更，請重新整理');
      if (!isPmOrAdmin(live) && !live.memberEmails?.includes(user.email)) throw Error('專案成員權限已變更');
      if (prior?.status === 'pending' && !isPmOrAdmin(live)) throw Error('僅專案負責人或管理員可審核');
      if (prior?.status === 'approved' && !isPmOrAdmin(live) && row.author !== user.uid) throw Error('限申請人或主管辦理');
      const next = {...row, ...change, version:(row?.version || 0)+1, updatedAt:Date.now()};
      if (next.planId && (!prior || change.status==='approved')) {
        await requireCurrentPlan(tx,ref,next.planId,next.type);
      }
      if (new TextEncoder().encode(JSON.stringify(next)).length > 940*1024) throw Error('檔案過大，請縮小配置圖或簽名');
      tx.set(doc, next);
      return {...next,id};
    });
    if (!current()) return;
    ent.permits = [saved,...(ent.permits || []).filter(row=>row.id!==id)];
    ent.activeSubTab = 'permits';
    filter = 'all';
    renderEnterpriseWorkspace();
    showToast('已儲存作業文件','success');
  }

  function open(type, plan = null) {
    const p = getProj(), user = ent.user;
    if (!writable(p) || !Object.hasOwn(PERMIT_TYPES,type)) return;
    const spec = PERMIT_TYPES[type];
    const id = (type === 'hotwork' ? 'HW' : type === 'lifting' ? 'LT' : 'WP') + '-' + generateMeetingKey();
    const fields = spec.fields.map((label,i)=>field('item'+i,label,plan?.details[i]?.value || '',/（kg|（m）/.test(label)?'number':'text')).join('');
    dialog(spec.title, `
      <p>${esc(p.name)} ｜ ${esc(id)}</p>
      ${plan ? `<strong>依據核准計畫 ${esc(plan.id)}</strong><p>請確認當日作業符合核准範圍，條件有變更時請重新送審。</p>` : ''}
      <div class="permit-grid">${field('task','作業內容',plan?.task)}${field('location','作業地點',plan?.location)}
      ${field('contractor','承攬廠商',plan?.contractor || p.contractors?.[0] || '')}${field('applicant','申請人',user.name)}
      ${field('date','作業日期',getLocalDateString(),'date')}
      ${field('start','有效起始時間','','time')}${field('end','有效截止時間（同日）','','time')}</div>
      <h3>作業條件及人員</h3><div class="permit-grid">${fields}</div>
      ${type==='lifting' && !plan ? '<label>吊掛配置圖（拍照或上傳）<input required type="file" accept="image/*" name="diagram"></label>' : ''}
      <label>現場防護措施與停工條件<textarea required name="controls" maxlength="650" rows="3">${esc(plan?.controls)}</textarea></label>
      <h3>作業前檢點</h3>
      ${spec.checks.map(check=>`<label class="permit-check"><input required type="checkbox">${esc(check)}</label>`).join('')}
      <div class="permit-grid">${signature('applicant','申請人簽名')}${type==='hotwork'?signature('watch','監火人簽名'):''}</div>`, '送交主管審核',
      async (data, ink) => {
        const {diagram,...v} = Object.fromEntries(data);
        if (v.start >= v.end || v.date < getLocalDateString() || (v.date === getLocalDateString() && v.end <= getLocalTimeString()))
          throw Error('請確認同日有效時間，截止時間須晚於現在與開始時間');
        if (type==='lifting' && (+v.item6 < +v.item1 || +v.item6 > +v.item5)) throw Error('請核對吊物重量、總吊重與該工況額定荷重');
        const details = spec.fields.map((label,i)=>({label,value:v['item'+i].trim()}));
        const row = {type,title:spec.title,status:'pending',project:p.name,author:user.uid,submittedBy:user.email,submittedAt:new Date().toISOString(),
          task:v.task.trim(),location:v.location.trim(),contractor:v.contractor.trim(),applicant:v.applicant.trim(),
          date:v.date,start:v.start,end:v.end,controls:v.controls.trim(),details,checks:spec.checks,
          applicantInk:ink('applicant'),watchInk:type==='hotwork'?ink('watch'):'',
          ...(plan ? {planId:plan.id,planRisks:plan.risks.map(risk=>({hazard:risk[1],control:risk[3]}))} : {}),
          diagram:plan?.diagram || (diagram ? await compressInspectionPhoto(diagram) : '')};
        await write(p,user,id,null,row);
      });
  }

  function documentHtml(row) {
    const data = [
      ['工程名稱',row.project],['單號',row.id],['核准計畫',row.planId],['狀態',labels[row.status]],['作業內容',row.task],
      ['作業時間',row.date+' '+row.start+' – '+row.end],['地點',row.location],['承攬廠商',row.contractor],
      ['申請人',row.applicant],['送件紀錄',row.submittedBy+' · '+row.submittedAt],
      ...row.details.map(item=>[item.label,item.value]),['現場防護與停工條件',row.controls],
      ['作業前檢點',row.checks.map(item=>'✓ '+item).join('、')],
      ['審核紀錄',row.review],...(row.during || '').split('\n').map(line=>['作業中紀錄',line]),['完工復查',row.after],
    ];
    const images = [['配置圖',row.diagram],['申請人',row.applicantInk],['監火人',row.watchInk],['審核主管',row.reviewInk],['完工確認',row.closeInk]];
    return `<article class="permit-sheet">${data.filter(([,value])=>value).map(([key,value])=>
      `<div><strong>${esc(key)}</strong><span>${esc(value)}</span></div>`).join('')}
      ${images.filter(([,url])=>imageSource(url)).map(([name,url])=>
        `<div><strong>${name}</strong><img alt="${name}" style="max-height:${name==='配置圖'?380:62}px" src="${imageSource(url)}"></div>`).join('')}</article>`;
  }

  function view(id) {
    const p = getProj(), user = ent.user;
    const row = ent.permits.find(item=>item.id===id);
    if (!row || !user || !window.isEnterprisePlanActive()) return;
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
        <label>${spec.during || '作業中檢查及異常處置'}<textarea name="note" required maxlength="500"></textarea></label>
        <label>${spec.after || '完工復查結果'}（結案時填寫）<textarea name="result" maxlength="500"></textarea></label>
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

  async function pdf(id) {
    const row = ent.permits.find(item=>item.id===id);
    if (!row || !ent.user || !window.isEnterprisePlanActive()) return;
    const stage = document.createElement('div');
    stage.style.cssText='position:fixed;left:-10000px;top:0;background:white;color:#13283c;width:794px;padding:36px;font-size:14px';
    stage.innerHTML=`<h2 style="font-size:22px;font-weight:bold;margin-bottom:12px">${esc(permitTitle(row))}</h2>${documentHtml(row)}`;
    document.body.appendChild(stage);
    try {
      await Promise.all([...stage.querySelectorAll('img')].map(img=>img.decode()));
      const doc = new window.jspdf.jsPDF({unit:'mm',format:'a4'});
      const sheet = stage.querySelector('article');
      const lines = [...sheet.children];
      sheet.replaceChildren();
      let first = true;
      async function renderPage() {
        const canvas = await html2canvas(stage,{scale:2,backgroundColor:'#ffffff'});
        addCanvasPaginatedToPdf(doc,canvas,first);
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
      triggerBlobDownload(doc.output('blob'),row.id+'.pdf');
    } catch(e) { showToast('許可單匯出失敗：'+e.message,'error'); }
    finally { stage.remove(); }
  }

  function start() {
    const ids = [...document.querySelectorAll('input[name="tbmPermit"]:checked')].map(input=>input.value);
    if (!ids.length) return showToast('請勾選今日已核准的許可','info');
    window.startWorkDay('project','',ids);
  }
  const plans = createWorkPlans({ent,getProj,getDb,withProject,isPmOrAdmin,writable,compressInspectionPhoto,
    renderEnterpriseWorkspace,field,dialog,action,signature,openPermit:open});
  return {panel,open,view,pdf,start,plans,filter(value){filter=value;renderEnterpriseWorkspace();}};
}
