function syncFormFromCurrentMeeting() {
  const m = window.currentMeeting;

  if (lastDoc && lastDoc !== m.docNo) {
    window.selectedSignerId = '';
    byId('fsSignerName').value = '';
    byId('fsSignerContractor').value = m.contractor || '';
    clearInlineCanvas();
    clearFullscreenCanvas();
    byId('signerNameInput').value = '';
    byId('signerContractorInput').value = m.contractor || '';
    byId('signerRoleInput').value = '施工人員';
    for (const id of ['customHazardInput', 'customMeasureInput', 'customPpeInput']) byId(id).value = '';
    byId('signReadback').open = false;
  }
  lastDoc = m.docNo;
  window.renderYesterdayShortcut?.();
  renderProgress();
  showSaveStatus(m.isDefaultUnmodified ? '本機草稿' : '已載入紀錄');
  document.getElementById('docNoBadge').textContent = formatDisplayDocNo(m.docNo);
  document.getElementById('inputProjectName').value = m.projectName || '';
  document.getElementById('inputLocation').value = m.location || '';
  document.getElementById('inputDate').value = m.date || '';
  document.getElementById('inputTime').value = m.time || '';
  document.getElementById('inputWeather').value = m.weather || '';
  renderLiveWeatherMeta();
  document.getElementById('inputContractor').value = m.contractor || '';
  document.getElementById('inputHost').value = m.host || '';
  document.getElementById('inputWorkSummary').value = m.workSummary || '';
  document.getElementById('inputNotes').value = m.notes || '';
  requestAnimationFrame(autoResizeAllTextareas);

  const signerContractor = document.getElementById('signerContractorInput');
  if (signerContractor && !signerContractor.value && m.contractor) signerContractor.value = m.contractor;

  renderHazardPresetsGrid();
  renderHazardsAndMeasures();
  renderPpeList();
  renderJhaAssessmentPanel();
  renderEnvConfirmationPanel();
  renderPreChecksList();
  renderSitePhotosPreview();
  renderRosterChips();
  renderSignedWorkersList();
  renderQuickHistoryDropdown();
  renderSavedRecordsList();
  updateKpiDashboardStrip();
  if (window.activeTab === 3 || window.isPcSplitMode) renderA4Report();
}

function onFormFieldInput() {
  const m = window.currentMeeting;
  if (m.signatures.length) return;
  const previousContractor = m.contractor;
  m.isDefaultUnmodified = false;
  m.projectName = document.getElementById('inputProjectName').value.trim();
  m.location = document.getElementById('inputLocation').value.trim();
  m.date = document.getElementById('inputDate').value;
  m.time = document.getElementById('inputTime').value;
  m.weather = document.getElementById('inputWeather').value;
  m.contractor = document.getElementById('inputContractor').value.trim();
  m.host = document.getElementById('inputHost').value.trim();
  m.workSummary = document.getElementById('inputWorkSummary').value.trim();
  m.notes = document.getElementById('inputNotes').value.trim();

  const signerContractor = document.getElementById('signerContractorInput');
  if (signerContractor && (!signerContractor.value || signerContractor.value === previousContractor))
    signerContractor.value = m.contractor;
  persistAllStateImmediately(true);
}

function renderLiveWeatherMeta() {
  const box = document.getElementById('liveWeatherMeta');
  const txt = document.getElementById('liveWeatherMetaText');
  const m = window.currentMeeting || {};
  if (!box || !txt) return;
  if (m.weatherTemp !== undefined && m.weatherTemp !== null && m.weatherTemp !== '') {
    const windPart = m.weatherWind !== undefined && m.weatherWind !== null ? `｜風速 ${m.weatherWind} km/h` : '';
    txt.textContent = `定位即時：${m.weatherTemp}°C${windPart}（可手動調整）`;
    box.classList.remove('hidden');
  } else {
    box.classList.add('hidden');
    txt.textContent = '';
  }
}

function clearLiveWeatherMeta() {
  if (!window.currentMeeting) return;
  delete window.currentMeeting.weatherTemp;
  delete window.currentMeeting.weatherWind;
  renderLiveWeatherMeta();
  persistAllStateImmediately(true);
}

function mapOpenMeteoToTbmWeather(weatherCode, tempC, windKmh) {
  if (typeof windKmh === 'number' && windKmh >= 30) return '強風';
  const rainCodes = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]);
  if (rainCodes.has(Number(weatherCode))) return '雨天';
  if (typeof tempC === 'number' && tempC >= 33) return '高溫炎熱';
  if ([0, 1].includes(Number(weatherCode))) return '晴天';
  if (Number(weatherCode) === 2) return '多雲';
  return '陰天';
}

function canUpdateMeetingFields(m) {
  if (m !== window.currentMeeting) return false;
  if (m.signatures.length || (m.relayKey && m.relayPublished !== false)) {
    showToast('已簽名或正在掃碼收件，會議資料已鎖定。', 'info');
    return false;
  }
  return true;
}

async function saveUpdatedFields(m, values, message) {
  m.isDefaultUnmodified = false;
  Object.assign(m, values);
  let saved = false;
  try { saved = await persistAllStateImmediately(true); } catch {}
  if (window.currentMeeting !== m || Object.keys(values).some(key => m[key] !== values[key])) return;
  if (!saved) return showToast('本機存檔未確認，請勿關閉頁面，請重新儲存。','error');
  showToast(message, 'success');
}

