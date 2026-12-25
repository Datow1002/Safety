// =========================================================================
// PASS-AROUND & VOICE BRIEFING
// =========================================================================
function openPassAroundModal() {
  setPassAroundLang(window.currentPassAroundLang || 'zh');
  const m = document.getElementById('passAroundModal');
  m.classList.remove('hidden');
  m.classList.add('flex');
}
function closePassAroundModal() {
  stopSpeechBriefing();
  const m = document.getElementById('passAroundModal');
  m.classList.add('hidden');
  m.classList.remove('flex');
}
function setPassAroundLang(lang) {
  window.currentPassAroundLang = lang;
  ['zh', 'vi', 'id', 'en'].forEach((l) => {
    const btn = document.getElementById(`langBtn-${l}`);
    if (btn)
      btn.className =
        l === lang
          ? 'lang-btn py-2 rounded-xl text-xs font-bold bg-slate-900 text-white'
          : 'lang-btn py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700';
  });
  const dec = PASS_AROUND_DECLARATIONS[lang] || PASS_AROUND_DECLARATIONS.zh;
  const ppeStr = (window.currentMeeting.ppe || []).join('、');
  document.getElementById('passAroundTextCard').innerHTML = `
        <div class="font-bold text-slate-900 text-base">${escapeHtml(dec.title)}</div>
        <p>${escapeHtml(dec.body)}</p>
        <div class="pt-2 border-t border-amber-200 text-xs text-slate-700">
            <strong>今日工程：</strong>${escapeHtml(window.currentMeeting.projectName || '現場作業')} ｜ <strong>地點：</strong>${escapeHtml(window.currentMeeting.location || '工區')}<br>
            <strong>必戴防護具 (PPE)：</strong>${escapeHtml(ppeStr || '安全帽、安全鞋')}
        </div>
    `;
}
function speakPassAroundDeclaration() {
  const dec = PASS_AROUND_DECLARATIONS[window.currentPassAroundLang] || PASS_AROUND_DECLARATIONS.zh;
  speakTextNatural(dec.body, dec.langCode, 0.95);
}
const TRADE_VOICE_I18N = {
  hvac: {
    vi: 'Bảo trì điều hòa: xác nhận đã cô lập nguồn năng lượng, thiết bị đã dừng hẳn và không còn áp suất nguy hiểm',
    id: 'Perawatan AC: pastikan energi sudah diisolasi, mesin berhenti sepenuhnya dan tidak ada tekanan berbahaya yang tersisa',
    en: 'For HVAC maintenance, verify energy isolation, complete standstill and control of residual pressure',
  },
  'chiller-rigging': {
    vi: 'Cẩu lắp máy làm lạnh chiller: kiểm tra tải trọng cẩu, buộc cáp chắc chắn, lập rào chắn khu vực cẩu và tuyệt đối không đứng dưới thiết bị',
    id: 'Pengangkatan unit chiller: periksa kapasitas crane, pastikan sling terpasang kuat, pasang barikade area angkat dan jangan berdiri di bawah beban',
    en: 'Chiller rigging: verify lifting capacity and slings, barricade the drop zone, and never stand beneath suspended equipment',
  },
  'duct-height': {
    vi: 'Lắp đặt ống gió trên cao: đeo dây an toàn toàn thân móc đôi, đeo găng tay chống cắt khi cầm tôn sắc và cố định dụng cụ chống rơi',
    id: 'Pemasangan ducting di ketinggian: pakai full body harness berkait ganda, gunakan sarung tangan anti-sayat untuk plat tajam, dan amankan alat agar tidak jatuh',
    en: 'Overhead duct installation: wear a dual-lanyard full-body harness, cut-resistant gloves for sharp sheet metal, and tether tools against drops',
  },
  'pipe-welding': {
    vi: 'Hàn ống và thử áp: dọn vật dễ cháy, đặt bình chữa cháy gần nơi hàn, giữ khoảng cách an toàn khi thử áp và kiểm tra đồng hồ áp suất',
    id: 'Pengelasan pipa dan uji tekan: singkirkan bahan mudah terbakar, siapkan APAR, jaga jarak aman saat uji tekan dan pantau pengukur tekanan',
    en: 'Pipe welding and pressure testing: clear flammables, keep a fire extinguisher nearby, stay clear during pressure tests, and monitor gauges closely',
  },
  cleanroom: {
    vi: 'Thi công phòng sạch và sàn nâng: tuân thủ quy định không bụi, đặt cảnh báo tại vị trí mở sàn nâng và kiểm tra hệ thống điện trần trước khi thao tác',
    id: 'Pekerjaan ruang bersih dan lantai akses: patuhi prosedur bebas debu, pasang tanda peringatan di bukaan lantai akses, dan cek kelistrikan plafon sebelum kerja',
    en: 'Cleanroom and raised-floor work: follow contamination controls, barricade open floor tiles, and check ceiling utilities before starting',
  },
  'panel-loto': {
    vi: 'Kiểm tra tủ điện và LOTO: cắt nguồn điện, khóa và treo thẻ LOTO, đo thử không còn điện áp và mang găng tay cách điện',
    id: 'Inspeksi panel dan LOTO: matikan daya, pasang gembok dan tag LOTO, pastikan tegangan nol sebelum bekerja, serta pakai sarung tangan isolasi',
    en: 'Electrical panel LOTO: de-energize circuits, apply lockout-tagout, verify zero voltage, and wear rated insulated gloves',
  },
  'mep-plumbing': {
    vi: 'Lắp đặt đường ống cấp thoát nước: kiểm tra cắt mài an toàn, tránh vấp ngã ống trên sàn và giữ khu vực thi công khô ráo tránh trượt ngã',
    id: 'Pemasangan pipa plumbing: gunakan alat potong dengan aman, rapikan pipa agar tidak tersandung, dan jaga lantai tetap kering dari risiko terpeleset',
    en: 'Plumbing installation: use pipe cutters safely, keep pipes clear of walkways, and watch for wet or slippery floors',
  },
  'mep-wiring': {
    vi: 'Kéo dây điện và đấu nối: xác nhận đã ngắt nguồn điện, dùng thang cách điện ổn định và kiểm tra cách điện dây dẫn trước khi cấp điện',
    id: 'Penarikan kabel dan penyambungan: pastikan daya sudah diputus, gunakan tangga isolasi yang stabil, dan periksa isolasi kabel sebelum menyalakan listrik',
    en: 'Electrical wiring and termination: confirm power is off, use insulated stable ladders, and verify insulation before energizing',
  },
  'mep-tray': {
    vi: 'Lắp máng cáp trên cao: kiểm tra giàn giáo hoặc thang chắc chắn, đeo dây an toàn và găng tay chống cắt, không để bulông rơi xuống dưới',
    id: 'Pemasangan cable tray di ketinggian: periksa perancah atau tangga agar kokoh, pakai harness dan sarung tangan anti-sayat, serta cegah baut jatuh ke bawah',
    en: 'Cable tray installation: verify stable access platforms, wear fall protection and cut-resistant gloves, and prevent hardware from dropping',
  },
  'const-formwork': {
    vi: 'Lắp dựng cốp pha và cây chống: kiểm tra chống đỡ vững chắc, cẩn thận đinh nhọn và cạnh gỗ sắc, tuyệt đối không trèo trên cốp pha chưa cố định',
    id: 'Pemasangan bekisting dan perancah: pastikan penopang kokoh, waspadai paku dan tepi tajam, serta jangan memanjat bekisting yang belum terkunci',
    en: 'Formwork and shoring: verify all supports are braced securely, watch for nails and sharp edges, and never climb unsecured formwork',
  },
  'const-rebar': {
    vi: 'Gia công và lắp dựng cốt thép: đậy nắp bảo vệ đầu thép chờ, đeo găng tay dày khi buộc thép và phối hợp nhịp nhàng khi khiêng thanh thép dài',
    id: 'Pekerjaan pembesian: pasang pelindung pada ujung besi mencuat, pakai sarung tangan tebal, dan koordinasikan saat mengangkat besi panjang',
    en: 'Rebar work: cap exposed rebar ends, wear heavy-duty gloves, and coordinate lifts when carrying long steel bars',
  },
  'const-concrete': {
    vi: 'Đổ bê tông và đầm dùi: tránh đứng gần đầu vòi bơm bê tông, mang ủng và kính bảo hộ chống bắn vữa, kiểm tra dây điện máy đầm chống rò điện',
    id: 'Pengecoran beton: hindari berdiri dekat selang pompa beton, pakai sepatu bot dan kacamata pelindung, serta periksa kabel vibrator dari kebocoran listrik',
    en: 'Concrete pouring: stay clear of the pump hose whip zone, wear boots and eye protection against splashes, and inspect vibrator cords for faults',
  },
  'elv-cabling': {
    vi: 'Kéo cáp điện nhẹ và camera: làm việc trên trần nhớ dùng thang chữ A đúng quy cách, không đứng trên bậc trên cùng và chú ý dây điện có điện gần đó',
    id: 'Penarikan kabel ELV dan CCTV: saat bekerja di plafon gunakan tangga A dengan benar, jangan berdiri di anak tangga teratas, dan waspadai kabel bertegangan di dekatnya',
    en: 'Low-voltage and CCTV cabling: use A-frame ladders properly without standing on the top cap, and watch for nearby live electrical cables',
  },
  'elv-rack': {
    vi: 'Lắp đặt tủ rack và thiết bị mạng: cẩn thận nâng thiết bị nặng đúng tư thế, giữ lối đi không vướng dây cáp và kiểm tra nguồn điện phòng máy',
    id: 'Pemasangan rak server dan perangkat: angkat peralatan berat dengan posisi benar, jaga jalur bebas kabel, dan cek suplai listrik ruang server',
    en: 'Server rack and equipment installation: use team lifts for heavy gear, keep walkways clear of cables, and verify power safety in server rooms',
  },
  'fire-sprinkler': {
    vi: 'Lắp đặt đường ống chữa cháy sprinkler: cẩn thận khi ren ống và nâng ống nặng trên cao, đeo găng tay và kính bảo hộ, cố định giá treo chắc chắn',
    id: 'Pemasangan pipa sprinkler kebakaran: hati-hati saat mengulir dan mengangkat pipa berat di ketinggian, pakai sarung tangan dan kacamata, serta kencangkan gantungan pipa',
    en: 'Fire sprinkler piping: take care when threading and lifting heavy overhead pipes, wear gloves and eye protection, and secure hangers firmly',
  },
  'fire-alarm': {
    vi: 'Lắp đặt và kiểm tra báo cháy: thông báo trước khi thử chuông báo cháy, thao tác cẩn thận trên thang và giữ khu vực tủ trung tâm gọn gàng',
    id: 'Pemasangan dan pengujian alarm kebakaran: beri tahu sebelum uji alarm, bekerja dengan aman di atas tangga, dan jaga area panel tetap rapi',
    en: 'Fire alarm installation and testing: notify the site before alarm tests, practice ladder safety, and keep the control panel area clear',
  },
  height: {
    vi: 'Làm việc trên cao: nhớ đeo dây an toàn toàn thân, móc đủ hai móc vào dây cứu sinh và buộc chặt dụng cụ tránh rơi xuống dưới',
    id: 'Pekerjaan di ketinggian: wajib pakai full body harness, kaitkan dua pengait pada tali pengaman, dan amankan peralatan agar tidak jatuh',
    en: 'Working at height: wear a full-body harness, keep both hooks clipped to the lifeline, and secure tools to prevent dropped objects',
  },
  hotwork: {
    vi: 'Công việc hàn cắt phát sinh tia lửa: dọn sạch vật liệu dễ cháy xung quanh, chuẩn bị sẵn bình chữa cháy và đeo kính hàn, găng tay da',
    id: 'Pekerjaan panas dan pengelasan: bersihkan bahan mudah terbakar di sekitar, siapkan APAR di lokasi, dan gunakan kacamata las serta sarung tangan kulit',
    en: 'Hot work and welding: clear all flammables nearby, keep a fire extinguisher on hand, and wear welding goggles and leather gloves',
  },
  electric: {
    vi: 'Công việc điện: bắt buộc ngắt nguồn, khóa treo thẻ LOTO và kiểm tra hết điện trước khi thao tác, luôn đeo găng tay cách điện',
    id: 'Pekerjaan kelistrikan: pastikan listrik sudah dimatikan, pasang kunci LOTO, cek tegangan dulu, dan gunakan sarung tangan isolasi',
    en: 'Electrical work: disconnect power, apply lockout-tagout, verify zero voltage before touching circuits, and wear insulated gloves',
  },
  confined: {
    vi: 'Không gian hạn chế: phải đo nồng độ khí và thông gió liên tục trước khi vào, luôn có người trực giám sát bên ngoài',
    id: 'Ruang terbatas: wajib ukur kadar gas dan nyalakan ventilasi terus-menerus sebelum masuk, serta harus ada pengawas di luar',
    en: 'Confined space entry: test air quality and maintain continuous ventilation before entering, with a dedicated attendant outside at all times',
  },
  lifting: {
    vi: 'Cẩu hàng và nâng hạ: tuyệt đối không đứng hay đi lại dưới khu vực cẩu, kiểm tra kỹ cáp cẩu và tuân theo hiệu lệnh của người chỉ huy',
    id: 'Pekerjaan angkat dan crane: dilarang keras berdiri atau melintas di bawah beban gantung, periksa sling dulu, dan ikuti komando rigger',
    en: 'Lifting and crane operations: never walk or stand under suspended loads, inspect slings first, and follow the signalman at all times',
  },
  excavation: {
    vi: 'Đào đất và hố móng: chú ý chống sạt lở thành hố, đặt rào chắn cảnh báo xung quanh và kiểm tra đường ống ngầm trước khi đào',
    id: 'Pekerjaan galian: waspadai longsor dinding galian, pasang pagar pengaman di sekeliling, dan cek utilitas bawah tanah sebelum menggali',
    en: 'Excavation work: watch for cave-ins, keep perimeter barricades in place, and verify underground utilities before digging',
  },
  general: {
    vi: 'Thi công chung: giữ khu vực làm việc gọn gàng tránh vấp ngã, chú ý xe cơ giới xung quanh và luôn đội mũ bảo hộ, đi giày bảo hộ',
    id: 'Pekerjaan umum: jaga area kerja tetap rapi agar tidak tersandung, waspadai kendaraan proyek, dan wajib pakai helm serta sepatu safety',
    en: 'General site work: keep walkways clear to prevent trips, watch for moving equipment, and wear your hard hat and safety boots at all times',
  },
};

