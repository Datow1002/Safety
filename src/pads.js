// Retain the individual strokes in CSS pixels and reproject them after rotation.
const padState = new WeakMap();
function paintStroke(ctx, stroke, start = 0) {
  const points = stroke.points;
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = stroke.width;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(...points[start]);
  for (let i = start + 1; i < points.length; ++i) ctx.lineTo(...points[i]);
  ctx.stroke();
}
function bindPad(canvas, hintId, color, markInk, fullscreen, expand) {
  if (padState.has(canvas)) return;
  const ctx = canvas.getContext('2d');
  const pad = { strokes: [], pointer: null, width: 0, height: 0, markInk, hint: byId(hintId) };
  padState.set(canvas, pad);
  function position(e) {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.isPrimary || pad.pointer != null) return;
    e.preventDefault();
    if (expand?.()) return;
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    resizeCanvasPreserveInk(canvas, ctx);
    canvas.setPointerCapture(e.pointerId);
    pad.pointer = e.pointerId;
    pad.strokes.push({ color: color(), width: fullscreen ? 4.2 : 3.2, points: [position(e)] });
  });
  const move = (e) => {
    if (pad.pointer !== e.pointerId) return;
    const stroke = pad.strokes.at(-1);
    const pt = position(e);
    const [x, y] = stroke.points.at(-1);
    if (Math.hypot(pt[0] - x, pt[1] - y) < 0.7) return;
    stroke.points.push(pt);
    paintStroke(ctx, stroke, stroke.points.length - 2);
    pad.hint.hidden = true;
    markInk(true);
  };
  const stop = (e) => {
    if (pad.pointer !== e.pointerId) return;
    if (e.type === 'pointerup') move(e);
    if (pad.strokes.at(-1)?.points.length === 1) pad.strokes.pop();
    pad.pointer = null;
  };
  canvas.addEventListener('pointermove', move);
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(event, stop);
  if (typeof ResizeObserver === 'function')
    new ResizeObserver(() => resizeCanvasPreserveInk(canvas, ctx)).observe(canvas);
  resizeCanvasPreserveInk(canvas, ctx);
}

function resizeCanvasPreserveInk(canvas, ctx) {
  const pad = padState.get(canvas);
  if (!pad || !ctx) return;
  const { width, height } = canvas.getBoundingClientRect();
  if (width < 10 || height < 10) return;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  if (pad.width === width && pad.height === height && dpr === pad.dpr) return;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (pad.strokes.length && pad.width && pad.height) {
    const scale = Math.min(width / pad.width, height / pad.height);
    const dx = (width - pad.width * scale) / 2,
      dy = (height - pad.height * scale) / 2;
    for (const stroke of pad.strokes) {
      stroke.points = stroke.points.map(([x, y]) => [x * scale + dx, y * scale + dy]);
      paintStroke(ctx, stroke);
    }
  }
  Object.assign(pad, { width, height, dpr });
}

function clearPad(canvas) {
  const pad = padState.get(canvas);
  if (!pad) return;
  pad.strokes = [];
  pad.pointer = null;
  pad.hint.hidden = false;
  pad.markInk(false);
  canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
}

function initSignatureCanvases() {
  inlineSigCanvas = byId('inlineSigCanvas');
  inlineSigCtx = inlineSigCanvas.getContext('2d');
  fsSigCanvas = byId('fullscreenSigCanvas');
  fsSigCtx = fsSigCanvas.getContext('2d');
  bindPad(
    inlineSigCanvas,
    'inlineSigPlaceholder',
    () => '#0f172a',
    (v) => (inlineHasInk = v),
    false,
    () => {
      if (!byId('tapToFullscreenToggle').checked) return false;
      openSoloFullscreenSignature();
      return true;
    }
  );
  bindPad(
    fsSigCanvas,
    'fsCanvasHint',
    () => window.fullscreenInkColor,
    (v) => (fsHasInk = v),
    true
  );
  byId('inlineSigPlaceholder').lastElementChild.textContent = '點一下展開全螢幕簽名板';
  byId('tapToFullscreenToggle').onchange = (e) => {
    byId('inlineSigPlaceholder').lastElementChild.textContent = e.target.checked
      ? '點一下展開全螢幕簽名板'
      : '請在此親筆簽名';
  };
}