async function fetchLiveLocationWeather() {
  const original = window.currentMeeting;
  if (!canUpdateMeetingFields(original)) return;
  const field = document.getElementById('inputWeather');
  const initial = field.value;
  const previous = original.weather;
  const relevant = () => original === window.currentMeeting && field.value === initial &&
    original.weather === previous && !original.signatures.length && !window.switchingWorkspace;
  const btn = document.getElementById('liveWeatherBtn');
  const btnText = document.getElementById('liveWeatherBtnText');
  if (!navigator.geolocation) {
    showToast('此瀏覽器不支援 GPS 定位，請手動選擇天氣。', 'warning');
    return;
  }
  if (btn) btn.disabled = true;
  if (btnText) btnText.textContent = '定位中...';
  try {
    const pos = await new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 300000,
      });
    });
    if (!relevant()) return;
    const lat = pos.coords.latitude.toFixed(4);
    const lon = pos.coords.longitude.toFixed(4);
    if (btnText) btnText.textContent = '取得天氣...';
    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,wind_speed_10m&timezone=auto`
    );
    if (!res.ok) throw new Error('天氣服務暫時無法連線');
    const data = await res.json();
    const cur = data && data.current ? data.current : null;
    if (!cur || ![cur.temperature_2m, cur.wind_speed_10m, cur.weather_code].every(Number.isFinite))
      throw new Error('即時天氣資料不完整');

    const tempC = Math.round(Number(cur.temperature_2m));
    const windKmh = Math.round(Number(cur.wind_speed_10m));
    const mapped = mapOpenMeteoToTbmWeather(cur.weather_code, tempC, windKmh);

    if (!relevant() || !canUpdateMeetingFields(original)) return;
    field.value = mapped;
    const saved = saveUpdatedFields(original, {weather:mapped, weatherTemp:tempC, weatherWind:windKmh},
      `已更新定位即時天氣：${mapped}（${tempC}°C），仍可手動微調`);
    renderLiveWeatherMeta();
    await saved;
  } catch (err) {
    if (!relevant()) return;
    const denied = err && err.code === 1;
    showToast(
      denied
        ? '未授權定位權限，請改由下拉選單手動選擇天氣。'
        : `無法取得即時天氣（${err?.message || '網路或定位逾時'}），可手動選擇。`,
      'warning'
    );
  } finally {
    if (btn) btn.disabled = false;
    if (btnText) btnText.textContent = '定位即時天氣';
  }
}

async function fetchLiveLocationAddress() {
  const original = window.currentMeeting;
  if (!canUpdateMeetingFields(original)) return;
  const field = document.getElementById('inputLocation');
  const initial = field.value;
  const previous = original.location;
  const relevant = () => original === window.currentMeeting && field.value === initial &&
    original.location === previous && !original.signatures.length && !window.switchingWorkspace;
  const btn = document.getElementById('liveLocBtn');
  const btnText = document.getElementById('liveLocBtnText');
  if (!navigator.geolocation) {
    showToast('此瀏覽器不支援 GPS 定位，請手動輸入地點。', 'warning');
    return;
  }
  if (btn) btn.disabled = true;
  if (btnText) btnText.textContent = '定位中...';
  try {
    const pos = await new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 180000,
      });
    });
    if (!relevant()) return;
    const lat = pos.coords.latitude.toFixed(5);
    const lon = pos.coords.longitude.toFixed(5);
    let resolvedText = `GPS ${lat}, ${lon}`;
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&accept-language=zh-TW`
      );
      if (res.ok) {
        const geo = await res.json();
        const a = geo && geo.address ? geo.address : {};
        const parts = [
          a.city || a.county || a.town,
          a.suburb || a.city_district || a.village,
          a.road || a.neighbourhood,
        ].filter(Boolean);
        if (parts.length > 0) resolvedText = parts.join('');
      }
    } catch (e) {}
    if (!relevant() || !canUpdateMeetingFields(original)) return;
    field.value = resolvedText;
    await saveUpdatedFields(original, {location:resolvedText}, `已帶入定位地點：${resolvedText}（可再補充樓層或區段）`);
  } catch (err) {
    if (!relevant()) return;
    const denied = err && err.code === 1;
    showToast(denied ? '未授權定位權限，請手動輸入作業地點。' : '無法取得定位座標，請手動輸入作業地點。', 'warning');
  } finally {
    if (btn) btn.disabled = false;
    if (btnText) btnText.textContent = '定位帶入';
  }
}

