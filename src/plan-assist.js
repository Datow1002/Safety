// Optional, opt-in authoring accelerators for work plans.
// Strictly preserves SafeSite compliance boundaries: never auto-fills measurements,
// never auto-checks inspections, never auto-assigns risk scores, and never copies signatures.

const WORK_PLAN_CONTROL_CHIPS = {
  lifting: [
    '進場核對一機三證、原廠荷重表及實際總吊重不符核定工況即停工。',
    '強風（達停吊標準）、豪雨、雷擊或視線不良立即停止吊掛作業。',
    '地面承載異常、外伸撐座未全伸墊穩或索具／防滑舌片異常即停工。',
    '未授權人員進入吊掛警戒區或指揮信號中斷立即停止吊運。',
  ],
  confined: [
    '氣體測定未達安全標準（氧氣未達18%或有害／可燃氣體超標）禁止進入並立即撤離。',
    '機械通風中斷、外部監視人員離開或通訊失效立即停止作業並撤離。',
    '能源或管路隔離失效、有液體／氣體流入之虞立即停工撤離。',
    '人員身體不適或監測儀器異常警報立即撤出並清點人數。',
  ],
  height: [
    '防墜設施（安全母索、護欄、施工架踏板／煞車）不完整或破損即停工。',
    '強風、大雨、雷擊或作業面濕滑影響站立安全立即停止高處作業。',
    '下方警戒區遭闖入或有落物危害未隔離時立即停止上方作業。',
    '作業人員未正確勾掛背負式雙掛鉤安全帶或身體不適禁止上高。',
  ],
  hotwork: [
    '動火半徑內可燃物未移除隔離、防火毯或合格滅火器材未就位即停工。',
    '監火人員不在場、氣體測定（適用時）未通過或通風異常立即停止動火。',
    '現場出現異味、冒煙、火星飛散超出防護範圍立即停工查核。',
    '完工後未依規定完成餘火監看與復查不得解除管制。',
  ],
  'panel-loto': [
    '未完成停機、停料、上鎖掛牌（LOTO）及零能量／殘壓驗證禁止開工。',
    '隔離點標示不明、電氣迴路與圖說不符或檢出殘留電壓／壓力即停工。',
    '防護罩、防落下物支撐未就定位或例外運轉條件變更立即停工重評。',
    '未清點人員工具及確認核准復原程序前嚴禁擅自解鎖復電。',
  ],
  excavation: [
    '地下管線位置未探查確認或疑似受損立即停工並通知權責單位。',
    '邊坡出現裂縫、落土、支撐變形、湧水或豪雨積水立即停工撤離。',
    '監測數值達警戒值或鄰近構造物出現異常沉陷／傾斜立即停工評估。',
    '人車分道失效、管制引導人員未到位或出入口受阻立即停止開挖。',
  ],
  moving: [
    '搬運路線淨空不足、樓板承載未確認或地面異常下陷立即停工。',
    '頂升／搬運機具異常、設備重心偏移或防傾倒支承不穩立即停止移運。',
    '車輛機械有撞擊之虞時，管制引導人員未到位或視線／信號中斷即停工。',
    '非作業人員進入搬運警戒區或交叉施工介面衝突立即停工協調。',
  ],
  article213: [
    '任一列管危害防護措施「尚未確認」或「未通過、待改善」即不得開工。',
    '現場環境、工法、人員或共同作業條件變更時立即停工並重新評估。',
    '發生異常、虛驚或防護設施失效時立即撤離警戒並通報負責人複核。',
  ],
};

const WORK_PLAN_DEFAULT_STEPS = {
  lifting: ['吊具與重心查核', '吊車定位與支腿確認', '吊運與警戒作業'],
  confined: ['入槽前氣體測定與通風', '能源隔離與有害氣體防護', '進出管制與緊急救援準備'],
  height: ['作業面與安全帶防護', '施工架與護欄檢點', '防落物與下方警戒', '移動施工架鎖定作業', '合梯與上下動線檢查'],
  hotwork: ['可燃物隔離與火花防護', '電焊機電擊防止與接地', '弧光焊渣個人防護', '氣瓶固定與完工復查'],
  'panel-loto': ['停電驗電與上鎖掛牌', '變頻器／電容放電確認', '盤內防電弧與絕緣防護', '清點復原與復電確認', '機械停機停料與殘能處置', '防落下物固定支撐', '例外運轉防護與監督確認'],
  excavation: ['人車分道與引導管制', '擋土支撐與邊坡檢點', '地下管線套繪與試挖確認'],
  moving: ['設備重心確認與試吊平衡', '機房頂升推移防夾壓', '開口與臨邊防墜防護', '吊運警戒與指揮管制', '車輛機械人車管制引導'],
};

const PLAN_AUTOSAVE_PREFIX = 'safesite_plan_autosave_v1:';
const PLAN_EMERGENCY_PRESET_PREFIX = 'safesite_plan_emergency_preset_v1:';
const PLAN_TEMPLATE_KIND = 'safesite-plan-template-v1';
const PLAN_CLONE_CLEAR_DETAIL_RE = /(?:（kg|（m）|額定荷重|總吊重|作業半徑|吊臂長度|吊物重量|設備重量|氣體測定|測定時間)/;