function initGuestCanvas() {
  guestSigCanvas = byId('guestSigCanvas');
  guestSigCtx = guestSigCanvas.getContext('2d');
  bindPad(
    guestSigCanvas,
    'guestSigPlaceholder',
    () => '#0f172a',
    (v) => (guestHasInk = v),
    false,
    () => {
      if (!byId('guestTapToFullscreenToggle').checked) return false;
      openGuestFullscreenSignature();
      return true;
    }
  );
  byId('guestTapToFullscreenToggle').onchange = (e) => {
    byId('guestSigPlaceholder').lastElementChild.textContent = e.target.checked
      ? '點一下展開全螢幕簽名板'
      : '請在此親筆簽名';
  };
}
function initGuestFullscreenCanvas() {
  guestFsCanvas = byId('guestFullscreenSigCanvas');
  guestFsCtx = guestFsCanvas.getContext('2d');
  bindPad(
    guestFsCanvas,
    'guestFsCanvasHint',
    () => guestFsInkColor,
    (v) => (guestFsHasInk = v),
    true
  );
}
function clearInlineCanvas() {
  clearPad(inlineSigCanvas);
}
function clearFullscreenCanvas() {
  clearPad(fsSigCanvas);
}
function clearGuestCanvas() {
  clearPad(guestSigCanvas);
}
function clearGuestFullscreenCanvas() {
  clearPad(guestFsCanvas);
}

function confirmGuestFullscreenToPreview() {
  if (!guestFsHasInk) return showToast('請先手寫簽名。', 'error');
  const from = padState.get(guestFsCanvas);
  closeGuestFullscreenSignature();
  clearGuestCanvas();
  const to = padState.get(guestSigCanvas);
  Object.assign(to, { width: from.width, height: from.height, dpr: 0, strokes: structuredClone(from.strokes) });
  to.hint.hidden = true;
  guestHasInk = true;
  resizeCanvasPreserveInk(guestSigCanvas, guestSigCtx);
}

function resetViewportZoom() {
  if (document.body.classList.contains('lock-scroll')) syncFullscreenModalViewport();
}
function syncFullscreenModalViewport() {
  const vv = window.visualViewport;
  for (const [id, canvas, ctx] of [
    ['soloFullscreenModal', fsSigCanvas, fsSigCtx],
    ['guestFullscreenModal', guestFsCanvas, guestFsCtx],
  ]) {
    const modal = byId(id);
    if (modal.classList.contains('hidden')) continue;
    const height = Math.round(vv?.height || innerHeight);
    modal.classList.toggle('short-screen', height < 420);
    Object.assign(modal.style, {
      top: (vv?.offsetTop || 0) + 'px',
      left: (vv?.offsetLeft || 0) + 'px',
      width: Math.round(vv?.width || innerWidth) + 'px',
      height: height + 'px',
      bottom: 'auto',
      right: 'auto',
    });
    requestAnimationFrame(() => resizeCanvasPreserveInk(canvas, ctx));
  }
}

function submitLocalSignature(full, more, repeat = false) {
  const m = window.currentMeeting;
  const issue = meetingAudit(m).briefing;
  if (issue) {
    if (!full) jumpToAuditTarget(issue.key);
    return showToast('請先完成告知資料。' + issue.detail, 'error');
  }
  const name = byId(full ? 'fsSignerName' : 'signerNameInput').value.trim();
  const contractor = byId(full ? 'fsSignerContractor' : 'signerContractorInput').value.trim() || m.contractor;
  const role = byId('signerRoleInput').value.trim() || '施工人員';
  if (!name) return showToast('請輸入或點選姓名。', 'error');
  if (!(full ? fsHasInk : inlineHasInk)) return showToast('請先在白色簽名板親筆簽名。', 'error');
  const cropped = cropSignatureCanvasToDataUrl(full ? fsSigCanvas : inlineSigCanvas);
  if (!cropped) return showToast('無法辨識筆跡，請重簽。', 'error');
  if (!repeat && m.signatures.some((s) => workerKey(s) === workerKey({ name, contractor }))) {
    openConfirmDialog('確認重複簽到', `${contractor} 的「${name}」已有簽名，仍要新增一筆嗎？`, () => {
      if (window.currentMeeting === m) submitLocalSignature(full, more, true);
    });
    return;
  }
  byId('signerNameInput').value = byId('fsSignerName').value = '';
  byId('signerRoleInput').value = '施工人員';
  byId('signerContractorInput').value = byId('fsSignerContractor').value = m.contractor;
  clearInlineCanvas();
  clearFullscreenCanvas();
  commitWorkerSignature(name, contractor, role, cropped);
  saveDraftUiState();
  byId('fsSignedCountLabel').textContent = '已簽 ' + m.signatures.length + ' 人';
  renderFullscreenRosterStrip();
  if (full && !more) closeSoloFullscreenSignature();
  showToast(`已加入 ${name} 的簽名${more ? '，請下一位簽名' : ''}`, 'success');
}
function submitInlineSignature() {
  submitLocalSignature(false, false);
}
function submitFullscreenSignature(more) {
  submitLocalSignature(true, more);
}
