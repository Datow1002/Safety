// Plan details are captured at submission so the signed document survives template changes.
const WORK_PLANS = {
  lifting: ['吊掛作業計畫書', '吊點、重心與索具配置', '荷重表依據、作業半徑與限制', '吊運順序、試吊及落位方式'],
  confined: ['局限空間作業計畫書', '空間構造、出入口及進出管制', '能源隔離、通風與測定頻率', '異常撤離與救援分工'],
  height: ['高處作業及墜落災害防止計畫書', '作業面、開口與屋面承載', '防墜設施配置與檢查', '上下動線及墜落救援'],
  hotwork: ['動火作業防火計畫書', '火源及可燃物分布', '火花飛散範圍及防火隔離', '監火分工與復查時程'],
  'panel-loto': ['停送電及能源隔離／設備維修危害防止計畫書', '能源清冊及隔離順序', '驗證方式與交接程序', '解除管制、復電及通知'],
  excavation: ['開挖作業計畫書', '地質、地下水及鄰近設施', '分段開挖與支撐順序', '監測、異常及撤離條件'],
  article213: ['第 21-3 條自主風險評估紀錄'],
  moving: ['大型設備搬運及定位計畫書', '搬運路線、淨空及樓板承載依據', '頂升、移運與防傾倒措施', '定位、固定及驗收程序'],
};

// Editable planning starting points, not completed assessments or permit checks.
const WORK_PLAN_FLOW_EXAMPLES = {
  confined: '1. 確認空間範圍、出入口、可能危害及進出路線。\n2. 規劃能源隔離、通風、氣體測定及進出管制方式，確認監視與救援安排。\n3. 入內前完成實際測定、隔離及許可檢查，確認人員分工與救援器材。\n4. 作業中持續監視；異常立即撤離，禁止未受訓人員入內救援。\n5. 清點人員、工具，確認復原及解除管制。',
  height: '1. 確認作業面、上下動線、開口及鄰近作業區。\n2. 規劃防墜設施、承載及固定方式、警戒區與救援動線。\n3. 作業前依實際設施及環境確認許可與防護檢查。\n4. 依施工順序完成作業，防護失效或環境異常即停止。\n5. 確認人員撤離、工具清點及防護設施復原。',
  hotwork: '1. 確認動火位置、工序、火花影響範圍及相鄰作業。\n2. 規劃可燃物移除或隔離、火花防護與監火安排。\n3. 動火前依實際條件完成許可、氣體測定（適用時）、消防器材與監火查核。\n4. 依核准範圍作業，異常立即停工。\n5. 按實際規定復查餘火及周圍區域，確認安全後解除警戒。',
  'panel-loto': '1. 確認設備範圍、全部能源來源、影響區域與通知對象。\n2. 規劃書面停機、隔離、上鎖掛牌、殘留能量處理及驗證順序，確認負責人。\n3. 開工前由合格人員依實際程序完成隔離與零能量驗證，再依許可作業。\n4. 施工或交班條件變更時重新確認；未經核准不得帶電作業。\n5. 清點人員工具、確認復原及解除管制程序後，依核准程序恢復能源。',
  excavation: '1. 確認開挖範圍、地質、地下設施、鄰近構造及出入動線。\n2. 規劃分段開挖、支撐、排水、警戒及機具人員分流。\n3. 開工前確認現地設施、支撐及相關必要檢查與許可。\n4. 依核准順序施工及監測；異常立即停工撤離。\n5. 確認回填、復原、撤除支撐順序及周邊安全。',
  moving: '1. 確認搬運物件、尺寸重量、進場路線、轉彎淨空及目的位置。\n2. 檢討地面／樓板承載、搬運工具、頂升與防傾倒配置及警戒。\n3. 作業前確認實際機具、物件、支承及管制措施，完成適用許可查驗。\n4. 由指定人員指揮依預定動線移運、定位；異常立即停止。\n5. 完成固定及驗收、清點工器具，確認安全後解除管制。'
};
function bindWorkPlanFlowExample(form,type){
  const example=WORK_PLAN_FLOW_EXAMPLES[type],field=form.querySelector('[name=procedure]'),button=form.querySelector('[data-plan-flow-example]');
  if(!example||!field||!button)return;
  button.onclick=()=>{
    const old=field.value.trim();
    if(old===example||old.includes(example))return;
    const next=old?old+'\n\n'+example:example;
    if(next.length>field.maxLength){button.parentElement.querySelector('[data-plan-flow-status]').textContent='超過欄位容量，請先自行整理現有內容。原文未變更。';return;}
    field.value=next;
    field.dispatchEvent(new Event('input',{bubbles:true}));
    field.dispatchEvent(new Event('change',{bubbles:true}));
    button.parentElement.querySelector('[data-plan-flow-status]').textContent='已加入可編輯範本，請依工地條件修訂，補上實際分工與查驗點。';
  };
}

// Firestore rejects directly nested arrays. New risk rows use one map per row;
// historical in-memory/backup arrays remain readable without rewriting signed records.
function workPlanRiskRows(row) {
  if(!Array.isArray(row?.risks))return [];
  const rows=row.risks.map(r=>Array.isArray(r)?r:r?.values);
  return rows.every(r=>Array.isArray(r)&&r.length===6&&r.every(v=>typeof v==='string'))?rows:[];
}
function encodeWorkPlanRiskRows(rows) { return rows.map(values=>({values})); }