function cloneMeetingAsToday(sourceDocNo = null) {
  const nowTs = Date.now();
  if (window.__tbmCloningLockUntil && nowTs < window.__tbmCloningLockUntil) return;
  window.__tbmCloningLockUntil = nowTs + 800;
  let src = window.currentMeeting;
  if (sourceDocNo) {
    const found = (window.savedMeetings || []).find((item) => item.docNo === sourceDocNo);
    if (found) src = found;
  }
  if (!src) return;
  if (typeof upsertCurrentIntoSavedList === 'function') upsertCurrentIntoSavedList();
  const dateStr = getLocalDateString();
  const timeStr = getLocalTimeString();
  const pin = generateMeetingKey();

  window.currentMeeting = {
    docNo: `TBM-${dateStr.replace(/-/g, '')}-${pin}`,
    pin: pin,
    ...(src.enterpriseProjectId ? {enterpriseProjectId:src.enterpriseProjectId} : {}),
    projectName: src.projectName || '',
    location: src.location || '',
    date: dateStr,
    time: timeStr,

    weather: '',
    customSummary: !!src.customSummary,
    contractor: src.contractor || '',
    host: src.host || '',
    workSummary: src.workSummary || '',
    selectedPresets: Array.isArray(src.selectedPresets) ? [...src.selectedPresets] : [],
    hazards: Array.isArray(src.hazards) ? [...src.hazards] : [],
    measures: Array.isArray(src.measures) ? [...src.measures] : [],
    ppe: Array.isArray(src.ppe) ? [...src.ppe] : [],

    preChecks: [],
    notApplicable: [],
    ...(src.envConfirmation?.jhaRef ? { envConfirmation: { jhaRef: src.envConfirmation.jhaRef, status: '', changes: [], extraHazard: '' } } : {}),
    notes: src.notes || '',
    photos: [],
    signatures: [],
    deletedSignatureIds: [],
    updatedAt: Date.now(),
    isDefaultUnmodified: false,
  };
  syncFormFromCurrentMeeting();
  persistAllStateImmediately(false);
  switchTab(1);
  requestAnimationFrame(() => {
    const w = document.getElementById('inputWeather');
    if (w) {
      w.scrollIntoView({ behavior: 'smooth', block: 'center' });
      w.focus({ preventScroll: true });
      if (typeof flashFieldAttention === 'function') flashFieldAttention(w);
    }
  });
  showToast(`已沿用開今日新單（${formatDisplayDocNo(window.currentMeeting.docNo)}），請重新確認天氣與勤前檢點`, 'success');
}

function updateKpiDashboardStrip() {
  const m = window.currentMeeting || {};
  const docEl = document.getElementById('kpiDocNoText');
  const statusPill = document.getElementById('kpiStatusPill');
  const riskEl = document.getElementById('kpiRiskCountText');
  const ppeEl = document.getElementById('kpiPpeCountText');
  const sigEl = document.getElementById('kpiSignedCountText');
  const archEl = document.getElementById('kpiArchiveCountText');
  const cloudEl = document.getElementById('kpiCloudCountText');

  if (docEl) docEl.textContent = formatDisplayDocNo(m.docNo) || 'TBM-';
  const hCount = (m.hazards || []).length;
  const msCount = (m.measures || []).length;
  const ppeCount = (m.ppe || []).length;
  const sigCount = meetingAttendance(m).people;
  if (riskEl) riskEl.textContent = `危害 ${hCount}・對策 ${msCount}`;
  if (ppeEl) ppeEl.textContent = `必戴防護具 ${ppeCount} 項`;
  if (sigEl) sigEl.textContent = `${sigCount} 人`;
  if (archEl) archEl.textContent = `本機 ${(window.savedMeetings || []).length} 筆`;
  if (cloudEl) cloudEl.textContent = `雲端 PDF ${(window.cloudDrivePdfFiles || []).length} 份`;

  if (statusPill) {
    const audit = meetingAudit(m);

    if (audit.ready) {
      statusPill.className =
        'px-2 py-0.5 rounded-full text-[0.72rem] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200';
      statusPill.textContent = '可歸檔';
    } else if (audit.needsCheck || !audit.briefing) {
      statusPill.className =
        'px-2 py-0.5 rounded-full text-[0.72rem] font-bold bg-amber-50 text-amber-800 border border-amber-200';
      statusPill.textContent = audit.needsCheck ? '人數待核對' : '待簽名';
    } else {
      statusPill.className = 'px-2 py-0.5 rounded-full text-[0.72rem] font-bold bg-slate-100 text-slate-600';
      statusPill.textContent = '填寫中';
    }
  }
}

function onDateInputChanged() {
  onFormFieldInput();
}

function updateMeetingClock(date, time, message) {
  const m = window.currentMeeting;
  if (!canUpdateMeetingFields(m)) return;
  const values = {};
  if (date) values.date = byId('inputDate').value = getLocalDateString();
  if (time) values.time = byId('inputTime').value = getLocalTimeString();
  return saveUpdatedFields(m, values, message);
}
function setTodayDate() {
  return updateMeetingClock(true, false, '已更新為今日日期');
}
function setNowTime() {
  return updateMeetingClock(false, true, '已更新為現在時間');
}
function syncNowDateTime() {
  return updateMeetingClock(true, true, '已同步為當下日期與時間');
}

let activePresetTradeTab = 'favorites';

function setPresetTradeTab(tabId) {
  activePresetTradeTab = tabId || 'favorites';
  renderHazardPresetsGrid();
}

function getShortTradeLabel(t) {
  const map = {
    general: '通用',
    hvac: '空調',
    mep: '水電',
    construction: '營造',
    elv: '弱電',
    fire: '消防',
  };
  return map[t?.id] || String(t?.label || '').replace(/（.*?）|\s*\/.*$/g, '').trim() || t?.id || '';
}

