// Read-only A4 draft preview. This is a DOM preview, never a save, signature,
// export, approval, upload or cloud operation. Use the paper builders without rasterizing.
const LIVE_WORK_PREVIEW_WIDTH=794;
const liveWorkPreviewControllers=new Set();
const livePreviewImageCache=new WeakMap();
function livePreviewImage(file,fallback,compress){
  if(!file?.size)return Promise.resolve(fallback||'');
  if(!file.type?.startsWith('image/'))return Promise.resolve('');
  if(!livePreviewImageCache.has(file))livePreviewImageCache.set(file,Promise.resolve().then(()=>compress(file)).catch(()=> ''));
  return livePreviewImageCache.get(file);
}
function livePreviewPaperPages(pages,planStyle=true){
  return pages.map(page=>{
    const clone=page.cloneNode(true);
    if(planStyle)clone.classList.add('work-live-plan-page');
    clone.classList.add('work-live-paper');
    return clone.outerHTML;
  });
}
function livePreviewLine(name,value){
  return '<div><strong>'+escapeHtml(name)+'</strong><span>'+escapeHtml(String(value??''))+'</span></div>';
}
function livePreviewFiles(data,field='attachments'){
  return data.getAll(field).filter(f=>typeof f!=='string'&&f.size).map(f=>f.name||'未命名附件');
}
async function livePreviewPhotos(data,compress,max=5){
  const files=data.getAll('attachments').filter(f=>typeof f!=='string'&&f.size>0&&f.type?.startsWith('image/')).slice(0,max);
  return (await Promise.all(files.map(f=>livePreviewImage(f,'',compress)))).filter(imageSource);
}
function livePreviewMount(host,pages){
  host.className='work-live-pages';
  const frag=document.createDocumentFragment();
  for(const markup of pages){
    const wrap=document.createElement('div');wrap.className='work-live-page-wrap';
    wrap.innerHTML=markup;frag.append(wrap);
  }
  host.replaceChildren(frag);
  fitLivePreviewMount(host);
  for(const img of host.querySelectorAll('img'))if(!img.complete)img.addEventListener('load',()=>fitLivePreviewMount(host),{once:true});
}
function fitLivePreviewMount(host){
  if(!host?.isConnected||host.clientWidth<50)return;
  const scale=Math.min(1,Math.max(120,host.clientWidth-10)/LIVE_WORK_PREVIEW_WIDTH);
  for(const wrap of host.querySelectorAll(':scope > .work-live-page-wrap')){
    const page=wrap.firstElementChild;if(!page)continue;
    page.style.transformOrigin='top left';page.style.transform='scale('+scale+')';
    wrap.style.width=Math.ceil(LIVE_WORK_PREVIEW_WIDTH*scale)+'px';
    wrap.style.height=Math.ceil(page.offsetHeight*scale)+'px';
  }
}
function workbenchDocumentPreviewActive(){
  return window.activeTab===5&&window.isEnterprisePlanActive?.()&&!!window.enterpriseState?.user&&!window.switchingWorkspace&&!window.__tbmWipingLocalData;
}
let inlinePreviewGeneration=0,inlinePreviewTimer;
function refreshWorkbenchDocumentPreview(){
  clearTimeout(inlinePreviewTimer);
  const generation=++inlinePreviewGeneration;
  if(!window.isPcSplitMode)return;
  const mount=byId('pcSplitPreviewMount'),wrapper=byId('pcSplitScaleWrapper'),title=byId('pcSplitPreviewTitle'),drive=byId('btnPcSplitUploadDrivePdf');
  if(!mount||!wrapper||!title||!drive)return;
  if(!workbenchDocumentPreviewActive())return;
  const source=window.getWorkbenchDocumentPreviewSource?.();
  const wasInline=mount.dataset.workPreviewKey||'';
  const key=source?.key||'empty';
  title.textContent=source?.title?'即時 A4 預覽｜'+source.title:'即時 A4 預覽';
  drive.hidden=true;drive.style.display='none';
  wrapper.style.height='auto';mount.style.transform='none';mount.style.transformOrigin='';
  mount.className='work-live-pages';mount.dataset.workPreviewKey=key;
  if(wasInline!==key)mount.replaceChildren();
  if(!source){
    mount.innerHTML='<div class="work-live-empty"><strong>選擇一份文件開始預覽</strong><p>建立或繼續編輯告知單、作業許可、計畫書、共同作業協調、工安表單，會在編輯視窗並排顯示 A4；施工日誌、稽查缺失可直接在此預覽。</p><small>預覽不會自動存檔或送審。</small></div>';
    return;
  }
  const current=()=>generation===inlinePreviewGeneration&&window.isPcSplitMode&&workbenchDocumentPreviewActive()&&source.current();
  inlinePreviewTimer=setTimeout(async()=>{
    try{
      const pages=await source.build(current);
      if(current())livePreviewMount(mount,pages);
    }catch(e){if(current())mount.innerHTML='<div class="work-live-empty">目前無法預覽。請確認文件欄位；正式 PDF 仍可使用原匯出功能。</div>';}
  },180);
}
function resetWorkbenchDocumentPreview(){
  clearTimeout(inlinePreviewTimer);++inlinePreviewGeneration;
  const mount=byId('pcSplitPreviewMount'),title=byId('pcSplitPreviewTitle'),drive=byId('btnPcSplitUploadDrivePdf');
  if(mount?.dataset.workPreviewKey){delete mount.dataset.workPreviewKey;mount.replaceChildren();}
  if(title)title.textContent='即時 A4 預覽';
  if(drive){drive.hidden=false;drive.style.display='';}
}
function bindLiveWorkDocumentPreview(form,title,build,scopeCurrent){
  const dialog=form?.closest('dialog');
  if(!dialog||!workbenchDocumentPreviewActive()||typeof build!=='function')return;
  const media=matchMedia('(min-width:1280px) and (pointer:fine)');
  if(!media.matches){ // mobile stays single-column; open A4 only on explicit tap.
    const button=document.createElement('button');button.type='button';button.className='permit-action work-mobile-paper-toggle';button.textContent='預覽 A4';
    button.onclick=()=>openWorkPaperPreview(title,build,()=>dialog.isConnected&&dialog.open&&workbenchDocumentPreviewActive()&&scopeCurrent());
    form.querySelector('.permit-bar')?.append(button);
    return;
  }
  const aside=document.createElement('aside');aside.className='work-live-editor-preview';aside.hidden=true;
  aside.setAttribute('aria-label','目前文件 A4 預覽');
  aside.innerHTML='<div class="work-live-editor-head"><strong>即時 A4 預覽</strong><span>編輯中的文件・尚未正式送審</span><small>即時排版僅供核對，正式簽認及最終 PDF 以原儲存／匯出流程為準。</small><p role="status"></p></div><div class="work-live-pages"></div>';
  const host=aside.querySelector('.work-live-pages'),status=aside.querySelector('[role=status]');
  const button=document.createElement('button');button.type='button';button.className='permit-action work-live-preview-toggle';
  button.textContent='A4 預覽';button.setAttribute('aria-expanded','false');button.hidden=!media.matches;
  form.querySelector('.permit-bar')?.append(button);dialog.append(aside);
  let enabled=!!window.isPcSplitMode&&media.matches,generation=0,timer,inFlight=false,pending=false;
  const alive=()=>dialog.isConnected&&dialog.open&&workbenchDocumentPreviewActive()&&scopeCurrent();
  const layout=()=>{
    const show=enabled&&media.matches&&alive();aside.hidden=!show;dialog.classList.toggle('work-live-split-dialog',show);
    button.hidden=false;button.textContent=show?'收合 A4':'A4 預覽';button.setAttribute('aria-expanded',String(show));
    if(!show){clearTimeout(timer);++generation;pending=false;host.replaceChildren();status.textContent='';}else schedule();
  };
  function schedule(){
    if(!enabled||!media.matches||!alive()){
      clearTimeout(timer);++generation;host.replaceChildren();status.textContent='';return;
    }
    ++generation;pending=true;status.textContent='更新預覽中…';clearTimeout(timer);
    timer=setTimeout(run,200);
  }
  async function run(){
    if(inFlight||!pending)return;
    inFlight=true;pending=false;const token=generation;
    const current=()=>token===generation&&enabled&&media.matches&&alive();
    try{
      if(!current())return;
      const pages=await build(current);
      if(current()){livePreviewMount(host,pages);status.textContent=pages.length+' 頁｜'+title;}
    }catch(e){
      if(current()){host.replaceChildren();status.textContent='部分欄位尚無法排版；請繼續填寫，正式匯出不受影響。';}
    }finally{inFlight=false;if(pending){clearTimeout(timer);timer=setTimeout(run,150);}}
  }
  const trigger=()=>schedule();
  const observe=new MutationObserver(trigger);
  observe.observe(form,{subtree:true,childList:true,attributes:true,attributeFilter:['data-ink']});
  for(const event of ['input','change','click','work-equipment-added'])form.addEventListener(event,trigger);
  const ro=new ResizeObserver(()=>fitLivePreviewMount(host));ro.observe(aside);
  const controller={refresh:()=>{if(!alive()){enabled=false;layout();}}};
  liveWorkPreviewControllers.add(controller);
  const resize=()=>layout();media.addEventListener('change',resize);
  button.onclick=()=>{if(!media.matches)return openWorkPaperPreview(title,build,alive);enabled=!enabled;layout();};
  dialog.addEventListener('close',()=>{enabled=false;clearTimeout(timer);++generation;observe.disconnect();ro.disconnect();media.removeEventListener('change',resize);liveWorkPreviewControllers.delete(controller);for(const event of ['input','change','click','work-equipment-added'])form.removeEventListener(event,trigger);host.replaceChildren();},{once:true});
  layout();
}
function refreshAllLiveWorkPreviews(){
  for(const controller of liveWorkPreviewControllers)controller.refresh();
  if(window.isPcSplitMode&&workbenchDocumentPreviewActive())refreshWorkbenchDocumentPreview();
  else if(byId('pcSplitPreviewMount')?.dataset.workPreviewKey)resetWorkbenchDocumentPreview();
}
document.addEventListener('input',e=>{if(e.target.closest('[data-workbench-module="dailylog"],[data-workbench-module="inspections"]'))refreshWorkbenchDocumentPreview();});
document.addEventListener('change',e=>{if(e.target.closest('[data-workbench-module="dailylog"],[data-workbench-module="inspections"]'))refreshWorkbenchDocumentPreview();});

