// Retain the individual strokes in CSS pixels and reproject them after rotation.
const padState = new WeakMap();
function paintDot(ctx, stroke, pt) {
  ctx.fillStyle = stroke.color;
  ctx.beginPath();
  ctx.arc(pt[0], pt[1], stroke.width / 2, 0, Math.PI * 2);
  ctx.fill();
}
function paintStroke(ctx, stroke) {
  const points = stroke.points;
  if (!points.length) return;
  if (points.length === 1) {
    paintDot(ctx, stroke, points[0]);
    return;
  }
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = stroke.width;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  if (points.length === 2) {
    ctx.lineTo(points[1][0], points[1][1]);
  } else {
    for (let i = 1; i < points.length - 1; ++i) {
      const mx = (points[i][0] + points[i + 1][0]) / 2;
      const my = (points[i][1] + points[i + 1][1]) / 2;
      ctx.quadraticCurveTo(points[i][0], points[i][1], mx, my);
    }
    const last = points[points.length - 1];
    ctx.lineTo(last[0], last[1]);
  }
  ctx.stroke();
}
function paintStrokeSegment(ctx, stroke) {
  const points = stroke.points;
  const n = points.length;
  if (n < 2) return;
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = stroke.width;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  if (n === 2) {
    const p0 = points[0],
      p1 = points[1];
    ctx.moveTo(p0[0], p0[1]);
    ctx.lineTo((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2);
  } else {
    const p0 = points[n - 3],
      p1 = points[n - 2],
      p2 = points[n - 1];
    ctx.moveTo((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2);
    ctx.quadraticCurveTo(p1[0], p1[1], (p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2);
  }
  ctx.stroke();
}
function paintStrokeTail(ctx, stroke) {
  const points = stroke.points;
  const n = points.length;
  if (n < 2) return;
  const prev = points[n - 2],
    last = points[n - 1];
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = stroke.width;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo((prev[0] + last[0]) / 2, (prev[1] + last[1]) / 2);
  ctx.lineTo(last[0], last[1]);
  ctx.stroke();
}
function redrawPad(canvas, ctx, pad) {
  ctx.clearRect(0, 0, pad.width || canvas.width, pad.height || canvas.height);
  for (const stroke of pad.strokes) paintStroke(ctx, stroke);
  const hasInk = pad.strokes.length > 0;
  pad.hint.hidden = hasInk;
  pad.markInk(hasInk);
}
function bindPad(canvas, hintId, color, markInk, fullscreen, expand) {
  if (padState.has(canvas)) return;
  const ctx = canvas.getContext('2d');
  const pad = {
    strokes: [],
    revision: 0,
    pointer: null,
    pointerType: null,
    pointerStartAt: 0,
    width: 0,
    height: 0,
    dpr: 0,
    rect: null,
    markInk,
    hint: byId(hintId),
  };
  padState.set(canvas, pad);
  function position(e) {
    const r = pad.rect || (pad.rect = canvas.getBoundingClientRect());
    return [e.clientX - r.left, e.clientY - r.top];
  }
  function appendPoint(pt) {
    const stroke = pad.strokes.at(-1);
    if (!stroke) return;
    const [x, y] = stroke.points.at(-1);
    if (Math.hypot(pt[0] - x, pt[1] - y) < 0.3) return;
    stroke.points.push(pt);
    pad.revision++;
    paintStrokeSegment(ctx, stroke);
    pad.hint.hidden = true;
    markInk(true);
  }
  // Prevent iPadOS Safari Scribble / scroll gestures from stealing Apple Pencil strokes.
  const preventTouch = (e) => e.preventDefault();
  canvas.addEventListener('touchstart', preventTouch, { passive: false });
  canvas.addEventListener('touchmove', preventTouch, { passive: false });
  canvas.addEventListener('pointerdown', (e) => {
    const isPen = e.pointerType === 'pen';
    if (!isPen && (e.button !== 0 || !e.isPrimary)) return;
    if (pad.pointer != null) {
      // Palm rejection: let Apple Pencil preempt an active touch contact.
      if (isPen && pad.pointerType === 'touch') {
        const last = pad.strokes.at(-1);
        if (last && Date.now() - pad.pointerStartAt < 400 && last.points.length <= 8) {
          pad.strokes.pop();
          redrawPad(canvas, ctx, pad);
        }
        try {
          canvas.releasePointerCapture(pad.pointer);
        } catch {}
        pad.pointer = null;
        pad.pointerType = null;
      } else {
        return;
      }
    }
    e.preventDefault();
    if (expand?.()) return;
    if (canvas===guestSigCanvas || canvas===guestFsCanvas) hideOfflineCode();
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    const rect = canvas.getBoundingClientRect();
    pad.rect = rect;
    resizeCanvasPreserveInk(canvas, ctx, rect);
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {}
    pad.pointer = e.pointerId;
    pad.pointerType = e.pointerType || 'mouse';
    pad.pointerStartAt = Date.now();
    const startPt = position(e);
    pad.revision++;
    pad.strokes.push({
      color: color(),
      width: fullscreen ? 4.2 : 3.2,
      points: [startPt],
      basePoints: [[startPt[0], startPt[1]]],
      baseW: pad.width || rect.width,
      baseH: pad.height || rect.height,
    });
  });
  const toBasePoint = (pt, s) => {
    if (pad.width && pad.height && s.baseW && s.baseH && (pad.width !== s.baseW || pad.height !== s.baseH)) {
      const scale = Math.min(pad.width / s.baseW, pad.height / s.baseH) || 1;
      const dx = (pad.width - s.baseW * scale) / 2;
      const dy = (pad.height - s.baseH * scale) / 2;
      return [(pt[0] - dx) / scale, (pt[1] - dy) / scale];
    }
    return [pt[0], pt[1]];
  };
  const move = (e) => {
    if (pad.pointer !== e.pointerId) return;
    if (e.cancelable) e.preventDefault();
    const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : null;
    if (events && events.length) {
      for (const ev of events) {
        const pt = position(ev);
        const before = pad.strokes.at(-1)?.points.length || 0;
        appendPoint(pt);
        const s = pad.strokes.at(-1);
        if (s && s.points.length > before) s.basePoints.push(toBasePoint(pt, s));
      }
    } else {
      const pt = position(e);
      const before = pad.strokes.at(-1)?.points.length || 0;
      appendPoint(pt);
      const s = pad.strokes.at(-1);
      if (s && s.points.length > before) s.basePoints.push(toBasePoint(pt, s));
    }
  };
  const stop = (e) => {
    if (pad.pointer !== e.pointerId) return;
    if (e.type === 'pointerup') move(e);
    const stroke = pad.strokes.at(-1);
    if (stroke) {
      if (stroke.points.length === 1) {
        if (e.type === 'pointercancel') {
          pad.strokes.pop();
        } else {
          paintDot(ctx, stroke, stroke.points[0]);
          pad.hint.hidden = true;
          markInk(true);
        }
      } else {
        paintStrokeTail(ctx, stroke);
      }
    }
    pad.pointer = null;
    pad.pointerType = null;
    pad.pointerStartAt = 0;
  };
  canvas.addEventListener('pointermove', move);
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(event, stop);
  if (typeof ResizeObserver === 'function') {
    pad.observer = new ResizeObserver(() => resizeCanvasPreserveInk(canvas, ctx));
    pad.observer.observe(canvas);
  }
  resizeCanvasPreserveInk(canvas, ctx);
  if (canvas.closest('.permit-sign')) bindFieldSignatureExpansion(canvas, color);
}

function resizeCanvasPreserveInk(canvas, ctx, preRect) {
  const pad = padState.get(canvas);
  if (!pad || !ctx) return;
  const rect = preRect || canvas.getBoundingClientRect();
  const { width, height } = rect;
  if (width < 10 || height < 10) return;
  pad.rect = rect;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  if (pad.width === width && pad.height === height && dpr === pad.dpr) return;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (pad.strokes.length) {
    for (const stroke of pad.strokes) {
      const bw = stroke.baseW || pad.width || width;
      const bh = stroke.baseH || pad.height || height;
      const src = stroke.basePoints || stroke.points;
      const scale = Math.min(width / bw, height / bh);
      const dx = (width - bw * scale) / 2,
        dy = (height - bh * scale) / 2;
      stroke.points = src.map(([x, y]) => [x * scale + dx, y * scale + dy]);
      paintStroke(ctx, stroke);
    }
  }
  Object.assign(pad, { width, height, dpr });
}

function clearPad(canvas) {
  const pad = padState.get(canvas);
  if (!pad) return;
  pad.strokes = [];
  pad.revision++;
  pad.pointer = null;
  pad.pointerType = null;
  pad.pointerStartAt = 0;
  pad.hint.hidden = false;
  pad.markInk(false);
  canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
}

// All embedded document signature fields use one isolated full-viewport editor.
let fieldSignatureDialog = null;
function fitFieldSignature(strokes, width, height) {
  const points=strokes.flatMap(stroke=>stroke.points);
  if(!points.length)return [];
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const [x,y] of points){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);}
  const bw=Math.max(x1-x0,8),bh=Math.max(y1-y0,8);
  const padding=Math.min(20,width*.07,height*.12);
  const scale=Math.min((width-padding*2)/bw,(height-padding*2)/bh,3);
  const dx=(width-(x1-x0)*scale)/2,dy=(height-(y1-y0)*scale)/2;
  return strokes.map(s=>{
    const ps=s.points.map(([x,y])=>[(x-x0)*scale+dx,(y-y0)*scale+dy]);
    return {color:s.color,width:Math.max(1.6,Math.min(4.5,s.width*scale)),
      points:ps,basePoints:ps.map(p=>p.slice()),baseW:width,baseH:height};
  });
}
function bindFieldSignatureExpansion(canvas, color) {
  const section=canvas.closest('.permit-sign');
  if(!section||section.querySelector('[data-expand-signature]'))return;
  const button=document.createElement('button');
  button.type='button';button.className='permit-action field-sign-expand';button.dataset.expandSignature='';
  button.textContent='全螢幕簽名';
  button.setAttribute('aria-label', (canvas.getAttribute('aria-label')||'親筆簽名')+'｜全螢幕簽名');
  button.onclick=()=>openFieldSignatureExpansion(canvas,color,button);
  canvas.before(button);
}
function openFieldSignatureExpansion(target,color,opener) {
  const source=padState.get(target),parentDialog=target.closest('dialog'),form=target.closest('form');
  const visible=()=>{
    if(!target.isConnected||target.hidden||target.closest('[inert],[hidden]')||(parentDialog&&!parentDialog.open))return false;
    const rect=target.getBoundingClientRect();
    return rect.width>10&&rect.height>10;
  };
  if(fieldSignatureDialog||!source||!visible()||source.pointer!=null)return;
  const sourceCtx=target.getContext('2d');
  resizeCanvasPreserveInk(target,sourceCtx);
  const originalRev=source.revision;
  let invalid=false;
  const invalidate=()=>{invalid=true;};
  // The underlying form is blocked while the editor is open; also reject
  // programmatic changes to the form or target while awaiting confirmation.
  form?.addEventListener('input',invalidate);
  form?.addEventListener('change',invalidate);
  document.activeElement?.blur?.();
  const modal=document.createElement('dialog');
  modal.className='field-sign-fullscreen';
  modal.setAttribute('aria-labelledby','fieldSignatureTitle');
  modal.innerHTML='<div class="field-sign-header"><div><small>全螢幕簽名</small><h2 id="fieldSignatureTitle"></h2></div><button type="button" class="permit-action" data-field-sign-cancel>取消</button></div>'+
    '<div class="field-sign-paper"><canvas id="fieldFullscreenSigCanvas" aria-label="放大簽名畫布"></canvas><p id="fieldFullscreenSigHint">請在此親筆簽名</p></div>'+
    '<p class="field-sign-help">確認後返回原簽名欄，尚未送出或儲存單據。</p>'+
    '<div class="field-sign-footer"><button type="button" class="permit-action" data-field-sign-clear>清除重寫</button><button type="button" class="permit-action primary" data-field-sign-confirm disabled>使用簽名</button></div>';
  modal.querySelector('h2').textContent=target.getAttribute('aria-label')||'親筆簽名';
  const canvas=modal.querySelector('canvas'),confirmButton=modal.querySelector('[data-field-sign-confirm]');
  const ctx=canvas.getContext('2d');
  fieldSignatureDialog=modal;document.body.appendChild(modal);
  const viewport=window.visualViewport;
  const resize=()=>{
    if(!modal.isConnected||!modal.open)return;
    const w=Math.round(viewport?.width||innerWidth),h=Math.round(viewport?.height||innerHeight);
    Object.assign(modal.style,{left:(viewport?.offsetLeft||0)+'px',top:(viewport?.offsetTop||0)+'px',width:w+'px',height:h+'px'});
    resizeCanvasPreserveInk(canvas,ctx);
  };
  const cleanup=()=>{
    window.removeEventListener('resize',resize);
    viewport?.removeEventListener('resize',resize);viewport?.removeEventListener('scroll',resize);
    form?.removeEventListener('input',invalidate);form?.removeEventListener('change',invalidate);
    padState.get(canvas)?.observer?.disconnect();
    padState.delete(canvas);
    if(fieldSignatureDialog===modal)fieldSignatureDialog=null;
    modal.remove();
    if(visible())opener.focus({preventScroll:true});
  };
  modal.addEventListener('close',cleanup,{once:true});
  modal.querySelector('[data-field-sign-cancel]').onclick=()=>modal.close();
  modal.querySelector('[data-field-sign-clear]').onclick=()=>clearPad(canvas);
  try {
    modal.showModal();resize();
    bindPad(canvas,'fieldFullscreenSigHint',color,v=>{confirmButton.disabled=!v;},true);
    const editor=padState.get(canvas);
    if(source.strokes.length&&editor.width>10&&editor.height>10){
      editor.strokes=fitFieldSignature(source.strokes,editor.width,editor.height);
      redrawPad(canvas,ctx,editor);
    }
    window.addEventListener('resize',resize);
    viewport?.addEventListener('resize',resize);viewport?.addEventListener('scroll',resize);
    confirmButton.onclick=()=>{
      if(!editor.strokes.length||editor.pointer!=null)return;
      if(invalid||!visible()||padState.get(target)!==source||source.revision!==originalRev){
        modal.close();showToast('原簽名欄或資料已變更，請重新親簽。','warning');return;
      }
      resizeCanvasPreserveInk(target,sourceCtx);
      if(source.width<10||source.height<10){modal.close();showToast('原簽名欄已關閉，請重新開啟。','warning');return;}
      const strokes=fitFieldSignature(editor.strokes,source.width,source.height);
      if(!strokes.length)return;
      source.strokes=strokes;source.revision++;
      redrawPad(target,sourceCtx,source);
      modal.close();
    };
  } catch(e) {
    if(modal.open)modal.close();else cleanup();
    showToast('無法展開簽名板，仍可在原欄位簽名。','warning');
  }
}

function resetSignerIdentity(e) {
  const hadSelected = !!window.selectedSignerId;
  window.selectedSignerId = '';
  const targetId = e?.target?.id || '';
  if (hadSelected && (targetId === 'signerNameInput' || targetId === 'fsSignerName')) {
    const roleEl = byId('signerRoleInput');
    if (roleEl) roleEl.value = '施工人員';
  }
  if (inlineHasInk || fsHasInk) {
    clearInlineCanvas();
    clearFullscreenCanvas();
    showToast('姓名或廠商已變更，請本人重新簽名。', 'info');
  }
}

function initSignatureCanvases() {
  for (const id of ['signerNameInput','signerContractorInput','fsSignerName','fsSignerContractor']) {
    byId(id).addEventListener('input', resetSignerIdentity);
  }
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
  hideOfflineCode();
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

const pendingLocalSignatures = new WeakMap();
// Compare the captured pen strokes, not a re-rasterized PNG after device rotation.
function localSignatureStrokeKey(canvas) {
  const strokes=padState.get(canvas)?.strokes;
  return strokes?.length ? JSON.stringify(strokes.map(s=>[s.color,s.width,s.baseW,s.baseH,s.basePoints||s.points])) : '';
}
async function submitLocalSignature(full, more, confirmed = null) {
  if (window.localSigningBusy) return;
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
  const canvas=full?fsSigCanvas:inlineSigCanvas;
  const cropped = cropSignatureCanvasToDataUrl(canvas);
  const strokeKey=localSignatureStrokeKey(canvas);
  if (!cropped) return showToast('無法辨識筆跡，請重簽。', 'error');
  const personKey=workerKey({name,contractor});
  const matches=window.workerRoster.filter(w=>workerKey(w)===personKey);
  const identity=matches.length===1 ? matches[0] : matches.find(w=>w.workerId===window.selectedSignerId);
  if (matches.length>1 && !identity) return showToast('有同名人員，請先從點名名冊選擇正確的人員。','error');
  const workerId = identity?.workerId || '';
  const sameInput = entry => entry && entry.name === name && entry.contractor === contractor &&
    entry.role === role && (strokeKey && entry.strokeKey ? entry.strokeKey === strokeKey : entry.cropped === cropped) &&
    entry.workerId === workerId;
  const input = {name, contractor, role, cropped, strokeKey, workerId};
  const pending = pendingLocalSignatures.get(m);
  const retry = sameInput(pending) && m.signatures.some(s => s.id === pending.id && s.signatureDataUrl === pending.cropped);
  if (!retry && !sameInput(confirmed) && m.signatures.some(s=>identity?.workerId && s.workerId ? identity.workerId===s.workerId : workerKey(s)===personKey)) {
    openConfirmDialog('確認重複簽到', `${contractor} 的「${name}」已有簽名，仍要新增一筆嗎？`, () => {
      if (window.currentMeeting === m) return submitLocalSignature(full, more, input);
    });
    return;
  }
  window.localSigningBusy = true;
  const fields = ['signerNameInput','fsSignerName','signerContractorInput','fsSignerContractor','signerRoleInput'].map(byId);
  const values = fields.map(field => field.value);
  const controls = [...fields, inlineSigCanvas, fsSigCanvas, ...document.querySelectorAll('button[onclick^="submitInlineSignature"],button[onclick^="submitFullscreenSignature"]')].filter(el => el && !el.inert);
  try {
    controls.forEach(el => el.inert = true);
    const save = retry ? persistAllStateImmediately(true) : commitWorkerSignature(name, contractor, role, cropped);
    // The first commit can assign a new roster ID when auto-remember is on.
    const entry = retry ? pending : m.signatures[m.signatures.length - 1];
    const id = entry.id;
    pendingLocalSignatures.set(m, {...input, cropped:retry ? pending.cropped : entry.signatureDataUrl, id, workerId:entry.workerId});
    if (!await save) throw Error('unconfirmed');
    pendingLocalSignatures.delete(m);
    if (window.currentMeeting !== m || fields.some((el,i) => el.value !== values[i]) ||
        !m.signatures.some(s => s.id === id) || !(full ? fsHasInk : inlineHasInk) ||
        (strokeKey ? localSignatureStrokeKey(canvas) !== strokeKey : cropSignatureCanvasToDataUrl(canvas) !== cropped)) return;
  } catch {
    if (window.currentMeeting === m) showToast('本機存檔未確認，請勿關閉頁面，請保留筆跡並重新送出。','error');
    return;
  } finally {
    controls.forEach(el => el.inert = false);
    window.localSigningBusy = false;
  }
  window.selectedSignerId = '';
  byId('signerNameInput').value = byId('fsSignerName').value = '';
  byId('signerRoleInput').value = '施工人員';
  byId('signerContractorInput').value = byId('fsSignerContractor').value = m.contractor;
  clearInlineCanvas();
  clearFullscreenCanvas();
  saveDraftUiState();
  byId('fsSignedCountLabel').textContent = '已簽 ' + meetingAttendance(m).people + ' 人';
  renderFullscreenRosterStrip();
  if (full && !more) closeSoloFullscreenSignature();
  showToast(`已加入 ${name} 的簽名${more ? '，請下一位簽名' : ''}`, 'success');
}
function submitInlineSignature() {
  return submitLocalSignature(false, false);
}
function submitFullscreenSignature(more) {
  return submitLocalSignature(true, more);
}