function renderHazardPresetsGrid() {
  const container = document.getElementById('hazardPresetsGrid');
  if (!container) return;
  const selected = Array.isArray(window.currentMeeting?.selectedPresets) ? window.currentMeeting.selectedPresets : [];

  // Render category underline tabs (常用 + each trade category)
  const tabsEl = document.getElementById('hazardTradeTabs');
  if (tabsEl && typeof TRADE_CATEGORIES !== 'undefined') {
    const tabs = [{ id: 'favorites', label: '常用' }, ...TRADE_CATEGORIES.map((t) => ({ id: t.id, label: getShortTradeLabel(t) }))];
    tabsEl.innerHTML = tabs
      .map((t) => {
        const active = activePresetTradeTab === t.id;
        return `<button type="button" onclick="setPresetTradeTab('${t.id}')" class="shrink-0 px-3 py-2 text-xs font-bold border-b-2 transition whitespace-nowrap ${
          active ? 'border-teal-700 text-teal-800' : 'border-transparent text-slate-500 hover:text-slate-800'
        }">${escapeHtml(t.label)}</button>`;
      })
      .join('');
  }

  // Render selected summary line
  const summaryEl = document.getElementById('hazardSelectedSummary');
  if (summaryEl) {
    if (selected.length) {
      const names = HAZARD_PRESETS.filter((p) => selected.includes(p.id)).map((p) => p.name);
      summaryEl.innerHTML = `<span class="font-bold text-teal-800">已選 ${selected.length} 項</span>　<span class="text-slate-700">${escapeHtml(names.join('、'))}</span>`;
    } else {
      summaryEl.innerHTML = `<span class="text-slate-400">尚未選擇作業項目（「常用」依後台設定顯示）</span>`;
    }
  }

  // Filter cards by active tab: 'favorites' uses backend selectedTrades setting (+ already selected)
  const list =
    activePresetTradeTab === 'favorites'
      ? typeof getVisibleHazardPresets === 'function'
        ? getVisibleHazardPresets(selected)
        : HAZARD_PRESETS
      : HAZARD_PRESETS.filter((p) => (p.trade || 'general') === activePresetTradeTab);

  container.innerHTML = list
    .map((p) => {
      const isSelected = selected.includes(p.id);
      return `
        <button type="button" aria-pressed="${isSelected}" onclick="toggleHazardPreset('${p.id}')" class="relative rounded-xl p-2.5 sm:p-3 border transition flex flex-col items-center justify-center text-center gap-1.5 min-h-[5.5rem] ${
          isSelected
            ? 'bg-teal-50/80 border-2 border-teal-700 text-teal-900 shadow-sm'
            : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50/80'
        }">
          ${isSelected ? '<span class="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-teal-700 text-white text-[0.6rem] font-black inline-flex items-center justify-center">✓</span>' : ''}
          <div class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
            isSelected ? 'bg-teal-100 text-teal-800' : 'bg-slate-100 text-slate-600'
          }">
            <i class="fa-solid ${p.icon} text-sm"></i>
          </div>
          <span class="text-[0.76rem] font-bold leading-snug line-clamp-2">${escapeHtml(p.name)}</span>
        </button>
      `;
    })
    .join('');
}


function templateSummary(m) {
  return HAZARD_PRESETS.filter((p) => m.selectedPresets.includes(p.id))
    .map((p) => p.summary)
    .join('、');
}

function toggleHazardPreset(presetId) {
  const m = window.currentMeeting;
  m.isDefaultUnmodified = false;
  if (!Array.isArray(m.selectedPresets)) m.selectedPresets = [];
  const preset = HAZARD_PRESETS.find((p) => p.id === presetId);

  const useSummary = !m.workSummary || (!m.customSummary && m.workSummary === templateSummary(m));
  if (!preset) return;

  const existsIdx = m.selectedPresets.indexOf(presetId);
  if (existsIdx >= 0) {
    m.selectedPresets.splice(existsIdx, 1);
    const otherPresets = HAZARD_PRESETS.filter((p) => m.selectedPresets.includes(p.id));
    const sharedHazards = new Set(otherPresets.flatMap((p) => p.hazards));
    const sharedMeasures = new Set(otherPresets.flatMap((p) => p.measures));
    const sharedPpe = new Set(otherPresets.flatMap((p) => p.ppe));
    m.hazards = m.hazards.filter((h) => !preset.hazards.includes(h) || sharedHazards.has(h));
    m.measures = m.measures.filter((ms) => !preset.measures.includes(ms) || sharedMeasures.has(ms));
    m.ppe = m.ppe.filter((pp) => !preset.ppe.includes(pp) || sharedPpe.has(pp));
  } else {
    m.selectedPresets.push(presetId);
    preset.hazards.forEach((h) => {
      if (!m.hazards.includes(h)) m.hazards.push(h);
    });
    preset.measures.forEach((ms) => {
      if (!m.measures.includes(ms)) m.measures.push(ms);
    });
    preset.ppe.forEach((pp) => {
      if (!m.ppe.includes(pp)) m.ppe.push(pp);
    });
  }

  if (useSummary) {
    m.workSummary = templateSummary(m);
    m.customSummary = false;
    byId('inputWorkSummary').value = m.workSummary;
    autoResizeTextarea(byId('inputWorkSummary'));
  }

  renderHazardPresetsGrid();
  renderHazardsAndMeasures();
  renderPpeList();
  renderJhaAssessmentPanel();
  persistAllStateImmediately(true);
}