const WEATHER_VOICE_I18N = {
  雨天: {
    zh: '今天有下雨，地面濕滑且容易感電，請特別注意防滑與電動工具絕緣防水。',
    vi: 'Hôm nay trời mưa, mặt đất trơn trượt và dễ rò điện, anh em chú ý đi lại cẩn thận và giữ thiết bị điện khô ráo nhé.',
    id: 'Hari ini hujan, lantai licin dan rawan sengatan listrik, harap hati-hati saat berjalan dan jaga alat listrik tetap kering ya.',
    en: 'It is raining today, so watch for slippery surfaces and keep power tools dry and insulated.',
  },
  強風: {
    zh: '今天現場風勢較強，高處與吊掛作業請特別留意陣風與物料飛落。',
    vi: 'Hôm nay gió khá mạnh, anh em làm trên cao và cẩu hàng nhớ chú ý gió giật và cố định vật tư cẩn thận.',
    id: 'Hari ini angin cukup kencang, hati-hati saat kerja di ketinggian atau angkat barang dan ikat material dengan kuat.',
    en: 'Strong winds are expected today—be extra careful during elevated and lifting work and secure loose materials.',
  },
  高溫炎熱: {
    zh: '今天天氣炎熱，請大家多補充水分、適時到陰涼處休息，注意預防熱傷害。',
    vi: 'Hôm nay trời rất nóng, anh em nhớ uống nhiều nước, nghỉ ngơi ở chỗ mát định kỳ để tránh say nắng nhé.',
    id: 'Hari ini cuaca sangat panas, jangan lupa banyak minum air dan istirahat berkala di tempat teduh untuk mencegah heatstroke ya.',
    en: 'It is very hot today—stay hydrated, take regular shade breaks, and watch out for signs of heat stress.',
  },
};

