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

function buildA4Page1Html(page1Sigs, totalSigsCount, totalPages, photoOpts = {}) {
  const m = window.currentMeeting;
  const bp = window.brandProfile || DEFAULT_BRAND_PROFILE;
  const audit = meetingAudit(m);
  const hazards = m.hazards || [];
  const measures = m.measures || [];
  const ppes = m.ppe || [];
  const photos = m.photos || [];
  const validPhotos = photos.map((src) => imageSource(src)).filter(Boolean);

  const compact = Boolean(photoOpts.compact);
  const photoHeight = photoOpts.photoHeight || 120;
  const tableGap = compact ? 4 : 6;
  const reviewRowHeight = compact ? 36 : 44;

  const totalRowsNeeded = Math.max(4, Math.ceil(page1Sigs.length / 2));
  const sigRowHeight = compact
    ? totalRowsNeeded <= 4
      ? 35
      : totalRowsNeeded <= 6
        ? 30
        : totalRowsNeeded <= 8
          ? 26
          : 24
    : totalRowsNeeded <= 4
      ? 46
      : totalRowsNeeded <= 6
        ? 38
        : totalRowsNeeded <= 8
          ? 32
          : 27;
  const sigRowsHtml = buildSignatureTableRowsHtml(page1Sigs, 0, 4, sigRowHeight);

  const ppeHtml =
    ppes.length > 0
      ? ppes.map((p) => `<span style="display:inline-block; margin-right:10px; white-space:nowrap;">■ ${escapeHtml(p)}</span>`).join('')
      : '<span style="color:#64748b;">無特別指定</span>';

  const preCheckHtml = DEFAULT_PRE_CHECKS.map((c) => {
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

  const draftBadge = audit.ready ? '' : ' <span class="draft-mark">（草稿）</span>';

  const sigHeaderSuffix =
    totalPages > 1
      ? `<span style="color:#fbbf24;">實到總人數：共 ${totalSigsCount} 人（本頁 ${page1Sigs.length} 人，續下頁）</span>`
      : `<span style="color:#fbbf24;">實到簽名人數：共 ${totalSigsCount} 人</span>`;

  return `
    <div class="report-body" style="display:flex; flex-direction:column; gap:${tableGap}px; flex:1;">
      <table class="a4-table" style="border:1.5px solid #0f172a;">
        <colgroup><col style="width:19%;"><col style="width:53%;"><col style="width:28%;"></colgroup>
        <tr>
          <td rowspan="3" style="text-align:center; vertical-align:middle; padding:5px 6px; background:#ffffff;">${isoLogoCell}</td>
          <td rowspan="3" style="text-align:center; vertical-align:middle; padding:5px 8px; background:#ffffff;">
            ${isoCompanyLine}
            <div style="font-size:17px; font-weight:900; color:#0f172a; letter-spacing:1px; line-height:1.25;">工安危害告知與工具箱會議簽到紀錄表</div>
            <div style="font-size:9px; font-weight:600; color:#475569; margin-top:2px;">${escapeHtml(bp.subtitle || DEFAULT_BRAND_PROFILE.subtitle)}</div>
          </td>
          <td style="font-size:9px; padding:3px 6px; background:#f8fafc;"><strong>表單編號：</strong><span style="font-family:monospace;">ISO-45001-TBM</span></td>
        </tr>
        <tr>
          <td style="font-size:9px; padding:3px 6px; background:#ffffff;"><strong>會議單號：</strong><span style="font-family:monospace; font-weight:700;">${escapeHtml(formatDisplayDocNo(m.docNo))}</span></td>
        </tr>
        <tr>
          <td style="font-size:9px; padding:3px 6px; background:#f8fafc;"><strong>版次／頁次：</strong><span style="font-family:monospace;">Rev.2 ｜ 1 / ${totalPages}</span>${draftBadge}</td>
        </tr>
      </table>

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
      </table>

      <table class="a4-table" style="font-size:10px;">
        <colgroup><col style="width:48%;"><col style="width:52%;"></colgroup>
        <tr>
          <th style="background-color:#fff1f2; color:#9f1239; text-align:left; padding-left:8px;">【一、潛在危害因素告知】（共 ${hazards.length} 項）</th>
          <th style="background-color:#ecfdf5; color:#065f46; text-align:left; padding-left:8px;">【二、危害防範與安全對策】（共 ${measures.length} 項）</th>
        </tr>
        <tr>
          <td style="vertical-align:top; padding:${compact ? '4px 7px 6px 7px' : '6px 8px 8px 8px'};">
            <div class="a4-hazard-list" style="font-size:10px; line-height:1.4;">
              ${hazards.length > 0 ? hazards.map((h, i) => `<div style="margin-bottom:${compact ? '1px' : '2px'};"><strong>${i + 1}.</strong> ${escapeHtml(h)}</div>`).join('') : '<div style="color:#64748b;">無填寫項目</div>'}
            </div>
          </td>
          <td style="vertical-align:top; padding:${compact ? '4px 7px 6px 7px' : '6px 8px 8px 8px'};">
            <div class="a4-hazard-list" style="font-size:10px; line-height:1.4;">
              ${measures.length > 0 ? measures.map((ms, i) => `<div style="margin-bottom:${compact ? '1px' : '2px'};"><strong>${i + 1}.</strong> ${escapeHtml(ms)}</div>`).join('') : '<div style="color:#64748b;">無填寫項目</div>'}
            </div>
          </td>
        </tr>
      </table>

      <table class="a4-table" style="font-size:10px;">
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
      </table>
    </div>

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
    </table>
  `;
}

function buildA4ContinuationPageHtml(sliceSigs, startIdx, pageNum, totalPages, totalSigsCount) {
  const m = window.currentMeeting;
  const bp = window.brandProfile || DEFAULT_BRAND_PROFILE;
  const audit = meetingAudit(m);
  const rows = Math.ceil(sliceSigs.length / 2);
  const sigRowHeight = rows <= 10 ? 44 : rows <= 14 ? 36 : 32;
  const sigRowsHtml = buildSignatureTableRowsHtml(sliceSigs, startIdx, rows, sigRowHeight);

  const logoSrc = imageSource(bp.logoDataUrl);
  const isoLogoCell = logoSrc
    ? `<img src="${logoSrc}" alt="" style="max-height:42px; max-width:96px; object-fit:contain; display:block; margin:0 auto;">`
    : `<div style="font-size:11px; font-weight:900; color:#0f172a;">${escapeHtml(bp.name || 'SafeSite TBM')}</div>`;

  const draftBadge = audit.ready ? '' : ' <span class="draft-mark">（草稿）</span>';

  return `
    <div class="report-body" style="display:flex; flex-direction:column; gap:6px; flex:1;">
      <table class="a4-table" style="border:1.5px solid #0f172a;">
        <colgroup><col style="width:18%;"><col style="width:54%;"><col style="width:28%;"></colgroup>
        <tr>
          <td rowspan="3" style="text-align:center; vertical-align:middle; padding:4px 6px; background:#ffffff;">${isoLogoCell}</td>
          <td rowspan="3" style="text-align:center; vertical-align:middle; padding:4px 8px; background:#ffffff;">
            <div style="font-size:15px; font-weight:900; color:#0f172a; letter-spacing:0.8px;">工安危害告知與工具箱會議簽到紀錄表（續頁）</div>
            <div style="font-size:9.5px; font-weight:600; color:#475569; margin-top:2px;">工程名稱：${escapeHtml(m.projectName || '（未填寫工程名稱）')} ｜ ${escapeHtml(m.date)}</div>
          </td>
          <td style="font-size:9px; padding:3px 6px; background:#f8fafc;"><strong>表單編號：</strong><span style="font-family:monospace;">ISO-45001-TBM</span></td>
        </tr>
        <tr>
          <td style="font-size:9px; padding:3px 6px; background:#ffffff;"><strong>會議單號：</strong><span style="font-family:monospace; font-weight:700;">${escapeHtml(formatDisplayDocNo(m.docNo))}</span></td>
        </tr>
        <tr>
          <td style="font-size:9px; padding:3px 6px; background:#f8fafc;"><strong>版次／頁次：</strong><span style="font-family:monospace;">Rev.2 ｜ ${pageNum} / ${totalPages}</span>${draftBadge}</td>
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
              <span>【續頁簽名確認】本人已清楚了解第 1 頁所述危害與防範對策並承諾確實遵守</span>
              <span style="color:#fbbf24;">第 ${startIdx + 1}～${startIdx + sliceSigs.length} 位（全案共 ${totalSigsCount} 人）</span>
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
  `;
}

function measurePage1FitsSingleA4(page1Sigs, densityClass, photoOpts = {}) {
  const probeStage = document.createElement('div');
  probeStage.style.cssText = 'position:fixed; left:-99999px; top:0; width:794px; visibility:hidden; pointer-events:none;';
  const sheet = document.createElement('div');
  sheet.className = `a4-paper ${densityClass}`;
  sheet.style.height = 'auto';
  sheet.style.maxHeight = 'none';
  sheet.style.minHeight = '0';
  sheet.innerHTML = buildA4Page1Html(page1Sigs, page1Sigs.length, 1, photoOpts);
  probeStage.appendChild(sheet);
  document.body.appendChild(probeStage);
  const fits = sheet.scrollHeight <= 1120;
  document.body.removeChild(probeStage);
  return fits;
}

function pickBestPhotoOptsForPage1(page1Sigs, densityClass) {
  const photos = (window.currentMeeting?.photos || []).map((src) => imageSource(src)).filter(Boolean);
  if (!photos.length) return { photoHeight: 0, compact: false };

  for (const h of [180, 155, 135, 118]) {
    const opts = { photoHeight: h, compact: false };
    if (measurePage1FitsSingleA4(page1Sigs, densityClass, opts)) return opts;
  }
  for (const h of [155, 135, 120, 108, 96, 84, 72, 62]) {
    const opts = { photoHeight: h, compact: true };
    if (measurePage1FitsSingleA4(page1Sigs, densityClass, opts)) return opts;
  }
  return { photoHeight: 62, compact: true };
}

function buildA4PagesPlan() {
  const m = window.currentMeeting;
  const sigs = m.signatures || [];
  const maxItems = Math.max((m.hazards || []).length, (m.measures || []).length);
  const densityClass = maxItems >= 15 ? 'density-ultra' : maxItems >= 10 ? 'density-compact' : '';

  let page1Count = sigs.length;
  const minPhotoOpts = { photoHeight: 72, compact: true };
  if (sigs.length > 8 && !measurePage1FitsSingleA4(sigs, densityClass, minPhotoOpts)) {
    let candidate = Math.min(sigs.length - 2, 16);
    if (candidate % 2 !== 0) candidate -= 1;
    while (candidate > 4 && !measurePage1FitsSingleA4(sigs.slice(0, candidate), densityClass, minPhotoOpts)) {
      candidate -= 2;
    }
    page1Count = Math.max(4, candidate);
  }

  const page1Sigs = sigs.slice(0, page1Count);
  const photoOpts = pickBestPhotoOptsForPage1(page1Sigs, densityClass);
  const overflowSigs = sigs.slice(page1Count);
  const chunks = [];
  const PER_CONT_PAGE = 32;
  for (let i = 0; i < overflowSigs.length; i += PER_CONT_PAGE) {
    chunks.push(overflowSigs.slice(i, i + PER_CONT_PAGE));
  }
  const totalPages = 1 + chunks.length;
  const pagesHtml = [buildA4Page1Html(page1Sigs, sigs.length, totalPages, photoOpts)];
  let runningStart = page1Count;
  chunks.forEach((chunk, idx) => {
    pagesHtml.push(buildA4ContinuationPageHtml(chunk, runningStart, idx + 2, totalPages, sigs.length));
    runningStart += chunk.length;
  });
  return { densityClass, pagesHtml };
}

function mountPrintPages() {
  byId('printPages')?.remove();
  if (window.activeTab !== 3 || !window.currentMeeting || window._isInModalGuestPreview) return;
  const mount = document.createElement('div');
  mount.id = 'printPages';
  mount.innerHTML = byId('a4ReportSheet').innerHTML;
  document.body.appendChild(mount);
}
window.addEventListener('beforeprint', mountPrintPages);
window.addEventListener('afterprint', () => byId('printPages')?.remove());

async function forEachReportPage(consume) {
  await document.fonts?.ready;
  const plan = buildA4PagesPlan();
  const stage = document.createElement('div');
  stage.style.cssText = 'position:absolute;left:-9999px;top:0;width:794px;pointer-events:none;';
  document.body.appendChild(stage);
  try {
    for (let i = 0; i < plan.pagesHtml.length; i++) {
      stage.innerHTML = `<div class="a4-paper ${plan.densityClass}" style="box-shadow:none">${plan.pagesHtml[i]}</div>`;
      const sheet = stage.firstElementChild;
      await Promise.all([...sheet.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));
      const canvas = await html2canvas(sheet, {
        scale: 2,
        backgroundColor: '#fff',
        width: 794,
        height: 1123,
        windowWidth: 1024,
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

function buildExportFilename(ext) {
  const m = window.currentMeeting;
  const project = (m.projectName || '工具箱會議').replace(/[\/:*?"<>|]/g, '').slice(0, 22);
  return `${formatDisplayDocNo(m.docNo)}_${project}_${meetingAudit(m).ready ? '會議紀錄' : '草稿'}.${ext}`;
}

async function generateSinglePagePdfBlob() {
  const pdf = new window.jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  await forEachReportPage((canvas, i) => {
    if (i) pdf.addPage();
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.93), 'JPEG', 0, 0, 210, 297);
  });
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
    showToast('PDF 產生失敗，請改用列印。' + e.message, 'error');
  }
}

async function downloadReportPng() {
  const filename = buildExportFilename('png');
  try {
    const count = await forEachReportPage(async (canvas, i, n) => {
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('無法合成影像');
      triggerBlobDownload(blob, n > 1 ? filename.replace(/\.png$/, `_P${i + 1}.png`) : filename);
    });
    showToast(`已產生 ${count} 張圖片，請確認瀏覽器允許多檔下載。`, 'success');
  } catch (e) {
    showToast('圖片產生失敗。' + e.message, 'error');
  }
}