function clearAllHazardPresets() {
  const m = window.currentMeeting;
  const auto = m.workSummary === templateSummary(m) && !m.customSummary;
  const selected = HAZARD_PRESETS.filter((p) => m.selectedPresets.includes(p.id));
  for (const field of ['hazards', 'measures', 'ppe']) {
    const items = new Set(selected.flatMap((p) => p[field]));
    m[field] = m[field].filter((v) => !items.has(v));
  }
  m.selectedPresets = [];
  if (auto) m.workSummary = byId('inputWorkSummary').value = '';
  renderHazardPresetsGrid();
  renderHazardsAndMeasures();
  renderPpeList();
  renderJhaAssessmentPanel();
  persistAllStateImmediately();
}

function renderHazardsAndMeasures() {
  const m = window.currentMeeting;
  document.getElementById('hazardCountBadge').textContent = m.hazards.length;
  document.getElementById('measureCountBadge').textContent = m.measures.length;

  document.getElementById('hazardsListContainer').innerHTML =
    m.hazards.length === 0
      ? '<li class="text-slate-400 py-2">尚未勾選危害項目，請點選上方工種卡片</li>'
      : m.hazards
          .map(
            (item, idx) => `
            <li class="flex items-start justify-between gap-2 bg-white px-3 py-2 rounded-lg border border-slate-200/80">
                <span class="leading-snug"><strong class="text-rose-600 mr-1 tabular-nums">${idx + 1}.</strong>${escapeHtml(item)}</span>
                <button type="button" onclick="removeHazardItem(${idx})" class="text-slate-400 hover:text-rose-600 px-1 shrink-0" title="移除">✕</button>
            </li>
        `
          )
          .join('');

  document.getElementById('measuresListContainer').innerHTML =
    m.measures.length === 0
      ? '<li class="text-slate-400 py-2">尚未勾選安全對策</li>'
      : m.measures
          .map(
            (item, idx) => `
            <li class="flex items-start justify-between gap-2 bg-white px-3 py-2 rounded-lg border border-slate-200/80">
                <span class="leading-snug"><strong class="text-emerald-600 mr-1 tabular-nums">${idx + 1}.</strong>${escapeHtml(item)}</span>
                <button type="button" onclick="removeMeasureItem(${idx})" class="text-slate-400 hover:text-rose-600 px-1 shrink-0" title="移除">✕</button>
            </li>
        `
          )
          .join('');
}

function addCustomHazard() {
  const inp = document.getElementById('customHazardInput');
  const val = inp.value.trim();
  if (!val) return;
  window.currentMeeting.isDefaultUnmodified = false;
  if (!window.currentMeeting.hazards.includes(val)) window.currentMeeting.hazards.push(val);
  inp.value = '';
  renderHazardsAndMeasures();
  persistAllStateImmediately(true);
}

function removeHazardItem(idx) {
  window.currentMeeting.isDefaultUnmodified = false;
  window.currentMeeting.hazards.splice(idx, 1);
  renderHazardsAndMeasures();
  persistAllStateImmediately(true);
}

function addCustomMeasure() {
  const inp = document.getElementById('customMeasureInput');
  const val = inp.value.trim();
  if (!val) return;
  window.currentMeeting.isDefaultUnmodified = false;
  if (!window.currentMeeting.measures.includes(val)) window.currentMeeting.measures.push(val);
  inp.value = '';
  renderHazardsAndMeasures();
  persistAllStateImmediately(true);
}

function removeMeasureItem(idx) {
  window.currentMeeting.isDefaultUnmodified = false;
  window.currentMeeting.measures.splice(idx, 1);
  renderHazardsAndMeasures();
  persistAllStateImmediately(true);
}

function renderPpeList() {
  const list = window.currentMeeting.ppe || [];
  document.getElementById('ppeListContainer').innerHTML = list
    .map(
      (item, idx) => `
        <span class="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-800">
            <i class="fa-solid fa-check text-emerald-600 text-[0.72rem]"></i>
            <span>${escapeHtml(item)}</span>
            <button type="button" onclick="removePpeItem(${idx})" class="text-slate-400 hover:text-rose-600 ml-0.5">✕</button>
        </span>
    `
    )
    .join('');
}

function addCustomPpe() {
  const inp = document.getElementById('customPpeInput');
  const val = inp.value.trim();
  if (!val) return;
  window.currentMeeting.isDefaultUnmodified = false;
  if (!window.currentMeeting.ppe.includes(val)) window.currentMeeting.ppe.push(val);
  inp.value = '';
  renderPpeList();
  persistAllStateImmediately(true);
}

function removePpeItem(idx) {
  window.currentMeeting.isDefaultUnmodified = false;
  window.currentMeeting.ppe.splice(idx, 1);
  renderPpeList();
  persistAllStateImmediately(true);
}