function getSavedVoicePrefs() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.VOICE_PREFS) || '{}') || {};
  } catch (e) {
    return {};
  }
}

function saveSelectedVoicePref() {
  const lang = document.getElementById('voiceLangSelect')?.value || 'zh-TW';
  const sel = document.getElementById('voiceActorSelect')?.value || '';
  const prefs = getSavedVoicePrefs();
  prefs[lang] = sel;
  try {
    localStorage.setItem(STORAGE_KEYS.VOICE_PREFS, JSON.stringify(prefs));
  } catch (e) {}
}

function formatFriendlyVoiceLabel(v) {
  const name = v.name || '系統語音';
  const lang = v.lang || '';
  const low = name.toLowerCase();
  if (/siri/i.test(name) && /tw|taiwan|台灣|臺灣/i.test(name + ' ' + lang)) {
    return `★ Siri 台灣語音 (${name})`;
  }
  if (/li-mu|limu/i.test(low)) return `★ Siri／Apple 台灣男聲 (${name})`;
  if (/yu-shu|yushu/i.test(low)) return `★ Siri／Apple 台灣女聲 (${name})`;
  if (/meijia/i.test(low)) return `★ Apple 美佳・台灣女聲 (${name})`;
  if (/yunjhe/i.test(low)) return `★ 微軟雲哲・台灣自然男聲 (${name})`;
  if (/hsiaochen/i.test(low)) return `★ 微軟曉臻・台灣自然女聲 (${name})`;
  if (/hsiaoyu/i.test(low)) return `★ 微軟曉雨・台灣自然女聲 (${name})`;
  if (/google.*國語|google.*taiwan|google.*zh-tw/i.test(low)) return `★ Google 國語（臺灣）(${name})`;
  if (/natural|online/i.test(low)) return `★ 自然語音：${name} (${lang})`;
  return `${name} (${lang})`;
}