// PDF bytes use independent, immutable documents in the existing plans collection.
// No new Firebase collection, no expanded Drive permission, and no base64 megafile in a plan document.
const WORK_PLAN_PDF_KIND='work-plan-pdf-v1';
const WORK_PLAN_PDF_CHUNK_KIND='work-plan-pdf-chunk-v1';
const WORK_PLAN_PDF_CHUNK_BYTES=512*1024;
const WORK_PLAN_PDF_MAX_BYTES=5*1024*1024;
const WORK_PLAN_ATTACHMENTS_MAX=6;
function workPlanPdfSize(size){return (size/1024/1024).toFixed(2)+' MB';}
function isWorkPlanPdf(file){return !!file && typeof file==='object' && file.kind===WORK_PLAN_PDF_KIND;}
function workPlanPdfName(name){
  const clean=Array.from(String(name||'附件.pdf').replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').trim()).slice(0,64).join('');
  return /\.pdf$/i.test(clean)?clean:clean+'.pdf';
}
function validWorkPlanPdf(file){
  return isWorkPlanPdf(file) && /^PDF-[a-f0-9]{32}$/.test(file.fileId) && typeof file.name==='string' &&
    file.name===workPlanPdfName(file.name) && Number.isSafeInteger(file.size) && file.size>=5 &&
    file.size<=WORK_PLAN_PDF_MAX_BYTES && /^[a-f0-9]{64}$/.test(file.sha256) &&
    file.parts===Math.ceil(file.size/WORK_PLAN_PDF_CHUNK_BYTES);
}
function workPlanPdfPartId(file,index){return file.fileId+'-'+String(index).padStart(2,'0');}
async function workPlanPdfHash(bytes){
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
function isPdfHeader(bytes){return bytes[0]===37 && bytes[1]===80 && bytes[2]===68 && bytes[3]===70 && bytes[4]===45;}
function workPlanAttachmentField(label,previous){
  const old=Array.isArray(previous)?previous:[];
  const bytes=old.filter(isWorkPlanPdf).reduce((total,file)=>total+Number(file.size||0),0);
  const images=old.filter(file=>typeof file==='string').length;
  return `<label>${escapeHtml(label)}<input type="file" accept="image/*,application/pdf,.pdf" name="attachments" multiple
    data-old-count="${old.length}" data-old-pdf-bytes="${bytes}" data-old-images="${images}" data-old-pdf-ids="${escapeHtml(old.filter(isWorkPlanPdf).map(file=>file.fileId).join(','))}">
    <small class="work-attachment-hint">最多6份（照片最多2張，PDF合計5 MB）。例如機具有效檢查資料、人員資格證明及荷重表；依實際工項及業主要求備齊。</small>
    <small class="work-attachment-list" data-work-file-list></small></label>`;
}
async function prepareWorkPlanAttachments(files, previous, remove, user, planId, compressPhoto){
  const attachments=remove?[]:[...(previous||[])], chunks=[];
  if(attachments.some(file=>typeof file!=='string'&&!validWorkPlanPdf(file)))throw Error('原附件資料不完整，請核對原版本後再送出。');
  if(attachments.length+files.length>WORK_PLAN_ATTACHMENTS_MAX)throw Error('附件最多6份；可勾選移除原附件後替換。');
  let pdfBytes=attachments.filter(isWorkPlanPdf).reduce((sum,file)=>sum+file.size,0);
  let images=attachments.filter(file=>typeof file==='string').length;
  if(pdfBytes>WORK_PLAN_PDF_MAX_BYTES || images>2)throw Error('引用及保留的原附件超過 5 MB 或照片2張上限，請精簡。');
  for(const file of files){
    if(file.type==='application/pdf' || /\.pdf$/i.test(file.name||'')){
      if(file.size<5 || pdfBytes+file.size>WORK_PLAN_PDF_MAX_BYTES)throw Error('PDF 附件合計不得超過5 MB，請先壓縮或分批整理。');
      const bytes=new Uint8Array(await file.arrayBuffer());
      if(bytes.length!==file.size || !isPdfHeader(bytes))throw Error('附件不是有效的 PDF 檔案格式。');
      const manifest={kind:WORK_PLAN_PDF_KIND,fileId:'PDF-'+crypto.randomUUID().replaceAll('-','').toLowerCase(),name:workPlanPdfName(file.name),
        size:bytes.length,sha256:await workPlanPdfHash(bytes),parts:Math.ceil(bytes.length/WORK_PLAN_PDF_CHUNK_BYTES)};
      for(let index=0;index<manifest.parts;index++){
        const part=bytes.subarray(index*WORK_PLAN_PDF_CHUNK_BYTES,(index+1)*WORK_PLAN_PDF_CHUNK_BYTES);
        chunks.push({id:workPlanPdfPartId(manifest,index),data:{kind:WORK_PLAN_PDF_CHUNK_KIND,fileId:manifest.fileId,index,parts:manifest.parts,
          data:bytesToBase64(part),planId,status:'pending',submittedBy:user.email}});
      }
      attachments.push(manifest);pdfBytes+=bytes.length;
    }else{
      if(images>=2)throw Error('照片附件最多2張；其餘佐證可使用 PDF。');
      if(!file.type?.startsWith('image/') && !/\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i.test(file.name||''))throw Error('附件僅支援照片或 PDF。');
      if(typeof compressPhoto!=='function')throw Error('無法處理照片附件。');
      attachments.push(await compressPhoto(file));images++;
    }
  }
  return {attachments,chunks};
}
async function decodeWorkPlanPdf(file,readPart) {
  if(!validWorkPlanPdf(file))throw Error('PDF 附件資料不完整或格式錯誤。');
  const bytes=new Uint8Array(file.size);
  for(let index=0;index<file.parts;index++){
    const part=await readPart(workPlanPdfPartId(file,index));
    const size=Math.min(WORK_PLAN_PDF_CHUNK_BYTES,file.size-index*WORK_PLAN_PDF_CHUNK_BYTES);
    if(!part || part.kind!==WORK_PLAN_PDF_CHUNK_KIND || part.fileId!==file.fileId || part.index!==index || part.parts!==file.parts ||
      typeof part.data!=='string' || part.data.length!==Math.ceil(size/3)*4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(part.data))
      throw Error('PDF 附件缺少資料，請重新整理或還原完整備份。');
    const decoded=base64ToBytes(part.data);
    if(decoded.length!==size)throw Error('PDF 附件大小不符。');
    bytes.set(decoded,index*WORK_PLAN_PDF_CHUNK_BYTES);
  }
  if(!isPdfHeader(bytes) || await workPlanPdfHash(bytes)!==file.sha256)throw Error('PDF 附件驗證碼不符，已停止下載。');
  return bytes;
}
async function validateWorkPlanPdfRows(rows){
  const all=new Map(rows.map(row=>[row.id,row.data])), seen=new Map();
  for(const row of rows)for(const file of row.data.attachments||[]){
    if(!isWorkPlanPdf(file))continue;
    if(!validWorkPlanPdf(file))throw Error('PDF 附件資料格式不符');
    const identity=JSON.stringify([file.fileId,file.name,file.size,file.sha256,file.parts]);
    if(seen.has(file.fileId)){
      if(seen.get(file.fileId)!==identity)throw Error('PDF 附件版本資料不一致');
      continue;
    }
    await decodeWorkPlanPdf(file,id=>all.get(id));
    seen.set(file.fileId,identity);
  }
}
// Refer to OSHA Construction Risk Assessment Technical Guidelines (3rd ed.), tables 7, 9, 12.
const WORK_RISK_MATRIX = {
  id:'osha-construction-3x3-v1',
  criteria:'參考職安署營造工程風險評估技術指引第三版表7、9、12（1–2低、3–4中、6–9高）；仍須依企業適用標準與現場措施確認。',
  likelihood:['幾乎不可能','可能','幾可確定'],
  severity:['可忽略的傷害','中等傷害','災難性後果'],
};
function workRiskRating(l,s) {
  l=Number(l);s=Number(s);
  if (![1,2,3].includes(l)||![1,2,3].includes(s)) return null;
  const score=l*s;
  return {likelihood:l,severity:s,score,level:score<=2?'低':score<=4?'中':'高'};
}
function workRiskLabel(r) {
  return r ? `${r.level}（L${r.likelihood}×S${r.severity}＝${r.score}）` : '尚未評分';
}
function workRiskGuide() {
  return `<details class="risk-matrix-guide"><summary>查看 3×3 風險參考表與判定方式</summary>
    <p>L（可能性）：1 幾乎不可能、2 可能、3 幾可確定；依暴露頻率、作業人次、過往事故與現場防護判斷，不只依人數。</p>
    <p>S（嚴重度）：1 可忽略的傷害（如現場簡易處置）、2 中等（如需住院療養）、3 災難性（如死亡或多人受傷）。依合理可預見後果評定。</p>
    <table class="risk-matrix-table" aria-label="3乘3 風險矩陣"><thead><tr><th>L × S</th><th>1</th><th>2</th><th>3</th></tr></thead><tbody>
    ${[1,2,3].map(l=>`<tr><th>${l}</th>${[1,2,3].map(s=>{const r=workRiskRating(l,s);return `<td data-risk-level="${r.level}">${r.score}・${r.level}</td>`;}).join('')}</tr>`).join('')}</tbody></table>
    <p>低 1–2、中 3–4、高 6–9。指引建議中度以上應進一步處理；低度也不代表可直接開工。措施實施後重新評估，不會自動降低級距。</p>
    <a href="https://www.osha.gov.tw/48110/48129/48177/48183/49944/post" target="_blank" rel="noopener noreferrer">職安署營造工程風險評估技術指引（第三版，表 7、9、12）</a>
  </details>`;
}
function workRiskMethodSelector(method) {
  return `<label>風險評估方式<select name="riskMethod"><option value="matrix" ${method==='matrix'?'selected':''}>3×3 參考矩陣（勾選計分）</option><option value="manual" ${method==='manual'?'selected':''}>公司自訂分級（手動填寫）</option></select></label>${workRiskGuide()}`;
}
function workMatrixControl(name,label) {
  const select=(suffix,title,opts)=>`<label>${title}<select name="${name}${suffix}" required><option value="">請選擇</option>${opts.map((text,i)=>`<option value="${i+1}">${i+1}・${escapeHtml(text)}</option>`).join('')}</select></label>`;
  return `<div class="risk-matrix-control" data-matrix-field data-stage="${name}"><strong>${escapeHtml(label)}</strong><div class="risk-matrix-inputs">${select('L','可能性 L',WORK_RISK_MATRIX.likelihood)}${select('S','嚴重度 S',WORK_RISK_MATRIX.severity)}</div><output data-risk-level="" aria-live="polite">尚未評分</output></div>`;
}
function workRiskParse(data,riskLabels,quick=false) {
  const method=data.get('riskMethod');
  if (!['matrix','manual'].includes(method)) throw Error('請選擇評估方式');
  const scores=[];
  const entries=data.getAll('risk0').map((_,i)=>{
    const vals=riskLabels.map((label,j)=>String(data.getAll('risk'+j)[i]||'').trim());
    if(method==='matrix') {
      const rating=n=>workRiskRating(data.getAll('risk'+n+'L')[i],data.getAll('risk'+n+'S')[i]);
      const before=rating(2),after=rating(4);
      if(!before||!after) throw Error('請逐項選擇原始與殘餘風險的可能性及嚴重度');
      vals[2]=workRiskLabel(before);vals[4]=workRiskLabel(after);
      scores.push({before,after});
    } else if(quick && (!['低','中','高'].includes(vals[2])||!['低','中','高'].includes(vals[4]))) throw Error('請逐項填寫風險級距');
    if(vals.some(v=>!v)) throw Error('請完整填寫逐項評估');
    return vals;
  });
  if (!entries.length) throw Error('請至少評估一個步驟');
  return {entries,riskMethod:method,riskScores:scores,...(method==='matrix'?{riskMatrixVersion:WORK_RISK_MATRIX.id}:{})};
}
function workRiskRefresh(form) {
  const method=form.elements.riskMethod?.value || 'manual';
  for(const box of form.querySelectorAll('[data-matrix-field],[data-manual-field]')) {
    const shown=box.hasAttribute('data-matrix-field') ? method==='matrix' : method==='manual';
    box.hidden=!shown;
    box.querySelectorAll('input,select').forEach(el=>el.disabled=!shown);
  }
  const criteria=form.elements.criteria;
  if (criteria) {
    if(method==='matrix') {
      if(!criteria.readOnly) criteria.dataset.manualValue=criteria.value===WORK_RISK_MATRIX.criteria?'':criteria.value;
      criteria.value=WORK_RISK_MATRIX.criteria;criteria.readOnly=true;
    } else if(criteria.readOnly) {
      criteria.readOnly=false;criteria.value=criteria.dataset.manualValue||'';
    }
  }
  for(const group of form.querySelectorAll('[data-matrix-field]')) {
    const rating=workRiskRating(group.querySelector('select[name$="L"]').value,group.querySelector('select[name$="S"]').value);
    const display=group.querySelector('output');display.textContent=workRiskLabel(rating);
    display.dataset.riskLevel=rating?.level || '';
  }
}
function workRiskBind(form,lineBuilder) {
  workRiskRefresh(form);
  form.addEventListener('change',e=>{
    if(e.target.name==='riskMethod'||e.target.closest('[data-matrix-field]')) workRiskRefresh(form);
  });
  form.querySelector('.add-risk').onclick=()=>{
    form.querySelector('.risk-lines').insertAdjacentHTML('beforeend',lineBuilder());
    workRiskRefresh(form);
    form.dispatchEvent(new Event('change',{bubbles:true}));
  };
}

// Explicit cross-document reuse. Only current server-approved plans and signed
// notices may seed a draft; this never copies a signature or approval.
function reusableWorkSource(row,kind,planType='') {
  if (!row || typeof row.id!=='string') return false;
  if (isContractorNotice(row)) return kind==='plan' && row.status==='signed';
  return row.status==='approved' && Object.hasOwn(WORK_PLANS,row.type) &&
    (kind!=='plan' || row.type==='article213' || (!!planType && row.type===planType)) &&
    workPlanRiskRows(row).length>0;
}
function workSourceSignature(row) {
  return JSON.stringify([row.id,row.kind,row.type,row.status,row.updatedAt,row.task,row.location,
    row.contractor,row.period,row.procedure,workPlanRiskRows(row),row.riskChecks,row.controls,row.emergency,
    row.scope,row.hazards,row.assessmentRef,row.followup,row.environment]);
}
async function requireReusableWorkSource(tx,ref,source,kind,planType='') {
  const doc=await tx.get(ref.collection('plans').doc(source.id));
  const fresh={...doc.data(),id:source.id};
  if (!doc.exists || (doc.metadata?.fromCache||doc.metadata?.hasPendingWrites) || !reusableWorkSource(fresh,kind,planType) || workSourceSignature(fresh)!==(source.draftSignature||workSourceSignature(source)))
    throw Error('來源文件已變更，請重新整理並帶入目前版本。');
}
function workSourcePicker(ent,kind,planType='') {
  const choices=ent.plans.filter(row=>reusableWorkSource(row,kind,planType));
  return '<section class="work-guide-banner" data-work-source><h3>帶入既有文件</h3>'+
    '<p>只帶入已填文字與危害對策；不沿用簽名、評分、查驗結果、核准或附件。歷史告知單亦須確認是否仍適用。</p>'+
    (ent.detailErrors?.includes('plans')?'<p>文件讀取失敗，請重新整理。</p>':
      choices.length?'<div class="permit-bar"><label class="flex-1">選擇來源文件<select data-work-source-id><option value="">請選擇</option>'+
        choices.map(r=>'<option value="'+escapeHtml(r.id)+'">'+escapeHtml((r.type==='article213'?'自主評估':isContractorNotice(r)?'行前告知':planType&&r.type===planType?'同工種計畫':'作業計畫')+'｜'+r.task+'｜'+noticeDisplayCode(r.id))+'</option>').join('')+
        '</select></label><button type="button" class="permit-action" data-work-source-import>帶入資料</button></div>':
        '<p>目前無可帶入的來源文件。</p>')+
    (ent.partialDetails?.includes('plans')?'<p>目前僅顯示已載入文件；若需更早紀錄，請關閉本表並先載入完整紀錄。</p>':'')+
    '<p data-work-source-status role="status" aria-live="polite"></p></section>';
}
function bindWorkSourcePicker(form,{ent,project,user,getProj,getDb,kind,planType='',writable,apply}) {
  let source=null,busy=false;
  const current=()=>form.isConnected && writable(getProj()) && getProj()?.id===project.id &&
    ent.user?.uid===user.uid && ent.user?.email===user.email && !window.switchingWorkspace;
  const button=form.querySelector('[data-work-source-import]');
  if(button)button.onclick=async()=>{
    if(busy||!current())return;
    const id=form.querySelector('[data-work-source-id]').value;
    const status=form.querySelector('[data-work-source-status]');
    if(!id){status.textContent='請選擇來源文件。';return;}
    busy=true;button.disabled=true;
    try{
      const doc=await getDb().collection('projects').doc(project.id).collection('plans').doc(id).get({source:'server'});
      const row={...doc.data(),id};
      if(!current()||!doc.exists||doc.metadata?.fromCache||doc.metadata?.hasPendingWrites||!reusableWorkSource(row,kind,planType))throw Error('來源文件版本已變更，請重新整理。');
      const change=apply(row);
      if(!confirm('帶入 '+noticeDisplayCode(id)+'，將替換對應的工程及危害內容、清除本表簽名與確認。原文件保留；請重新核對實際內容。確定帶入？'))return;
      if(!current())return;
      change();
      source=row;
      status.textContent='已帶入 '+noticeDisplayCode(id)+' 的文字資料；仍須依現場重新確認及簽認。';
    }catch(e){status.textContent='未帶入：'+e.message;}
    finally{busy=false;button.disabled=false;}
  };
  return ()=>{if(busy)throw Error('正在讀取來源文件，請稍候。');return source;};
}
function sourceFormFields(form,values) {
  // No partial import or silent data truncation.
  const changes=Object.entries(values).filter(([,value])=>typeof value==='string' && value.trim()).map(([key,value])=>{
    const el=form.elements[key];
    if(!el || el.maxLength>=0 && value.length>el.maxLength)throw Error('來源資料超過「'+(el?.closest('label')?.firstChild?.textContent||key)+'」欄位容量；請依來源文件手動整理。');
    return [el,value];
  });
  return ()=>{for(const [el,value] of changes){el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));}};
}
function resetWorkSourceSignatures(form) {
  form.querySelectorAll('canvas').forEach(clearPad);
  if(form.elements.confirmed)form.elements.confirmed.checked=false;
}
function noticeRiskPairs(row) {
  // Preserve the original notice content; only split explicitly matching numbered
  // hazards and controls. A multiline narrative is kept as one pair.
  const split=text=>String(text||'').split(/\n(?=\d+[.、]\s*)/);
  const hazards=split(row.hazards),controls=split(row.controls);
  const numbers=parts=>parts.map(p=>p.match(/^(\d+)[.、]/)?.[1]);
  if(hazards.length===controls.length && numbers(hazards).every((n,i)=>n && n===numbers(controls)[i]))
    return hazards.map((h,i)=>[h,controls[i]]);
  return [[String(row.hazards||''),String(row.controls||'')]];
}