function initMobileKeyboardUx() {
  if (typeof document === 'undefined' || window.__tbmKbUxBound) return;
  window.__tbmKbUxBound = true;
  let blurTimer = null;
  document.addEventListener('focusin', (e) => {
    if (window.innerWidth >= 1024) return;
    const el = e.target;
    if (!el || !el.matches || !el.matches('input, textarea, select')) return;
    if (el.type === 'checkbox' || el.type === 'radio' || el.type === 'file') return;
    clearTimeout(blurTimer);
    document.body.classList.add('kb-open');
    setTimeout(() => {
      if (document.activeElement === el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 180);
  });
  document.addEventListener('focusout', () => {
    clearTimeout(blurTimer);
    blurTimer = setTimeout(() => {
      const a = document.activeElement;
      if (!a || !a.matches || !a.matches('input, textarea, select')) {
        document.body.classList.remove('kb-open');
      }
    }, 120);
  });
}
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initMobileKeyboardUx);
  else initMobileKeyboardUx();
}

// ==================== Stage 1: JHA & Daily Environment Confirmation ====================
let stage1CloudSyncTimer = null;
function persistStage1WithDebouncedCloud() {
  persistAllStateImmediately(false);
  if (typeof setTimeout !== 'function') return;
  if (stage1CloudSyncTimer && typeof clearTimeout === 'function') clearTimeout(stage1CloudSyncTimer);
  stage1CloudSyncTimer = setTimeout(() => {
    stage1CloudSyncTimer = null;
    if (typeof isPersonalDriveConnected === 'function' && isPersonalDriveConnected() && typeof syncDatabaseToCloud === 'function') {
      syncDatabaseToCloud(true);
    }
  }, 1500);
}

function getActiveJhaStepsForMeeting(m) {
  if (!m) return [];
  const selectedIds = Array.isArray(m.selectedPresets) ? m.selectedPresets : [];
  const presetList = typeof HAZARD_PRESETS !== 'undefined' ? HAZARD_PRESETS : [];
  const overrides = m.jhaAssessment?.overrides || {};
  const residualMap = m.jhaAssessment?.residualMap || {};
  const steps = [];
  selectedIds.forEach((pid) => {
    const preset = presetList.find((p) => p.id === pid);
    if (!preset || typeof getPresetJhaSteps !== 'function') return;
    getPresetJhaSteps(preset).forEach((s) => {
      const ov = overrides[s.id] || {};
      const l = Math.min(5, Math.max(1, Number(ov.l) || s.defaultL || 3));
      const sVal = Math.min(5, Math.max(1, Number(ov.s) || s.defaultS || 4));
      steps.push({ ...s, l, s: sVal, score: l * sVal, residual: residualMap[s.id] || 'pending', isCustom: false });
    });
  });
  const customs = Array.isArray(m.jhaAssessment?.customSteps) ? m.jhaAssessment.customSteps : [];
  customs.forEach((c) => {
    const l = Math.min(5, Math.max(1, Number(c.l) || 4));
    const sVal = Math.min(5, Math.max(1, Number(c.s) || 4));
    steps.push({
      id: c.id, step: c.step || '', hazard: c.hazard || '',
      measure: c.measure || '依現場臨時防護措施執行',
      l, s: sVal, score: l * sVal, residual: residualMap[c.id] || 'pending',
      owner: c.owner || '現場負責人', isCustom: true,
    });
  });
  return steps;
}

function summarizeJhaForMeeting(m) {
  const steps = getActiveJhaStepsForMeeting(m);
  let high = 0, mid = 0, low = 0, pending = 0, confirmed = 0, stopReview = 0;
  steps.forEach((st) => {
    if (st.score >= 15) high++; else if (st.score >= 8) mid++; else low++;
    if (st.residual === 'pending') pending++;
    else { confirmed++; if (st.residual === 'high') stopReview++; }
  });
  return { total: steps.length, high, mid, low, pending, confirmed, stopReview };
}

function ensureMutableJhaState(m) {
  if (!m.jhaAssessment || typeof m.jhaAssessment !== 'object') {
    m.jhaAssessment = { overrides: {}, residualMap: {}, customSteps: [] };
  }
  if (!m.jhaAssessment.overrides) m.jhaAssessment.overrides = {};
  if (!m.jhaAssessment.residualMap) m.jhaAssessment.residualMap = {};
  if (!Array.isArray(m.jhaAssessment.customSteps)) m.jhaAssessment.customSteps = [];
  return m.jhaAssessment;
}

function ensureMutableEnvState(m) {
  if (!m.envConfirmation || typeof m.envConfirmation !== 'object') {
    m.envConfirmation = { jhaRef: '', status: '', changes: [], extraHazard: '' };
  }
  if (!Array.isArray(m.envConfirmation.changes)) m.envConfirmation.changes = [];
  return m.envConfirmation;
}

