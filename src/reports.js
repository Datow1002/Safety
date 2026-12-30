// Pure-JS synchronous SHA-256 (FIPS 180-4) for tamper-evident ISO-45001 report verification code.
function sha256HexSync(str) {
  const bytes = new TextEncoder().encode(String(str || ''));
  const K = [
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2,
  ];
  const H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  const bitLen = bytes.length * 8;
  const padLen = ((bytes.length + 9 + 63) & ~63);
  const buf = new Uint8Array(padLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(padLen - 4, bitLen >>> 0, false);
  const W = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < padLen; off += 64) {
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0]=(H[0]+a)>>>0; H[1]=(H[1]+b)>>>0; H[2]=(H[2]+c)>>>0; H[3]=(H[3]+d)>>>0;
    H[4]=(H[4]+e)>>>0; H[5]=(H[5]+f)>>>0; H[6]=(H[6]+g)>>>0; H[7]=(H[7]+h)>>>0;
  }
  return H.map((v) => v.toString(16).padStart(8, '0')).join('');
}

function computeMeetingIntegrityCode(m) {
  const payload = JSON.stringify({
    d: m?.docNo || '',
    dt: m?.date || '',
    tm: m?.time || '',
    p: m?.projectName || '',
    l: m?.location || '',
    c: m?.contractor || '',
    h: m?.host || '',
    hz: m?.hazards || [],
    ms: m?.measures || [],
    pp: m?.ppe || [],
    ct: m?.controls || [],
    pc: m?.preChecks || [],
    ...(m?.permitRefs?.length ? {permitRefs:m.permitRefs,permitChecks:m.permitChecks || []} : {}),
    na: m?.notApplicable || [],
    ...(m?.article213PresetId ? {
      article213PresetId: m.article213PresetId,
      article213Checks: m.article213Checks || [],
      article213NoticeNo: m.article213NoticeNo || '',
      ...(m.article213PresetIds ? {article213PresetIds:m.article213PresetIds} : {}),
      ...(m.article213AssessmentRef ? {article213AssessmentRef:m.article213AssessmentRef,article213AssessmentWarning:m.article213AssessmentWarning || ''} : {}),
    } : {}),
    ws: m?.workSummary || '',
    wt: m?.weather || '',
    nt: m?.notes || '',
    sg: (m?.signatures || []).filter(Boolean).map((s) => [s?.name || '', s?.contractor || '', s?.time || '', String(s?.signatureDataUrl || '')]),
  });
  const hex = sha256HexSync(payload).slice(0, 12).toUpperCase();
  return `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}

function reportStatus(m, audit) {
  if (m.isBlankSheet) return '空白簽名表';
  if (!(m.signatures || []).some(Boolean)) return '未簽名';
  if (audit.needsCheck ?? meetingAttendance(m).needsCheck) return '待核對';
  return audit.ready ? '正式紀錄' : '待補齊';
}

function reportAttendance(m, rows) {
  const {people,needsCheck} = meetingAttendance(m);
  return `實到 ${people} 人｜簽名 ${rows} 筆${needsCheck ? '（同名待核對）' : ''}`;
}

function buildReportIntegrityFooterHtml(m) {
  const code = computeMeetingIntegrityCode(m);
  const sigs = Array.isArray(m?.signatures) ? m.signatures.filter(Boolean) : [];
  const qrCnt = sigs.filter((s) => /^gsig_/.test(String(s?.id || ''))).length;
const localCnt = sigs.length - qrCnt;
const srcText = m.isBlankSheet ? '紙本空白簽到表' : sigs.length ? `簽署來源：本機 ${localCnt} 筆／掃碼 ${qrCnt} 筆` : '尚未簽名';
const now = new Date(), z = (n) => String(n).padStart(2, '0');
const stamp = `${now.getFullYear()}-${z(now.getMonth() + 1)}-${z(now.getDate())} ${z(now.getHours())}:${z(now.getMinutes())}`;
return `<div style="display:flex; justify-content:space-between; align-items:center; font-size:7.5px; color:#64748b; margin-top:3px; padding:0 2px; font-family:monospace;"><span>檢核碼 (SHA-256)：${code} ｜ ${srcText}</span><span>產出 ${stamp} ｜ 工安簽TBM</span></div>`;
}
// SVG data URLs taint the exported canvas in some WebKit builds. Draw the
// same repeated watermark into a local raster so free-plan PDF/PNG exports
// remain readable without dropping the watermark or loosening browser security.
let cachedReportWatermark = null;
function buildFreePlanWatermarkHtml() {
  if (typeof window.isFreePlanActive !== 'function' || !window.isFreePlanActive()) return '';
  const text = String(window.FREE_PLAN_LIMITS?.watermarkText || '工安簽TBM 免費版');
  const overlay = 'position:absolute; top:0; left:0; right:0; bottom:0; pointer-events:none; z-index:20;';
  try {
    if (cachedReportWatermark?.text !== text) {
      const tile = document.createElement('canvas');
      tile.width = 520;
      tile.height = 320;
      const ctx = tile.getContext('2d');
      if (!ctx) throw Error('watermark canvas unavailable');
      ctx.scale(2,2);
      ctx.translate(130,80);
      ctx.rotate(-24 * Math.PI / 180);
      ctx.fillStyle = 'rgba(15,23,42,0.11)';
      ctx.font = '700 18px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text,0,0);
      const png = tile.toDataURL('image/png');
      if (!png.startsWith('data:image/png;base64,')) throw Error('watermark raster unavailable');
      cachedReportWatermark = {text,png};
    }
    return `<div data-report-watermark style="${overlay} background-image:url('${cachedReportWatermark.png}'); background-size:260px 160px; background-repeat:repeat; background-position:center;"></div>`;
  } catch (_) {
    const cells = Array.from({length:21},()=>`<span style="transform:rotate(-24deg); font:700 18px sans-serif; color:rgba(15,23,42,.11); text-align:center;">${escapeHtml(text)}</span>`).join('');
    return `<div data-report-watermark style="${overlay} display:grid; grid-template-columns:repeat(3,1fr); grid-template-rows:repeat(7,1fr); align-items:center;">${cells}</div>`;
  }
}

// ISO-45001 compact single-page A4 report layout with automatic density scaling, auto-enlarged single-page photos, and multi-page signature overflow.
function buildSignatureTableRowsHtml(sliceSigs, startIdx, minRows, sigRowHeight) {
  const totalRowsNeeded = Math.max(minRows, Math.ceil(sliceSigs.length / 2));
  let rowsHtml = '';
  for (let r = 0; r < totalRowsNeeded; r++) {
    const left = sliceSigs[r * 2];
    const right = sliceSigs[r * 2 + 1];
    const renderHalf = (seqNo, item) => {
      const sigImg = item ? imageSource(item.signatureDataUrl) : '';
      return `
        <td style="text-align:center; font-weight:700; font-size:10px; height:${sigRowHeight}px;">${seqNo}</td>
        <td style="text-align:center; font-size:9.5px; line-height:1.35;">${item ? escapeHtml(item.contractor || '') : ''}</td>
        <td style="text-align:center; font-weight:700; font-size:10.5px; line-height:1.35;">${item ? escapeHtml(item.name || '') : ''}</td>
        <td style="text-align:center; padding:2px 4px;">
          ${sigImg ? `<img src="${sigImg}" alt="" style="max-height:${sigRowHeight - 6}px; max-width:96%; object-fit:contain; display:inline-block; vertical-align:middle;">` : ''}
        </td>
        <td style="text-align:center; font-size:9.5px; font-family:monospace;">${item ? escapeHtml(item.time || '') : ''}</td>
      `;
    };
    rowsHtml += `<tr>${renderHalf(startIdx + r * 2 + 1, left)}${renderHalf(startIdx + r * 2 + 2, right)}</tr>`;
  }
  return rowsHtml;
}

function buildA4Page1Html(page1Sigs, totalSigsCount, totalPages, photoOpts = {}, hazardOpts = {}, report = {}) {
  const m = report.meeting ?? window.currentMeeting;
  const bp = report.brand ?? window.brandProfile ?? DEFAULT_BRAND_PROFILE;
  const audit = meetingAudit(m);
  const mode = hazardOpts.mode || 'full';
  const pageNum = hazardOpts.pageNum || 1;
  const hStart = hazardOpts.hStart || 0;
  const mStart = hazardOpts.mStart || 0;
  const hazards = m.hazards || [];
  const measures = m.measures || [];
  const page1Hazards = hazardOpts.hLimit != null ? hazards.slice(hStart, hazardOpts.hLimit) : hazards.slice(hStart);
  const page1Measures = hazardOpts.mLimit != null ? measures.slice(mStart, hazardOpts.mLimit) : measures.slice(mStart);
  const isContPage = mode === 'ppe-and-sign' || mode === 'cont-with-sign';
  const ppes = m.ppe || [];
  const photos = m.photos || [];
  const validPhotos = photos.map((src) => imageSource(src)).filter(Boolean);

  const compact = Boolean(photoOpts.compact);
  const photoHeight = photoOpts.photoHeight || 120;
  const tableGap = compact ? 4 : 6;
  const reviewRowHeight = compact ? 36 : 44;

  const minSigRows =
    page1Sigs.length < totalSigsCount
      ? Math.ceil(page1Sigs.length / 2)
      : mode === 'ppe-and-sign'
        ? 6
        : 4;
  const totalRowsNeeded = Math.max(minSigRows, Math.ceil(page1Sigs.length / 2));
  const sigRowHeight = compact
    ? totalRowsNeeded <= 6
      ? 35
      : totalRowsNeeded <= 10
        ? 29
        : 24
    : totalRowsNeeded <= 6
      ? 44
      : totalRowsNeeded <= 10
        ? 36
        : 28;
  const sigRowsHtml = buildSignatureTableRowsHtml(page1Sigs, 0, minSigRows, sigRowHeight);

  const ppeHtml =
    ppes.length > 0
      ? ppes.map((p) => `<span style="display:inline-block; margin-right:10px; white-space:nowrap;">■ ${escapeHtml(p)}</span>`).join('')
      : '<span style="color:#64748b;">無特別指定</span>';

  const preCheckHtml = meetingCheckItems(m).map((c) => {
    const state = checkValue(m, c);
    const mark = state === 'ok' ? '■' : state === 'na' ? '－' : '□';
    const suffix = state === 'na' ? '（不適用）' : '';
    return `<span style="display:inline-block; margin-right:12px; white-space:nowrap;">${mark} ${escapeHtml(c)}${suffix}</span>`;
  }).join('');

  const photosHtml =
    validPhotos.length === 1
      ? `<div class="report-photos" style="display:flex; justify-content:center; align-items:center; width:100%;">
          <img src="${validPhotos[0]}" alt="" style="height:${photoHeight}px; width:auto; max-width:78%; object-fit:contain; background:#f8fafc; border:1px solid #64748b; border-radius:3px;">
        </div>`
      : validPhotos.length > 1
        ? `<div class="report-photos" style="display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:8px; width:100%; align-items:center;">${validPhotos
            .map(
              (src) =>
                `<img src="${src}" alt="" style="width:100%; height:${photoHeight}px; object-fit:contain; background:#f8fafc; border:1px solid #64748b; border-radius:3px; display:block;">`
            )
            .join('')}</div>`
        : '<div style="font-size:10px; color:#64748b;">現場勤前教育檢點確認完畢（無附照片）</div>';

  const logoSrc = imageSource(bp.logoDataUrl);
  const isoLogoCell = logoSrc
    ? `<img src="${logoSrc}" alt="" style="max-height:46px; max-width:104px; object-fit:contain; display:block; margin:0 auto;">`
    : `<div style="font-size:12px; font-weight:900; color:#0f172a; letter-spacing:0.5px; line-height:1.2;">${escapeHtml(bp.name || 'SafeSite TBM')}</div><div style="font-size:8.5px; color:#64748b; margin-top:2px; font-weight:700;">OSH MANAGEMENT</div>`;

  const isoCompanyLine =
    bp.name && bp.name !== DEFAULT_BRAND_PROFILE.name
      ? `<div style="font-size:11px; font-weight:800; color:#334155; letter-spacing:0.5px;">${escapeHtml(bp.name)}</div>`
      : '';

  const statusBadge = `（${reportStatus(m,audit)}）`;

  const sigHeaderSuffix = m.isBlankSheet
    ? page1Sigs.length < totalSigsCount
      ? `<span style="color:#fbbf24;">空白簽名欄：共 ${totalSigsCount} 位（本頁 ${page1Sigs.length} 位，續下頁）</span>`
      : `<span style="color:#fbbf24;">空白簽名欄：共 ${totalSigsCount} 位</span>`
    : page1Sigs.length < totalSigsCount
      ? `<span style="color:#fbbf24;">${reportAttendance(m,totalSigsCount)}（本頁 ${page1Sigs.length} 筆）</span>`
      : `<span style="color:#fbbf24;">${reportAttendance(m,totalSigsCount)}</span>`;

  return `
    <div class="report-body" style="display:flex; flex-direction:column; gap:${tableGap}px; flex:1;">
      <table class="a4-table" style="border:1.5px solid #0f172a;">
        <colgroup><col style="width:19%;"><col style="width:53%;"><col style="width:28%;"></colgroup>
        <tr>
          <td rowspan="3" style="text-align:center; vertical-align:middle; padding:5px 6px; background:#ffffff;">${isoLogoCell}</td>
          <td rowspan="3" style="text-align:center; vertical-align:middle; padding:5px 8px; background:#ffffff;">
            ${isoCompanyLine}
            <div style="font-size:${isContPage ? '15px' : '17px'}; font-weight:900; color:#0f172a; letter-spacing:1px; line-height:1.25;">工安危害告知與工具箱會議簽到紀錄表${mode === 'ppe-and-sign' ? '（防護具與簽名）' : mode === 'cont-with-sign' ? '（續頁）' : ''}</div>
            <div style="font-size:9px; font-weight:600; color:#475569; margin-top:2px;">${escapeHtml(isContPage ? `${m.projectName || ''} ｜ ${[m.date, m.time].filter(Boolean).join(' ')}` : bp.subtitle || DEFAULT_BRAND_PROFILE.subtitle)}</div>
          </td>
          <td style="font-size:9px; padding:3px 6px; background:#f8fafc;"><strong>表單編號：</strong><span style="font-family:monospace;">ISO-45001-TBM</span></td>
        </tr>
        <tr>
          <td style="font-size:9px; padding:3px 6px; background:#ffffff;"><strong>會議單號：</strong><span style="font-family:monospace; font-weight:700;">${escapeHtml(formatDisplayDocNo(m.docNo))}</span></td>
        </tr>
        <tr>
          <td style="font-size:9px; padding:3px 6px; background:#f8fafc;"><strong>版次／頁次：</strong><span style="font-family:monospace;">Rev.2 ｜ ${pageNum} / ${totalPages}</span>${statusBadge}</td>
        </tr>
      </table>

      ${isContPage ? '' : `
    <table class="a4-table" style="font-size:10.5px;">
        <colgroup><col style="width:12%;"><col style="width:28%;"><col style="width:11%;"><col style="width:21%;"><col style="width:11%;"><col style="width:17%;"></colgroup>
        <tr>
          <th>工程名稱</th>
          <td colspan="3" style="font-weight:700;">${escapeHtml(m.projectName || '（未填寫工程名稱）')}</td>
          <th>會議時間</th>
          <td style="text-align:center; font-family:monospace;">${escapeHtml(m.date)} ${escapeHtml(m.time)}</td>
        </tr>
        <tr>
          <th>作業地點</th><td>${escapeHtml(m.location || '-')}</td>
          <th>承攬廠商</th><td style="font-weight:700;">${escapeHtml(m.contractor || '-')}</td>
          <th>天氣狀況</th><td style="text-align:center;">${escapeHtml(m.weather || '晴天')}${m.weatherTemp !== undefined && m.weatherTemp !== null && m.weatherTemp !== '' ? ` (${escapeHtml(m.weatherTemp)}°C)` : ''}</td>
        </tr>
        <tr>
          <th>作業摘要</th><td colspan="3" style="font-size:10px; white-space:pre-line;">${escapeHtml(m.workSummary || '-')}</td>
          <th>主持人</th><td style="text-align:center; font-weight:700;">${escapeHtml(m.host || '-')}</td>
        </tr>
        ${m.permitRefs?.length ? `<tr><th>關聯許可</th><td colspan="5" style="overflow-wrap:anywhere;">${escapeHtml(m.permitRefs.join('、'))}</td></tr>` : ''}
        ${m.article213AssessmentRef ? `<tr><th colspan="2">21-3 自主評估紀錄</th><td colspan="4" style="overflow-wrap:anywhere;">${escapeHtml(m.article213AssessmentRef)}<br>${escapeHtml(m.article213AssessmentWarning || '')}</td></tr>` : ''}
        ${m.article213NoticeNo ? `<tr><th colspan="2">第 21-3 條通報編號</th><td colspan="4" style="overflow-wrap:anywhere;">${escapeHtml(m.article213NoticeNo)}</td></tr>` : ''}
      </table>

      `}
      ${mode === 'ppe-and-sign' ? '' : `
      <table class="a4-table" style="font-size:10px;">
        <colgroup><col style="width:48%;"><col style="width:52%;"></colgroup>
        <tr>
          <th style="background-color:#fff1f2; color:#9f1239; text-align:left; padding-left:8px;">【一、潛在危害因素告知${hStart > 0 ? '（續）' : ''}】（${hStart > 0 ? (page1Hazards.length ? `第 ${hStart + 1}–${hStart + page1Hazards.length} 項／共 ${hazards.length} 項` : '已於前頁列出') : `共 ${hazards.length} 項${page1Hazards.length < hazards.length ? `，本頁 1–${page1Hazards.length} 項，續下頁` : ''}`}）</th>
          <th style="background-color:#ecfdf5; color:#065f46; text-align:left; padding-left:8px;">【二、危害防範與安全對策${mStart > 0 ? '（續）' : ''}】（${mStart > 0 ? (page1Measures.length ? `第 ${mStart + 1}–${mStart + page1Measures.length} 項／共 ${measures.length} 項` : '已於前頁列出') : `共 ${measures.length} 項${page1Measures.length < measures.length ? `，本頁 1–${page1Measures.length} 項，續下頁` : ''}`}）</th>
        </tr>
        <tr>
          <td style="vertical-align:top; padding:${compact ? '4px 7px 6px 7px' : '6px 8px 8px 8px'};">
            <div class="a4-hazard-list" style="font-size:10px; line-height:1.4;">
              ${page1Hazards.length > 0 ? page1Hazards.map((h, i) => `<div style="margin-bottom:${compact ? '1px' : '2px'};"><strong>${hStart + i + 1}.</strong> ${escapeHtml(h)}</div>`).join('') : '<div style="color:#64748b;">無填寫項目</div>'}
            </div>
          </td>
          <td style="vertical-align:top; padding:${compact ? '4px 7px 6px 7px' : '6px 8px 8px 8px'};">
            <div class="a4-hazard-list" style="font-size:10px; line-height:1.4;">
              ${page1Measures.length > 0 ? page1Measures.map((ms, i) => `<div style="margin-bottom:${compact ? '1px' : '2px'};"><strong>${mStart + i + 1}.</strong> ${escapeHtml(ms)}</div>`).join('') : '<div style="color:#64748b;">無填寫項目</div>'}
            </div>
          </td>
        </tr>
      </table>`}

    ${mode === 'hazards-only' ? '' : `<table class="a4-table" style="font-size:10px;">
      <colgroup><col style="width:14%;"><col style="width:86%;"></colgroup>
        <tr><th>應穿戴防護具</th><td style="font-weight:700;">${ppeHtml}</td></tr>
        <tr><th>勤前教育檢點</th><td style="font-weight:700;">${preCheckHtml}</td></tr>
        <tr><th>現場特殊叮嚀</th><td style="white-space:pre-line;">${escapeHtml(m.notes || '請全員確實遵守工地安全規定，注意自身與他人安全。')}</td></tr>
      </table>

      <table class="a4-table report-signatures" style="font-size:10px;">
        <colgroup>
          <col style="width:4.5%;"><col style="width:14.5%;"><col style="width:10.5%;"><col style="width:14%;"><col style="width:6.5%;">
          <col style="width:4.5%;"><col style="width:14.5%;"><col style="width:10.5%;"><col style="width:14%;"><col style="width:6.5%;">
        </colgroup>
        <tr>
          <th colspan="10" style="background-color:#0f172a; color:#ffffff; text-align:left; padding:${compact ? '4px 8px 5px 8px' : '5px 8px 7px 8px'};">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span>【三、受告知作業人員親筆簽名確認】本人已清楚了解上述危害與防範對策並承諾確實遵守</span>
              ${sigHeaderSuffix}
            </div>
          </th>
        </tr>
        <tr>
          <th>序</th><th>所屬廠商</th><th>姓名</th><th>親筆簽名</th><th>時間</th>
          <th>序</th><th>所屬廠商</th><th>姓名</th><th>親筆簽名</th><th>時間</th>
        </tr>
        ${sigRowsHtml}
    </table>`}
  </div>

  ${mode === 'hazards-only' ? `<div style="text-align:right; font-size:8.5px; color:#64748b; margin-top:4px; font-weight:600;">${page1Hazards.length < hazards.length || page1Measures.length < measures.length ? '▼ 危害告知與安全對策續下頁，應穿戴防護具與簽名請見後續頁次' : '▼ 應穿戴防護具、勤前檢點與人員簽名確認請見下頁'}</div>` : `
    ${
      validPhotos.length > 0
        ? `
    <table class="a4-table" style="font-size:9.5px; margin-top:${tableGap}px;">
      <colgroup><col style="width:14%;"><col style="width:86%;"></colgroup>
      <tr>
        <th>現場佐證照片</th>
        <td style="padding:4px 6px;">${photosHtml}</td>
      </tr>
    </table>`
        : ''
    }

    <table class="a4-table" style="font-size:10px; margin-top:${tableGap}px; border:1.5px solid #0f172a;">
      <colgroup><col style="width:33.3%;"><col style="width:33.3%;"><col style="width:33.4%;"></colgroup>
      <tr>
        <th style="background:#f1f5f9; color:#0f172a; font-size:9.5px; padding:3px 6px;">會議主持人 / 工安人員</th>
        <th style="background:#f1f5f9; color:#0f172a; font-size:9.5px; padding:3px 6px;">工地主任 / 承攬商覆核</th>
        <th style="background:#f1f5f9; color:#0f172a; font-size:9.5px; padding:3px 6px;">監造 / 業主核備</th>
      </tr>
      <tr>
        <td style="height:${reviewRowHeight}px; vertical-align:bottom; padding:4px 8px; font-size:9.5px; color:#334155;">
          <div style="display:flex; justify-content:space-between; align-items:flex-end;">
            <span style="font-weight:700; color:#0f172a;">${escapeHtml(m.host || '')}</span>
            <span style="font-size:8.5px; color:#94a3b8;">簽章／日期</span>
          </div>
        </td>
        <td style="height:${reviewRowHeight}px; vertical-align:bottom; padding:4px 8px; text-align:right; font-size:8.5px; color:#94a3b8;">簽章／日期</td>
        <td style="height:${reviewRowHeight}px; vertical-align:bottom; padding:4px 8px; text-align:right; font-size:8.5px; color:#94a3b8;">簽章／日期</td>
      </tr>
    </table>`}
  ${buildReportIntegrityFooterHtml(m)}
      ${buildFreePlanWatermarkHtml()}
      `;
}

function buildA4ContinuationPageHtml(sliceSigs, startIdx, pageNum, totalPages, totalSigsCount, report = {}) {
  const m = report.meeting ?? window.currentMeeting;
  const bp = report.brand ?? window.brandProfile ?? DEFAULT_BRAND_PROFILE;
  const audit = meetingAudit(m);
  const rows = Math.ceil(sliceSigs.length / 2);
  const sigRowHeight = rows <= 10 ? 44 : rows <= 14 ? 36 : 32;
  const sigRowsHtml = buildSignatureTableRowsHtml(sliceSigs, startIdx, rows, sigRowHeight);

  const logoSrc = imageSource(bp.logoDataUrl);
  const isoLogoCell = logoSrc
    ? `<img src="${logoSrc}" alt="" style="max-height:42px; max-width:96px; object-fit:contain; display:block; margin:0 auto;">`
    : `<div style="font-size:11px; font-weight:900; color:#0f172a;">${escapeHtml(bp.name || 'SafeSite TBM')}</div>`;

  const statusBadge = `（${reportStatus(m,audit)}）`;

  return `
    <div class="report-body" style="display:flex; flex-direction:column; gap:6px; flex:1;">
      <table class="a4-table" style="border:1.5px solid #0f172a;">
        <colgroup><col style="width:18%;"><col style="width:54%;"><col style="width:28%;"></colgroup>
        <tr>
          <td rowspan="3" style="text-align:center; vertical-align:middle; padding:4px 6px; background:#ffffff;">${isoLogoCell}</td>
          <td rowspan="3" style="text-align:center; vertical-align:middle; padding:4px 8px; background:#ffffff;">
            <div style="font-size:15px; font-weight:900; color:#0f172a; letter-spacing:0.8px;">工安危害告知與工具箱會議簽到紀錄表（續頁）</div>
            <div style="font-size:9.5px; font-weight:600; color:#475569; margin-top:2px;">工程名稱：${escapeHtml(m.projectName || '（未填寫工程名稱）')} ｜ ${escapeHtml(m.date || '')}</div>
          </td>
          <td style="font-size:9px; padding:3px 6px; background:#f8fafc;"><strong>表單編號：</strong><span style="font-family:monospace;">ISO-45001-TBM</span></td>
        </tr>
        <tr>
          <td style="font-size:9px; padding:3px 6px; background:#ffffff;"><strong>會議單號：</strong><span style="font-family:monospace; font-weight:700;">${escapeHtml(formatDisplayDocNo(m.docNo))}</span></td>
        </tr>
        <tr>
          <td style="font-size:9px; padding:3px 6px; background:#f8fafc;"><strong>版次／頁次：</strong><span style="font-family:monospace;">Rev.2 ｜ ${pageNum} / ${totalPages}</span>${statusBadge}</td>
        </tr>
      </table>

      <table class="a4-table report-signatures" style="font-size:10px;">
        <colgroup>
          <col style="width:4.5%;"><col style="width:14.5%;"><col style="width:10.5%;"><col style="width:14%;"><col style="width:6.5%;">
          <col style="width:4.5%;"><col style="width:14.5%;"><col style="width:10.5%;"><col style="width:14%;"><col style="width:6.5%;">
        </colgroup>
        <tr>
          <th colspan="10" style="background-color:#0f172a; color:#ffffff; text-align:left; padding:5px 8px 7px 8px;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span>【續頁簽名確認】本人已清楚了解本表各頁所述危害與防範對策並承諾確實遵守</span>
              <span style="color:#fbbf24;">第 ${startIdx + 1}～${startIdx + sliceSigs.length} ${m.isBlankSheet ? `位（空白簽名欄共 ${totalSigsCount} 位）` : `筆｜${reportAttendance(m,totalSigsCount)}`}</span>
            </div>
          </th>
        </tr>
        <tr>
          <th>序</th><th>所屬廠商</th><th>姓名</th><th>親筆簽名</th><th>時間</th>
          <th>序</th><th>所屬廠商</th><th>姓名</th><th>親筆簽名</th><th>時間</th>
        </tr>
        ${sigRowsHtml}
      </table>
    </div>

    <table class="a4-table" style="font-size:10px; margin-top:6px; border:1.5px solid #0f172a;">
      <colgroup><col style="width:33.3%;"><col style="width:33.3%;"><col style="width:33.4%;"></colgroup>
      <tr>
        <th style="background:#f1f5f9; color:#0f172a; font-size:9.5px; padding:3px 6px;">會議主持人 / 工安人員</th>
        <th style="background:#f1f5f9; color:#0f172a; font-size:9.5px; padding:3px 6px;">工地主任 / 承攬商覆核</th>
        <th style="background:#f1f5f9; color:#0f172a; font-size:9.5px; padding:3px 6px;">監造 / 業主核備</th>
      </tr>
      <tr>
        <td style="height:40px; vertical-align:bottom; padding:4px 8px; font-size:9.5px; color:#334155;">
          <div style="display:flex; justify-content:space-between; align-items:flex-end;">
            <span style="font-weight:700; color:#0f172a;">${escapeHtml(m.host || '')}</span>
            <span style="font-size:8.5px; color:#94a3b8;">簽章／日期</span>
          </div>
        </td>
        <td style="height:40px; vertical-align:bottom; padding:4px 8px; text-align:right; font-size:8.5px; color:#94a3b8;">簽章／日期</td>
        <td style="height:40px; vertical-align:bottom; padding:4px 8px; text-align:right; font-size:8.5px; color:#94a3b8;">簽章／日期</td>
      </tr>
    </table>
    ${buildReportIntegrityFooterHtml(m)}
      ${buildFreePlanWatermarkHtml()}
      `;
}

function buildA4HazardContinuationPageHtml(
  sliceHazards,
  hStartIdx,
  sliceMeasures,
  mStartIdx,
  totalHazards,
  totalMeasures,
  pageNum,
  totalPages,
  report = {}
) {
  const m = report.meeting ?? window.currentMeeting;
  const bp = report.brand ?? window.brandProfile ?? DEFAULT_BRAND_PROFILE;
  const audit = meetingAudit(m);
  const logoSrc = imageSource(bp.logoDataUrl);
  const isoLogoCell = logoSrc
    ? `<img src="${logoSrc}" alt="" style="max-height:42px; max-width:96px; object-fit:contain; display:block; margin:0 auto;">`
    : `<div style="font-size:11px; font-weight:900; color:#0f172a;">${escapeHtml(bp.name || 'SafeSite TBM')}</div>`;
  const statusBadge = `（${reportStatus(m,audit)}）`;
  const hRange = sliceHazards.length ? `第 ${hStartIdx + 1}–${hStartIdx + sliceHazards.length} 項／共 ${totalHazards} 項` : '本頁無續項';
  const mRange = sliceMeasures.length ? `第 ${mStartIdx + 1}–${mStartIdx + sliceMeasures.length} 項／共 ${totalMeasures} 項` : '本頁無續項';

  return `
    <div class="report-body" style="display:flex; flex-direction:column; gap:6px; flex:1;">
      <table class="a4-table" style="border:1.5px solid #0f172a;">
        <colgroup><col style="width:18%;"><col style="width:54%;"><col style="width:28%;"></colgroup>
        <tr>
          <td rowspan="3" style="text-align:center; vertical-align:middle; padding:4px 6px; background:#ffffff;">${isoLogoCell}</td>
          <td rowspan="3" style="text-align:center; vertical-align:middle; padding:4px 8px; background:#ffffff;">
            <div style="font-size:15px; font-weight:900; color:#0f172a; letter-spacing:0.8px;">工安危害告知與工具箱會議紀錄表（危害與對策續頁）</div>
            <div style="font-size:9px; font-weight:600; color:#475569; margin-top:2px;">${escapeHtml(m.projectName || '')} ｜ ${escapeHtml([m.date, m.time].filter(Boolean).join(' '))}</div>
          </td>
          <td style="font-size:9px; padding:3px 6px; background:#f8fafc;"><strong>表單編號：</strong><span style="font-family:monospace;">ISO-45001-TBM</span></td>
        </tr>
        <tr>
          <td style="font-size:9px; padding:3px 6px; background:#ffffff;"><strong>會議單號：</strong><span style="font-family:monospace; font-weight:700;">${escapeHtml(formatDisplayDocNo(m.docNo))}</span></td>
        </tr>
        <tr>
          <td style="font-size:9px; padding:3px 6px; background:#f8fafc;"><strong>版次／頁次：</strong><span style="font-family:monospace;">Rev.2 ｜ ${pageNum} / ${totalPages}</span>${statusBadge}</td>
        </tr>
      </table>

      <table class="a4-table" style="font-size:10px;">
        <colgroup><col style="width:48%;"><col style="width:52%;"></colgroup>
        <tr>
          <th style="background-color:#fff1f2; color:#9f1239; text-align:left; padding-left:8px;">【一、潛在危害因素告知（續）】（${hRange}）</th>
          <th style="background-color:#ecfdf5; color:#065f46; text-align:left; padding-left:8px;">【二、危害防範與安全對策（續）】（${mRange}）</th>
        </tr>
        <tr>
          <td style="vertical-align:top; padding:6px 8px 8px 8px;">
            <div class="a4-hazard-list" style="font-size:10px; line-height:1.4;">
              ${sliceHazards.length > 0 ? sliceHazards.map((h, i) => `<div style="margin-bottom:2px;"><strong>${hStartIdx + i + 1}.</strong> ${escapeHtml(h)}</div>`).join('') : '<div style="color:#94a3b8;">（已於前頁完整列出）</div>'}
            </div>
          </td>
          <td style="vertical-align:top; padding:6px 8px 8px 8px;">
            <div class="a4-hazard-list" style="font-size:10px; line-height:1.4;">
              ${sliceMeasures.length > 0 ? sliceMeasures.map((ms, i) => `<div style="margin-bottom:2px;"><strong>${mStartIdx + i + 1}.</strong> ${escapeHtml(ms)}</div>`).join('') : '<div style="color:#94a3b8;">（已於前頁完整列出）</div>'}
            </div>
          </td>
        </tr>
      </table>
    </div>

    <table class="a4-table report-signoff" style="font-size:10px; margin-top:6px;">
      <colgroup><col style="width:33.3%;"><col style="width:33.3%;"><col style="width:33.4%;"></colgroup>
      <tr>
        <th>會議主持人／工安負責</th>
        <th>工地主任／現場主管</th>
        <th>業主／監造單位複查</th>
      </tr>
      <tr>
        <td style="height:40px; vertical-align:bottom; padding:4px 8px; font-size:9.5px; color:#334155;">
          <div style="display:flex; justify-content:space-between; align-items:flex-end;">
            <span style="font-weight:700; color:#0f172a;">${escapeHtml(m.host || '')}</span>
            <span style="font-size:8.5px; color:#94a3b8;">簽章／日期</span>
          </div>
        </td>
        <td style="height:40px; vertical-align:bottom; padding:4px 8px; text-align:right; font-size:8.5px; color:#94a3b8;">簽章／日期</td>
        <td style="height:40px; vertical-align:bottom; padding:4px 8px; text-align:right; font-size:8.5px; color:#94a3b8;">簽章／日期</td>
      </tr>
    </table>
    ${buildReportIntegrityFooterHtml(m)}
    ${buildFreePlanWatermarkHtml()}
  `;
}

function measureHtmlFitsA4(html, densityClass) {
  const probeStage = document.createElement('div');
  probeStage.style.cssText = 'position:fixed; left:-99999px; top:0; width:794px; visibility:hidden; pointer-events:none;';
  const sheet = document.createElement('div');
  sheet.className = `a4-paper ${densityClass}`;
  sheet.style.height = 'auto';
  sheet.style.maxHeight = 'none';
  sheet.style.minHeight = '0';
  sheet.innerHTML = html;
  probeStage.appendChild(sheet);
  document.body.appendChild(probeStage);
  const fits = sheet.scrollHeight <= 1110;
  document.body.removeChild(probeStage);
  return fits;
}

function measurePage1FitsSingleA4(page1Sigs, densityClass, photoOpts = {}, hazardOpts = {}, report, totalSigsCount = page1Sigs.length) {
  return measureHtmlFitsA4(buildA4Page1Html(page1Sigs, totalSigsCount, 1, photoOpts, hazardOpts, report), densityClass);
}

function pickBestPhotoOpts(densityClass, renderFn, meeting) {
  const photos = (meeting?.photos || []).map((src) => imageSource(src)).filter(Boolean);
  if (!photos.length) {
    return measureHtmlFitsA4(renderFn({ photoHeight: 0, compact: false }), densityClass)
      ? { photoHeight: 0, compact: false }
      : { photoHeight: 0, compact: true };
  }
  for (const h of [180, 155, 135, 118]) {
    if (measureHtmlFitsA4(renderFn({ photoHeight: h, compact: false }), densityClass)) return { photoHeight: h, compact: false };
  }
  for (const h of [155, 135, 120, 108, 96, 84, 72, 62]) {
    if (measureHtmlFitsA4(renderFn({ photoHeight: h, compact: true }), densityClass)) return { photoHeight: h, compact: true };
  }
  return { photoHeight: 62, compact: true };
}

function fitSequentialCount(total, testCountFn) {
  if (total <= 0) return 0;
  if (testCountFn(total)) return total;
  let lo = 1, hi = total - 1, best = 1;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (testCountFn(mid)) { best = mid; lo = mid + 1; } else { hi = mid - 1; }
  }
  return best;
}

function buildA4PagesPlan(m = window.currentMeeting, brand = window.brandProfile || DEFAULT_BRAND_PROFILE) {
  const report = { meeting: m, brand };
  const sigs = m.signatures || [];
  const hazards = m.hazards || [];
  const measures = m.measures || [];
  const maxItems = Math.max(hazards.length, measures.length);
  const densityClass = maxItems >= 15 ? 'density-ultra' : maxItems >= 10 ? 'density-compact' : '';
  const minPhotoOpts = { photoHeight: 62, compact: true };

  let page1SigCount = sigs.length;
  if (sigs.length > 8 && !measurePage1FitsSingleA4(sigs, densityClass, minPhotoOpts, {}, report, sigs.length)) {
    let candidate = Math.min(sigs.length - 1, 16);
    if (candidate % 2 !== 0) candidate -= 1;
    while (candidate > 4 && !measurePage1FitsSingleA4(sigs.slice(0, candidate), densityClass, minPhotoOpts, {}, report, sigs.length)) candidate -= 2;
    page1SigCount = Math.max(4, candidate);
  }
  const candidatePage1Sigs = sigs.slice(0, page1SigCount);
  if (measurePage1FitsSingleA4(candidatePage1Sigs, densityClass, minPhotoOpts, {}, report, sigs.length)) {
    const photoOpts = pickBestPhotoOpts(densityClass, (opts) => buildA4Page1Html(candidatePage1Sigs, sigs.length, 1, opts, {}, report), m);
    const overflowSigs = sigs.slice(page1SigCount);
    const sigChunks = [];
    for (let i = 0; i < overflowSigs.length; i += 32) sigChunks.push(overflowSigs.slice(i, i + 32));
    const totalPages = 1 + sigChunks.length;
    const pagesHtml = [buildA4Page1Html(candidatePage1Sigs, sigs.length, totalPages, photoOpts, {}, report)];
    let runningStart = page1SigCount;
    sigChunks.forEach((chunk, idx) => {
      pagesHtml.push(buildA4ContinuationPageHtml(chunk, runningStart, idx + 2, totalPages, sigs.length, report));
      runningStart += chunk.length;
    });
    return { densityClass, pagesHtml };
  }

  const p1HmCount = fitSequentialCount(maxItems, (n) =>
    measureHtmlFitsA4(buildA4Page1Html([], sigs.length, 2, { photoHeight: 0, compact: false }, { mode: 'hazards-only', hLimit: n, mLimit: n }, report), densityClass)
  );
  const hazardContSlices = [];
  let cursor = p1HmCount;
  while (cursor < maxItems) {
    const rem = maxItems - cursor;
    const take = fitSequentialCount(rem, (n) =>
      measureHtmlFitsA4(buildA4HazardContinuationPageHtml(hazards.slice(cursor, cursor + n), cursor, measures.slice(cursor, cursor + n), cursor, hazards.length, measures.length, 2, 3, report), densityClass)
    );
    hazardContSlices.push({ start: cursor, count: take });
    cursor += take;
  }

  let mergedLastSlice = null;
  if (hazardContSlices.length > 0) {
    const lastSl = hazardContSlices[hazardContSlices.length - 1];
    const probeSigs = sigs.slice(0, Math.min(sigs.length, 8));
    const mergedOpts = { mode: 'cont-with-sign', pageNum: 2, hStart: lastSl.start, hLimit: lastSl.start + lastSl.count, mStart: lastSl.start, mLimit: lastSl.start + lastSl.count };
    if (measureHtmlFitsA4(buildA4Page1Html(probeSigs, sigs.length, 2, minPhotoOpts, mergedOpts, report), densityClass)) {
      mergedLastSlice = hazardContSlices.pop();
    }
  }

  let ppePageSigCount = sigs.length;
  const renderPpePage = (slice, pageNum, totalPages, opts) =>
    buildA4Page1Html(
      slice,
      sigs.length,
      totalPages,
      opts,
      mergedLastSlice
        ? { mode: 'cont-with-sign', pageNum, hStart: mergedLastSlice.start, hLimit: mergedLastSlice.start + mergedLastSlice.count, mStart: mergedLastSlice.start, mLimit: mergedLastSlice.start + mergedLastSlice.count }
        : { mode: 'ppe-and-sign', pageNum },
      report
    );
  if (sigs.length > 0 && !measureHtmlFitsA4(renderPpePage(sigs, 2, 2, minPhotoOpts), densityClass)) {
    let candidate = Math.min(sigs.length - 1, mergedLastSlice ? 16 : 24);
    if (candidate % 2 !== 0) candidate -= 1;
    while (candidate > 4 && !measureHtmlFitsA4(renderPpePage(sigs.slice(0, candidate), 2, 3, minPhotoOpts), densityClass)) candidate -= 2;
    ppePageSigCount = Math.max(4, candidate);
  }
  const ppePageSigs = sigs.slice(0, ppePageSigCount);
  const ppePhotoOpts = pickBestPhotoOpts(densityClass, (opts) => renderPpePage(ppePageSigs, 2, 2, opts), m);
  const overflowSigs = sigs.slice(ppePageSigCount);
  const sigChunks = [];
  for (let i = 0; i < overflowSigs.length; i += 32) sigChunks.push(overflowSigs.slice(i, i + 32));

  const totalPages = 1 + hazardContSlices.length + 1 + sigChunks.length;
  const pagesHtml = [buildA4Page1Html([], sigs.length, totalPages, { photoHeight: 0, compact: false }, { mode: 'hazards-only', hLimit: p1HmCount, mLimit: p1HmCount }, report)];
  let pageCursor = 2;
  hazardContSlices.forEach((sl) => {
    pagesHtml.push(buildA4HazardContinuationPageHtml(hazards.slice(sl.start, sl.start + sl.count), sl.start, measures.slice(sl.start, sl.start + sl.count), sl.start, hazards.length, measures.length, pageCursor++, totalPages, report));
  });
  pagesHtml.push(renderPpePage(ppePageSigs, pageCursor++, totalPages, ppePhotoOpts));
  let runningStart = ppePageSigCount;
  sigChunks.forEach((chunk) => {
    pagesHtml.push(buildA4ContinuationPageHtml(chunk, runningStart, pageCursor++, totalPages, sigs.length, report));
    runningStart += chunk.length;
  });
  return { densityClass, pagesHtml };
}

function mountPrintPages() {
  byId('printPages')?.remove();
  const archive = byId('archiveViewer')?.open;
  if (!archive && ((window.activeTab !== 3 && !window.isPcSplitMode) || !window.currentMeeting || window._isInModalGuestPreview)) return;
  const sourceEl = archive ? byId('archiveSheet') : byId(window.activeTab === 3 ? 'a4ReportSheet' : 'pcSplitPreviewMount');
  if (!sourceEl) return;
  const mount = document.createElement('div');
  mount.id = 'printPages';
  mount.innerHTML = sourceEl.innerHTML;
  document.body.appendChild(mount);
}
function printA4Report() {
  mountPrintPages();
  window.print();
}
window.addEventListener('beforeprint', mountPrintPages);
window.addEventListener('afterprint', () => byId('printPages')?.remove());

async function forEachReportPage(consume, meeting = window.currentMeeting) {
  meeting = meeting || window.currentMeeting;
  const snapshot = structuredClone(meeting);
  const brand = structuredClone(window.brandProfile || DEFAULT_BRAND_PROFILE);
  await document.fonts?.ready;
  const plan = buildA4PagesPlan(snapshot, brand);
  const stage = document.createElement('div');
  stage.style.cssText = 'position:absolute;left:-9999px;top:0;width:794px;pointer-events:none;';
  document.body.appendChild(stage);
  try {
    for (let i = 0; i < plan.pagesHtml.length; i++) {
      stage.innerHTML = `<div class="a4-paper ${plan.densityClass}" style="box-shadow:none">${plan.pagesHtml[i]}</div>`;
      const sheet = stage.firstElementChild;
      try {
        await Promise.all([...sheet.querySelectorAll('img')].map(img => img.decode()));
      } catch {
        throw Error(`第 ${i + 1} 頁圖片讀取失敗，請檢查簽名、照片及標誌後重試。`);
      }
      const canvas = await html2canvas(sheet, {
        scale: 2,
        backgroundColor: '#fff',
        width: 794,
        height: 1123,
        windowWidth: 1024,
        scrollX: 0,
        scrollY: 0,
        logging: false,
        ignoreElements: (el) => el.parentNode === document.body && el !== stage,
      });
      try {
        await consume(canvas, i, plan.pagesHtml.length);
      } finally {
        canvas.width = canvas.height = 0;
      }
    }
    return plan.pagesHtml.length;
  } finally {
    stage.remove();
  }
}

function buildExportFilename(ext, m = window.currentMeeting) {
  const project = (m.projectName || '工具箱會議').replace(/[\/:*?"<>|]/g, '').slice(0, 22);
  return `${formatDisplayDocNo(m.docNo)}_${project}_${reportStatus(m,meetingAudit(m))}.${ext}`;
}

async function generateSinglePagePdfBlob(meeting = window.currentMeeting) {
  meeting = meeting || window.currentMeeting;
  if (!window.jspdf?.jsPDF) throw new Error('PDF 元件尚未就緒，請稍後再試');
  const pdf = new window.jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  await forEachReportPage((canvas, i) => {
    if (i) pdf.addPage();
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.93), 'JPEG', 0, 0, 210, 297);
  }, meeting);
  return pdf.output('blob');
}

async function downloadSinglePagePdf() {
  const filename = buildExportFilename('pdf');
  showToast('正在產生 A4 PDF…');
  try {
    const blob = await generateSinglePagePdfBlob();
    triggerBlobDownload(blob, filename);
    showToast('已產生 PDF，請確認下載。', 'success');
  } catch (e) {
    showToast('PDF 產生失敗。' + e.message, 'error');
  }
}

async function downloadReportPng(meeting = window.currentMeeting, active = () => true, notify = showToast) {
  const filename = buildExportFilename('png', meeting);
  try {
    const count = await forEachReportPage(async (canvas, i, n) => {
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('無法合成影像');
      if (!active()) throw new Error('預覽已關閉');
      triggerBlobDownload(blob, n > 1 ? filename.replace(/\.png$/, `_P${i + 1}.png`) : filename);
    }, meeting);
    if (active()) notify(`已產生 ${count} 張圖片，請確認瀏覽器允許多檔下載。`, 'success');
  } catch (e) {
    if (active()) notify('圖片產生失敗。' + e.message, 'error');
  }
}
async function downloadBlankPaperSheetPdf() {
  const orig = window.currentMeeting;
  if (!orig) return;
  const input = window.prompt('請輸入空白紙本簽到表需簽署的人員數（2～100 人，預設 16 人）：', '16');
  if (input === null) return;
  const parsed = parseInt(String(input).trim(), 10);
  const rawCount = Number.isFinite(parsed) ? Math.min(100, Math.max(2, parsed)) : 16;
  const count = Math.min(100, Math.ceil(rawCount / 2) * 2);
  showToast(`正在產生 ${count} 人空白紙本簽到表…`, 'info');
  try {
    const project = (orig.projectName || '工具箱會議').replace(/[\/:*?"<>|]/g, '').slice(0, 22);
    const filename = `${formatDisplayDocNo(orig.docNo)}_${project}_空白簽到表_${count}人.pdf`;
    const sheet = { ...orig, isBlankSheet: true, signatures: Array.from({ length: count }, () => null) };
    const blob = await generateSinglePagePdfBlob(sheet);
    triggerBlobDownload(blob, filename);
    showToast(`已產生 ${count} 人空白紙本簽到表 PDF！`, 'success');
  } catch (e) {
    showToast('產生失敗，請稍後再試：' + (e.message || e), 'error');
  }
}
window.downloadBlankPaperSheetPdf = downloadBlankPaperSheetPdf;