function planLocalStorageGet(key) {
  try {
    const raw = window.localStorage?.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
function planLocalStorageSet(key, value) {
  try {
    window.localStorage?.setItem(key, JSON.stringify(value));
    return true;
  } catch { return false; }
}
function planLocalStorageRemove(key) {
  try { window.localStorage?.removeItem(key); } catch {}
}

function planAutosaveKey(project, user, type, previousId) {
  if (!project?.id || !user?.uid || !user?.email || !type) return '';
  return PLAN_AUTOSAVE_PREFIX + [project.id, user.uid, user.email.toLowerCase(), type, previousId || 'new'].join('|');
}

function planEmergencyPresetKey(project, user) {
  if (!project?.id || !user?.uid) return '';
  return PLAN_EMERGENCY_PRESET_PREFIX + [project.id, user.uid].join('|');
}

function getProjectEmergencyBaseline(project, user, ent) {
  const saved = planLocalStorageGet(planEmergencyPresetKey(project, user));
  if (saved && saved.data && typeof saved.data === 'object') {
    return { source: 'saved', label: '本專案已存常用應變底稿', data: saved.data };
  }
  const plans = Array.isArray(ent?.plans) ? ent.plans : [];
  const sorted = [...plans]
    .filter(r => r && typeof r.emergency === 'string' && r.emergency.trim())
    .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
  for (const row of sorted) {
    if (typeof planEmergencyParse !== 'function') break;
    const parsed = planEmergencyParse(row.emergency);
    if (!parsed?.data) continue;
    const keys = ['site', 'owner', 'target', 'rescue', 'route', 'branch', 'follow', 'resources'];
    if (keys.some(k => String(parsed.data[k] || '').trim())) {
      const data = Object.fromEntries(keys.map(k => [k, String(parsed.data[k] || '').trim()]));
      return {
        source: 'plan',
        label: '本專案最近計畫（' + (typeof noticeDisplayCode === 'function' ? noticeDisplayCode(row.id) : row.id) + '）',
        data,
      };
    }
  }
  return null;
}

function saveProjectEmergencyBaseline(project, user, data) {
  const key = planEmergencyPresetKey(project, user);
  if (!key) return false;
  const keys = ['site', 'owner', 'target', 'rescue', 'route', 'branch', 'follow', 'resources'];
  const clean = Object.fromEntries(keys.map(k => [k, String(data?.[k] || '').trim()]));
  if (!Object.values(clean).some(Boolean)) return false;
  return planLocalStorageSet(key, { savedAt: Date.now(), data: clean });
}

// Sanitize a historical work plan for cloning into a brand-new plan draft.
// Clears dates, locations, numeric measurements, risk scores, diagrams, and signatures.
function clonePlanSourcePayload(row, type) {
  const clearNumeric = label => PLAN_CLONE_CLEAR_DETAIL_RE.test(String(label || ''));
  const details = (Array.isArray(row?.details) ? row.details : []).map(item => {
    if (!item || typeof item !== 'object') return item;
    if (typeof isPlanCranePlanningDetail === 'function' && isPlanCranePlanningDetail(item)) return null;
    if (clearNumeric(item.key) || clearNumeric(item.label)) return { ...item, value: '' };
    return { ...item };
  }).filter(Boolean);
  const risks = (typeof workPlanRiskRows === 'function' ? workPlanRiskRows(row) : [])
    .map(r => [r[0] || '', r[1] || '', '', r[3] || '', '', r[5] || '']);
  return {
    type,
    task: String(row?.task || '').trim(),
    contractor: String(row?.contractor || '').trim(),
    manager: String(row?.manager || '').trim(),
    recipient: String(row?.recipient || '').trim(),
    procedure: String(row?.procedure || '').trim(),
    controls: String(row?.controls || '').trim(),
    criteria: String(row?.criteria || '').trim(),
    emergency: String(row?.emergency || '').trim(),
    riskMethod: row?.riskMethod === 'manual' ? 'manual' : 'matrix',
    details,
    risks,
  };
}

function planDateText(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}/${m}/${day}`;
}

function planIsoDate(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function planSetFieldValue(el, value) {
  if (!el) return;
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function bindPlanBasicQuickTools(form, { project, ent, user }) {
  const esc = escapeHtml;
  const grid = form.querySelector(':scope > .permit-grid');
  if (!grid || form.querySelector('[data-plan-basic-quick]')) return;

  // Build project-scoped <datalist> options for contractor, location, and owner/manager.
  const uniq = items => [...new Set(items.map(x => String(x || '').trim()).filter(Boolean))].slice(0, 30);
  const contractors = uniq([
    ...(Array.isArray(project?.contractors) ? project.contractors : []),
    ...(Array.isArray(ent?.plans) ? ent.plans.map(r => r.contractor) : []),
    ...(Array.isArray(ent?.permits) ? ent.permits.map(r => r.contractor) : []),
  ]);
  const locations = uniq([
    ...(Array.isArray(ent?.plans) ? ent.plans.map(r => r.location) : []),
    ...(Array.isArray(ent?.permits) ? ent.permits.map(r => r.location) : []),
  ]);
  const people = uniq([
    user?.name,
    project?.pmName,
    ...(Array.isArray(project?.members) ? project.members.map(m => m?.name) : []),
    ...(Array.isArray(ent?.qualifications) ? ent.qualifications.filter(q => !q?.disabled && q?.category === 'person').map(q => q.name) : []),
    ...(Array.isArray(window.savedRoster) ? window.savedRoster.map(r => r?.name) : []),
  ]);

  const uid = 'pld-' + Math.random().toString(36).slice(2, 8);
  const listHtml = (suffix, values) => values.length
    ? `<datalist id="${uid}-${suffix}">${values.map(v => `<option value="${esc(v)}"></option>`).join('')}</datalist>` : '';
  const listsWrap = document.createElement('div');
  listsWrap.hidden = true;
  listsWrap.innerHTML = listHtml('c', contractors) + listHtml('l', locations) + listHtml('p', people);
  form.append(listsWrap);

  if (contractors.length && form.elements.contractor) form.elements.contractor.setAttribute('list', `${uid}-c`);
  if (locations.length && form.elements.location) form.elements.location.setAttribute('list', `${uid}-l`);
  if (people.length && form.elements.manager) form.elements.manager.setAttribute('list', `${uid}-p`);
  const bindRiskOwnersList = () => {
    if (!people.length) return;
    for (const el of form.querySelectorAll('input[name="risk5"]')) el.setAttribute('list', `${uid}-p`);
  };
  bindRiskOwnersList();

  // Period quick presets right below the basic grid (never inside .work-guided-label).
  const periodInput = form.elements.period;
  if (periodInput) {
    const bar = document.createElement('div');
    bar.className = 'plan-quick-bar';
    bar.dataset.planBasicQuick = 'true';
    bar.innerHTML = `
      <span class="plan-quick-label">施工期間快填：</span>
      <button type="button" class="plan-chip" data-period-preset="today">今日 08:00–17:00</button>
      <button type="button" class="plan-chip" data-period-preset="tomorrow">明日 08:00–17:00</button>
      <button type="button" class="plan-chip" data-period-preset="week">本週（5日）</button>
      <span class="plan-date-range">
        <input type="date" aria-label="預計開始日期" data-period-start value="${planIsoDate(0)}">
        <span aria-hidden="true">～</span>
        <input type="date" aria-label="預計結束日期" data-period-end value="${planIsoDate(0)}">
        <button type="button" class="plan-chip" data-period-apply>套用日期</button>
      </span>`;
    grid.after(bar);
    bar.addEventListener('click', e => {
      if (form.inert) return;
      const preset = e.target.closest('[data-period-preset]')?.dataset.periodPreset;
      if (preset === 'today') planSetFieldValue(periodInput, `${planDateText(0)} 08:00–17:00`);
      else if (preset === 'tomorrow') planSetFieldValue(periodInput, `${planDateText(1)} 08:00–17:00`);
      else if (preset === 'week') planSetFieldValue(periodInput, `${planDateText(0)}～${planDateText(4)} 08:00–17:00`);
      else if (e.target.closest('[data-period-apply]')) {
        const start = bar.querySelector('[data-period-start]')?.value;
        const end = bar.querySelector('[data-period-end]')?.value || start;
        if (!start) return;
        const fmt = s => s.replaceAll('-', '/');
        const range = end && end >= start && end !== start ? `${fmt(start)}～${fmt(end)}` : fmt(start);
        planSetFieldValue(periodInput, `${range} 08:00–17:00`);
      }
    });
  }

  return { bindRiskOwnersList };
}

function bindPlanControlChips(form, type) {
  const chips = WORK_PLAN_CONTROL_CHIPS[type];
  const field = form.elements.controls;
  const label = field?.closest('label');
  if (!chips?.length || !field || !label || form.querySelector('[data-plan-control-chips]')) return;

  const esc = escapeHtml;
  const wrap = document.createElement('div');
  wrap.className = 'plan-chip-tray';
  wrap.dataset.planControlChips = 'true';
  wrap.innerHTML = `<span class="plan-quick-label">停工與防護常用句（點選附加，不覆蓋原字）：</span>` +
    chips.map((text, i) => `<button type="button" class="plan-chip" data-control-chip="${i}" aria-pressed="false">＋ ${esc(text)}</button>`).join('') +
    `<small class="plan-chip-status" data-control-chip-status role="status" aria-live="polite"></small>`;
  label.after(wrap);

  const syncPressed = () => {
    const val = field.value || '';
    wrap.querySelectorAll('[data-control-chip]').forEach(btn => {
      const clause = chips[Number(btn.dataset.controlChip)];
      btn.setAttribute('aria-pressed', String(Boolean(clause && val.includes(clause))));
    });
  };
  wrap.addEventListener('click', e => {
    if (form.inert) return;
    const btn = e.target.closest('[data-control-chip]');
    if (!btn) return;
    const clause = chips[Number(btn.dataset.controlChip)];
    if (!clause) return;
    const current = field.value.trim();
    const status = wrap.querySelector('[data-control-chip-status]');
    if (current.includes(clause)) {
      if (status) status.textContent = '此條款已在欄位中，可直接修改。';
      return;
    }
    const next = current ? current + '\n' + clause : clause;
    if (field.maxLength > 0 && next.length > field.maxLength) {
      if (status) status.textContent = '超過欄位字數上限，請先精簡現有文字。';
      return;
    }
    planSetFieldValue(field, next);
    syncPressed();
    if (status) status.textContent = '已加入可編輯條款，請依現場實況調整。';
  });
  field.addEventListener('input', syncPressed);
  syncPressed();
}

function bindPlanRiskQuickTools(form, type, user, onRowMutated) {
  const riskLines = form.querySelector('.risk-lines');
  if (!riskLines || form.querySelector('[data-plan-risk-quick]')) return;

  const defaultSteps = WORK_PLAN_DEFAULT_STEPS[type] || [];
  const bar = document.createElement('div');
  bar.className = 'plan-quick-bar';
  bar.dataset.planRiskQuick = 'true';
  bar.innerHTML = `<span class="plan-quick-label">風險表快填：</span>` +
    (defaultSteps.length ? `<button type="button" class="plan-chip" data-risk-fill-steps>帶入空白作業步驟</button>` : '') +
    `<button type="button" class="plan-chip" data-risk-fill-owners>負責人套用現場負責人</button>` +
    `<small class="plan-chip-status" data-risk-quick-status role="status" aria-live="polite"></small>`;
  riskLines.before(bar);

  const status = bar.querySelector('[data-risk-quick-status]');
  bar.addEventListener('click', e => {
    if (form.inert) return;
    if (e.target.closest('[data-risk-fill-steps]')) {
      const inputs = [...riskLines.querySelectorAll('[name=risk0]')];
      let filled = 0;
      inputs.forEach((el, i) => {
        if (!el.value.trim() && defaultSteps[i]) {
          planSetFieldValue(el, defaultSteps[i]);
          filled++;
        }
      });
      if (status) status.textContent = filled ? `已為 ${filled} 列空白步驟填入通用名稱，請依實際工法修改。` : '目前沒有空白的預設步驟需要帶入。';
    } else if (e.target.closest('[data-risk-fill-owners]')) {
      const owner = String(form.elements.manager?.value || user?.name || '').trim();
      if (!owner) {
        if (status) status.textContent = '請先在上方填寫「現場負責人」。';
        return;
      }
      const inputs = [...riskLines.querySelectorAll('[name=risk5]')];
      const blanks = inputs.filter(el => !el.value.trim());
      const targets = blanks.length ? blanks : inputs;
      if (!blanks.length && inputs.length && !confirm(`全部 ${inputs.length} 列負責人改為「${owner}」？`)) return;
      targets.forEach(el => planSetFieldValue(el, owner));
      if (status) status.textContent = `已套用負責人「${owner}」至 ${targets.length} 列。`;
    }
  });

  // Mount 3x3 single-tap matrix buttons inside every [data-matrix-field] box,
  // synchronized bidirectionally with the native L/S <select> controls.
  const enhanceMatrix = () => {
    for (const box of form.querySelectorAll('[data-matrix-field]')) {
      const lSel = box.querySelector('select[name$="L"]');
      const sSel = box.querySelector('select[name$="S"]');
      if (!lSel || !sSel) continue;
      let grid = box.querySelector('[data-risk-quick-grid]');
      if (!grid) {
        grid = document.createElement('div');
        grid.className = 'risk-quick-grid';
        grid.dataset.riskQuickGrid = 'true';
        grid.setAttribute('role', 'group');
        grid.setAttribute('aria-label', '3乘3快速點選');
        const cells = [];
        for (let l = 1; l <= 3; l++) {
          for (let s = 1; s <= 3; s++) {
            const score = l * s;
            const level = score <= 2 ? '低' : score <= 4 ? '中' : '高';
            cells.push(`<button type="button" class="risk-quick-cell" data-risk-l="${l}" data-risk-s="${s}" data-risk-level="${level}" aria-pressed="false" title="可能性 L${l} × 嚴重度 S${s} ＝ ${score}（${level}）">L${l}×S${s}<small>${score}${level}</small></button>`);
          }
        }
        grid.innerHTML = cells.join('');
        const out = box.querySelector('output');
        if (out) out.before(grid); else box.append(grid);
      }
      const curL = lSel.value, curS = sSel.value;
      for (const btn of grid.querySelectorAll('[data-risk-l]')) {
        const active = btn.dataset.riskL === curL && btn.dataset.riskS === curS;
        btn.setAttribute('aria-pressed', String(active));
        btn.disabled = lSel.disabled || sSel.disabled;
      }
    }
    if (typeof onRowMutated === 'function') onRowMutated();
  };

  form.addEventListener('click', e => {
    const cell = e.target.closest('.risk-quick-cell[data-risk-l]');
    if (!cell || form.inert) return;
    const box = cell.closest('[data-matrix-field]');
    const lSel = box?.querySelector('select[name$="L"]');
    const sSel = box?.querySelector('select[name$="S"]');
    if (!lSel || !sSel || lSel.disabled || sSel.disabled) return;
    lSel.value = cell.dataset.riskL;
    sSel.value = cell.dataset.riskS;
    lSel.dispatchEvent(new Event('change', { bubbles: true }));
    sSel.dispatchEvent(new Event('change', { bubbles: true }));
    enhanceMatrix();
  });
  form.addEventListener('change', e => {
    if (e.target.name === 'riskMethod' || e.target.closest('[data-matrix-field]')) enhanceMatrix();
  });

  const observer = new MutationObserver(enhanceMatrix);
  observer.observe(riskLines, { childList: true });
  form.closest('dialog')?.addEventListener('close', () => observer.disconnect(), { once: true });
  enhanceMatrix();
}

function bindPlanVoiceDictation(form) {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  const targets = [
    ['procedure', '語音輸入施工順序'],
    ['controls', '語音輸入防護與停工條件'],
    ['emergency', '語音輸入緊急應變'],
  ];
  let activeRec = null;
  let activeBtn = null;

  const stopActive = () => {
    if (activeRec) {
      try { activeRec.stop(); } catch {}
      activeRec = null;
    }
    if (activeBtn) {
      activeBtn.setAttribute('aria-pressed', 'false');
      activeBtn.textContent = activeBtn.dataset.idleLabel || '🎤 語音輸入';
      activeBtn = null;
    }
  };

  for (const [name, ariaLabel] of targets) {
    const field = form.elements[name];
    const label = field?.closest('label');
    if (!field || !label) continue;
    const anchor = label.nextElementSibling?.classList.contains('plan-chip-tray') ? label.nextElementSibling : label;
    const row = document.createElement('div');
    row.className = 'plan-voice-bar';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'plan-chip plan-voice-btn';
    btn.dataset.planVoiceDictate = name;
    btn.dataset.idleLabel = '🎤 ' + ariaLabel;
    btn.textContent = btn.dataset.idleLabel;
    btn.setAttribute('aria-pressed', 'false');
    const status = document.createElement('small');
    status.className = 'plan-chip-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    if (!SpeechRec) {
      btn.disabled = true;
      status.textContent = '（此瀏覽器未支援網頁語音，可用手機鍵盤麥克風輸入）';
    }
    row.append(btn, status);
    anchor.after(row);

    btn.onclick = () => {
      if (!SpeechRec || form.inert) return;
      if (activeBtn === btn) {
        stopActive();
        status.textContent = '已停止語音輸入。';
        return;
      }
      stopActive();
      try {
        const rec = new SpeechRec();
        rec.lang = 'zh-TW';
        rec.interimResults = false;
        rec.continuous = false;
        activeRec = rec;
        activeBtn = btn;
        btn.setAttribute('aria-pressed', 'true');
        btn.textContent = '⏹ 停止收音…';
        status.textContent = '請開始說話（中文）…';
        rec.onresult = event => {
          const spoken = Array.from(event.results || [])
            .map(r => r?.[0]?.transcript || '')
            .join('').trim();
          if (!spoken) return;
          const old = field.value.trim();
          const next = old ? old + '\n' + spoken : spoken;
          if (field.maxLength > 0 && next.length > field.maxLength) {
            status.textContent = '語音內容超過字數上限，原文未變更。';
            return;
          }
          planSetFieldValue(field, next);
          status.textContent = '已辨識並附加文字，請核對錯字。';
        };
        rec.onerror = err => {
          status.textContent = '語音收音失敗（' + (err?.error || '未知原因') + '），可改用鍵盤輸入。';
          stopActive();
        };
        rec.onend = () => { if (activeRec === rec) stopActive(); };
        rec.start();
      } catch {
        status.textContent = '無法啟動語音輸入，請檢查麥克風權限。';
        stopActive();
      }
    };
  }
  form.closest('dialog')?.addEventListener('close', stopActive, { once: true });
}

function bindPlanLocalAutosave(form, { project, user, type, previousId, snapshot, restore }) {
  const key = planAutosaveKey(project, user, type, previousId);
  if (!key) return { clear() {} };

  const existing = planLocalStorageGet(key);
  const barAnchor = form.querySelector('.work-plan-completeness') || form.querySelector('.work-guide-banner') || form.querySelector('.permit-bar');
  if (existing && existing.snapshot && existing.savedAt && barAnchor) {
    const timeStr = new Date(existing.savedAt).toLocaleTimeString('zh-TW', { hour12: false, hour: '2-digit', minute: '2-digit' });
    const banner = document.createElement('div');
    banner.className = 'plan-autosave-banner';
    banner.dataset.planAutosaveRecovery = 'true';
    banner.innerHTML = `<span>偵測到本機自動暫存（${escapeHtml(timeStr)}，僅含文字與選項、不含簽名與附件），是否恢復？</span>
      <button type="button" class="permit-action primary" data-autosave-restore>恢復本機暫存</button>
      <button type="button" class="permit-action" data-autosave-discard>捨棄</button>`;
    barAnchor.after(banner);
    banner.querySelector('[data-autosave-restore]').onclick = () => {
      if (form.inert) return;
      try {
        restore(existing.snapshot);
        form.dispatchEvent(new Event('input', { bubbles: true }));
        banner.remove();
        if (typeof showToast === 'function') showToast('已恢復本機自動暫存，請核對後儲存或送審', 'info');
      } catch (e) {
        if (typeof showToast === 'function') showToast('恢復暫存失敗：' + e.message, 'warning');
      }
    };
    banner.querySelector('[data-autosave-discard]').onclick = () => {
      planLocalStorageRemove(key);
      banner.remove();
    };
  }

  let timer = 0;
  let dirty = false;
  const persist = () => {
    timer = 0;
    if (!dirty || !form.isConnected || form.inert) return;
    try {
      const snap = snapshot();
      planLocalStorageSet(key, { savedAt: Date.now(), type, snapshot: snap });
    } catch {}
  };
  const schedule = () => {
    dirty = true;
    if (timer) clearTimeout(timer);
    timer = setTimeout(persist, 2000);
  };
  form.addEventListener('input', schedule);
  form.addEventListener('change', schedule);
  form.closest('dialog')?.addEventListener('close', () => {
    if (timer) clearTimeout(timer);
  }, { once: true });

  return {
    clear() {
      dirty = false;
      if (timer) { clearTimeout(timer); timer = 0; }
      planLocalStorageRemove(key);
      form.querySelector('[data-plan-autosave-recovery]')?.remove();
    },
  };
}

function bindPlanTemplateTransfer(form, { type, riskLineBuilder }) {
  const anchor = form.querySelector('[data-work-source]') || form.querySelector('.work-plan-completeness') || form.querySelector('.permit-bar');
  if (!anchor || form.querySelector('[data-plan-template-transfer]')) return;

  const box = document.createElement('details');
  box.className = 'plan-template-transfer';
  box.dataset.planTemplateTransfer = 'true';
  box.innerHTML = `<summary>跨專案純文字範本（匯出／匯入 JSON）</summary>
    <p class="text-xs">僅匯出／匯入施工程序、停工條件、危害措施骨架與應變文字；絕不含簽名、評分、實際量測數值或附件。</p>
    <div class="plan-quick-bar">
      <button type="button" class="permit-action" data-plan-tpl-export>匯出目前文字範本 (.json)</button>
      <label class="permit-action plan-tpl-import-label">匯入範本 (.json)<input type="file" accept="application/json,.json" data-plan-tpl-import hidden></label>
    </div>
    <small class="plan-chip-status" data-plan-tpl-status role="status" aria-live="polite"></small>`;
  anchor.after(box);

  const status = box.querySelector('[data-plan-tpl-status]');
  box.querySelector('[data-plan-tpl-export]').onclick = () => {
    if (form.inert) return;
    const data = new FormData(form);
    const val = k => String(data.get(k) || '').trim();
    const r0 = data.getAll('risk0'), r1 = data.getAll('risk1'), r3 = data.getAll('risk3');
    const risks = r0.map((step, i) => [String(step || '').trim(), String(r1[i] || '').trim(), String(r3[i] || '').trim()])
      .filter(r => r.some(Boolean));
    const payload = {
      kind: PLAN_TEMPLATE_KIND,
      type,
      exportedAt: new Date().toISOString(),
      procedure: val('procedure'),
      controls: val('controls'),
      criteria: val('criteria'),
      risks,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    if (typeof triggerBlobDownload === 'function') {
      triggerBlobDownload(blob, `safesite-plan-template-${type}.json`);
    }
    status.textContent = '已匯出純文字工種範本 JSON（不含個資、評分、量測與簽名）。';
  };

  box.querySelector('[data-plan-tpl-import]').onchange = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || form.inert) return;
    try {
      if (file.size > 256 * 1024) throw Error('範本檔案過大（上限 256 KB）。');
      const parsed = JSON.parse(await file.text());
      if (!parsed || parsed.kind !== PLAN_TEMPLATE_KIND) throw Error('檔案不是有效的 SafeSite 計畫書範本格式。');
      if (parsed.type && parsed.type !== type && !confirm(`此範本為「${parsed.type}」工種，與目前計畫（${type}）不同，仍要匯入通用文字？`)) return;
      if (!confirm('匯入範本將替換施工程序、停工條件與危害措施文字，並清除風險評分與簽名。確定匯入？')) return;
      if (typeof resetWorkSourceSignatures === 'function') resetWorkSourceSignatures(form);
      for (const key of ['procedure', 'controls']) {
        if (typeof parsed[key] === 'string' && parsed[key].trim() && form.elements[key]) {
          const el = form.elements[key];
          planSetFieldValue(el, el.maxLength > 0 ? parsed[key].slice(0, el.maxLength) : parsed[key]);
        }
      }
      if (Array.isArray(parsed.risks) && parsed.risks.length && typeof riskLineBuilder === 'function') {
        const lines = parsed.risks.slice(0, 20).map(r => [
          String(r?.[0] || '').slice(0, 650),
          String(r?.[1] || '').slice(0, 650),
          '',
          String(r?.[2] || '').slice(0, 650),
          '',
          String(form.elements.manager?.value || '').trim().slice(0, 180),
        ]);
        const container = form.querySelector('.risk-lines');
        if (container) {
          container.innerHTML = lines.map(r => riskLineBuilder(r)).join('');
          if (typeof workRiskRefresh === 'function') workRiskRefresh(form);
        }
      }
      status.textContent = '已匯入工種範本文字，請依現場實況修改並重新評定風險。';
    } catch (err) {
      status.textContent = '匯入失敗：' + err.message;
    }
  };
}

function bindPlanDiagramAnnotator(form, previousDiagram) {
  const fileInput = form.elements.diagram;
  const label = fileInput?.closest('label');
  if (!fileInput || !label || form.querySelector('[data-plan-diagram-annotate]')) return;

  const tools = document.createElement('div');
  tools.className = 'plan-diagram-tools';
  tools.innerHTML = `<button type="button" class="permit-action" data-plan-diagram-annotate>✏️ 簡易標註配置圖（畫動線／警戒區／標牌）</button>
    <small class="plan-chip-status" data-plan-diagram-status role="status" aria-live="polite"></small>`;
  label.after(tools);
  const statusEl = tools.querySelector('[data-plan-diagram-status]');

  const STAMPS = ['吊車站位', '作業區', '警戒區', '指揮手', '集合點', '滅火器', '出入口'];
  tools.querySelector('[data-plan-diagram-annotate]').onclick = () => {
    if (form.inert) return;
    const modal = document.createElement('dialog');
    modal.className = 'permit-dialog plan-annotator-dialog';
    modal.setAttribute('aria-label', '簡易配置圖標註');
    modal.innerHTML = `<div class="permit-panel">
      <div class="permit-bar"><h3>簡易配置圖標註</h3><button type="button" class="permit-action" data-ann-close>取消</button></div>
      <p class="text-xs">可先拍照／選平面圖，或直接用白板格線繪製動線、警戒區與標牌，套用後自動帶入本計畫配置圖。</p>
      <div class="plan-quick-bar">
        <label class="permit-action plan-tpl-import-label">📷 載入底圖／拍照<input type="file" accept="image/*" data-ann-bg hidden></label>
        <button type="button" class="plan-chip" data-ann-tool="arrow" aria-pressed="true">➔ 動線箭頭</button>
        <button type="button" class="plan-chip" data-ann-tool="box" aria-pressed="false">▢ 警戒紅框</button>
        <button type="button" class="plan-chip" data-ann-tool="pen" aria-pressed="false">✎ 手繪紅線</button>
        <button type="button" class="plan-chip" data-ann-undo>↶ 復原</button>
        <button type="button" class="plan-chip" data-ann-clear>清空標註</button>
      </div>
      <div class="plan-quick-bar">
        <span class="plan-quick-label">快速蓋章標牌（選取後點圖面）：</span>
        ${STAMPS.map(s => `<button type="button" class="plan-chip" data-ann-stamp="${escapeHtml(s)}" aria-pressed="false">${escapeHtml(s)}</button>`).join('')}
      </div>
      <div class="plan-ann-canvas-wrap"><canvas data-ann-canvas width="960" height="600" aria-label="配置圖標註畫布"></canvas></div>
      <div class="plan-quick-bar">
        <button type="button" class="permit-action primary" data-ann-apply>套用為現場配置圖</button>
        <small class="plan-chip-status" data-ann-status role="status" aria-live="polite"></small>
      </div>
    </div>`;
    document.body.appendChild(modal);
    modal.onclose = () => modal.remove();
    modal.showModal();

    const canvas = modal.querySelector('[data-ann-canvas]');
    const ctx = canvas.getContext('2d');
    const annStatus = modal.querySelector('[data-ann-status]');
    let bgImage = null;
    let tool = 'arrow';
    let stampText = '';
    const shapes = [];
    let drawing = null;

    const drawGrid = () => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = '#e2edf2';
      ctx.lineWidth = 1;
      for (let x = 0; x <= canvas.width; x += 40) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke();
      }
      for (let y = 0; y <= canvas.height; y += 40) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
      }
      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.fillText('現場配置草圖（請標示動線、警戒區、作業點與集合點）', 18, 28);
    };

    const drawShape = s => {
      ctx.save();
      if (s.type === 'arrow') {
        ctx.strokeStyle = '#0f766e';
        ctx.fillStyle = '#0f766e';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
        const angle = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
        const head = 18;
        ctx.beginPath();
        ctx.moveTo(s.x2, s.y2);
        ctx.lineTo(s.x2 - head * Math.cos(angle - Math.PI / 6), s.y2 - head * Math.sin(angle - Math.PI / 6));
        ctx.lineTo(s.x2 - head * Math.cos(angle + Math.PI / 6), s.y2 - head * Math.sin(angle + Math.PI / 6));
        ctx.closePath(); ctx.fill();
      } else if (s.type === 'box') {
        ctx.strokeStyle = '#dc2626';
        ctx.fillStyle = 'rgba(220,38,38,0.10)';
        ctx.lineWidth = 4;
        ctx.setLineDash([12, 8]);
        const x = Math.min(s.x1, s.x2), y = Math.min(s.y1, s.y2);
        const w = Math.abs(s.x2 - s.x1), h = Math.abs(s.y2 - s.y1);
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
      } else if (s.type === 'pen' && s.points?.length > 1) {
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(s.points[0].x, s.points[0].y);
        for (let i = 1; i < s.points.length; i++) ctx.lineTo(s.points[i].x, s.points[i].y);
        ctx.stroke();
      } else if (s.type === 'stamp') {
        ctx.font = 'bold 20px system-ui, sans-serif';
        const padX = 12, padY = 8;
        const w = ctx.measureText(s.text).width + padX * 2;
        const h = 36;
        const bx = Math.max(4, Math.min(canvas.width - w - 4, s.x - w / 2));
        const by = Math.max(4, Math.min(canvas.height - h - 4, s.y - h / 2));
        ctx.fillStyle = '#fffbeb';
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 2.5;
        ctx.fillRect(bx, by, w, h);
        ctx.strokeRect(bx, by, w, h);
        ctx.fillStyle = '#78350f';
        ctx.textBaseline = 'middle';
        ctx.fillText(s.text, bx + padX, by + h / 2);
      }
      ctx.restore();
    };

    const render = () => {
      if (bgImage) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const scale = Math.min(canvas.width / bgImage.width, canvas.height / bgImage.height);
        const dw = bgImage.width * scale, dh = bgImage.height * scale;
        ctx.drawImage(bgImage, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
      } else {
        drawGrid();
      }
      for (const s of shapes) drawShape(s);
      if (drawing) drawShape(drawing);
    };

    const loadImgUrl = url => {
      if (!url) return;
      const img = new Image();
      img.onload = () => { bgImage = img; render(); };
      img.src = url;
    };

    if (fileInput.files?.[0]) {
      const reader = new FileReader();
      reader.onload = () => loadImgUrl(String(reader.result || ''));
      reader.readAsDataURL(fileInput.files[0]);
    } else if (previousDiagram && typeof imageSource === 'function' && imageSource(previousDiagram)) {
      loadImgUrl(imageSource(previousDiagram));
    }
    render();

    const setToolState = (nextTool, nextStamp = '') => {
      tool = nextTool;
      stampText = nextStamp;
      modal.querySelectorAll('[data-ann-tool]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.annTool === tool)));
      modal.querySelectorAll('[data-ann-stamp]').forEach(b => b.setAttribute('aria-pressed', String(tool === 'stamp' && b.dataset.annStamp === stampText)));
    };
    modal.addEventListener('click', e => {
      const tBtn = e.target.closest('[data-ann-tool]');
      if (tBtn) return setToolState(tBtn.dataset.annTool);
      const sBtn = e.target.closest('[data-ann-stamp]');
      if (sBtn) return setToolState('stamp', sBtn.dataset.annStamp);
      if (e.target.closest('[data-ann-undo]')) { shapes.pop(); render(); }
      else if (e.target.closest('[data-ann-clear]')) { shapes.length = 0; render(); }
      else if (e.target.closest('[data-ann-close]')) modal.close();
    });

    modal.querySelector('[data-ann-bg]').onchange = e => {
      const f = e.target.files?.[0];
      e.target.value = '';
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => { loadImgUrl(String(reader.result || '')); annStatus.textContent = '已載入底圖，可直接標註。'; };
      reader.readAsDataURL(f);
    };

    const pointOf = e => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: (e.clientX - rect.left) * (canvas.width / rect.width),
        y: (e.clientY - rect.top) * (canvas.height / rect.height),
      };
    };

    canvas.addEventListener('pointerdown', e => {
      e.preventDefault();
      canvas.setPointerCapture?.(e.pointerId);
      const pt = pointOf(e);
      if (tool === 'stamp' && stampText) {
        shapes.push({ type: 'stamp', x: pt.x, y: pt.y, text: stampText });
        render();
        return;
      }
      if (tool === 'pen') drawing = { type: 'pen', points: [pt] };
      else drawing = { type: tool, x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y };
      render();
    });
    canvas.addEventListener('pointermove', e => {
      if (!drawing) return;
      const pt = pointOf(e);
      if (drawing.type === 'pen') drawing.points.push(pt);
      else { drawing.x2 = pt.x; drawing.y2 = pt.y; }
      render();
    });
    const finishDraw = () => {
      if (!drawing) return;
      shapes.push(drawing);
      drawing = null;
      render();
    };
    canvas.addEventListener('pointerup', finishDraw);
    canvas.addEventListener('pointercancel', finishDraw);

    modal.querySelector('[data-ann-apply]').onclick = () => {
      canvas.toBlob(blob => {
        if (!blob) { annStatus.textContent = '無法輸出配置圖，請重試。'; return; }
        try {
          const dt = new DataTransfer();
          dt.items.add(new File([blob], 'site-layout-annotated.jpg', { type: 'image/jpeg' }));
          fileInput.files = dt.files;
          fileInput.dispatchEvent(new Event('change', { bubbles: true }));
          fileInput.dispatchEvent(new Event('input', { bubbles: true }));
          statusEl.textContent = '已套用標註後的配置圖（可於即時預覽確認）。';
          modal.close();
        } catch (err) {
          annStatus.textContent = '無法套用圖片：' + err.message;
        }
      }, 'image/jpeg', 0.86);
    };
  };
}