function scoreVoiceForLang(v, targetLang) {
  const vLang = (v.lang || '').replace('_', '-').toLowerCase();
  const tLang = (targetLang || 'zh-TW').replace('_', '-').toLowerCase();
  const name = (v.name || '').toLowerCase();
  let score = 0;
  if (vLang === tLang) score += 100;
  else if (vLang.startsWith(tLang.slice(0, 2))) score += 40;
  else return -1;
  if (tLang === 'zh-tw' && /zh-cn|zh-hk|yue|cantonese/.test(vLang)) score -= 50;
  if (/siri/.test(name)) score += 60;
  if (/yunjhe|hsiaochen|hsiaoyu|meijia|li-mu|yu-shu/.test(name)) score += 50;
  if (/natural|online|enhanced|premium/.test(name)) score += 35;
  if (/google/.test(name)) score += 25;
  return score;
}

function getSortedVoicesForLang(targetLang) {
  if (!('speechSynthesis' in window)) return [];
  const all = window.speechSynthesis.getVoices() || [];
  return all
    .map((v) => ({ v, score: scoreVoiceForLang(v, targetLang) }))
    .filter((x) => x.score >= 0)
    .sort((a, b) => b.score - a.score || (a.v.name || '').localeCompare(b.v.name || ''))
    .map((x) => x.v);
}