// Explicit A4 preview for stored records and reports. It is separate from the
// immediate download path, including on mobile. Export still uses its original
// authorization and validation path when the user chooses Download.
function openWorkPaperPreview(title,build,scopeCurrent,download,downloadLabel='下載原文件'){
  if(!scopeCurrent())return;
  const d=document.createElement('dialog');d.className='work-paper-preview-dialog';d.setAttribute('aria-label',title+' A4 預覽');
  d.innerHTML='<header class="work-paper-preview-header"><div><strong></strong><p>唯讀 A4 預覽・不會儲存、簽認或送審。正式 PDF 以實際匯出為準。</p></div><div><button type="button" class="permit-action primary" data-paper-download>下載原文件</button> <button type="button" class="permit-action" data-paper-close>關閉</button></div></header><p role="status" class="work-paper-preview-status">正在排版…</p><div class="work-live-pages"></div>';
  d.querySelector('strong').textContent=title+'｜A4 預覽';
  const host=d.querySelector('.work-live-pages'),state=d.querySelector('[role=status]'),btn=d.querySelector('[data-paper-download]');
  btn.textContent=downloadLabel;btn.hidden=!download;btn.disabled=true;d.querySelector('[data-paper-close]').onclick=()=>d.close();
  document.body.append(d);d.showModal();
  const current=()=>d.isConnected&&d.open&&scopeCurrent();
  const controller={refresh:()=>{if(!current()&&d.open)d.close();}};liveWorkPreviewControllers.add(controller);
  const ro=new ResizeObserver(()=>fitLivePreviewMount(host));ro.observe(d);
  d.addEventListener('close',()=>{ro.disconnect();liveWorkPreviewControllers.delete(controller);host.replaceChildren();d.remove();},{once:true});
  if(download)btn.onclick=async()=>{if(!current()||btn.disabled)return;btn.disabled=true;try{await download();}catch(e){if(current())state.textContent='下載未完成，請重新核對文件。';}finally{if(current())btn.disabled=false;}};
  Promise.resolve().then(()=>build(current)).then(pages=>{if(!current())return;livePreviewMount(host,pages);state.textContent=pages.length+' 頁';btn.disabled=false;}).catch(e=>{if(current()){host.replaceChildren();state.textContent='無法產生 A4 預覽：'+(e.message||'請重新確認文件');}});
  return d;
}