async function requireCurrentPlan(tx, ref, id, type) {
  const plan = (await tx.get(ref.collection('plans').doc(id))).data();
  if (!plan || plan.status !== 'approved' || plan.type !== type)
    throw Error('關聯計畫已變更，請重新確認核准版本');
}

function createWorkPlans({ent, getProj, getDb, withProject, isPmOrAdmin, writable, compressInspectionPhoto,
  renderEnterpriseWorkspace, field, dialog, action, signature, openPermit}) {
  const esc = escapeHtml;
  const statuses = {draft:'未送審草稿',pending:'待審核', approved:'已核准', rejected:'已退回', superseded:'已改版'};
  const riskLabels = ['作業步驟','危害因素','原始風險','防護措施','殘餘風險','負責人'];
  const find = id => ent.plans.find(row=>row.id===id && Object.hasOwn(WORK_PLANS,row.type));
  const name = row => row.title || WORK_PLANS[row.type][0];

  function panel(project) {
    const canEdit = writable(project);
    const cards = Object.entries(WORK_PLANS).filter(([type])=>type!=='article213').map(([type,[title]]) =>
      `<button type="button" onclick="workPermits.plans.edit('${type}')"><i class="fa-solid ${PERMIT_TYPES[type].icon}"></i>${title}<span>＋</span></button>`).join('');
    const records = ent.plans.filter(row=>Object.hasOwn(WORK_PLANS,row.type)).map(row=>{
      const id = eventArg(row.id);
      const review = row.status==='pending' && canEdit && isPmOrAdmin(project);
      const deletable=row.status==='draft'&&canEdit&&row.author===ent.user?.uid&&row.submittedBy===ent.user?.email;
      return `<div class="permit-row${deletable?' draft-delete-card':''}">${deletable?draftDeleteButton('plan',row.id):''}<div class="plan-meta"><strong>${esc(name(row))} · ${esc(row.task)}</strong>
        <small>${esc(row.id)} ｜ ${esc(row.contractor)} ｜ ${esc(row.location)}</small>
        <small>${esc(row.period)} ｜ ${esc(statuses[row.status])}${isPlanCranePreliminary(row)?'・預定吊車規劃（待查驗）':''}</small></div>
        ${row.status==='draft'&&canEdit&&row.author===ent.user?.uid?action('繼續編輯',`workPermits.plans.edit('${row.type}','${id}')`):''}
        ${action(review?'檢視與審核':'檢視計畫',`workPermits.plans.view('${id}')`)}
        ${row.status==='draft'?'':action('一鍵送審包 ZIP',`workPermits.plans.submissionPackage('${id}')`,true)}
        ${action('預覽 A4',`workPermits.plans.pdf('${id}',true)`)}${action('A4 PDF',`workPermits.plans.pdf('${id}')`)}
        ${deletable&&isPlanCranePreliminary(row)?action('開現場吊掛許可（規劃參考）',`workPermits.plans.issuePreliminary('${id}')`,true):''}
        ${canEdit && !row.successor && ['approved','rejected'].includes(row.status) ?
          action('建立新版',`workPermits.plans.edit('${row.type}','${id}')`) : ''}
        ${canEdit && row.status!=='draft' && row.type!=='article213' ?
          action('複製另開新計畫',`workPermits.plans.clone('${row.type}','${id}')`) : ''}
        ${canEdit && row.status==='approved' ? (row.type==='article213' ? action('帶入 TBM',`workPermits.plans.issue('${id}')`,true) : action('產生作業許可',`workPermits.plans.issue('${id}')`,true)):''}</div>`;
    });
    return `<div class="permit-panel">
      ${canEdit ? `<h3>新增作業計畫書</h3><div class="permit-types plan-types">${cards}</div>${article213Picker()}` : ''}
      <h3>計畫書與歷次版本</h3>
      <p class="text-xs">一鍵送審包含 A4 計畫書、配置圖及已保存的原始 PDF／照片佐證；A4 仍可獨立下載及紙本簽核。</p>
      ${ent.detailErrors?.includes('plans') ? '<p role="alert">無法讀取計畫書，請確認專案權限。</p>' :
        records.join('') || '<p>核准後可從計畫書產生每日作業許可，再帶入工具箱會議。</p>'}
    </div>`;
  }

  async function save(project, user, id, data, previous, review = false, pdfChunks = [], reuseSource=null, draft=null) {
    const current = () => ent.user?.uid===user.uid && ent.user?.email===user.email && !window.switchingWorkspace && getProj()?.id===project.id && writable(getProj());
    if (!current()) throw Error('專案已切換，請重新開啟');
    const changes = await withProject(getDb(), project, async (tx,ref,live)=>{
      const plans = ref.collection('plans');
      const doc = plans.doc(id);
      const prior = (await tx.get(doc)).data();
      if (!current() || live.name!==project.name || (!isPmOrAdmin(live) && !live.memberEmails?.includes(user.email)))
        throw Error('專案或成員權限已變更');
      if(reuseSource && data.status!=='draft')await requireReusableWorkSource(tx,ref,reuseSource,'plan',data.type);
      const updates = [];
      const updatedAt = Math.max(Date.now(),(prior?.updatedAt||0)+1);
      if (review) {
        if (!isPmOrAdmin(live) || prior?.status!=='pending' || prior.submittedAt!==previous.submittedAt)
          throw Error('請確認審核權限及目前版本');
        if (data.status==='approved' && prior.replaces) {
          const old = (await tx.get(plans.doc(prior.replaces))).data();
          if (old?.status!=='approved') throw Error('原核准版本已變更，請重新整理');
          updates.push({...old,id:prior.replaces,status:'superseded',updatedAt});
        }
      } else {
        if (draft ? (!prior || prior.status!=='draft' || prior.author!==user.uid || prior.draftVersion!==draft.draftVersion) : !!prior) throw Error('此版本已變更，請重新整理');
        if (previous && data.status!=='draft') {
          const parent = (await tx.get(plans.doc(previous.id))).data();
          if (!parent || parent.successor || parent.status!==previous.status || !['approved','rejected'].includes(parent.status))
            throw Error('計畫已有新版，請重新整理');
          updates.push({...parent,id:previous.id,successor:id});
        }
      }
      const next = {...prior,...data,id,updatedAt};
      if(data.status==='draft') {
        next.author=user.uid; next.draftVersion=(prior?.draftVersion||0)+1;
        next.plannerInk='';next.reviewInk='';next.review='';
      } else if(draft) {
        delete next.draftFields;delete next.draftPeople;delete next.draftSource;delete next.draftVersion;delete next.draftPrevious;
      }
      if (new TextEncoder().encode(JSON.stringify(next)).length > 930*1024) throw Error('文件過大，請縮小圖片後再送出');
      if(new Set(pdfChunks.map(chunk=>chunk.id)).size!==pdfChunks.length)throw Error('PDF 附件編號重複，請重試。');
      updates.unshift(next);
      for (const row of updates) tx.set(plans.doc(row.id),row);
      // Metadata and file parts commit atomically; no orphaned partial PDF on rejected writes.
      for(const chunk of pdfChunks)tx.set(plans.doc(chunk.id),chunk.data);
      return updates;
    });
    if (!current()) return null;
    ent.plans = [...changes,...ent.plans.filter(item=>!changes.some(row=>row.id===item.id))];
    renderEnterpriseWorkspace();
    showToast(data.status==='draft'?'已儲存雲端草稿，尚未送審':'已儲存計畫書','success');
    return changes[0] || null;
  }

  function riskLine(values = []) {
    return `<fieldset class="plan-risk"><div class="permit-grid plan-risk-fields">${[0,1,2,4,3,5].map(i=>{
      const label=riskLabels[i];
      return (i===2||i===4) ? `<div data-manual-field>${field('risk'+i,label,values[i] || '')}</div>${workMatrixControl('risk'+i,label)}` : field('risk'+i,label,values[i] || '');
    }).join('')}</div>
      ${action('移除此步驟',"const f=this.closest('form');this.closest('fieldset').remove();f.dispatchEvent(new Event('change',{bubbles:true}))")}</fieldset>`;
  }

  function draftSnapshot(form) {
    const values = new FormData(form);
    const fields={};
    for(const [key,v] of values) if(typeof v==='string' && !['removeFiles'].includes(key)) (fields[key]??=[]).push(v);
    const people={};
    for(const g of form.querySelectorAll('[data-person-field]')) people[g.querySelector('[data-person-value]').name]=[...g.querySelectorAll('[data-person-row]')].map(r=>Object.fromEntries([...r.querySelectorAll('[data-person-part]')].map(x=>[x.dataset.personPart,x.value])));
    fields.risk0??=[];
    return {draftFields:fields,draftPeople:people};
  }
  function restoreDraft(form,draft,lineBuilder) {
    if(!draft)return;
    const savedRisks=draft.draftFields?.risk0;
    const riskList=form.querySelector('.risk-lines');
    if(Array.isArray(savedRisks)&&riskList&&lineBuilder){
      riskList.innerHTML=savedRisks.map(()=>lineBuilder()).join('');
    }
    if(draft.localTransport && form.workTransportRestore)form.workTransportRestore(draft.localTransport);
    for(const [key,values] of Object.entries(draft.draftFields||{})){
      if(!Array.isArray(values))continue;
      // Stored cloud transport details already rebuild compacted link indices.
      // Only a local topology snapshot preserves the original sparse DOM indices.
      if(!draft.localTransport&&draft.details?.some(x=>x.section)&&/^detailTransportW[0-9]+(?:Cargo|Qty)[0-9]+$/.test(key))continue;
      const els=[...form.elements].filter(x=>x.name===key && x.type!=='file' && x.type!=='checkbox');
      els.forEach((el,i)=>{if(typeof values[i]==='string')el.value=values[i];});
    }
    for(const [key,rows] of Object.entries(draft.draftPeople||{})){
      const group=[...form.querySelectorAll('[data-person-field]')].find(g=>g.querySelector('[data-person-value]').name===key);
      if(!group||!Array.isArray(rows))continue;
      while(group.querySelectorAll('[data-person-row]').length>Math.max(1,rows.length)){const btn=group.querySelector('[data-person-row]:last-child [data-person-remove]');if(!btn||btn.disabled)break;btn.click();}
      while(group.querySelectorAll('[data-person-row]').length<Math.min(10,rows.length)&&group.querySelector('[data-person-add]')&&!group.querySelector('[data-person-add]').disabled)group.querySelector('[data-person-add]').click();
      [...group.querySelectorAll('[data-person-row]')].forEach((r,i)=>r.querySelectorAll('[data-person-part]').forEach(el=>{el.value=rows[i]?.[el.dataset.personPart]||'';el.dispatchEvent(new Event('input',{bubbles:true}));}));
    }
    form.workTransportSync?.();
    if(form.elements.riskMethod?.value==='manual'&&form.elements.criteria?.readOnly)form.elements.criteria.dataset.manualValue=form.elements.criteria.value;
    workRiskRefresh(form);
  }
  function refreshSavedPlanFiles(form,saved){
    const old=Array.isArray(saved.attachments)?saved.attachments:[];
    const input=form.elements.attachments,remove=form.elements.removeFiles;
    if(input){
      input.value='';
      input.dataset.oldCount=String(old.length);
      input.dataset.oldPdfBytes=String(old.filter(isWorkPlanPdf).reduce((sum,f)=>sum+Number(f.size||0),0));
      input.dataset.oldImages=String(old.filter(f=>typeof f==='string').length);
      input.dataset.oldPdfIds=old.filter(isWorkPlanPdf).map(f=>f.fileId).join(',');
    }
    if(remove){remove.checked=false;remove.disabled=!old.length;remove.closest('label').hidden=!old.length;}
    for(const box of form.querySelectorAll('[data-qualification-file]'))box.checked=false;
    if(saved.diagram&&form.elements.diagram){form.elements.diagram.value='';form.elements.diagram.required=false;}
    form.querySelectorAll("canvas[id^=permit-]").forEach(clearPad);
    form.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function bindDraftSave(form,saveDraft) {
    const row=document.createElement('div');row.className='plan-draft-actions';
    const button=document.createElement('button');button.type='button';button.className='permit-action';button.textContent='儲存草稿';
    const stay=document.createElement('button');stay.type='button';stay.className='permit-action';stay.textContent='暫存雲端（繼續編輯）';stay.dataset.planDraftContinue='true';
    const status=document.createElement('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
    status.textContent='可先儲存未完成內容，稍後繼續編輯。草稿不保留簽名、不代表已送審。';
    row.append(button,stay);
    form.querySelector('[type=submit]').before(status,row);
    const dialogEl=form.closest('dialog');
    dialogEl.addEventListener('cancel',e=>{if(form.inert)e.preventDefault();});
    const runSave=async(keepOpen)=>{
      if(form.inert)return;
      let snapshot;try{snapshot=draftSnapshot(form);}catch(e){form.querySelector('[role=alert]').textContent=e.message;return;}
      const data=new FormData(form);form.inert=true;
      const busy=document.createElement('p');busy.setAttribute('role','status');busy.setAttribute('aria-live','polite');busy.className='notice-save-status active';busy.innerHTML='<span class="notice-save-spinner" aria-hidden="true"></span><span>正在同步／儲存草稿中… 尚未確認雲端儲存。</span>';form.after(busy);
      try{
        await saveDraft(data,snapshot,{keepOpen});
        if(keepOpen){
          const now=new Date().toLocaleTimeString('zh-TW',{hour12:false,hour:'2-digit',minute:'2-digit',second:'2-digit'});
          status.textContent='已於 '+now+' 暫存雲端草稿，可繼續編輯（草稿不保留簽名、尚未送審）。';
        }else dialogEl.close();
      }
      catch(e){form.querySelector('[role=alert]').textContent=e.message;}
      finally{form.inert=false;busy.remove();}
    };
    button.onclick=()=>runSave(false);
    stay.onclick=()=>runSave(true);
  }
  function draftRiskValues(snapshot) {
    const fields=snapshot.draftFields;
    return (fields.risk0||[]).map((_,i)=>riskLabels.map((_,n)=>fields.riskMethod?.[0]==='matrix'&&[2,4].includes(n)?workRiskLabel(workRiskRating(fields['risk'+n+'L']?.[i],fields['risk'+n+'S']?.[i])):fields['risk'+n]?.[i]||''));
  }
  function bindPlanLivePreview(form,project,user,id,type,title,getPrevious,readDetails,recipient=''){
    const current=()=>ent.user?.uid===user.uid&&ent.user?.email===user.email&&getProj()?.id===project.id&&window.isEnterprisePlanActive()&&!window.switchingWorkspace&&writable(getProj());
    bindLiveWorkDocumentPreview(form,title,async currentPreview=>{
      const previous=getPrevious(),data=new FormData(form),value=key=>String(data.get(key)||'').trim(),snapshot=draftSnapshot(form);
      const attachments=data.has('removeFiles')?[]:(previous?.attachments||[]);
      const row={...Object.fromEntries(['task','location','contractor','period','manager','recipient','controls','criteria','procedure','emergency'].map(k=>[k,value(k)])),
        id,type,title,project:project.name,client:project.client||'',status:'draft',details:readDetails(data),draftFields:snapshot.draftFields,
        risks:encodeWorkPlanRiskRows(draftRiskValues(snapshot)),riskChecks:data.getAll('riskStatus'),riskMethod:data.get('riskMethod'),
        recipient:recipient||value('recipient'),reason:value('reason')||'初版',planner:user.name||'',submittedBy:user.email,
        submittedAt:previous?.submittedAt||'尚未儲存',plannerInk:'',diagram:await livePreviewImage(data.get('diagram'),previous?.diagram,compressInspectionPhoto),
        attachments,previewFiles:livePreviewFiles(data),previewPhotos:await livePreviewPhotos(data,compressInspectionPhoto)};
      return buildPlanPdfBlob(row,currentPreview,true);
    },current);
  }
  function edit(type, previousId, cloneSource=null) {
    const project = getProj(), user = ent.user;
    const previous = previousId && find(previousId);
    const draft=previous?.status==='draft'?previous:null;
    if(draft&&draft.author!==user?.uid)return;
    const predecessor=draft?.draftPrevious?{id:draft.draftPrevious.id,status:draft.draftPrevious.status}:draft?null:previous;
    if (!user || !writable(project) || !Object.hasOwn(WORK_PLANS,type) || (previousId && !previous)) return;
    if (type==='article213') return previous ? editArticle213(previous.article213PresetIds,previous) : undefined;
    const cloned=!previous && cloneSource && typeof clonePlanSourcePayload==='function' ? clonePlanSourcePayload(cloneSource,type) : null;
    const seed=previous || cloned;
    const [title,...specific] = WORK_PLANS[type];
    const root = previous?.root || 'PL-'+generateMeetingKey();
    const revision = previous?.status==='draft'?previous.revision:(previous?.revision || 0)+1;
    const id = root+'-R'+String(revision).padStart(2,'0');
    const preset = HAZARD_PRESETS.find(row=>row.id===(type==='moving'?'chiller-rigging':type));
    const method=seed ? (seed.riskMethod==='matrix'?'matrix':'manual'):'matrix';
    const risks = previous ? workPlanRiskRows(previous).map(r=>method==='matrix'?[r[0],r[1],'',r[3],'',r[5]]:r) :
      cloned?.risks?.length ? cloned.risks :
      preset.hazards.map((hazard,i)=>['',hazard,'',preset.measures[i] || '','','']);
    const labels = [...PERMIT_TYPES[type].fields,...specific];
    const equipment=hasWorkEquipment(type)?workTransportEditor(type,labels,'detail',workSafetyBaseDetails(seed?.details),field,false,!!draft||!!cloned):null;
    const compliance=workSafetyCompliance(type,'plan',seed?.details||[]);
    const defaultFlow=type==='lifting'?PLAN_CRANE_PRELIM_FLOW:WORK_PLAN_FLOW_EXAMPLES[type];
    const area = (key,label)=>workGuidedLabel(label,`<textarea required name="${key}" rows="3" maxlength="${key==='emergency'?1800:650}" ${workHintAttributes(label)}>${esc(key==='procedure'&&!seed?defaultFlow:seed?.[key])}</textarea>`);
    const flowFirst=Object.hasOwn(WORK_PLAN_FLOW_EXAMPLES,type);
    const flowFields=`${area('procedure','施工順序、各階段負責人與查驗點')}
      ${area('controls','現場防護措施與停工條件')}`;
    const diagramField=`<label>現場配置圖<input type="file" accept="image/*" name="diagram" ${previous?.diagram?'':'required'}></label>`;
    const form = dialog(title,`<p>${esc(project.name)} ｜ ${esc(id)}</p>
      ${cloned?`<p class="work-guide-banner" data-plan-cloned-from="${esc(cloneSource.id)}">已從 ${esc(noticeDisplayCode(cloneSource.id))} 複製文字骨架另開新計畫；已清空地點、施工期間、人員責任、實際機具及工況明細、應變、風險評分、配置圖與簽名。保留的工序及防護文字可能含舊案資訊，請逐項核對並改寫。</p>`:''}
      ${!predecessor?workSourcePicker(ent,'plan',type):''}
      <div class="permit-grid">${field('task','作業名稱',seed?.task)}
      ${field('location','作業地點',previous?.location)}
      ${field('contractor','承攬廠商',seed?.contractor || project.contractors?.[0])}
      ${field('period','預定施工期間',previous?.period)}
      ${field('manager','現場負責人',seed?.manager || user.name)}
      ${field('recipient','送審單位',seed?.recipient || project.client)}</div>
      ${predecessor ? field('reason','改版原因及變更範圍',draft?.reason) : ''}
      ${flowFirst?`<h3>施工流程與動線檢討</h3>
        <div class="work-attachment-hint" data-plan-flow-first>新計畫預填通用工序，請依實際工項、時程、各階段負責人及工地動線調整，再補足風險、設備與防護條件。事前必須確認的項目不可延後；現場許可仍須實際查驗。
        <button type="button" class="permit-action" data-plan-flow-example>加入預定施工流程範本</button><small data-plan-flow-status aria-live="polite"></small></div>
        ${flowFields}${diagramField}`:''}
      ${flowFirst?'':'<h3>施工方法與人員配置</h3><p>新計畫已預填通用施工工序；請依實際工作項目、各階段負責人、時間及現場條件調整。</p>'}
      ${flowFirst?'':equipment?equipment.html:`<div class="permit-grid">${labels.map((label,i)=>field('detail'+i,label,seed?.details?.[i]?.value,
        /（kg|（m）/.test(label)?'number':'text')).join('')}</div>`}
      ${flowFirst?'':compliance.html}
      ${flowFirst?'':flowFields}
      <h3>風險評估</h3>
      ${workRiskMethodSelector(method)}
      ${field('criteria','風險分級依據及可接受標準',seed?.criteria)}
      <p>請依現場條件修訂範例危害與措施，逐項填寫採取措施前後的風險。</p>
      <div class="risk-lines">${risks.map(riskLine).join('')}</div>
      <button type="button" class="permit-action add-risk">＋ 新增作業步驟</button>
      ${flowFirst?`<h3>作業條件、人員配置與查核事項</h3>
        <p>按預定工序填寫事前必要條件；未確認的資料先存草稿，現場許可須另依實況查驗。不得以範本代替查核。</p>
        ${equipment?equipment.html:`<div class="permit-grid">${labels.map((label,i)=>field('detail'+i,label,seed?.details?.[i]?.value,
        /（kg|（m）/.test(label)?'number':'text')).join('')}</div>`}
        ${compliance.html}`:''}
      ${area('emergency','緊急應變、通報聯絡人及救援動線')}
      <h3>${flowFirst?'補充附件':'配置圖與附件'}</h3>
      ${previous ? '<p>新版沿用原圖及附件；新增附件預設保留原件，勾選清除原附件才會替換。</p>':''}
      ${flowFirst?'':diagramField}
      ${workPlanAttachmentField('補充附件（選填・照片或 PDF）',previous?.attachments)}
      ${'<label data-plan-remove-files '+(previous?.attachments?.length?'':'hidden')+'><input type="checkbox" name="removeFiles" '+(previous?.attachments?.length?'':'disabled')+'> 清除原附件</label>'}
      ${signature('planner','編製人簽名')}`, '送交主管審核', async (data,ink)=>{
        await persistPlan(data,ink);
      });
    let activeDraft=draft, activePrevious=previous, autosave={clear(){}};
    const persistPlan=async(data,ink,snapshot=null,{keepOpen=false}={})=>{
        const imported=source() || activeDraft?.draftSource;
        const isDraft=!!snapshot;
        if(!isDraft&&type==='lifting'&&data.get('planCranePhase')==='planning')throw Error('預定吊車規劃不可正式送審；請先切換正式明細並完成實際查驗。');
        const value = key=>String(data.get(key)||'').trim();
        const {entries,...ratings}=isDraft?{entries:draftRiskValues(snapshot),riskMethod:data.get('riskMethod')}:workRiskParse(data,riskLabels);
        const details = [...(equipment?equipment.read(data,!isDraft):labels.map((label,i)=>({label,value:value('detail'+i)}))),...compliance.read(form,!isDraft)];
        if(type==='lifting')details.push(...planCranePlanningDetails(form,details,!isDraft));
        const files = data.getAll('attachments').filter(file=>file.size);
        const referenced=await getQualificationEvidence(form,ent,getProj,getDb,project,user);
        const previousFiles=data.has('removeFiles')?[]:(activePrevious?.attachments||[]);
        const retained=[...previousFiles,...referenced.filter(file=>!previousFiles.some(old=>old?.fileId===file.fileId))];
        const prepared=await prepareWorkPlanAttachments(files,retained,false,user,id,compressInspectionPhoto);
        const fields = ['task','location','contractor','period','manager','recipient','controls','criteria','procedure','emergency'];
        const row = {...Object.fromEntries(fields.map(key=>[key,value(key)])),type,title,root,revision,
          project:project.name, client:project.client || '',status:isDraft?'draft':'pending',details,risks:encodeWorkPlanRiskRows(entries),...ratings,
          reason:predecessor?value('reason'):'初版',replaces:predecessor?.status==='approved'?predecessor.id:activePrevious?.replaces || '',
          planner:user.name,submittedBy:user.email,submittedAt:new Date().toISOString(),plannerInk:isDraft?'':ink('planner'),
          diagram:data.get('diagram').size ? await compressInspectionPhoto(data.get('diagram')) : activePrevious?.diagram||'',
          attachments:prepared.attachments,...(imported?{reusedSourceId:imported.id,reusedSourceType:imported.type}:activePrevious?.reusedSourceId?{reusedSourceId:activePrevious.reusedSourceId,reusedSourceType:activePrevious.reusedSourceType}:{})};
        if (!isDraft)validatePlanEmergencyTemplate(row.emergency);
        if (!isDraft&&!row.diagram) throw Error('請上傳配置圖');
        if(isDraft)Object.assign(row,snapshot,{submittedAt:activeDraft?.submittedAt||row.submittedAt,draftPrevious:predecessor?{id:predecessor.id,status:predecessor.status}:null,draftSource:imported?{id:imported.id,type:imported.type,draftSignature:imported.draftSignature||workSourceSignature(imported)}:null});
        const saved=await save(project,user,id,row,predecessor,false,prepared.chunks,imported,activeDraft);
        if(!saved)throw Error('帳號或專案已變更，請重新登入確認雲端儲存結果。');
        if(keepOpen){
          activeDraft=saved;activePrevious=saved;
          refreshSavedPlanFiles(form,saved);
        }
        autosave.clear();
        if(keepOpen)autosave.rekey?.(saved.id);
        return saved;
      };
    equipment?.bind(form);
    bindQualificationReuse(form,ent,getProj,{includeEvidence:true});
    workRiskBind(form,riskLine);
    const source=bindWorkSourcePicker(form,{ent,project,user,getProj,getDb,kind:'plan',planType:type,writable,apply(row){
      const assessment=!isContractorNotice(row);
      const sameTypePlan=assessment && row.type===type;
      const values={task:row.task,contractor:row.contractor,
        procedure:assessment?row.procedure:row.scope,controls:assessment?row.controls:row.followup,emergency:row.emergency,
        ...(!sameTypePlan?{location:row.location}:{}),
        ...(assessment && !sameTypePlan?{period:row.period}:{})};
      const fields=sourceFormFields(form,values);
      const risks=assessment?workPlanRiskRows(row).map(r=>[r[0],r[1],'',r[3],'',r[5]]):noticeRiskPairs(row).map(([h,c])=>[row.task,h,'',c,'','']);
      if(risks.some(r=>r[0].length>650||r[1].length>650||r[3].length>650||r[5].length>180))
        throw Error('來源危害內容超過計畫欄位容量，請依來源文件手動整理。');
      return ()=>{
        resetWorkSourceSignatures(form);
        fields();
        form.querySelector('.risk-lines').innerHTML=risks.map(riskLine).join('');
        workRiskRefresh(form);
      };
    }});
    restoreDraft(form,draft,riskLine);
    bindPlanEmergencyDiagram(form,type,[],{project,user,ent});
    if(type==='lifting')bindPlanCraneDiagram(form,previous);
    if(flowFirst)bindWorkPlanFlowExample(form,type);
    compliance.bind(form);
    const basicTools=typeof bindPlanBasicQuickTools==='function'?bindPlanBasicQuickTools(form,{project,ent,user}):null;
    if(typeof bindPlanControlChips==='function')bindPlanControlChips(form,type);
    if(typeof bindPlanRiskQuickTools==='function')bindPlanRiskQuickTools(form,type,user,()=>basicTools?.bindRiskOwnersList?.());
    if(typeof bindPlanVoiceDictation==='function')bindPlanVoiceDictation(form);
    if(typeof bindPlanDiagramAnnotator==='function')bindPlanDiagramAnnotator(form,()=>activePrevious?.diagram||'');
    if(typeof bindPlanTemplateTransfer==='function')bindPlanTemplateTransfer(form,{type,riskLineBuilder:riskLine});
    autosave=typeof bindPlanLocalAutosave==='function'?bindPlanLocalAutosave(form,{project,user,type,previousId:previousId||(cloneSource?'clone-'+cloneSource.id:''),current:()=>ent.user?.uid===user.uid&&ent.user?.email===user.email&&getProj()?.id===project.id&&!window.switchingWorkspace,snapshot:()=>({...draftSnapshot(form),localTransport:form.workTransportSnapshot?.()}),restore:snap=>restoreDraft(form,snap,riskLine)}):{clear(){}};
    if(draft?.draftSource&&form.querySelector('[data-work-source-status]'))form.querySelector('[data-work-source-status]').textContent='草稿保留來源 '+noticeDisplayCode(draft.draftSource.id)+'；送審時會重新核對來源版本。';
    bindDraftSave(form,(data,snapshot,opts)=>persistPlan(data,null,snapshot,opts));
    bindWorkPlanExample(form,type);
    bindWorkPlanTaskGuide(form,type,previous);
    bindPlanLivePreview(form,project,user,id,type,title,()=>activePrevious,data=>{
      const details=[...(equipment?equipment.read(data,false):labels.map((label,i)=>({label,value:String(data.get('detail'+i)||'').trim()}))),...compliance.read(form,false)];
      if(type==='lifting')details.push(...planCranePlanningDetails(form,details,false));
      return details;
    });
  }
  function clone(type, sourceId) {
    const source=find(sourceId);
    if(!source || source.type!==type || source.status==='draft' || type==='article213')return;
    edit(type, null, source);
  }

  function article213Picker() {
    return `<details class="plan-risk"><summary class="cursor-pointer font-bold">第 21-3 條｜自主風險評估快填</summary>
      <p class="text-xs">僅選實際符合法定範圍的作業，可複選。題庫為評估起點，非自動認定或開工許可。</p>
      ${Object.entries(ARTICLE_21_3_GROUPS).map(([group,label])=>`<details class="mt-2"><summary class="cursor-pointer font-bold">${esc(label)}</summary>
        ${ENTERPRISE_PRESETS_21_3.filter(p=>p.group===group).map(p=>`<label class="block p-2"><input type="checkbox" name="quickRiskPreset" value="${p.id}"> ${esc(p.name)}<small class="block text-slate-600">${esc(p.scope)}</small></label>`).join('')}</details>`).join('')}
      ${action('開始自主風險評估','workPermits.plans.quickSelected()',true)}</details>`;
  }
  function quickSelected() {
    const ids = [...document.querySelectorAll('input[name="quickRiskPreset"]:checked')].map(el=>el.value);
    if (!ids.length) return showToast('請先選取符合實際法定範圍的工項','info');
    editArticle213(ids);
  }
  const quickLevels = ['低','中','高'];
  function quickRiskLine(values = [], status = '') {
    const select = (name,label,options,current) => `<label>${label}<select required name="${name}"><option value="">請選擇</option>${options.map(v=>`<option ${current===v?'selected':''}>${esc(v)}</option>`).join('')}</select></label>`;
    return `<fieldset class="plan-risk"><div class="permit-grid plan-risk-fields">
      ${field('risk0','作業步驟／工項',values[0])}
      ${field('risk1','危害因素',values[1])}
      ${`<div data-manual-field>${select('risk2','原始風險',quickLevels,values[2])}</div>${workMatrixControl('risk2','原始風險')}`}
      ${`<div data-manual-field>${select('risk4','預估殘餘風險',quickLevels,values[4])}</div>${workMatrixControl('risk4','預估殘餘風險')}`}
      ${field('risk3','防護措施（可修改）',values[3])}
      ${field('risk5','防護責任人',values[5])}
      ${select('riskStatus','措施執行查核', ['尚未確認','已查核','未通過、待改善'],status)}
      </div>${action('移除此步驟',"const f=this.closest('form');this.closest('fieldset').remove();f.dispatchEvent(new Event('change',{bubbles:true}))")}</fieldset>`;
  }
  function editArticle213(ids, previous) {
    const project = getProj(), user = ent.user;
    if (!user || !writable(project) || !Array.isArray(ids) || !ids.length) return;
    const draft=previous?.status==='draft'?previous:null;
    if(draft&&draft.author!==user?.uid)return;
    const predecessor=draft?.draftPrevious?{id:draft.draftPrevious.id,status:draft.draftPrevious.status}:draft?null:previous;
    const presets = [...new Set(ids)].map(article213Preset);
    if (presets.some(p=>!p || !p.clause)) return showToast('請重新選擇列管工項','warning');
    const root = previous?.root || 'PL-'+generateMeetingKey();
    const revision = previous?.status==='draft'?previous.revision:(previous?.revision || 0)+1;
    const id = root+'-R'+String(revision).padStart(2,'0');
    const title = WORK_PLANS.article213[0];
    // Retain text when revising, but require a fresh rating and control check.
    const risks = previous ? workPlanRiskRows(previous).map(r=>[r[0],r[1],'',r[3],'',r[5]]) :
      presets.flatMap(p=>p.hazards.map((hazard,i)=>[p.name,hazard,'',p.measures[i],'',user.name]));
    const area = (key,label,value='')=>workGuidedLabel(label,`<textarea required name="${key}" rows="2" maxlength="${key==='emergency'?1800:650}" ${workHintAttributes(label)}>${esc(value)}</textarea>`);
    const form = dialog(title,`<p>${esc(project.name)} ｜ ${esc(id)}</p>
      <p>可採 3×3 參考矩陣選擇可能性與嚴重度，自動計算風險；也可依公司準則手動分級。任何分數均不表示允許開工。</p>
      <div class="permit-grid">${field('task','作業名稱',previous?.task || presets.map(p=>p.name).join('、'))}
      ${field('location','作業地點',previous?.location)}
      ${field('contractor','承攬／執行單位',previous?.contractor || project.contractors?.[0])}
      ${field('period','預定施工期間',previous?.period)}
      ${field('manager','現場負責人',previous?.manager || user.name)}</div>
      ${predecessor ? field('reason','改版原因及變更範圍',draft?.reason) : ''}
      <h3>適用範圍（請核對現場實況）</h3>
      ${presets.map(p=>`<p><b>${esc(p.name)}</b>：${esc(p.scope)}</p>`).join('')}
      ${area('procedure','實際作業條件、範圍及共同作業分工',previous?.procedure)}
      ${workRiskMethodSelector(previous ? (previous.riskMethod==='matrix'?'matrix':'manual'):'matrix')}
      ${field('criteria','風險分級依據／可接受標準（公司準則或評估指引）',previous?.criteria)}
      <h3>逐項快評</h3>
      <p>範例非完整清單，請增刪、修改並查核實際控制；未確認或未通過須在開工前完成改善，不能以本紀錄代替現場查驗。</p>
      <div class="risk-lines">${risks.map(r=>quickRiskLine(r)).join('')}</div>
      <button type="button" class="permit-action add-risk">＋ 新增危害</button>
      ${area('controls','停工條件、改善／複核及執行佐證說明',previous?.controls)}
      ${area('emergency','緊急應變與救援安排',previous?.emergency)}
      <label>現場照片或配置圖（選填）<input type="file" accept="image/*" name="diagram"></label>
      ${workPlanAttachmentField('佐證附件（選填・照片或 PDF）',previous?.attachments)}
      ${'<label data-plan-remove-files '+(previous?.attachments?.length?'':'hidden')+'><input type="checkbox" name="removeFiles" '+(previous?.attachments?.length?'':'disabled')+'> 清除原附件（未勾選則保留原件）</label>'}
      <p>本紀錄需保存至少三年，通報須另外於官方指定平台完成；核備不是政府核准或作業許可。</p>
      ${signature('planner','評估人簽名')}`,'送交主管核備',async (data,ink)=>{await persistArticle(data,ink);});
    let activeDraft=draft, activePrevious=previous, autosave={clear(){}};
    const persistArticle=async(data,ink,snapshot=null,{keepOpen=false}={})=>{
        const isDraft=!!snapshot;
        const value=key=>String(data.get(key)||'').trim();
        const {entries,...ratings}=isDraft?{entries:draftRiskValues(snapshot),riskMethod:data.get('riskMethod')}:workRiskParse(data,riskLabels,true);
        const riskChecks=data.getAll('riskStatus');
        if (!isDraft&&(entries.length!==riskChecks.length || riskChecks.some(v=>!['尚未確認','已查核','未通過、待改善'].includes(v)))) throw Error('請完整填寫逐項評估');
        const files=data.getAll('attachments').filter(file=>file.size);
        const prepared=await prepareWorkPlanAttachments(files,activePrevious?.attachments,data.has('removeFiles'),user,id,compressInspectionPhoto);
        const row={...Object.fromEntries(['task','location','contractor','period','manager','criteria','procedure','controls','emergency'].map(k=>[k,value(k)])),
          type:'article213',title,root,revision,project:project.name,client:project.client||'',recipient:'企業內部核備',
          status:isDraft?'draft':'pending',details:presets.map(p=>({label:p.name,value:p.scope})),risks:encodeWorkPlanRiskRows(entries),riskChecks,...ratings,
          article213PresetIds:presets.map(p=>p.id),reason:predecessor?value('reason'):'初版',
          replaces:predecessor?.status==='approved'?predecessor.id:activePrevious?.replaces||'',
          planner:user.name,submittedBy:user.email,submittedAt:new Date().toISOString(),plannerInk:isDraft?'':ink('planner'),
          diagram:data.get('diagram')?.size?await compressInspectionPhoto(data.get('diagram')):activePrevious?.diagram||'',
          attachments:prepared.attachments};
        if(!isDraft)validatePlanEmergencyTemplate(row.emergency);
        if(isDraft)Object.assign(row,snapshot,{submittedAt:activeDraft?.submittedAt||row.submittedAt,draftPrevious:predecessor?{id:predecessor.id,status:predecessor.status}:null});
        const saved=await save(project,user,id,row,predecessor,false,prepared.chunks,null,activeDraft);
        if(!saved)throw Error('帳號或專案已變更，請重新登入確認雲端儲存結果。');
        if(keepOpen){
          activeDraft=saved;activePrevious=saved;
          refreshSavedPlanFiles(form,saved);
        }
        autosave.clear();
        if(keepOpen)autosave.rekey?.(saved.id);
        return saved;
      };
    workRiskBind(form,quickRiskLine);
    restoreDraft(form,draft,quickRiskLine);
    bindPlanEmergencyDiagram(form,'article213',presets,{project,user,ent});
    const basicTools=typeof bindPlanBasicQuickTools==='function'?bindPlanBasicQuickTools(form,{project,ent,user}):null;
    if(typeof bindPlanControlChips==='function')bindPlanControlChips(form,'article213');
    if(typeof bindPlanRiskQuickTools==='function')bindPlanRiskQuickTools(form,'article213',user,()=>basicTools?.bindRiskOwnersList?.());
    if(typeof bindPlanVoiceDictation==='function')bindPlanVoiceDictation(form);
    if(typeof bindPlanDiagramAnnotator==='function')bindPlanDiagramAnnotator(form,()=>activePrevious?.diagram||'');
    autosave=typeof bindPlanLocalAutosave==='function'?bindPlanLocalAutosave(form,{project,user,type:'article213',previousId:previous?.id||presets.map(p=>p.id).sort().join(','),current:()=>ent.user?.uid===user.uid&&ent.user?.email===user.email&&getProj()?.id===project.id&&!window.switchingWorkspace,snapshot:()=>draftSnapshot(form),restore:snap=>restoreDraft(form,snap,quickRiskLine)}):{clear(){}};
    if(draft?.draftSource&&form.querySelector('[data-work-source-status]'))form.querySelector('[data-work-source-status]').textContent='草稿保留來源 '+noticeDisplayCode(draft.draftSource.id)+'；送審時會重新核對來源版本。';
    bindDraftSave(form,(data,snapshot,opts)=>persistArticle(data,null,snapshot,opts));
    bindWorkPlanExample(form,'article213',presets);
    bindWorkPlanTaskGuide(form,'article213',previous);
    bindPlanLivePreview(form,project,user,id,'article213',title,()=>activePrevious,()=>presets.map(p=>({label:p.name,value:p.scope})),'企業內部核備');
  }
  function sections(row,paper=false) {
    const line = (key,value) => `<div><strong>${esc(key)}</strong><span>${esc(value)}</span></div>`;
    const image = (label,url) => imageSource(url) ?
      `<div class="plan-image"><strong>${esc(label)}</strong><img src="${imageSource(url)}" alt="${esc(label)}"></div>` : '';
    const signatureLine = (label,url) => imageSource(url) ?
      `<div><strong>${esc(label)}</strong><img style="max-height:72px" src="${imageSource(url)}" alt="${esc(label)}"></div>` : '';
    const preliminary=isPlanCranePreliminary(row),flowFirst=Object.hasOwn(WORK_PLAN_FLOW_EXAMPLES,row.type);
    const details=workEquipmentDisplayDetails((row.details||[]).filter(item=>!isPlanCranePlanningDetail(item)),row.type);
    return [
      ['工程概要', [line('工程名稱',row.project),line('業主',row.client),line('送審單位',row.recipient),
        line('作業名稱',row.task),line('地點',row.location),line('承攬廠商',row.contractor),
        line('施工期間',row.period),line('現場負責人',row.manager),line('版次說明',row.reason),...(preliminary?[line('規劃狀態','預定規劃，待實際機具進場查驗；非核准吊掛計畫或開工許可')]:[]),...(row.reusedSourceId?[line('文字資料來源（非核准）',noticeDisplayCode(row.reusedSourceId))]:[])]],
      ...(preliminary?[
        ['施工流程與動線檢討',[line('預定施工程序與時程',row.procedure||'尚待填寫'),line('動線、警戒與停工條件',row.controls||'尚待確認'),image('進場路線／吊掛動線及現場配置圖',row.diagram)||line('實際動線及配置圖','尚未附圖，須依現場完成路線、站位、警戒、障礙及交叉作業檢討；通用示意不得代替。')]],
        ['預定物料清單',planCranePreliminaryCargoRows(row)]
      ]:flowFirst?[['施工流程與動線檢討',[line('施工程序',row.procedure),line('防護與停工條件',row.controls),image('現場配置圖',row.diagram)||line('現場配置圖','尚未附圖，待補實際配置及動線。')]]]:[['施工流程與配置', [...details.map(item=>line(item.label,item.value)),line('施工程序',row.procedure),line('防護與停工條件',row.controls),...planCraneDiagramRows(row)]]]),
      ['風險評估表', [line('評估依據',row.criteria),...(row.riskMethod ? [line('評估方式',row.riskMethod==='matrix'?'3×3 參考矩陣｜'+(row.riskMatrixVersion||''): '公司自訂分級')] : []),...workPlanRiskRows(row).map((risk,index)=>
        `<div class="plan-risk-table"><strong>${index+1}. ${esc(risk[0])}</strong><span>${risk.slice(1).map((value,i)=>
          `<b>${riskLabels[i+1]}</b>　${esc(value)}`).join('<br>') + (row.type==='article213' ? '<br><b>措施執行查核</b>　'+esc(row.riskChecks?.[index] || '尚未確認') : '')}</span></div>`)]],
      ...(preliminary?[['預定吊車及進場查驗',[...planCranePreliminaryRows(row),...planCraneDiagramRows(row)]]]:[]),
      ...(flowFirst?[['作業條件、人員配置與查核事項',details.map(item=>line(item.label,item.value))]]:[]),
      [preliminary||flowFirst?'緊急應變與演練':'緊急應變與配置圖',[...planEmergencyDiagramRows(row),...(preliminary||flowFirst?[]:[image('現場配置圖',row.diagram)])]],
      ['附件',((row.attachments||[]).length ? row.attachments.map((file,i)=>isWorkPlanPdf(file)?
        line('PDF 附件 '+(i+1),file.name+' ｜ '+workPlanPdfSize(file.size)+'\n原始 PDF 請於專案計畫書檢視下載。'):image('附件 '+(i+1),file)) : (row.previewFiles?.length?[]:[line('附件','無補充附件')])).concat((row.previewFiles||[]).map(name=>line('本次選取的附件（尚未儲存）',name)),(row.previewPhotos||[]).map((url,i)=>image('本次選取的照片 '+(i+1)+'（尚未儲存）',url)))],
      ['簽核紀錄',[...(paper?[]:[line('編製',row.planner+' ｜ '+row.submittedBy+' ｜ '+row.submittedAt)]),signatureLine('編製人簽名',row.plannerInk),
        line('專案審核',row.status==='draft'?'未送審草稿，無有效簽名':row.review || '待審核'),signatureLine('主管簽名',row.reviewInk),workPaperReviewHtml()]],
    ];
  }

  // Preserve all entered text in A4; split an unusually long row by content rather than shrinking type.
  function printablePlanSections(row){
    const line=(label,value)=>`<div><strong>${esc(label)}</strong><span>${esc(value)}</span></div>`;
    const chunkText=(label,value)=>{
      const result=[];let text='',count=0,newlines=0;
      const flush=()=>{result.push(line(label+(result.length?'（續）':''),text));text='';count=0;newlines=0;};
      for(const ch of String(value??'')){
        if(count>=350 || newlines>=14)flush();
        text+=ch;count++;if(ch==='\n')newlines++;
      }
      if(text||!result.length)flush();
      return result;
    };
    let riskIndex=0;
    return sections(row,true).map(([heading,rows])=>[heading,rows.flatMap(html=>{
      if(!html)return [];
      const template=document.createElement('template');template.innerHTML=html;
      const block=template.content.firstElementChild;
      if(!block)return [html];
      if(block.classList.contains('plan-risk-table')){
        const index=riskIndex++,risk=workPlanRiskRows(row)[index];
        const content=risk.join('\n');
        if(content.length<=850 && (content.match(/\n/g)||[]).length<=14)return [html];
        return [...risk.flatMap((value,i)=>chunkText((index+1)+'. '+riskLabels[i],value)),
          ...(row.type==='article213'?chunkText((index+1)+'. 措施執行查核',row.riskChecks?.[index]||'尚未確認'):[])];
      }
      const key=block.querySelector(':scope > strong'),value=block.querySelector(':scope > span');
      if(!key || !value || value.children.length || block.classList.contains('work-paper-review'))return [html];
      const text=value.textContent;
      return text.length>350 || (text.match(/\n/g)||[]).length>14?chunkText(key.textContent,text):[html];
    })]);
  }

  function view(id) {
    const row = find(id), project = getProj(), user = ent.user;
    if (!row || !user || !window.isEnterprisePlanActive()) return;
    const downloads=(row.attachments||[]).map((file,index)=>isWorkPlanPdf(file)?
      action('下載原始 PDF：'+file.name,`workPermits.plans.downloadAttachment('${eventArg(id)}',${index})`):'').filter(Boolean).join('');
    const sheet = `<p>${esc(id)} · ${esc(statuses[row.status])}</p>`+sections(row).map(([title,lines])=>
      `<h3>${title}</h3><article class="permit-sheet">${lines.join('')}</article>`).join('')+
      (downloads?`<div class="work-pdf-downloads">${downloads}</div>`:'')+
      `<div class="work-pdf-downloads">${row.status==='draft'?'':action('一鍵送審包 ZIP',`workPermits.plans.submissionPackage('${eventArg(id)}')`,true)}</div>`;
    if (!writable(project) || !isPmOrAdmin(project) || row.status!=='pending') return dialog(name(row),sheet);
    dialog(name(row),sheet+`${row.type==='article213'?'<p>主管核備僅確認評估紀錄，不表示現場查驗通過或准予開工。</p>':''}<label>主管審核<select name="decision" required><option value="">請選擇</option>
      <option value="approved">核准</option><option value="rejected">退回修訂</option></select></label>
      ${field('comment','審核意見')}${signature('review','審核人簽名')}`, '確認簽核', async (data,ink)=>{
        await save(project,user,id,{status:data.get('decision'),reviewInk:ink('review'),
          review:user.name+' ｜ '+user.email+' ｜ '+new Date().toISOString()+'\n'+data.get('comment')},row,true);
      });
  }

  async function downloadAttachment(id,index){
    const project=getProj(),user=ent.user;
    const current=()=>ent.user?.uid===user?.uid && getProj()?.id===project?.id && window.isEnterprisePlanActive();
    if(!project || !user || !current())return;
    try{
      const ref=getDb().collection('projects').doc(project.id).collection('plans');
      const doc=await ref.doc(id).get({source:'server'});
      const file=doc.data()?.attachments?.[index];
      if(!doc.exists || !validWorkPlanPdf(file) || !current())throw Error('查無可下載的 PDF 附件。');
      showToast('正在核對並下載原始附件…','info');
      const bytes=await decodeWorkPlanPdf(file,async partId=>{
        if(!current())throw Error('帳號或專案已切換。');
        const part=await ref.doc(partId).get({source:'server'});
        if(part.metadata?.fromCache)throw Error('尚未取得伺服器附件。');
        return part.data();
      });
      if(!current())throw Error('帳號或專案已切換。');
      triggerBlobDownload(new Blob([bytes],{type:'application/pdf'}),file.name);
      showToast('PDF 附件驗證及下載完成','success');
    }catch(e){showToast('附件下載失敗：'+e.message,'error');}
  }

  // The exact same A4 renderer is used for the single PDF and the ZIP package.
  async function buildPlanPdfBlob(row,current=()=>true,preview=false) {
    if(!current())throw Error('帳號或專案已切換。');
    const id=row.id;
    const stage = document.createElement('div');
    stage.className = 'plan-print';
    document.body.appendChild(stage);
    try {
      const pages = [];
      const toc = [];
      const addPage = heading=>{
        const page = document.createElement('section');
        page.innerHTML = `<header>${esc(name(row))} ｜ ${esc(id)} ｜ ${esc(statuses[row.status])}</header>
          <h2>${esc(heading)}</h2><article class="permit-sheet"></article><footer></footer>`;
        stage.appendChild(page);
        pages.push(page);
        return page.querySelector('article');
      };
      if (row.type==='article213') {
        // Compact independent assessment PDF, no redundant plan cover or index.
        let sheet=addPage('自主風險評估紀錄');
        await document.fonts.ready;
        for (const [heading,lines] of printablePlanSections(row)) {
          if (heading==='附件' && !row.attachments.length && !row.previewFiles?.length) continue;
          for (const [i,html] of lines.entries()) {
            if (!html) continue;
            const markup=(i===0 ? '<div><strong>區段</strong><span>'+esc(heading)+'</span></div>' : '')+html;
            const oldCount=sheet.childElementCount;
            sheet.insertAdjacentHTML('beforeend',markup);
            const blocks=[...sheet.children].slice(oldCount);
            await Promise.all(blocks.flatMap(block=>[...block.querySelectorAll('img')].map(img=>img.decode())));
            if (sheet.offsetHeight>904) {
              blocks.forEach(block=>block.remove());
              sheet=addPage(heading+'（續）');
              sheet.append(...blocks);
              if (sheet.offsetHeight>904) throw Error('單項內容過長，請分段填寫');
            }
          }
        }
      } else {
      const cover = addPage(name(row));
      cover.parentElement.classList.add('plan-cover');
      cover.innerHTML = [row.project,row.task,row.contractor,row.period,'送審單位　'+row.recipient].map(value=>{
        const text=String(value||'');
        return `<p>${esc(text.length>100?text.slice(0,100)+'…（詳工程概要）':text)}</p>`;
      }).join('');
      const index = addPage('目錄');
      await document.fonts.ready;
      for (const [heading,lines] of printablePlanSections(row)) {
        toc.push([heading,pages.length+1]);
        let sheet = addPage(heading);
        for (const html of lines) {
          sheet.insertAdjacentHTML('beforeend',html);
          const block = sheet.lastElementChild;
          await Promise.all([...block.querySelectorAll('img')].map(img=>img.decode()));
          if (sheet.offsetHeight>904) {
            sheet = addPage(heading+'（續）');
            sheet.appendChild(block);
            if (sheet.offsetHeight>904) throw Error('單項內容過長，請分段填寫');
          }
        }
      }
      index.innerHTML = toc.map(([heading,page])=>`<div><strong>${heading}</strong><span>第 ${page} 頁</span></div>`).join('');
      }
      if(preview){
        if(!current())throw Error('帳號或專案已切換。');
        pages.forEach((page,i)=>page.querySelector('footer').textContent=row.id+' ｜ '+(row.status==='draft'?'未送審草稿預覽':'已存紀錄預覽')+' ｜ '+(i+1)+' / '+pages.length);
        return livePreviewPaperPages(pages);
      }
      const doc = new window.jspdf.jsPDF({unit:'mm',format:'a4'});
      for (const [i,page] of pages.entries()) {
        if(!current())throw Error('帳號或專案已切換。');
        page.querySelector('footer').textContent = row.id+'　｜　'+(i+1)+' / '+pages.length;
        const canvas = await html2canvas(page,{scale:1.6,backgroundColor:'#fff',logging:false});
        if (i) doc.addPage();
        doc.addImage(canvas.toDataURL('image/jpeg',.93),'JPEG',0,0,210,297);
        canvas.width = canvas.height = 0;
      }
      if(!current())throw Error('帳號或專案已切換。');
      return doc.output('blob');
    } finally { stage.remove(); }
  }

  async function pdf(id,preview=false) {
    const row=find(id),project=getProj(),user=ent.user;
    const current=()=>!!user && ent.user?.uid===user.uid && getProj()?.id===project?.id && window.isEnterprisePlanActive();
    if(!row || !current())return;
    try{
      if(preview)return openWorkPaperPreview(name(row),valid=>buildPlanPdfBlob(row,valid,true),current,()=>pdf(id));
      const blob=await buildPlanPdfBlob(row,current);
      if(!current())return;
      triggerBlobDownload(blob,row.id+(row.status==='draft'?'-未送審草稿':'')+'.pdf');
    }catch(e){showToast('計畫書匯出失敗：'+e.message,'error');}
  }

  function submissionName(value,maxBytes=90){
    let out='';
    for(const ch of String(value||'').replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').trim()){
      if(new TextEncoder().encode(out+ch).length>maxBytes)break;
      out+=ch;
    }
    return out.replace(/[. ]+$/g,'') || '未命名';
  }
  function savedPhotoBytes(value){
    const match=imageSource(value).match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/i);
    if(!match)throw Error('照片或配置圖無法辨識，請核對原紀錄。');
    const bytes=base64ToBytes(match[2]);
    if(!bytes.length)throw Error('照片或配置圖沒有內容。');
    const ext=match[1].toLowerCase()==='jpeg'?'jpg':match[1].toLowerCase();
    return {bytes,ext};
  }
  const snapshotKey=value=>JSON.stringify(value,(_,v)=>v && typeof v==='object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(key=>[key,v[key]])):v);
  let packaging=false;
  async function submissionPackage(id){
    const project=getProj(),user=ent.user;
    const current=()=>!!project && !!user && ent.user?.uid===user.uid && ent.user?.email===user.email &&
      getProj()?.id===project.id && window.isEnterprisePlanActive();
    if(!current() || packaging)return;
    packaging=true;
    try{
      if(!window.fflate?.zipSync)throw Error('ZIP 模組無法使用，請重新整理。');
      const plans=getDb().collection('projects').doc(project.id).collection('plans');
      const fresh=async()=>{
        if(!current())throw Error('帳號或專案已切換。');
        const snap=await plans.doc(id).get({source:'server'});
        const row=snap.data();
        if(!snap.exists || snap.metadata?.fromCache || snap.metadata?.hasPendingWrites ||
           !row || row.id!==id || !Object.hasOwn(WORK_PLANS,row.type) || !Object.hasOwn(statuses,row.status) || row.status==='draft' ||
           !Array.isArray(row.attachments))throw Error('目前無法確認計畫書版本或完整資料。');
        if(!current())throw Error('帳號或專案已切換。');
        return row;
      };
      showToast('正在核對計畫書與附件，請稍候…','info');
      const row=await fresh(),before=snapshotKey(row);
      const entries=Object.create(null), listing=[];
      const add=async(path,bytes)=>{
        if(!current())throw Error('帳號或專案已切換。');
        if(Object.hasOwn(entries,path))throw Error('附件名稱重複，已停止產生送審包。');
        entries[path]=bytes;
        listing.push(path+' ｜ '+bytes.byteLength.toLocaleString('en-US')+' bytes ｜ SHA-256 '+await workPlanPdfHash(bytes));
      };
      if(row.diagram){
        const {bytes,ext}=savedPhotoBytes(row.diagram);
        await add('02-配置圖/01-現場配置圖.'+ext,bytes);
      }else if(row.type!=='article213')throw Error('缺少配置圖，不能產生完整送審包。');
      for(const [index,file] of row.attachments.entries()){
        const prefix='03-佐證附件/'+String(index+1).padStart(2,'0')+'-';
        if(isWorkPlanPdf(file)){
          const bytes=await decodeWorkPlanPdf(file,async partId=>{
            if(!current())throw Error('帳號或專案已切換。');
            const snap=await plans.doc(partId).get({source:'server'});
            if(!snap.exists || snap.metadata?.fromCache || snap.metadata?.hasPendingWrites)throw Error('附件資料尚未完整同步。');
            return snap.data();
          });
          // Preserve exact PDF bytes and original name; only sanitize the archive entry's path.
          const baseName=submissionName(file.name.replace(/\.pdf$/i,''),125);
          await add(prefix+baseName+'.pdf',bytes);
        }else{
          const {bytes,ext}=savedPhotoBytes(file);
          await add(prefix+'已保存照片.'+ext,bytes);
        }
      }
      await add('01-作業計畫書-'+submissionName(id,65)+'.pdf',new Uint8Array(await (await buildPlanPdfBlob(row,current)).arrayBuffer()));
      if(snapshotKey(await fresh())!==before)throw Error('計畫書版次或審核狀態已變更，請重新下載。');
      const status=statuses[row.status];
      entries['00-送審清單.txt']=new TextEncoder().encode('\ufeff'+[
        'SafeSite TBM｜作業計畫書送審資料包',
        '目前專案：'+[project.code,project.name].filter(Boolean).join(' ｜ '),
        '計畫書工程名稱：'+(row.project||project.name||''),
        '計畫書：'+name(row),'文件編號：'+id,'版次：'+(row.revision??''),
        '專案審核狀態：'+status,'匯出時間：'+new Date().toLocaleString('zh-TW',{timeZone:'Asia/Taipei'}),
        '此資料包僅整理已儲存的文件；不等同政府通報完成、業主核准或開工許可。原始 PDF 未轉檔；照片為系統已保存的版本。',
        row.diagram?'配置圖：有':'配置圖：未附（自主風險評估選填）',
        '佐證附件：'+row.attachments.length+' 份',
        '檔案清單（大小與 SHA-256 檢查碼）：',...listing
      ].join('\r\n'));
      if(!current())throw Error('帳號或專案已切換。');
      // Most files are already compressed. ZIP storage mode avoids freezing mobile devices.
      const zip=window.fflate.zipSync(entries,{level:0});
      if(!current())throw Error('帳號或專案已切換。');
      const filename=[submissionName(project.code||'專案',40),submissionName(project.name,65),submissionName(id,55),status,'送審包'].join('-')+'.zip';
      triggerBlobDownload(new Blob([zip],{type:'application/zip'}),filename);
      showToast('送審包已產生，含計畫書及 '+row.attachments.length+' 份佐證。','success');
    }catch(e){showToast('完整送審包未產生：'+e.message,'error');}
    finally{packaging=false;}
  }

  let openingPreliminary=false;
  async function issuePreliminary(id){
    const p=getProj(),u=ent.user,chosen=find(id);
    const current=()=>writable(getProj())&&getProj()?.id===p?.id&&ent.user?.uid===u?.uid&&ent.user?.email===u?.email&&!window.switchingWorkspace;
    const owns=row=>row?.author===u?.uid&&row?.submittedBy===u?.email;
    if(openingPreliminary||!current()||!isPlanCranePreliminary(chosen)||!owns(chosen))return;
    openingPreliminary=true;
    try{
      const snap=await getDb().collection('projects').doc(p.id).collection('plans').doc(id).get({source:'server'}),fresh=snap.data();
      if(!current()||!snap.exists||snap.metadata?.fromCache||snap.metadata?.hasPendingWrites||fresh?.id!==id||!owns(fresh)||!isPlanCranePreliminary(fresh))
        throw Error('預定規劃草稿已變更或尚未同步，請重新開啟。');
      const groups=planCranePlanningGroups(fresh.details);
      if(!fresh.task?.trim()||!fresh.location?.trim()||!groups.size||[...groups.values()].some(g=>!planCraneNumeric(g.tonnage)||!g.scope?.trim()))throw Error('請先完成規劃工項、地點及各台預計吊車噸級與施工範圍。');
      const suffix='\n（預定規劃參考：'+id+'；非核准計畫）',task=String(fresh.task);
      openPermit('lifting',null,null,false,{id,task:task.length+suffix.length<=650?task+suffix:task,location:fresh.location,contractor:fresh.contractor||'',summary:[...groups].map(([key,g])=>key+'｜概估 '+g.tonnage+' t｜'+g.scope).join('\n')});
    }catch(e){showToast('開啟吊掛許可失敗：'+e.message,'error');}
    finally{openingPreliminary=false;}
  }
  function issue(id) {
    const row = find(id);
    if (row?.status==='approved') {
      if (row.type==='article213') return window.startWorkDay('project',row.article213PresetIds,[],row.id);
      openPermit(row.type,row);
    }
  }
  return {panel,edit,clone,view,pdf,issue,issuePreliminary,quickSelected,downloadAttachment,submissionPackage,buildPlanPdfBlob};
}
