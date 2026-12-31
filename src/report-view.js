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
  if(window.isPcSplitMode){
    if(workbenchDocumentPreviewActive())refreshWorkbenchDocumentPreview();
    else if(window.activeTab===5){resetWorkbenchDocumentPreview();byId('pcSplitPreviewMount')?.replaceChildren();if(byId('btnPcSplitUploadDrivePdf'))byId('btnPcSplitUploadDrivePdf').style.display='none';}
    else {resetWorkbenchDocumentPreview();renderA4PagesIntoMount(document.getElementById('pcSplitPreviewMount'),plan);}
  }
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
  if (byId('archiveViewer')?.open) scaleTarget('archiveScale', 'archiveSheet');
  if(window.isPcSplitMode){if(workbenchDocumentPreviewActive())fitLivePreviewMount(byId('pcSplitPreviewMount'));else scaleTarget('pcSplitScaleWrapper','pcSplitPreviewMount');}
}

async function exportAndUploadPdfToDrive() {
  if (typeof window.isFreePlanActive === 'function' && window.isFreePlanActive()) {
    showToast('免費版不包含 Google 雲端硬碟歸檔，請升級專業版 Pro 或企業版。', 'warning');
    return;
  }
  const audit = meetingAudit(window.currentMeeting);
  if (audit.needsCheck) return showToast('同名簽名尚待核對，請先確認名冊與簽名紀錄。', 'warning');
  if (!audit.ready) {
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

  if (window.__tbmUploadingDrivePdf) return;
  window.__tbmUploadingDrivePdf = true;
  const btns = ['btnUploadDrivePdf', 'btnPcSplitUploadDrivePdf']
    .map((id) => document.getElementById(id))
    .filter(Boolean);
  btns.forEach((b) => { b.disabled = true; });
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
    window.__tbmUploadingDrivePdf = false;
    btns.forEach((b) => { b.disabled = false; });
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
let cachedSharePdf = { rev: '', blob: null };
async function getOrBuildPdfBlob(snapshot = null) {
  const m = snapshot || window.currentMeeting;
  const rev = typeof computePdfArchiveRevision === 'function' ? computePdfArchiveRevision(m) : '';
  if (rev && cachedSharePdf.rev === rev && cachedSharePdf.blob) return cachedSharePdf.blob;
  const blob = await generateSinglePagePdfBlob(m);
  if (rev) cachedSharePdf = { rev, blob };
  return blob;
}

async function sharePdfWithSystemSheet() {
  const btn = document.getElementById('btnSharePdfNative');
  if (btn) btn.disabled = true;
  showToast('⏳ 正在準備 A4 PDF 分享檔...', 'info');
  try {
    const filename = buildExportFilename('pdf');
    const pdfBlob = await getOrBuildPdfBlob();
    showToast(await shareOrDownloadPdf(pdfBlob, filename), 'info');
  } catch (e) {
    if (e?.name !== 'AbortError') showToast('分享失敗：' + (e.message || e), 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}
window.sharePdfWithSystemSheet = sharePdfWithSystemSheet;

async function shareOrDownloadPdf(blob, filename) {
  if (typeof File === 'function' && navigator.canShare && typeof navigator.share === 'function') {
    const files = [new File([blob], filename, {type:'application/pdf'})];
    if (navigator.canShare({files})) {
      try {
        await navigator.share({title:filename.replace(/\.pdf$/i,''), files});
        return '已開啟系統分享選單';
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
        triggerBlobDownload(blob, filename);
        return '系統分享遭瀏覽器限制（可再點一次直接分享），已自動改為下載 A4 PDF。';
      }
    }
  }
  triggerBlobDownload(blob,filename);
  return '此裝置不支援直接分享檔案，已改為下載 A4 PDF。';
}

// Archive snapshots never become the active meeting, including during export.
let archiveView = null;
function clearArchiveView() {
  archiveView = null;
  byId('archiveSheet').innerHTML = '';
  byId('archiveName').textContent = '';
  byId('archiveNotice').textContent = '';
}

function closeArchiveViewer() {
  const dialog = byId('archiveViewer');
  if (!dialog?.open) return;
  dialog.close();
  clearArchiveView();
}
window.closeArchiveViewer = closeArchiveViewer;

function openArchiveViewer(snapshot) {
  const dialog = byId('archiveViewer');
  try {
    const plan = buildA4PagesPlan(snapshot);
    renderA4PagesIntoMount(byId('archiveSheet'),plan);
    byId('archiveName').textContent = [snapshot.projectName, formatDisplayDocNo(snapshot.docNo)].filter(Boolean).join(' ｜ ');
    byId('archiveNotice').textContent = '';
    archiveView = {snapshot, busy:false};
    dialog.onclose = () => { if (!dialog.open) clearArchiveView(); };
    if (!dialog.open) dialog.showModal();
    byId('archiveScroll').scrollTop = 0;
    requestAnimationFrame(fitA4PreviewToScreen);
  } catch {
    closeArchiveViewer();
    clearArchiveView();
    showToast('無法顯示這份紀錄，請確認檔案內容。','error');
  }
}
window.addEventListener('resize', () => {
  if (archiveView) requestAnimationFrame(fitA4PreviewToScreen);
});

async function exportArchiveView(kind) {
  const view = archiveView;
  const active = () => archiveView === view && byId('archiveViewer').open;
  if (!view || view.busy || !active()) return;
  view.busy = true;
  const notice = byId('archiveNotice');
  notice.textContent = '正在準備檔案…';
  try {
    if (kind === 'png') {
      await downloadReportPng(view.snapshot, active, msg => { if (active()) notice.textContent = msg; });
      return;
    }
    const filename = buildExportFilename('pdf',view.snapshot);
    const blob = await getOrBuildPdfBlob(view.snapshot);
    if (!active()) return;
    if (kind === 'share') {
      const result = await shareOrDownloadPdf(blob,filename);
      if (active()) notice.textContent = result;
    } else {
      triggerBlobDownload(blob,filename);
      notice.textContent = '已產生 PDF，請確認下載。';
    }
  } catch (err) {
    if (active()) notice.textContent = err?.name === 'AbortError' ? '' : '匯出失敗，請重試。' + err.message;
  } finally {
    view.busy = false;
  }
}
