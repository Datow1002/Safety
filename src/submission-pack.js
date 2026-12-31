  // Local account/project deletion removes only matching assembly drafts.
async function clearSubmissionDrafts(uid,projectId=''){
    if(!uid)return;
    const prefix='tbm_submission_draft_v1:'+encodeURIComponent(uid)+':',exact=projectId?prefix+encodeURIComponent(projectId):'';
    const db=await openTbmIndexedDb();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('kv','readwrite'),store=tx.objectStore('kv'),req=store.openCursor();
      req.onsuccess=()=>{const c=req.result;if(!c)return;if(typeof c.key==='string'&&(exact?c.key===exact:c.key.startsWith(prefix)))c.delete();c.continue();};
      tx.oncomplete=()=>{db.close();resolve();};tx.onerror=tx.onabort=()=>{db.close();reject(tx.error||Error('清除本機草稿失敗'));};
    });
  }

// An explicit, project-scoped download. No cloud writes, changes to approval or automatic transmission.
function createEnterpriseSubmissionPack({ent,getProj,getDb,dialog,plans,notices,buildPermitPdfBlob}){
  const esc=escapeHtml;
  const MAX_DOCUMENTS=12,MAX_LOCAL=10*1024*1024,MAX_PACK=40*1024*1024;
  const categories=[
    ['plan','作業計畫書'],['assessment','已核備風險評估'],['notice','承攬商行前危害告知'],
    ['permit','作業許可'],['qualification','人員／機具資格佐證']
  ];
  const statusLabels={pending:'待審核',approved:'已核准',rejected:'已退回',superseded:'已改版（歷史）',signed:'雙方簽認紀錄',closed:'已結案'};
  const categoryTitle=key=>categories.find(c=>c[0]===key)?.[1]||'文件';
  const qualification=row=>row?.kind==='qualification-ledger-v1'&&row?.type==='qualification-ledger'&&row?.status==='qualification'&&['person','machine'].includes(row.category);
  const typeOf=(collection,row)=>{
    if(collection==='permits')return !isPermitDraft(row)&&Object.hasOwn(PERMIT_TYPES,row?.type)&&['pending','approved','rejected','closed'].includes(row.status)?'permit':'';
    if(qualification(row))return 'qualification';
    if(isContractorNotice(row)&&row.status==='signed')return 'notice';
    if(row?.type==='article213')return row.status==='approved'?'assessment':'';
    return Object.hasOwn(WORK_PLANS,row?.type)&&['pending','approved','rejected','superseded'].includes(row.status)?'plan':'';
  };
  const dateStatus=row=>{
    if(row.disabled)return '停用紀錄，須人工核對';
    const statuses=[];
    for(let i=1;i<=(row.category==='person'?1:3);i++){
      const expiry=row['cert'+i+'Expiry'];
      if(!expiry||!/^\d{4}-\d{2}-\d{2}$/.test(expiry))statuses.push('第 '+i+' 項效期待確認');
      else if(expiry<getLocalDateString())statuses.push('第 '+i+' 項已逾效期');
      else if(expiry===getLocalDateString())statuses.push('第 '+i+' 項今日到期');
    }
    return statuses.join('、')||'依登錄日期核對；不代表資格已審查';
  };
  const status=(row,type)=>type==='qualification'?(typeof qualificationStatus==='function'?qualificationStatus(row).label:dateStatus(row)):
    type==='assessment'?'已核備':type==='permit'&&row.status==='approved'&&(!row.date||row.date<getLocalDateString()||(row.date===getLocalDateString()&&row.end<=getLocalTimeString()))?'已核准（時段已屆／待確認）':statusLabels[row.status]||'待確認';
  const label=(row,type)=>type==='qualification'?[row.name,row.company,row.detail].filter(Boolean).join('｜'):
    [row.title||categoryTitle(type),row.task,row.contractor,row.location].filter(Boolean).join('｜');
  const snapshot=value=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(key=>[key,v[key]])):v);
  const validId=id=>typeof id==='string'&&id.length>0&&id.length<=180&&!/[\/\\\x00-\x1f]/.test(id)&&id!=='.'&&id!=='..';
  const assertCurrent=(current)=>{if(!current())throw Error('帳號、專案或視窗已切換，請重新開始。');};
  function namePart(value,max=100){
    let out='';
    for(const ch of String(value??'').replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g,'-').trim()){
      if(new TextEncoder().encode(out+ch).length>max)break;
      out+=ch;
    }
    // Do not allow paths, hidden traversal names or Windows reserved basenames.
    return out.replace(/^[. ]+|[. ]+$/g,'')||'未命名';
  }
  function photoBytes(value){
    const m=imageSource(value).match(/^data:image\/(png|jpeg|webp);base64,([a-z0-9+/=]+)$/i);
    if(!m)throw Error('已保存配置圖／照片無法辨識，請核對原件。');
    const bytes=base64ToBytes(m[2]);if(!bytes.length)throw Error('已保存照片沒有內容。');
    return {bytes,ext:m[1].toLowerCase()==='jpeg'?'jpg':m[1].toLowerCase()};
  }
  async function localFile(file){
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(!bytes.length||bytes.length!==file.size)throw Error('補充附件無法讀取：'+file.name);
    const ext=file.name.split('.').pop().toLowerCase();
    const isPng=bytes.length>8&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v);
    const isJpg=bytes.length>3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
    const isWebp=bytes.length>=12&&String.fromCharCode(...bytes.subarray(0,4))==='RIFF'&&String.fromCharCode(...bytes.subarray(8,12))==='WEBP';
    if(!((ext==='pdf'&&isPdfHeader(bytes))||(['jpg','jpeg'].includes(ext)&&isJpg)||(ext==='png'&&isPng)||(ext==='webp'&&isWebp)))
      throw Error('附件只接受有效 PDF、JPG、PNG 或 WebP：'+file.name);
    return bytes;
  }
  // A local, account/project-scoped assembly draft, never a project submission.
  const draftPrefix='tbm_submission_draft_v1:';
  const draftKey=(uid,projectId)=>draftPrefix+encodeURIComponent(uid)+':'+encodeURIComponent(projectId);
  async function deleteSavedSubmissionDraft(key,expected,active){
    const db=await openTbmIndexedDb();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('kv','readwrite'),store=tx.objectStore('kv');let removed=false,reason='';
      const req=store.get(key);
      req.onsuccess=()=>{const actual=req.result;if(!active()||!actual||actual.uid!==expected.uid||actual.projectId!==expected.projectId||actual.savedAt!==expected.savedAt||actual.token!==expected.token||actual.version!==expected.version){reason='草稿已變更、已刪除或帳號已切換';return;}store.delete(key);removed=true;};
      req.onerror=()=>{reason='無法核對本機草稿';};
      tx.oncomplete=()=>{db.close();if(removed)resolve();else reject(Error(reason||'草稿未刪除'));};tx.onerror=tx.onabort=()=>{db.close();reject(tx.error||Error('本機草稿清除未完成'));};
    });
  }
  async function draftStore(key,mode,value){
    const db=await openTbmIndexedDb();
    return new Promise((resolve,reject)=>{
      let tx,result;
      try{
        tx=db.transaction('kv',mode==='get'?'readonly':'readwrite');
        const store=tx.objectStore('kv');
        const req=mode==='get'?store.get(key):mode==='delete'?store.delete(key):store.put(value,key);
        req.onsuccess=()=>{result=req.result;};
        tx.oncomplete=()=>{db.close();resolve(result);};
        tx.onabort=tx.onerror=()=>{db.close();reject(tx.error||Error('本機草稿儲存未完成'));};
      }catch(e){db.close();reject(e);}
    });
  }
  function panel(project){
    if(!project||!ent.user||!window.isEnterprisePlanActive())return '';
    return '<section class="permit-panel"><div class="work-guide-banner"><h3>整合送審文件包</h3><p>跨表單勾選計畫、評估、告知、許可及資格證明，加入業主要求附件，一次下載 A4 清單與 ZIP。僅整檔，不等同簽核或送件。</p>'+((ent.partialDetails||[]).some(k=>['plans','permits','qualifications'].includes(k))?'<p>目前僅載入近期文件。</p><button type="button" class="permit-action" onclick="loadAllProjectDetails()">載入完整紀錄</button>':'')+'<button type="button" class="permit-action primary" onclick="workPermits.submission.open()">建立整合送審文件包</button> <button type="button" class="permit-action" onclick="workPermits.submission.open(true)">續填本機草稿</button></div></section>';
  }
  function open(resume=false){
    const project=getProj(),user=ent.user;
    const current=()=>!!project&&!!user&&ent.user?.uid===user.uid&&ent.user?.email===user.email&&getProj()?.id===project.id&&window.isEnterprisePlanActive()&&!window.switchingWorkspace&&!window.__tbmWipingLocalData;
    if(!current())return;
    if(ent.loadingDetails||['plans','permits','qualifications'].some(k=>ent.detailErrors?.includes(k)))return showToast('文件資料尚未完整載入，請重新整理。','warning');
    const documents=[];
    // Dedicated qualifier query has no updatedAt; prefer its snapshot if a legacy row is also present.
    const planRows=[...new Map([...(ent.plans||[]),...(ent.qualifications||[])].map(row=>[row.id,row])).values()];
    for(const [collection,rows] of [['plans',planRows],['permits',ent.permits||[]]])for(const row of rows){
      const type=typeOf(collection,row);
      if(type&&validId(row.id))documents.push({collection,id:row.id,type,row,snapshot:snapshot(row)});
    }
    const form=dialog('整合送審文件包',`<p><strong>${esc([project.code,project.name].filter(Boolean).join(' ｜ '))}</strong></p>
      <p class="work-guide-banner">僅限目前專案。逐一選取本次送件確實相關文件；狀態依實際紀錄呈現，不會自動核准、通報、上傳或送件。ZIP 可能含簽名及資格證明，請先確認業主是否有權取得所選資料。</p>
      <p>每次最多 12 份專案文件（附件合計納入整包，最多 40 MB）。</p>
      ${ent.partialDetails?.some(k=>['plans','permits','qualifications'].includes(k))?'<p>目前顯示近期載入的紀錄；如需其他文件，先關閉此視窗，再於專案載入完整紀錄。</p>':''}
      <label>本次送審名稱（選填）<input type="text" name="packTitle" maxlength="100" placeholder="例如：A 區空調設備吊掛作業"></label>
      <label>收件單位／業主（選填）<input type="text" name="packRecipient" maxlength="100" value="${esc(project.client||'')}"></label>
      ${categories.map(([type,title])=>{
        const rows=documents.map((doc,i)=>({...doc,i})).filter(doc=>doc.type===type);
        return '<details class="plan-risk" '+(type==='plan'?'open':'')+'><summary class="cursor-pointer font-bold">'+title+'（'+rows.length+'）</summary>'+
          (rows.map(({row,i})=>'<label class="permit-check"><input type="checkbox" name="packDocument" value="'+i+'"><span><strong>'+esc(label(row,type))+'</strong><small class="block">'+esc(noticeDisplayCode(row.id))+' ｜ '+esc(status(row,type))+'</small></span></label>').join('')||'<p>目前無此類可選文件；是否適用仍須人工確認。</p>')+'</details>';
      }).join('')}
      <label>業主要求／自訂核對事項（選填，每行一項）<textarea rows="3" maxlength="800" name="packChecklist" placeholder="例如：廠商保險證明\n業主指定工作許可格式"></textarea><small>列入 A4 待人工核對清單；不自動勾選完成。</small></label>
      <label>本次補充附件（選填，PDF／照片）<input type="file" name="packFiles" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" multiple><small>最多 10 份、合計 10 MB。保持原始位元，不寫入雲端或來源文件。</small></label><div data-pack-restored-files></div>
      <label>補充附件說明（選填）<textarea rows="2" maxlength="500" name="packNote" placeholder="例如：附件 01 為業主指定格式、02 為現場照片"></textarea></label>
      <p class="work-guide-banner">可儲存未完成的本機草稿；草稿不會送審、上傳或變更來源文件。相同帳號、專案與裝置可續填，若原單異動需重新確認選取。</p>
      <p role="status" data-pack-progress></p>
      <div class="permit-bar draft-delete-card"><button class="permit-action" type="button" data-pack-save-draft>儲存本機草稿</button><button class="permit-action" type="button" data-pack-load-draft>載入本機草稿</button><button class="draft-delete-btn" title="刪除本機草稿" aria-label="刪除本機草稿" type="button" data-pack-clear-draft>×</button></div>
      <div class="permit-bar"><button class="permit-action" type="button" data-pack-preview>預覽整包 A4</button><button class="permit-action primary" type="button" data-pack-export>下載整合送審包 ZIP</button></div>`);
    const button=form.querySelector('[data-pack-export]'),progress=form.querySelector('[data-pack-progress]'),alert=form.querySelector('[role=alert]');
    const active=()=>current()&&form.isConnected&&form.closest('dialog')?.open;
    const key=draftKey(user.uid,project.id),fields=['packTitle','packRecipient','packChecklist','packNote'];
    const fileList=form.querySelector('[data-pack-restored-files]');
    let restoredFiles=[],draftBusy=false;
    const selection=values=>values.getAll('packDocument').map(i=>documents[Number(i)]);
    const selectedFiles=values=>[...restoredFiles,...values.getAll('packFiles').filter(file=>file.name)];
    function renderSavedFiles(){
      fileList.replaceChildren();
      for(const [i,file] of restoredFiles.entries()){
        const row=document.createElement('div'),name=document.createElement('span'),remove=document.createElement('button');
        row.className='permit-bar';name.textContent='草稿附件：'+file.name;remove.type='button';remove.className='permit-action';remove.textContent='移除';remove.onclick=()=>{restoredFiles.splice(i,1);renderSavedFiles();};row.append(name,remove);fileList.append(row);
      }
    }
    async function withLocalDraft(fn){
      if(!active()||draftBusy||button.disabled)return;
      draftBusy=true;form.inert=true;alert.textContent='';
      try{await fn();}catch(e){if(active()){alert.textContent='本機草稿未完成：'+e.message;progress.textContent='';}}
      finally{form.inert=false;draftBusy=false;}
    }
    const loadDraft=()=>withLocalDraft(async()=>{
      progress.textContent='正在讀取本機草稿…';
      const draft=await draftStore(key,'get');
      if(!active())return;
      if(!draft){progress.textContent='此帳號及專案沒有本機草稿。';return;}
      if(draft.uid!==user.uid||draft.projectId!==project.id||draft.version!==1)throw Error('草稿身分或格式不符');
      const selected=Array.isArray(draft.selected)?draft.selected:[];
      let changed=0;const matches=new Set();
      for(const ref of selected){
        const doc=documents.find(d=>d.id===ref.id&&d.collection===ref.collection);
        if(doc&&ref.digest===await workPlanPdfHash(new TextEncoder().encode(doc.snapshot)))matches.add(doc);
        else changed++;
      }
      if(!active())return;
      const saved=Array.isArray(draft.files)?draft.files:[];
      if(saved.length>10||saved.reduce((sum,f)=>sum+(f.bytes?.byteLength||0),0)>MAX_LOCAL||saved.some(f=>!(f.bytes instanceof ArrayBuffer)||typeof f.name!=='string'))throw Error('草稿附件格式不符');
      restoredFiles=saved.map(f=>new File([f.bytes],f.name,{type:f.type||''}));
      for(const field of fields)form.elements[field].value=String(draft.fields?.[field]||'');
      form.elements.packFiles.value='';
      for(const box of form.querySelectorAll('[name=packDocument]')){
        box.checked=matches.has(documents[Number(box.value)]);
        if(box.checked)box.closest('details').open=true;
      }
      renderSavedFiles();
      progress.textContent='已載入本機草稿，可繼續編輯。'+(changed?' '+changed+' 份文件已變更或尚未完整載入，請核對後重新勾選。':'');
    });
    form.querySelector('[data-pack-save-draft]').onclick=()=>withLocalDraft(async()=>{
      const values=new FormData(form),selected=selection(values),files=selectedFiles(values);
      if(selected.length>MAX_DOCUMENTS||selected.some(x=>!x)||new Set(selected).size!==selected.length)throw Error('最多選取 12 份文件。');
      if(files.length>10||files.reduce((sum,file)=>sum+file.size,0)>MAX_LOCAL)throw Error('補充附件最多 10 份，合計不得超過 10 MB。');
      progress.textContent='正在儲存本機草稿…';
      const refs=await Promise.all(selected.map(async d=>({collection:d.collection,id:d.id,digest:await workPlanPdfHash(new TextEncoder().encode(d.snapshot))})));
      const prepared=[];for(const file of files){const bytes=await localFile(file);prepared.push({name:file.name,type:file.type,bytes:bytes.buffer});}
      if(!active())return;
      // Store only references and supplemental files, not snapshots/signatures or authentication keys.
      await draftStore(key,'put',{uid:user.uid,projectId:project.id,version:1,fields:Object.fromEntries(fields.map(f=>[f,String(values.get(f)||'')])),selected:refs,files:prepared,savedAt:Date.now(),token:crypto.randomUUID()});
      if(active()){progress.textContent='本機草稿已儲存（僅本裝置、同帳號與專案；未送審）';showToast('本機草稿已儲存，尚未送審或同步','success');}
    });
    form.querySelector('[data-pack-load-draft]').onclick=()=>{if(confirm('載入將取代目前未儲存的表單及附件，確定？'))void loadDraft();};
    form.querySelector('[data-pack-clear-draft]').onclick=()=>withLocalDraft(async()=>{
      const expected=await draftStore(key,'get');if(!active())return;
      if(!expected){progress.textContent='此帳號及專案沒有本機草稿。';return;}
      if(expected.uid!==user.uid||expected.projectId!==project.id||expected.version!==1)throw Error('本機草稿範圍不符');
      if(!confirmDraftDeletion('刪除送審包本機草稿','僅清除已儲存的本機整理草稿及附件。','確認永久刪除，其他正式文件與目前表單不受影響。'))return;
      await deleteSavedSubmissionDraft(key,expected,active);if(active())progress.textContent='已刪除本機草稿；目前表單仍保留。';
    });
    if(resume)void loadDraft();
    form.querySelector('[data-pack-preview]').onclick=()=>{
      if(!active()||draftBusy||button.disabled)return;
      const values=new FormData(form),selected=selection(values),files=selectedFiles(values);
      if(!selected.length||selected.length>MAX_DOCUMENTS||selected.some(x=>!x)||new Set(selected).size!==selected.length){alert.textContent='請勾選 1 至 12 份相關專案文件。';return;}
      if(files.length>10||files.reduce((sum,file)=>sum+file.size,0)>MAX_LOCAL){alert.textContent='補充附件最多 10 份，合計不得超過 10 MB。';return;}
      openWorkPaperPreview('整合送審包｜A4 封面及各文件',valid=>generate(project,selected,files,values,valid,()=>{},true),active,()=>button.onclick(),'下載 ZIP');
    };
    button.onclick=async()=>{
      if(button.disabled||draftBusy||!active())return;
      button.disabled=true;alert.textContent='';progress.textContent='正在核對所選文件…';
      const values=new FormData(form);
      form.inert=true;
      try{
        const selected=selection(values);
        if(!selected.length||selected.length>MAX_DOCUMENTS||selected.some(x=>!x)||new Set(selected).size!==selected.length)throw Error('請勾選 1 至 12 份相關專案文件。');
        const files=selectedFiles(values);
        if(files.length>10||files.reduce((sum,file)=>sum+file.size,0)>MAX_LOCAL)throw Error('補充附件最多 10 份，合計不得超過 10 MB。');
        await generate(project,selected,files,values,active,msg=>progress.textContent=msg);
        if(active()){progress.textContent='送審文件包已產生（尚未送件）。';showToast('送審文件包已下載','success');}
      }catch(e){if(active()){alert.textContent='未產生送審文件包：'+e.message;progress.textContent='';}}
      finally{button.disabled=false;form.inert=false;}
    };
  }
  async function renderCover(rows,current,title='送審文件清單',preview=false){
    const stage=document.createElement('div');stage.className='plan-print';document.body.appendChild(stage);
    const pages=[];
    function addPage(){
      const page=document.createElement('section');
      page.innerHTML='<header>工安簽 TBM ｜ 文件整理</header><h2>'+esc(title)+(pages.length?'（續）':'')+'</h2><article class="permit-sheet"></article><footer></footer>';
      pages.push(page);stage.appendChild(page);return page.querySelector('article');
    }
    try{
      await document.fonts.ready;
      let sheet=addPage();
      for(const [key,value] of rows){
        let part='';
        const parts=[];
        let lines=0;
        for(const ch of String(value??'')){
          if(part.length>=280||lines>=9){parts.push(part);part='';lines=0;}
          part+=ch;if(ch==='\n')lines++;
        }
        if(part||!parts.length)parts.push(part);
        for(const [i,text] of parts.entries()){
          assertCurrent(current);
          const row=document.createElement('div');
          row.innerHTML='<strong>'+esc(key+(i?'（續）':''))+'</strong><span>'+esc(text)+'</span>';sheet.append(row);
          if(sheet.offsetHeight>900){row.remove();sheet=addPage();sheet.append(row);if(sheet.offsetHeight>900)throw Error('清單單項內容過長。');}
        }
      }
      if(preview){assertCurrent(current);pages.forEach((page,i)=>page.querySelector('footer').textContent='文件整理・非審核證明 ｜ '+(i+1)+' / '+pages.length);return livePreviewPaperPages(pages);}
      const pdf=new window.jspdf.jsPDF({unit:'mm',format:'a4'});
      for(const [i,page] of pages.entries()){
        assertCurrent(current);page.querySelector('footer').textContent='文件整理・非審核證明 ｜ '+(i+1)+' / '+pages.length;
        const canvas=await html2canvas(page,{scale:1.6,backgroundColor:'#fff',logging:false});
        try{if(i)pdf.addPage();pdf.addImage(canvas.toDataURL('image/jpeg',.93),'JPEG',0,0,210,297);}
        finally{canvas.width=canvas.height=0;}
      }
      assertCurrent(current);return new Uint8Array(pdf.output('arraybuffer'));
    }finally{stage.remove();}
  }
  async function generate(project,selected,files,values,current,progress,preview=false){
    assertCurrent(current);
    if(!window.fflate?.zipSync)throw Error('ZIP 模組無法使用，請重新整理。');
    const ref=getDb().collection('projects').doc(project.id);
    const fresh=async doc=>{
      assertCurrent(current);
      const snap=await ref.collection(doc.collection).doc(doc.id).get({source:'server'});
      assertCurrent(current);
      const raw=snap.data(),row=raw&&{...raw,id:doc.id};
      if(!snap.exists||snap.metadata?.fromCache||snap.metadata?.hasPendingWrites||!raw||(raw.id&&raw.id!==doc.id)||
        typeOf(doc.collection,row)!==doc.type||snapshot(row)!==doc.snapshot)
        throw Error('文件或審核狀態已變更，請重新整理：'+doc.id);
      return row;
    };
    const entries=Object.create(null),listing=[],cover=[],paperPreviews=[],includedIds=new Set(selected.map(d=>d.id));
    let total=0;
    const add=async(filename,bytes)=>{
      assertCurrent(current);
      if(!bytes?.length||Object.hasOwn(entries,filename))throw Error('文件內容缺少或名稱重複。');
      total+=bytes.byteLength;
      if(total>MAX_PACK)throw Error('送審包超過 40 MB，請分批匯出。');
      entries[filename]=bytes;
      listing.push(filename+' ｜ '+bytes.byteLength+' bytes ｜ SHA-256 '+await workPlanPdfHash(bytes));
    };
    const addPaper=async(filename,output)=>{
      if(!preview)return add(filename,new Uint8Array(await output.arrayBuffer()));
      assertCurrent(current);
      if(!Array.isArray(output)||!output.length||Object.hasOwn(entries,filename))throw Error('文件預覽格式不完整：'+filename);
      // Only for the preview file list: generated PDFs have not been rasterized
      // and no size, checksum or ZIP download is claimed.
      entries[filename]=null;paperPreviews.push(...output);
    };
    const readPart=async id=>{
      assertCurrent(current);
      const snap=await ref.collection('plans').doc(id).get({source:'server'});
      assertCurrent(current);
      if(!snap.exists||snap.metadata?.fromCache||snap.metadata?.hasPendingWrites)throw Error('佐證附件缺少資料或尚未完整同步。');
      return snap.data();
    };
    const qualifiedReferences=[];
    const summary=new Map(categories.map(([type])=>[type,0]));
    const checked=[];
    const currentRows=await Promise.all(selected.map(fresh));
    const localBytes=[];for(const file of files){assertCurrent(current);localBytes.push(await localFile(file));}
    for(const [i,doc] of selected.entries()){
      const row=currentRows[i],type=doc.type;
      summary.set(type,summary.get(type)+1);
      const folder=String(i+1).padStart(2,'0')+'-'+namePart(categoryTitle(type),40)+'-'+namePart(noticeDisplayCode(row.id),55)+'/';
      progress('正在整理 '+(i+1)+' / '+selected.length+'：'+categoryTitle(type));
      checked.push([categoryTitle(type),noticeDisplayCode(row.id)+' ｜ '+label(row,type)+'\n紀錄狀態：'+status(row,type)]);
      let blob;
      if(type==='plan'||type==='assessment')blob=await plans.buildPlanPdfBlob(row,current,preview);
      else if(type==='notice')blob=await notices.buildPdf(row,current,preview);
      else if(type==='permit'){
        blob=await buildPermitPdfBlob(row,current,preview);
        if(row.planId&&!includedIds.has(row.planId))cover.push(['關聯計畫待核對','許可 '+row.id+' 引用 '+row.planId+'，本包未包含該計畫。']);
      }else if(type==='qualification'){
        const lines=[['紀錄編號',row.id],['姓名／機具識別',row.name],['公司',row.company],['作業／型式說明',row.detail],['版本',row.version],['效期提醒',status(row,type)],['備註','內容僅為資格台帳登錄與檔案佐證，不等於已審查、可進場或適用本作業。']];
        for(let k=1;k<=(row.category==='person'?1:3);k++){
          const cert=[row['cert'+k+'No'],row['cert'+k+'Expiry'],row['cert'+k+'Ref']].map((v,j)=>['編號：','效期：','外部位置／備註：'][j]+(v||'待確認')).join('\n');
          lines.push(['資格項目 '+k,cert]);
          if(row['cert'+k+'Ref'])qualifiedReferences.push(row.id+' 第 '+k+' 項：'+row['cert'+k+'Ref']+'（外部參考文字，未自動擷取檔案）');
        }
        const summaryOutput=await renderCover(lines,current,'人員／機具資格台帳摘要',preview);
        if(preview)await addPaper(folder+'資格台帳摘要.pdf',summaryOutput);else await add(folder+'資格台帳摘要.pdf',summaryOutput);
      }
      if(blob)await addPaper(folder+namePart(categoryTitle(type),50)+'.pdf',blob);
      if(row.diagram){
        const photo=photoBytes(row.diagram);await add(folder+'配置圖.'+photo.ext,photo.bytes);
      }
      if(['plan','assessment','qualification'].includes(type)){
        if(!Array.isArray(row.attachments))throw Error('附件資料格式不完整：'+row.id);
        if(type==='qualification'&&!row.attachments.length)cover.push(['資格附件待核對',row.id+' 未附台帳原件；請依實際資格及業主要求補件，不以台帳代證。']);
        for(const [k,file] of row.attachments.entries()){
          const prefix=folder+'佐證-'+String(k+1).padStart(2,'0')+'-';
          if(isWorkPlanPdf(file)){
            const bytes=await decodeWorkPlanPdf(file,readPart);
            await add(prefix+namePart(file.name.replace(/\.pdf$/i,''),100)+'.pdf',bytes);
          }else{
            const photo=photoBytes(file);await add(prefix+'已保存照片.'+photo.ext,photo.bytes);
          }
        }
        if(type==='plan'&&!row.diagram)cover.push(['配置圖待核對',row.id+' 未附配置圖。']);
      }
    }
    for(const [i,file] of files.entries()){
      progress('讀取本次補充附件 '+(i+1)+' / '+files.length);
      const ext=file.name.split('.').pop().toLowerCase(),base=namePart(file.name.slice(0,-ext.length-1),110);
      const bytes=localBytes[i];
      await add('補充附件/'+String(i+1).padStart(2,'0')+'-'+base+'.'+ext,bytes);
    }
    const title=String(values.get('packTitle')||'').trim()||'本次送審資料';
    const custom=String(values.get('packChecklist')||'').trim().split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
    const note=String(values.get('packNote')||'').trim();
    if(title.length>100||custom.join('\n').length>800||note.length>500)throw Error('清單文字過長。');
    const intro=[
      ['工程專案',[project.code,project.name].filter(Boolean).join(' ｜ ')],['送審名稱',title],
      ['收件單位',String(values.get('packRecipient')||'').trim().slice(0,100)||'未指定'],
      ['匯出時間',new Date().toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})],
      ['用途與限制','僅整理所選紀錄與附件。本包尚未送件，不表示法規符合、政府通報、業主或主管核准、資格有效或開工許可；適用性須依實際工程人工核對。'],
      ...categories.map(([key,label])=>[label+'選取',summary.get(key)?'已收錄 '+summary.get(key)+' 份（適用性待確認）':'未選取／由負責人確認是否適用']),
      ['本次補充附件',files.length+' 份（使用者自行選取，未寫入雲端）']
    ];
    const rows=[...intro,...checked,...cover,...qualifiedReferences.map(line=>['資格佐證參考',line]),...custom.map(line=>['業主要求・待人工核對',line]),...(note?[['附件說明（使用者填寫）',note]]:[]),...Object.keys(entries).map(n=>['檔案',n]),['紙本收件／核對（留白）','整理人：________________　收件人：________________']];
    if(preview){
      rows.unshift(['預覽說明','本次僅排版預覽，尚未生成 PDF／ZIP、最終檔案大小或完整性清單；原始附件不在本預覽內展開。']);
      const coverPages=await renderCover(rows,current,'送審文件清單',true);
      await Promise.all(selected.map(fresh));assertCurrent(current);
      return [...coverPages,...paperPreviews];
    }
    progress('產生 A4 送審清單…');
    await add('00-送審封面與核對清單.pdf',await renderCover(rows,current));
    // A second server read prevents silently bundling cached or changed statuses/revisions.
    await Promise.all(selected.map(fresh));
    const manifest='\ufeff'+rows.map(([k,v])=>k+'：'+v).join('\r\n')+'\r\n\r\n告知短碼與完整識別碼（追溯用）：\r\n'+currentRows.filter(isContractorNotice).map(row=>noticeDisplayCode(row.id)+' ｜ '+row.id+' ｜ 版本 '+row.updatedAt).join('\r\n')+'\r\n\r\n檔案清單與完整性檢查碼：\r\n'+listing.join('\r\n');
    entries['00-送審清單.txt']=new TextEncoder().encode(manifest);
    assertCurrent(current);
    if(total+entries['00-送審清單.txt'].length>MAX_PACK)throw Error('送審包超過 40 MB，請分批匯出。');
    progress('整理 ZIP 下載檔…');
    const zip=window.fflate.zipSync(entries,{level:0});
    assertCurrent(current);
    triggerBlobDownload(new Blob([zip],{type:'application/zip'}),[namePart(project.code||'專案',35),namePart(project.name,55),namePart(title,65),'整合送審包'].join('-')+'.zip');
  }
  return {panel,open};
}