function renderJhaAssessmentPanel() {
  const tbody = document.getElementById('jhaStepsTableBody');
  const riskBadge = document.getElementById('jhaSummaryRiskBadge');
  const confirmBadge = document.getElementById('jhaSummaryConfirmBadge');
  if (!tbody || !riskBadge || !confirmBadge) return;
  const m = window.currentMeeting;
  const steps = getActiveJhaStepsForMeeting(m);
  const sum = summarizeJhaForMeeting(m);
  const locked = Array.isArray(m?.signatures) && m.signatures.length > 0;
  if (!steps.length) {
    riskBadge.textContent = '尚未選取工種';
    confirmBadge.textContent = '選填／點擊展開';
    confirmBadge.className = 'text-[0.72rem] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200';
    tbody.innerHTML = '<tr><td colspan="4" class="p-3 text-center text-slate-400">點選上方工種題庫後，將自動帶出可調整的 JHA 風險步驟</td></tr>';
    return;
  }
  riskBadge.innerHTML = `<span class="text-rose-700">高 ${sum.high}</span> · <span class="text-amber-700">中 ${sum.mid}</span> · <span class="text-emerald-700">低 ${sum.low}</span>（共 ${sum.total} 步）`;
  if (sum.stopReview > 0) {
    confirmBadge.textContent = `🔴 高風險停工檢討 (${sum.stopReview})`;
    confirmBadge.className = 'text-[0.72rem] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200';
  } else if (sum.pending === 0) {
    confirmBadge.textContent = '🟢 全部已現場確認';
    confirmBadge.className = 'text-[0.72rem] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200';
  } else {
    confirmBadge.textContent = `🟡 待現場確認（尚餘 ${sum.pending} 項）`;
    confirmBadge.className = 'text-[0.72rem] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200';
  }
  tbody.innerHTML = steps.map((st) => {
    const scoreCls = st.score >= 15 ? 'bg-rose-100 text-rose-800' : st.score >= 8 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800';
    const resCls = st.residual === 'low' ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
      : st.residual === 'mid' ? 'border-amber-300 bg-amber-50 text-amber-800'
      : st.residual === 'high' ? 'border-rose-300 bg-rose-50 text-rose-800'
      : 'border-slate-300 bg-white text-slate-700';
    const dis = locked ? 'disabled' : '';
    const opts = (cur, prefix) => [1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${cur === n ? 'selected' : ''}>${prefix}${n}</option>`).join('');
    const delBtn = st.isCustom && !locked ? `<button type="button" onclick="removeCustomJhaStep('${escapeHtml(st.id)}')" class="ml-1 text-rose-500 hover:text-rose-700 text-[0.7rem] font-bold">✕</button>` : '';
    return `<tr class="hover:bg-slate-50/70"><td class="p-2 align-top font-bold text-slate-900">${escapeHtml(st.step)}${delBtn}</td><td class="p-2 align-top text-slate-700"><div>${escapeHtml(st.hazard)}</div><div class="text-[0.68rem] text-emerald-700 mt-0.5">對策：${escapeHtml(st.measure)}</div></td><td class="p-2 align-top text-center whitespace-nowrap"><div class="inline-flex items-center gap-1"><select ${dis} aria-label="可能性" onchange="updateJhaStepField('${escapeHtml(st.id)}','l',this.value)" class="border border-slate-200 rounded px-1 py-0.5 text-[0.7rem] bg-white">${opts(st.l, 'L')}</select><select ${dis} aria-label="嚴重度" onchange="updateJhaStepField('${escapeHtml(st.id)}','s',this.value)" class="border border-slate-200 rounded px-1 py-0.5 text-[0.7rem] bg-white">${opts(st.s, 'S')}</select><span class="px-1.5 py-0.5 rounded font-extrabold text-[0.7rem] ${scoreCls}">${st.score}</span></div></td><td class="p-2 align-top whitespace-nowrap"><select ${dis} aria-label="剩餘風險確認" onchange="updateJhaStepField('${escapeHtml(st.id)}','residual',this.value)" class="w-full px-2 py-1 rounded-lg border text-[0.72rem] font-bold ${resCls}"><option value="pending" ${st.residual === 'pending' ? 'selected' : ''}>🟡 待現場確認</option><option value="low" ${st.residual === 'low' ? 'selected' : ''}>🟢 低風險（已確認）</option><option value="mid" ${st.residual === 'mid' ? 'selected' : ''}>🟠 中風險（監控）</option><option value="high" ${st.residual === 'high' ? 'selected' : ''}>🔴 高風險（停工檢討）</option></select></td></tr>`;
  }).join('');
}

function updateJhaStepField(stepId, field, value) {
  const m = window.currentMeeting;
  if (!m || m.signatures.length) return;
  m.isDefaultUnmodified = false;
  const jha = ensureMutableJhaState(m);
  if (field === 'residual') jha.residualMap[stepId] = value;
  else if (field === 'l' || field === 's') {
    const num = Math.min(5, Math.max(1, Number(value) || 3));
    const customItem = jha.customSteps.find((c) => c.id === stepId);
    if (customItem) customItem[field] = num;
    else { if (!jha.overrides[stepId]) jha.overrides[stepId] = {}; jha.overrides[stepId][field] = num; }
  }
  renderJhaAssessmentPanel();
  persistStage1WithDebouncedCloud();
}

function addCustomJhaStep() {
  const m = window.currentMeeting;
  if (!m || m.signatures.length) return;
  const stepEl = document.getElementById('customJhaStepInput');
  const hazardEl = document.getElementById('customJhaHazardInput');
  const lEl = document.getElementById('customJhaLSelect');
  const sEl = document.getElementById('customJhaSSelect');
  const step = stepEl?.value.trim();
  const hazard = hazardEl?.value.trim();
  if (!step || !hazard) { if (typeof showToast === 'function') showToast('請輸入自訂作業步驟與危害描述', 'info'); return; }
  m.isDefaultUnmodified = false;
  const jha = ensureMutableJhaState(m);
  const id = 'cj_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5);
  jha.customSteps.push({ id, step, hazard, measure: '依現場臨時防護對策落實執行', l: Number(lEl?.value) || 4, s: Number(sEl?.value) || 4, owner: m.host || '現場負責人' });
  if (stepEl) stepEl.value = '';
  if (hazardEl) hazardEl.value = '';
  renderJhaAssessmentPanel();
  persistStage1WithDebouncedCloud();
}

function removeCustomJhaStep(stepId) {
  const m = window.currentMeeting;
  if (!m || m.signatures.length || !m.jhaAssessment) return;
  m.jhaAssessment.customSteps = (m.jhaAssessment.customSteps || []).filter((c) => c.id !== stepId);
  if (m.jhaAssessment.residualMap) delete m.jhaAssessment.residualMap[stepId];
  renderJhaAssessmentPanel();
  persistStage1WithDebouncedCloud();
}

function renderEnvConfirmationPanel() {
  const m = window.currentMeeting || {};
  const ec = m.envConfirmation || {};
  const refEl = document.getElementById('inputJhaRef');
  const extraEl = document.getElementById('inputExtraHazard');
  const badge = document.getElementById('envStatusBadge');
  const drawer = document.getElementById('envChangeDrawer');
  const grid = document.getElementById('envChangeOptionsGrid');
  if (!refEl || !badge || !drawer || !grid) return;
  refEl.value = ec.jhaRef || '';
  if (extraEl) extraEl.value = ec.extraHazard || '';
  const status = ec.status || '';
  document.querySelectorAll('#envStatusButtons .env-status-btn').forEach((btn) => {
    const active = btn.dataset.envStatus === status;
    if (active && status === 'same') btn.className = 'env-status-btn px-2 py-1.5 rounded-lg text-[0.74rem] font-bold border border-teal-700 bg-teal-700 text-white transition';
    else if (active && status === 'changed') btn.className = 'env-status-btn px-2 py-1.5 rounded-lg text-[0.74rem] font-bold border border-amber-600 bg-amber-500 text-white transition';
    else if (active && status === 'pending') btn.className = 'env-status-btn px-2 py-1.5 rounded-lg text-[0.74rem] font-bold border border-rose-600 bg-rose-600 text-white transition';
    else btn.className = 'env-status-btn px-2 py-1.5 rounded-lg text-[0.74rem] font-bold border border-slate-300 bg-white text-slate-700 hover:border-teal-400 transition';
  });
  if (status === 'same') { badge.textContent = '與原評估一致'; badge.className = 'text-[0.72rem] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200'; }
  else if (status === 'changed') { const cnt = Array.isArray(ec.changes) ? ec.changes.length : 0; badge.textContent = `現場有變更（${cnt} 項）`; badge.className = 'text-[0.72rem] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200'; }
  else if (status === 'pending') { badge.textContent = '尚未完成評估'; badge.className = 'text-[0.72rem] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200'; }
  else { badge.textContent = '未填寫'; badge.className = 'text-[0.72rem] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200'; }
  drawer.classList.toggle('hidden', status !== 'changed');
  const opts = typeof ENV_CHANGE_OPTIONS !== 'undefined' ? ENV_CHANGE_OPTIONS : [];
  const selectedChanges = Array.isArray(ec.changes) ? ec.changes : [];
  const locked = Array.isArray(m.signatures) && m.signatures.length > 0;
  grid.innerHTML = opts.map((label) => {
    const on = selectedChanges.includes(label);
    return `<button type="button" ${locked ? 'disabled' : ''} onclick="toggleEnvChangeItem('${escapeHtml(label)}')" class="px-2.5 py-1 rounded-lg text-[0.72rem] font-bold border transition ${on ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-slate-700 border-amber-200 hover:border-amber-400'}">${on ? '✓ ' : '+ '}${escapeHtml(label)}</button>`;
  }).join('');
}

function setEnvConfirmStatus(status) {
  const m = window.currentMeeting;
  if (!m || m.signatures.length) return;
  m.isDefaultUnmodified = false;
  const ec = ensureMutableEnvState(m);
  ec.status = ec.status === status ? '' : status;
  renderEnvConfirmationPanel();
  persistStage1WithDebouncedCloud();
}

function toggleEnvChangeItem(label) {
  const m = window.currentMeeting;
  if (!m || m.signatures.length) return;
  m.isDefaultUnmodified = false;
  const ec = ensureMutableEnvState(m);
  const idx = ec.changes.indexOf(label);
  if (idx >= 0) ec.changes.splice(idx, 1); else ec.changes.push(label);
  renderEnvConfirmationPanel();
  persistStage1WithDebouncedCloud();
}

function onEnvFieldInput() {
  const m = window.currentMeeting;
  if (!m || m.signatures.length) return;
  m.isDefaultUnmodified = false;
  const ec = ensureMutableEnvState(m);
  const refEl = document.getElementById('inputJhaRef');
  const extraEl = document.getElementById('inputExtraHazard');
  if (refEl) ec.jhaRef = refEl.value.trim();
  if (extraEl) ec.extraHazard = extraEl.value.trim();
  persistStage1WithDebouncedCloud();
}
