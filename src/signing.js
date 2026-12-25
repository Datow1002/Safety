// SIGNATURE ENGINE
// =========================================================================
let inlineSigCanvas, inlineSigCtx, fsSigCanvas, fsSigCtx;
let inlineHasInk = false,
  fsHasInk = false;

function setFullscreenInkColor(color) {
  window.fullscreenInkColor = color;
  document.getElementById('inkBtnBlack').classList.toggle('border-amber-400', color === '#0f172a');
  document.getElementById('inkBtnBlack').classList.toggle('border-slate-600', color !== '#0f172a');
  document.getElementById('inkBtnBlue').classList.toggle('border-amber-400', color === '#1d4ed8');
  document.getElementById('inkBtnBlue').classList.toggle('border-slate-600', color !== '#1d4ed8');
}

function cropSignatureCanvasToDataUrl(canvas) {
  if (!canvas || !canvas.width || !canvas.height) return null;
  const w = canvas.width,
    h = canvas.height;
  const imgData = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  let minX = w,
    minY = h,
    maxX = 0,
    maxY = 0,
    found = false;
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      if (imgData[(y * w + x) * 4 + 3] > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        found = true;
      }
    }
  }
  if (!found) return null;
  const pad = 16;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(w, maxX + pad);
  maxY = Math.min(h, maxY + pad);
  const cw = Math.max(10, maxX - minX),
    ch = Math.max(10, maxY - minY);
  const out = document.createElement('canvas');
  out.width = cw;
  out.height = ch;
  out.getContext('2d').drawImage(canvas, minX, minY, cw, ch, 0, 0, cw, ch);
  return out.toDataURL('image/png');
}

function lockBodyScroll() {
  if (document.body.classList.contains('lock-scroll')) return;
  window._savedScrollY = window.scrollY || 0;
  document.documentElement.classList.add('lock-scroll');
  document.body.classList.add('lock-scroll');
}

function unlockBodyScroll() {
  document.documentElement.classList.remove('lock-scroll');
  document.body.classList.remove('lock-scroll');
  if (typeof window._savedScrollY === 'number') {
    window.scrollTo(0, window._savedScrollY);
  }
}

