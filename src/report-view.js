function renderA4PagesIntoMount(mountEl, plan) {
  if (!mountEl) return;
  mountEl.className = 'a4-pages-stack';
  mountEl.innerHTML = plan.pagesHtml
    .map((inner) => `<div class="a4-paper ${plan.densityClass}">${inner}</div>`)
    .join('');
}

function renderA4Report() {
  const plan = buildA4PagesPlan();
  renderA4PagesIntoMount(document.getElementById('a4ReportSheet'), plan);
  if (window.isPcSplitMode) renderA4PagesIntoMount(document.getElementById('pcSplitPreviewMount'), plan);
  renderAuditChecklist();
  requestAnimationFrame(fitA4PreviewToScreen);
}

function fitA4PreviewToScreen() {
  const scaleTarget = (wrapperId, sheetId) => {
    const wrapper = document.getElementById(wrapperId);
    const sheet = document.getElementById(sheetId);
    if (!wrapper || !sheet || wrapper.clientWidth < 50) return;
    const availW = Math.max(200, wrapper.clientWidth - 8);
    const scale = Math.min(1, availW / 794);
    const pageCount = Math.max(1, sheet.querySelectorAll('.a4-paper').length);
    const totalUnscaledH = 1123 * pageCount + (pageCount - 1) * 16;
    sheet.style.transformOrigin = 'top center';
    sheet.style.transform = `scale(${scale})`;
    wrapper.style.height = `${Math.ceil(totalUnscaledH * scale) + 16}px`;
  };
  scaleTarget('a4ReportScaleWrapper', 'a4ReportSheet');
  if (window.isPcSplitMode) scaleTarget('pcSplitScaleWrapper', 'pcSplitPreviewMount');
}

async function exportAndUploadPdfToDrive() {
  if (typeof window.isFreePlanActive === 'function' && window.isFreePlanActive()) {
    showToast('免費版不包含 Google 雲端硬碟歸檔，請升級專業版 Pro 或企業版。', 'warning');
    return;
  }
  if (!meetingAudit(window.currentMeeting).ready) {
    showToast('尚缺資料，請先補齊。仍可下載 PDF 或列印，報表會標示目前狀態。', 'error');
    return;
  }
  if (
    !isPersonalDriveConnected() &&
    !isGasNativeMode() &&
    getConfiguredOAuthClientId() &&
    window.location.protocol !== 'file:'
  ) {
    window._pendingCloudDoc = window.currentMeeting.docNo;
    window._pendingCloudAction = 'uploadPdf';
    showToast('🔐 請完成 Google 登入，登入後將自動歸檔 PDF', 'info');
    signInWithGoogleAccount(false);
    return;
  }

  const btn = document.getElementById('btnUploadDrivePdf');
  if (btn) btn.disabled = true;
  showToast('⏳ 正在產出 A4 PDF...', 'info');
  try {
    const meeting = window.currentMeeting;
    const stamp = computePdfArchiveRevision(meeting);
    const filename = buildExportFilename('pdf');
    const pdfBlob = await generateSinglePagePdfBlob();
    if (meeting !== window.currentMeeting || stamp !== computePdfArchiveRevision(meeting))
      throw Error('會議內容有變更，請重新確認報表。');
    if (isPersonalDriveConnected()) {
      await uploadPdfToPersonalDriveOAuth(pdfBlob, filename);
      const synced=await syncDatabaseToCloud(true);
      if (!synced) return showToast('PDF 已上傳，會議資料同步未確認。請保留本機紀錄並核對雲端版本。','error');
      await listPersonalDrivePdfFiles();
      showToast(`☁️ 已歸檔至您的個人 Google 雲端硬碟：${filename}`, 'success');
      return;
    }
    if (isGasNativeMode()) {
      await callGasNativeServer('uploadPersonalPdf', { filename, base64: await blobToBase64(pdfBlob) });
      const synced=await syncDatabaseToCloud(true);
      if (!synced) return showToast('PDF 已上傳，會議資料同步未確認。請保留本機紀錄並核對雲端版本。','error');
      showToast(`☁️ 已歸檔至個人雲端硬碟：${filename}`, 'success');
      return;
    }
    triggerBlobDownload(pdfBlob, filename);
    showToast('已下載 A4 PDF！', 'info');
  } catch (e) {
    if (e.name !== 'AbortError') showToast('上傳發生異常：' + (e.message || e), 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onloadend = () => resolve(String(r.result).split(',')[1]);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}
async function sharePdfWithSystemSheet() {
  const btn = document.getElementById('btnSharePdfNative');
  if (btn) btn.disabled = true;
  showToast('⏳ 正在準備 A4 PDF 分享檔...', 'info');
  try {
    const filename = buildExportFilename('pdf');
    const pdfBlob = await generateSinglePagePdfBlob();
    const pdfFile = new File([pdfBlob], filename, { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [pdfFile] }) && typeof navigator.share === 'function') {
      await navigator.share({
        title: filename.replace(/\.pdf$/i, ''),
        files: [pdfFile],
      });
      showToast('已開啟系統分享選單', 'success');
      return;
    }
    triggerBlobDownload(pdfBlob, filename);
    showToast('此裝置不支援直接分享檔案，已改為下載 A4 PDF。', 'info');
  } catch (e) {
    if (e?.name !== 'AbortError') showToast('分享失敗：' + (e.message || e), 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}
window.sharePdfWithSystemSheet = sharePdfWithSystemSheet;