function populateVoiceActorOptions(showFeedback = false) {
  const sel = document.getElementById('voiceActorSelect');
  const lang = document.getElementById('voiceLangSelect')?.value || 'zh-TW';
  const tip = document.getElementById('voiceDeviceTip');
  if (!sel) return;
  const voices = getSortedVoicesForLang(lang);
  const prefs = getSavedVoicePrefs();
  const savedUri = prefs[lang] || '';

  if (voices.length === 0) {
    sel.innerHTML = '<option value="">系統預設語音（自動配對）</option>';
  } else {
    sel.innerHTML =
      '<option value="">自動推薦最佳聲線（預設）</option>' +
      voices
        .map((v) => {
          const uri = v.voiceURI || v.name;
          return `<option value="${escapeHtml(uri)}">${escapeHtml(formatFriendlyVoiceLabel(v))}</option>`;
        })
        .join('');
    if (savedUri && voices.some((v) => (v.voiceURI || v.name) === savedUri)) {
      sel.value = savedUri;
    }
  }
  if (tip) {
    if (lang === 'zh-TW') {
      tip.textContent =
        '💡 iPhone／iPad／Mac 啟用 Siri 台灣男女聲：至「設定 → 輔助使用 → 朗讀內容 → 聲音 → 中文（台灣）」下載 Siri 聲音；Windows Edge 內建微軟雲哲（男）／曉臻（女）自然語音。';
    } else {
      tip.textContent = '💡 若此語言聲線較少，可於手機系統語音設定下載對應語系語音包，系統會自動套用最自然聲線。';
    }
  }
  if (showFeedback) {
    showToast(voices.length > 0 ? `已偵測到 ${voices.length} 個可用聲線` : '目前使用系統預設語音', 'info');
  }
}