function openSoloFullscreenSignature() {
  if (document.activeElement?.blur) document.activeElement.blur();
  resetViewportZoom();
  const modal = document.getElementById('soloFullscreenModal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  lockBodyScroll();
  const issue = meetingAudit(window.currentMeeting).briefing;
  byId('fsContext').nextElementSibling.textContent = issue
    ? '資料未齊，僅可試寫。' + issue.detail
    : '簽名表示已了解本次危害與防範對策';
  document.getElementById('fsSignerName').value = document.getElementById('signerNameInput').value;
  document.getElementById('fsSignerContractor').value =
    document.getElementById('signerContractorInput').value || window.currentMeeting.contractor || '';
  document.getElementById('fsSignedCountLabel').textContent =
    `已簽 ${meetingAttendance(window.currentMeeting).people} 人`;
  renderFullscreenRosterStrip();
  syncFullscreenModalViewport();
  requestAnimationFrame(() => {
    resizeCanvasPreserveInk(fsSigCanvas, fsSigCtx);
    clearFullscreenCanvas();
  });
}

function closeSoloFullscreenSignature() {
  const modal = document.getElementById('soloFullscreenModal');
  if (!modal || modal.classList.contains('hidden')) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  modal.style.top = '';
  modal.style.left = '';
  modal.style.width = '';
  modal.style.height = '';
  unlockBodyScroll();
  resetViewportZoom();
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
}

function toggleBrowserFullscreen() {
  const el = document.getElementById('soloFullscreenModal');
  if (!el.requestFullscreen) return showToast('目前已使用全視窗簽名。');
  if (!document.fullscreenElement)
    document.documentElement.requestFullscreen().catch(() => showToast('目前已使用全視窗簽名。'));
  else document.exitFullscreen?.().catch(() => {});
}

function commitWorkerSignature(name, contractor, role, sigDataUrl) {
  window.currentMeeting.isDefaultUnmodified = false;
  autoRememberWorker({name, contractor:contractor || window.currentMeeting.contractor || '', role:role || '施工人員'});
  const matches=window.workerRoster.filter(w=>workerKey(w)===workerKey({name,contractor}));
  const selected=matches.length===1 ? matches[0] : matches.find(w=>w.workerId===window.selectedSignerId);
  window.currentMeeting.signatures.push({
    workerId:selected?.workerId || '',
    id: 'sig_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    name,
    contractor: contractor || window.currentMeeting.contractor || '-',
    role: role || '施工人員',
    time: getLocalTimeString(),
    signatureDataUrl: sigDataUrl,
  });
  renderRosterChips();
  renderSignedWorkersList();
  const fsCountEl = document.getElementById('fsSignedCountLabel');
  if (fsCountEl) {
    fsCountEl.textContent = `已簽 ${meetingAttendance(window.currentMeeting).people} 人`;
    if (typeof flashFieldAttention === 'function') flashFieldAttention(fsCountEl);
  }
  return persistAllStateImmediately(true);
}

function selectWorkerForSigning(idx, inFullscreen = false) {
  if (window.localSigningBusy) return;
  const w = window.workerRoster[idx];
  if (!w) return;
  window.selectedSignerId=w.workerId;
  clearFullscreenCanvas();
  clearInlineCanvas();
  const c = w.contractor || window.currentMeeting.contractor || '';
  document.getElementById('signerNameInput').value = w.name;
  document.getElementById('signerContractorInput').value = c;
  document.getElementById('signerRoleInput').value = w.role || '施工人員';
  if (inFullscreen) {
    document.getElementById('fsSignerName').value = w.name;
    document.getElementById('fsSignerContractor').value = c;
  }
  saveDraftUiState();
}

window.activeRosterContractorFilter = '__ALL__';
window.editingRosterIdx = -1;

function setGuestFsInkColor(color) {
  guestFsInkColor = color;
  const blackBtn = document.getElementById('guestInkBtnBlack');
  const blueBtn = document.getElementById('guestInkBtnBlue');
  if (blackBtn) {
    blackBtn.classList.toggle('border-amber-400', color === '#0f172a');
    blackBtn.classList.toggle('border-slate-600', color !== '#0f172a');
  }
  if (blueBtn) {
    blueBtn.classList.toggle('border-amber-400', color === '#1d4ed8');
    blueBtn.classList.toggle('border-slate-600', color !== '#1d4ed8');
  }
}

function openGuestFullscreenSignature() {
  if (!byId('guestRead').checked) {
    byId('guestRead').scrollIntoView({ block: 'center' });
    return showToast('請先確認已了解本次危害與防範對策。', 'error');
  }
  if (document.activeElement?.blur) document.activeElement.blur();
  resetViewportZoom();
  initGuestFullscreenCanvas();
  const modal = document.getElementById('guestFullscreenModal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  lockBodyScroll();
  document.getElementById('guestFsSignerName').value = document.getElementById('guestInputName').value || '';
  syncFullscreenModalViewport();
  requestAnimationFrame(() => {
    syncFullscreenModalViewport();
    resizeCanvasPreserveInk(guestFsCanvas, guestFsCtx);
    clearGuestFullscreenCanvas();
  });
  setTimeout(() => {
    syncFullscreenModalViewport();
  }, 220);
}
function closeGuestFullscreenSignature() {
  if (byId('guestFullscreenModal').classList.contains('hidden')) return;
  try {
    const modal = document.getElementById('guestFullscreenModal');
    const v = document.getElementById('guestFsSignerName')?.value.trim();
    const inp = document.getElementById('guestInputName');
    if (v && inp) inp.value = v;
    if (modal) {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
      modal.style.top = '';
      modal.style.left = '';
      modal.style.right = '';
      modal.style.bottom = '';
      modal.style.width = '';
      modal.style.height = '';
    }
  } finally {
    unlockBodyScroll();
    resetViewportZoom();
  }
}

async function submitGuestFromFullscreen() {
  const v = document.getElementById('guestFsSignerName')?.value.trim();
  document.getElementById('guestInputName').value = v;
  await submitGuestSignature(guestFsCanvas);
}
