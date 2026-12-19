// Use the same measured, unscaled pages in preview, print, PDF and PNG.
function reportHeader(m, brand, ready) {
  const logo = imageSource(brand.logoDataUrl);
  return `<header class="report-head">
        <div>${logo ? `<div class="report-logo"><img src="${logo}" alt=""></div>` : ''}<b>${escapeHtml(brand.name)}</b></div>
        <div><strong>危害告知與工具箱會議紀錄表</strong><small>${escapeHtml(brand.subtitle)}</small></div>
        <div>${ready ? '會議紀錄' : '<b class="draft-mark">草稿 · 資料未齊</b>'}<small>${escapeHtml(m.docNo)}</small></div>
    </header>`;
}

function buildA4PagesPlan() {
  // Keep the roomiest layout that fits. Never scale, crop or drop report content.
  const normal = layoutA4Pages('');
  if (normal.pagesHtml.length !== 2) return normal;
  for (const mode of ['report-fit', 'report-fit report-tight']) {
    const plan = layoutA4Pages(mode);
    if (plan.pagesHtml.length === 1) return plan;
  }
  return normal;
}

function layoutA4Pages(densityClass) {
  const m = window.currentMeeting;
  const audit = meetingAudit(m);
  const stage = document.createElement('div');
  stage.style.cssText = 'position:absolute;left:-10000px;top:0;width:794px;visibility:hidden;pointer-events:none';
  document.body.appendChild(stage);
  let sheet, body, heading, section, table, tbody;
  const pages = [];
  const header = reportHeader(m, window.brandProfile, audit.ready);
  function page() {
    sheet = document.createElement('div');
    sheet.className = 'a4-paper ' + densityClass;
    sheet.innerHTML = header + '<div class="report-body"></div><footer><span></span><span></span></footer>';
    stage.appendChild(sheet);
    pages.push(sheet);
    body = sheet.querySelector('.report-body');
    sheet.querySelector('footer span').textContent = [m.date, m.time, m.projectName || '工程名稱未填'].join('　');
    section = null;
  }
  const fits = () => body.scrollHeight <= body.clientHeight;
  function openTable(head) {
    section = document.createElement('section');
    section.innerHTML = head;
    table = section.querySelector('table');
    tbody = table.createTBody();
    body.appendChild(section);
    heading = head;
  }
  function appendRow(html) {
    const row = document.createElement('tr');
    row.innerHTML = html;
    tbody.appendChild(row);
    if (fits()) return;
    row.remove();
    if (!tbody.children.length) section.remove();
    page();
    openTable(heading);
    tbody.appendChild(row);
    if (!fits()) throw new Error('單列資料超過 A4 高度，請分段填寫。');
  }
  function columns(widths) {
    return '<colgroup>' + widths.map((w) => `<col style="width:${w}%">`).join('') + '</colgroup>';
  }
  function chunks(value, length = 126) {
    const parts = [];
    // Bound explicit newlines too, so narrow or unusually long entries cannot overflow.
    const chars = Array.from(
      String(value || '')
        .trim()
        .replace(/\s+/g, ' ')
    );
    for (let i = 0; i < chars.length; i += length) parts.push(chars.slice(i, i + length).join(''));
    return parts;
  }
  const text = (v) => escapeHtml(v || '—');
  try {
    page();
    openTable(`<table>${columns([13, 48, 12, 27])}</table>`);
    for (const [label, left, rightLabel, right] of [
      ['工程名稱', m.projectName, '會議時間', [m.date, m.time].join(' ')],
      [
        '作業地點',
        m.location,
        '現場天氣',
        (m.weather || '') + (m.weatherTemp != null && m.weatherTemp !== '' ? ' ' + m.weatherTemp + '°C' : ''),
      ],
      ['承攬廠商', m.contractor, '主持人', m.host],
      ['作業摘要', m.workSummary, '簽名筆數', m.signatures.length + ' 筆'],
    ]) {
      const l = chunks(left),
        r = chunks(right, 96);
      for (let i = 0; i < Math.max(1, l.length, r.length); i++)
        appendRow(
          `<th>${label}${i ? '（續）' : ''}</th><td>${text(l[i])}</td><th>${rightLabel}</th><td>${text(r[i])}</td>`
        );
    }
    // Fit each list independently so a wrapped measure never stretches the hazard next to it.
    const count = Math.max(m.hazards.length, m.measures.length);
    const density = count >= 15 ? 'density-ultra' : count >= 10 ? 'density-compact' : '';
    const riskTable = `<table class="report-risks ${density}">${columns([48, 52])}
      <thead><tr><th>【一、潛在危害因素告知】（共 ${m.hazards.length} 項）</th>
      <th>【二、危害防範與安全對策】（共 ${m.measures.length} 項）</th></tr></thead></table>`;
    function numbered(list) {
      const items = list.flatMap((v, i) =>
        chunks(v).map((part, k) => (k ? '（續）' : `<strong>${i + 1}.</strong> `) + escapeHtml(part))
      );
      return items.length ? items : ['無填寫項目'];
    }
    const lists = [numbered(m.hazards), numbered(m.measures)];
    const next = [0, 0];
    const hasMore = () => lists.some((items, col) => next[col] < items.length);
    while (hasMore()) {
      openTable(riskTable);
      const row = tbody.insertRow();
      const start = next.slice();
      lists.forEach((items, col) => {
        const cell = row.insertCell();
        while (next[col] < items.length) {
          const item = document.createElement('div');
          item.innerHTML = items[next[col]];
          cell.appendChild(item);
          if (!fits()) {
            item.remove();
            break;
          }
          next[col]++;
        }
      });
      if (next.every((index, col) => index === start[col])) {
        section.remove();
        if (!body.childElementCount) throw new Error('危害或對策超過 A4 高度，請分段填寫。');
      }
      if (hasMore()) page();
    }
    openTable(`<table>${columns([16, 84])}</table>`);
    const checks = DEFAULT_PRE_CHECKS.map(
      (item) => `${item}〔${{ ok: '已確認', na: '不適用' }[checkValue(m, item)] || '待確認'}〕`
    ).join('　');
    for (const [label, value] of [
      ['個人防護具', m.ppe.join('、')],
      ['勤前檢點', checks],
      ['現場叮嚀', m.notes],
    ]) {
      chunks(value || '—', 240).forEach((part, i) =>
        appendRow(`<th>${label}${i ? '（續）' : ''}</th><td>${text(part)}</td>`)
      );
    }
    if (m.photos.length) {
      for (let i = 0; i < m.photos.length; i += 2)
        appendRow(
          `<th>現場照片</th><td><div class="report-photos">${m.photos
            .slice(i, i + 2)
            .map((src) => (imageSource(src) ? `<img src="${imageSource(src)}" alt="">` : '照片格式錯誤'))
            .join('')}</div></td>`
        );
    }
    const labels = '<th>序</th><th>廠商／工種</th><th>姓名</th><th>親筆簽名</th><th>時間</th>';
    openTable(`<table class="report-signatures">${columns([4, 16, 10, 14, 6, 4, 16, 10, 14, 6])}
            <thead><tr><th colspan="10">三、本人已了解本次作業危害及防範對策，並承諾遵守　（共 ${m.signatures.length} 筆簽名）</th></tr>
            <tr>${labels + labels}</tr></thead></table>`);
    const half = (i) => {
      const s = m.signatures[i];
      if (!s) return '<td></td>'.repeat(5);
      const img = imageSource(s.signatureDataUrl);
      return `<td>${i + 1}</td><td>${text(s.contractor)}<small>${text(s.role)}</small></td><td>${text(s.name)}</td><td>${img ? `<img alt="" src="${img}">` : '缺少簽名'}</td><td>${text(s.time)}</td>`;
    };
    for (let i = 0; i < Math.max(2, m.signatures.length); i += 2) appendRow(half(i) + half(i + 1));
    openTable(
      `<table class="report-review">${columns([34, 33, 33])}<thead><tr><th>會議主持人／工安人員</th><th>工地主任／承攬商覆核</th><th>監造／業主核備</th></tr></thead></table>`
    );
    appendRow('<td>簽章／日期</td>'.repeat(3));
    pages.forEach(
      (p, i) => (p.querySelector('footer span:last-child').textContent = `第 ${i + 1} 頁，共 ${pages.length} 頁`)
    );
    return { pagesHtml: pages.map((p) => p.innerHTML), densityClass };
  } finally {
    stage.remove();
  }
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
      await Promise.all([...sheet.querySelectorAll('img')].map((img) => img.decode()));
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
  return `${m.docNo}_${project}_${meetingAudit(m).ready ? '會議紀錄' : '草稿'}.${ext}`;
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