function onVoiceLangChanged() {
  populateVoiceActorOptions(false);
  refreshVoiceScriptPreview();
}

function previewSelectedVoice() {
  const lang = document.getElementById('voiceLangSelect')?.value || 'zh-TW';
  const rate = parseFloat(document.getElementById('voiceRateSelect')?.value || '1.0');
  const samples = {
    'zh-TW': '各位夥伴大家早安！安全第一，請確實穿戴防護具，平安開工！',
    'vi-VN': 'Chào buổi sáng anh em! An toàn là trên hết, chúc mọi người làm việc bình an!',
    'id-ID': 'Selamat pagi teman-teman! Utamakan keselamatan kerja, semoga lancar dan aman!',
    'en-US': 'Good morning team! Safety first—please wear your PPE and have a safe shift!',
  };
  speakTextNatural(
    samples[lang] || samples['zh-TW'],
    lang,
    rate,
    document.getElementById('voiceActorSelect')?.value || ''
  );
}

function openVoiceBriefingModal() {
  populateVoiceActorOptions(false);
  refreshVoiceScriptPreview();
  const m = document.getElementById('voiceBriefingModal');
  m.classList.remove('hidden');
  m.classList.add('flex');
}
function closeVoiceBriefingModal() {
  stopSpeechBriefing();
  const m = document.getElementById('voiceBriefingModal');
  m.classList.add('hidden');
  m.classList.remove('flex');
}
function refreshVoiceScriptPreview() {
  const lang = document.getElementById('voiceLangSelect')?.value || 'zh-TW';
  const m = window.currentMeeting || {};
  const selectedIds = m.selectedPresets && m.selectedPresets.length > 0 ? m.selectedPresets : [];
  const weatherTip = WEATHER_VOICE_I18N[m.weather] || null;
  let script = '';

  if (lang === 'zh-TW') {
    script =
      `各位夥伴大家早安！開始今天的工具箱會議。` +
      `今天施工項目是「${m.projectName || '現場工程作業'}」，地點在「${m.location || '施工區域'}」。` +
      `${weatherTip ? weatherTip.zh : ''}` +
      `今日作業內容為${m.workSummary || '待確認'}。請大家特別注意潛在危害：${(m.hazards || []).join('；') || '尚未填寫，請現場補充'}。` +
      `安全防範方面請確實落實：${(m.measures || []).join('；') || '尚未填寫，請現場補充'}。` +
      `進場前請互相檢查防護具：${(m.ppe || []).join('、') || '請確認所需防護具'}。` +
      `${m.notes ? '另外特別叮嚀：' + m.notes + '。' : ''}` +
      `安全第一，請依序完成簽名後再開始作業，謝謝各位！`;
  } else if (lang === 'vi-VN') {
    const tradePoints =
      selectedIds
        .map((id) => TRADE_VOICE_I18N[id]?.vi)
        .filter(Boolean)
        .join('. ') || TRADE_VOICE_I18N.general.vi;
    script =
      `Chào buổi sáng anh em! Trước khi bắt đầu công việc hôm nay, chúng ta dành một phút họp an toàn nhé. ` +
      `${weatherTip ? weatherTip.vi + ' ' : ''}` +
      `Hôm nay mọi người cần đặc biệt lưu ý: ${tradePoints}. ` +
      `Trước khi vào công trường, nhớ kiểm tra đầy đủ mũ bảo hộ, giày bảo hộ và thiết bị bảo vệ cá nhân. ` +
      `Nếu thấy nguy hiểm hoặc không khỏe, hãy báo ngay cho tổ trưởng. An toàn là trên hết, anh em ký tên xong rồi mới bắt đầu làm việc nhé! Cảm ơn mọi người!`;
  } else if (lang === 'id-ID') {
    const tradePoints =
      selectedIds
        .map((id) => TRADE_VOICE_I18N[id]?.id)
        .filter(Boolean)
        .join('. ') || TRADE_VOICE_I18N.general.id;
    script =
      `Selamat pagi teman-teman! Sebelum mulai kerja hari ini, kita luangkan satu menit untuk briefing keselamatan kerja ya. ` +
      `${weatherTip ? weatherTip.id + ' ' : ''}` +
      `Hal penting yang harus diperhatikan hari ini: ${tradePoints}. ` +
      `Sebelum masuk area kerja, pastikan helm, sepatu safety, dan APD lainnya sudah dipakai dengan benar. ` +
      `Kalau ada kondisi bahaya atau badan kurang sehat, segera lapor ke mandor. Utamakan keselamatan, silakan tanda tangan dulu sebelum mulai bekerja ya. Terima kasih semuanya!`;
  } else {
    const tradePoints =
      selectedIds
        .map((id) => TRADE_VOICE_I18N[id]?.en)
        .filter(Boolean)
        .join('. ') || TRADE_VOICE_I18N.general.en;
    script =
      `Good morning everyone! Let's take one minute for today's toolbox safety talk before we get started. ` +
      `${weatherTip ? weatherTip.en + ' ' : ''}` +
      `Key safety reminders for today's shift: ${tradePoints}. ` +
      `Please double-check each other's hard hats, safety boots, and required PPE before entering the work area. ` +
      `If you spot any hazard or feel unwell, report it immediately. Safety first—please sign in before starting work. Thank you, team!`;
  }
  document.getElementById('voiceScriptPreview').value = script;
}
function startSpeechBriefing() {
  speakTextNatural(
    document.getElementById('voiceScriptPreview').value.trim(),
    document.getElementById('voiceLangSelect').value,
    parseFloat(document.getElementById('voiceRateSelect').value || '1.0'),
    document.getElementById('voiceActorSelect')?.value || ''
  );
}
function speakTextNatural(text, lang, rate = 1.0, preferredVoiceUri = '') {
  if (!('speechSynthesis' in window)) {
    showToast('此瀏覽器不支援語音播報', 'error');
    return;
  }
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = lang;
  utter.rate = rate;
  utter.pitch = 1.0;
  const voices = getSortedVoicesForLang(lang);
  const savedPrefs = getSavedVoicePrefs();
  const wantedUri = preferredVoiceUri || savedPrefs[lang] || '';
  const chosen = (wantedUri && voices.find((v) => (v.voiceURI || v.name) === wantedUri)) || voices[0] || null;
  if (chosen) utter.voice = chosen;
  window.speechSynthesis.speak(utter);
  showToast(`🔊 開始語音宣讀${chosen ? '（' + chosen.name + '）' : ''}...`, 'info');
}
if ('speechSynthesis' in window) {
  window.speechSynthesis.onvoiceschanged = () => {
    if (document.getElementById('voiceActorSelect')) populateVoiceActorOptions(false);
  };
}
function stopSpeechBriefing() {
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}
