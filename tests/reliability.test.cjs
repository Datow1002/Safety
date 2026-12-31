const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
function section(name, from, to) {
  const s = fs.readFileSync(path.join(__dirname, '../src', name + '.js'), 'utf8');
  const i = s.indexOf(from), j = s.indexOf(to, i + 1);
  assert.ok(i >= 0 && j > i, from);
  return s.slice(i, j);
}
const noop = () => {};
test('PDF revision covers the displayed meeting, images and branding', () => {
  const window = {};
  vm.runInNewContext(section('reports', 'function sha256HexSync', 'function computeMeetingIntegrityCode') +
    section('meeting','function computePdfArchiveRevision','const basicInfo'), {window, TextEncoder});
  const revision = window.computePdfArchiveRevision;
  const m = {docNo:'a', signatures:[{signatureDataUrl:'abc'}], photos:['123']};
  const before = revision(m);
  for (const change of [{measures:['護欄']}, {preChecks:['已確認']}, {notApplicable:['機具']},
    {signatures:[{signatureDataUrl:'abd'}]}, {photos:['143']}, {weather:'晴'}, {notes:'測試'}]) {
    assert.notEqual(revision({...m,...change}), before);
  }
  assert.equal(revision(m), before);
  window.brandProfile = {name:'新名稱'};
  assert.notEqual(revision(m), before);
});
function relay() {
  const events = [];
  let confirm, saved = false;
  const meeting = {docNo:'demo',relayRevision:'r',relayKey:'secret', signatures:[]};
  const ctx = {currentMeeting:meeting, openConfirmDialog:(_t,_m,fn)=>confirm=fn,
    clearInterval, AbortSignal, hostRemotePollTimer:null, relayReady:false,
    relayEndpoint:()=>'mock', detectRemoteRelayType:()=>'firebase', sanitizeRemoteDocKey:x=>x,
    allowGuestLinks:noop, byId:()=>({}), showToast:noop, setConnection:noop, closeGuestQrModal:noop,
    renderRosterChips:noop, renderSignedWorkersList:noop, renderQrModalSignedChips:noop,
    fetch:async (url,opts)=>{events.push(opts.method || 'GET');return {ok:true,headers:{get:()=>'"v1"'},json:async()=>url.includes('tbm_briefs')?{docNo:'demo',revision:'r',e2ee:'aes-gcm-v1',iv:'i',ct:'brief'}:[{e2ee:'aes-gcm-v1',iv:'i',ct:'c'}]}},
    e2eeDecryptJson:async(_iv,ct)=>ct==='brief'?{docNo:'demo',revision:'r'}:{name:'QA'},
    acceptIncomingGuestSignature:s=>meeting.signatures.length?'duplicate':(meeting.signatures.push(s),'added'),
    persistAllStateImmediately:async()=>{events.push('save:'+saved);return saved}
  };
  ctx.window = ctx;
  vm.runInNewContext(section('crypto','function relayDocKey','async function publishBrief')+section('crypto','async function relayBriefMatches','async function pushMeetingBriefToRemote')+
    section('crypto','const pendingRelaySaves','async function startGuestPage')+
    section('crypto','async function closeAndRevokeGuestSession','function confirmClearAllLocalData'), ctx);
  return {events,meeting,ctx,save:()=>saved=true,close:async()=>{await ctx.closeAndRevokeGuestSession();await confirm()}};
}
test('failed local save keeps relay data and key until duplicate-only retry succeeds',async()=>{
  const r = relay();
  await r.close();
  assert.equal(r.events.includes('DELETE'),false);
  assert.equal(r.meeting.relayKey,'secret');
  await r.close();
  assert.equal(r.events.includes('DELETE'),false);
  r.save();
  await r.close();
  assert.equal(r.meeting.signatures.length,1);
  assert.ok(r.events.indexOf('save:true')>=0 && r.events.indexOf('save:true')<r.events.indexOf('DELETE'));
  assert.equal(r.meeting.relayKey,'');
});
test('undecodable records and changed sessions cannot trigger cleanup',async()=>{
  for(const change of [()=>null, r=>{r.ctx.currentMeeting={};return {name:'wrong'}}]){
    const r=relay();r.save();r.ctx.e2eeDecryptJson=async()=>change(r);
    await r.close();
    assert.equal(r.events.includes('DELETE'),false);
    assert.equal(r.meeting.relayKey,'secret');
  }
});
test('final QR cleanup refuses a different revision even if other signatures were saved',async()=>{
  const r=relay();r.save();
  const fetch=r.ctx.fetch;
  r.ctx.fetch=async(url,opts)=>{
    if(url.includes('tbm_sigs') && opts.method!=='DELETE')return {ok:true,headers:{get:()=>'"v1"'},json:async()=>[{docNo:'demo',revision:'foreign',e2ee:'aes-gcm-v1',iv:'i',ct:'c'}]};
    return fetch(url,opts);
  };
  await r.close();
  assert.ok(!r.events.includes('DELETE'));assert.equal(r.meeting.relayKey,'secret');
});
function projects() {
  const ent = {user:{uid:'tester'},selectedProjectId:'a',dailyLogDate:'2026-12-22',dailyLogPhotos:[],dailyLogDrafts:{}};
  const ctx={ent, window:null, getProj:()=>({id:ent.selectedProjectId}),renderEnterpriseWorkspace:noop,
    isEnterprisePlanActive:()=>true, showToast:noop,confirm:()=>true,byId:()=>null,localStorage:{getItem:()=>null,setItem:noop},
    compressInspectionPhoto:async()=> 'mock photo',console:{warn:noop}};
  ctx.window=ctx;
  vm.runInNewContext(section('projects','const getEnterpriseMeetingData','window.refreshEnterpriseProjects =')+
    section('projects','const workStates =','window.saveDailyLogRecord ='),ctx);
  return ctx;
}
test('daily summaries support current and legacy records',()=>{
  const c=projects(), date='2026-12-22';
  const data={weather:'晴',signatures:[{name:'王',contractor:'甲'},{name:'陳',contractor:'乙'}]};
  c.ent.records=[{date,payload:data},{date,meetingData:data}];c.ent.inspections=[];
  const s=c.buildDailyLogSummary(date);
  assert.deepEqual([s.totalHeadcount,s.uniqueTotal,s.contractors.length,s.weather],[4,2,2,'晴']);
});
test('photo compression and drafts stay with their date and user',async()=>{
  const c=projects(), date=c.ent.dailyLogDate;
  c.saveDailyLogDraftField('notes','original');
  const work=c.onDailyLogPhotosSelected({files:[{}]});
  c.setDailyLogDate('2026-12-23');await work;
  assert.equal(c.ent.dailyLogPhotos.length,0);
  assert.equal(c.getDailyLogDraft('a',date).notes,'original');
  c.ent.user.uid='other';
  assert.equal(c.getDailyLogDraft('a',date).notes,'');
});
test('partial data gates exports until the final page, failed loads clear data',async()=>{
  const c=projects();
  const rows=Array.from({length:101},(_,id)=>({id,data:()=>({})}));
  c.getDb=()=>({collection:()=>({doc:()=>({collection:k=>({orderBy:()=>{
    let i=0;return {startAfter(cursor){i=cursor.id+1;return this},
      limit(n){return {get:async()=>({docs:k==='records'?rows.slice(i,i+n):[]})}}}
  }})})})});
  await c.loadDetails();
  assert.equal(c.ent.records.length,50);
  assert.equal(c.requireDetails('records'),false);
  await c.loadAllProjectDetails();
  assert.equal(c.ent.records.length,101);
  assert.equal(c.requireDetails('records'),true);
  c.getDb=()=>({collection(){throw Error('offline')}});
  await c.loadDetails();
  assert.equal(c.ent.records.length,0);
  assert.equal(c.requireDetails('records'),false);
});
test('Drive folder retry keeps the original PDF metadata even if the active meeting changes',async()=>{
  const versions=[];
  const c={window:{currentMeeting:{docNo:'A'},googleAuthState:{}},
    computePdfArchiveRevision:m=>m.docNo+'1',saveGoogleAuthPersistence:noop,
    ensurePersonalDriveFolder:async()=>{c.window.currentMeeting={docNo:'B'};return 'folder'},
    buildMultipartRelatedBody:m=>{versions.push(m.appProperties.docNo+'-'+m.appProperties.contentRevision);return {}},
    driveApiFetch:async()=>versions.length===1?{status:404}:{ok:true,json:async()=>({})}};
  vm.runInNewContext(section('drive','async function uploadPdfToPersonalDriveOAuth','async function syncDatabaseToCloud'),c);
  await c.uploadPdfToPersonalDriveOAuth({},'A.pdf');
  assert.deepEqual(versions,['A-A1','A-A1']);
});
test('a delayed project A response cannot overwrite project B',async()=>{
  const c=projects();
  let resolveA;
  const waiting=new Promise(resolve=>{resolveA=resolve});
  c.getDb=()=>({collection:()=>({doc:id=>({collection:()=>({orderBy:()=>({limit:()=>({get:async()=>{
    if(id==='a')await waiting;
    return {docs:[{id,data:()=>({})}]};
  }})})})})})});
  const first=c.loadDetails();
  c.ent.selectedProjectId='b';
  await c.loadDetails();
  resolveA();
  await first;
  for(const k of ['records','dailyLogs','inspections','handoverLogs'])assert.equal(c.ent[k][0].id,'b');
});

test('zero, partial and unsynced counts do not imply overdue work',()=>{
  const c=projects();
  assert.equal(c.todayRecordLabel(0),'尚無紀錄');
  c.ent.partialDetails=['records'];
  assert.equal(c.todayRecordLabel(0),'待確認');
  assert.equal(c.todayRecordLabel(3),'至少 3 筆');
  c.ent.detailErrors=['records'];
  assert.equal(c.todayRecordLabel(0),'待同步');
});
function logForm() {
  const c=projects();
  Object.assign(c,{TextEncoder,nowStr:()=>'',isArchived:x=>x?.status==='archived',loadDetails:async()=>{},
    byId:id=>({value:c.fields[id]||''}),fields:{},showToast:msg=>c.message=msg});
  Object.assign(c.ent,{dailyLogs:[],records:[],inspections:[]});
  const runTransaction=fn=>fn({
    get:async ref=>({data:()=>ref.id==='a'?{status:c.status||'active'}:c.cloud}),
    set:(ref,data)=>c.saved=data
  });
  const db={collection:()=>db,doc:id=>({id,collection:()=>db}),runTransaction};
  c.getDb=()=>db;
  vm.runInNewContext(section('projects','window.saveDailyLogRecord =','window.downloadDailyLogA4Pdf ='),c);
  return c;
}
test('daily records separate visits, names and confirmed workers including zero',async()=>{
  const c=logForm(),date=c.ent.dailyLogDate;
  c.ent.records=[{date,payload:{signatures:[{name:'王'},{name:'王'}]}},{date,signersCount:3}];
  const s=c.buildDailyLogSummary(date);
  assert.deepEqual([s.totalHeadcount,s.uniqueTotal,s.contractors[0].visits],[5,1,5]);
  assert.equal(c.attendanceText(s),'未確認');
  c.fields.entActualWorkers='-1';
  await c.saveDailyLogRecord();
  assert.equal(c.saved,undefined);
  c.fields.entActualWorkers='0';
  await c.saveDailyLogRecord();
  assert.equal(c.attendanceText(c.saved.summary),'0 人');
});
test('daily byte guard retains photos and text, including multibyte notes',async()=>{
  const c=logForm();
  c.ent.dailyLogPhotos=Array.from({length:4},()=>({dataUrl:'x'.repeat(210*1024)}));
  c.fields.entDailyNotes='字'.repeat(40000);
  c.saveDailyLogDraftField('notes',c.fields.entDailyNotes);
  await c.saveDailyLogRecord();
  assert.match(c.message,/容量過大/);
  assert.equal(c.saved,undefined);
  assert.equal(c.ent.dailyLogPhotos.length,4);
  assert.equal(Object.keys(c.ent.dailyLogDrafts).length,1);
  c.fields.entDailyNotes='';
  await c.saveDailyLogRecord();
  assert.equal(c.saved.photos.length,4);
});
test('portrait photos shrink until they fit, reject if still over budget',async()=>{
  const sizes=[];
  let tooLarge=false;
  const c={window:{},FileReader:class {readAsDataURL(){this.onload()}},
    Image:class {set src(v){this.width=1200;this.height=2400;this.onload()}},
    document:{createElement:()=>({getContext:()=>({drawImage:noop}),toDataURL(){
      sizes.push(this.height);
      return 'data:image/jpeg;base64,'+'x'.repeat(tooLarge||this.height>700?220000:200000);
    }})}};
  vm.runInNewContext(section('projects','function compressInspectionPhoto','window.setInspectionFilter'),c);
  assert.ok((await c.compressInspectionPhoto({})).length<=210*1024);
  assert.deepEqual(sizes,[900,800,700]);
  tooLarge=true;
  await assert.rejects(c.compressInspectionPhoto({}),/過大/);
});

test('two editors cannot silently replace a new or updated day, even after refresh',async()=>{
  const a=logForm(), b=logForm();
  for(const c of [a,b]){
    c.fields.entDailyWorkItems='施工';
    c.saveDailyLogDraftField('workItems','施工');
  }
  a.ent.dailyLogPhotos=[{dataUrl:'photo'}]; a.fields.entActualWorkers='12';
  await a.saveDailyLogRecord();
  assert.equal(a.saved.revision,1);
  b.cloud=a.saved;
  await b.saveDailyLogRecord();
  assert.equal(b.saved,undefined);
  assert.match(b.message,/未覆寫/);
  assert.equal(b.getDailyLogDraft('a',b.ent.dailyLogDate).workItems,'施工');
  b.ent.dailyLogs=[a.saved];
  await b.saveDailyLogRecord();
  assert.equal(b.saved,undefined);
  b.resolveDayVersion(true);
  assert.equal(b.ent.dailyLogPhotos[0].dataUrl,'photo');
  b.fields.entActualWorkers='12';
  await b.saveDailyLogRecord();
  assert.equal(b.saved.revision,2);
  const c=logForm();
  c.ent.dailyLogs=[a.saved]; c.cloud=b.saved; c.fields.entDailyWorkItems='修改';
  await c.saveDailyLogRecord();
  assert.equal(c.saved,undefined);
  assert.match(c.message,/未覆寫/);
});
test('stop days allow zero workers, require a reason, and respect cloud archive state',async()=>{
  const c=logForm();
  c.fields={entActualWorkers:'0',entWorkState:'業主停工'};
  await c.saveDailyLogRecord();assert.match(c.message,/原因/);
  c.fields.entDailyNotes='業主通知';c.status='archived';
  await c.saveDailyLogRecord();assert.equal(c.saved,undefined);
  c.status='active';await c.saveDailyLogRecord();
  assert.equal(c.saved.workState,'業主停工');
  assert.equal(c.saved.summary.actualWorkers,0);
});
async function archiveFixture(){
  const c=projects(), p={id:'a',status:'archived',name:'工地',code:'A',inviteCode:'OLD'};
  const docs=new Map([['projects/a',p],['inviteCodes/OLD',{projectId:'a'}],
    ['projects/a/records/r',{payload:{photos:['photo']}}],
    ['projects/a/handoverLogs/h',{at:'date'}],
    ['projects/a/dailyLogs/d',{photos:[{dataUrl:'day'}]}],
    ['projects/a/inspections/i',{beforePhoto:'before',afterPhoto:'after'}]]);
  const snapshot=path=>({id:path.split('/').pop(),exists:docs.has(path),data:()=>docs.get(path)});
  function ref(path){
    return {path,id:path.split('/').pop(),collection:k=>ref(path+'/'+k),doc:(id='copy')=>ref(path+'/'+id),
      set:async data=>docs.set(path,data),limit:()=>({...ref(path),get:async()=>({empty:!c.late && ![...docs.keys()].some(k=>k.startsWith(path+'/'))})}),
      get:async()=>{
        if(path.split('/').length%2===0)return snapshot(path);
        if(c.fail && path.endsWith('/inspections'))throw Error('denied');
        return {docs:[...docs.keys()].filter(k=>k.startsWith(path+'/')).map(snapshot)};
      }};
  }
  const batch=()=>{
    const pending=[];
    return {get:async r=>snapshot(r.path),set:(r,v)=>pending.push(()=>docs.set(r.path,v)),
      update:(r,v)=>pending.push(()=>docs.set(r.path,{...docs.get(r.path),...v})),
      delete:r=>pending.push(()=>docs.delete(r.path)),commit:async()=>pending.forEach(fn=>fn())};
  };
  const db={collection:ref,batch,runTransaction:async fn=>{const tx=batch();await fn(tx);await tx.commit()}};
  Object.assign(c,{Blob,crypto:require('node:crypto').webcrypto,TextEncoder,nowStr:()=>'',isAdmin:()=>true,
    isArchived:x=>x?.status==='archived',isPmOrAdmin:()=>true,getProj:()=>p,getDb:()=>db,triggerBlobDownload:(b,n)=>{c.file=b;c.filename=n},showToast:m=>c.message=m});
  vm.runInNewContext(section('plans','const WORK_PLANS','// PDF bytes')+
    section('permits','const PERMIT_DRAFT_KIND','function permitUsable')+
    section('coordination','const COORDINATION_KIND','const COORDINATION_THEMES')+
    section('qualifications','const QUALIFICATION_KIND','function qualificationStatus'),c);
  vm.runInNewContext(section('projects','const packKeys =','window.deleteEnterpriseProject ='),c);
  await c.exportEnterpriseHandoverPack();
  return {c,p,db,docs,pack:await c.verifyPack(c.file)};
}
test('v4 backup includes plans, permits and photos, rejects corruption, restores a private copy',async()=>{
  const {c,pack,db,docs}=await archiveFixture();
  assert.deepEqual({...pack.counts},{records:1,handoverLogs:1,inspections:1,dailyLogs:1,plans:0,permits:0,photos:4});
  const raw=await c.file.text();
  await assert.rejects(c.verifyPack({text:async()=>raw.replace('before','changed')}));
  await c.restoreCopy(db,{email:'owner',name:'PM'},pack);
  assert.equal(docs.get('projects/copy/inspections/i').afterPhoto,'after');
  assert.deepEqual([...docs.get('projects/copy').memberEmails],['owner']);
  assert.notEqual(docs.get('projects/copy').inviteCode,'OLD');
  assert.equal(docs.get('projects/a').name,'工地');
  c.file=null;c.fail=true;await c.exportEnterpriseHandoverPack();assert.equal(c.file,null);
});
test('enterprise backup filename, optional Drive copy, failures and identity changes',async()=>{
  const {c,p,docs}=await archiveFixture();
  assert.match(c.filename,/^A-工地-.*-完整備份-v4\.json$/);
  c.ent.user.email='owner@demo.test';
  const uploads=[];
  c.uploadEnterpriseBackupToDrive=async (...args)=>uploads.push(args);
  await c.exportEnterpriseHandoverPack(true);
  assert.equal(uploads.length,1);
  assert.equal(uploads[0][0],c.file);
  assert.equal(uploads[0][1],c.filename);
  assert.equal(uploads[0][2],'owner@demo.test');
  assert.match(c.message,/Google Drive 已確認/);
  c.uploadEnterpriseBackupToDrive=async()=>{throw Error('upload denied')};
  await c.exportEnterpriseHandoverPack(true);
  assert.equal((await c.verifyPack(c.file)).project.id,'a');
  assert.match(c.message,/本機備份已產生；Google Drive 未確認/);
  c.isPmOrAdmin=()=>false;
  c.uploadEnterpriseBackupToDrive=async()=>uploads.push(1);
  await c.exportEnterpriseHandoverPack(true);
  assert.equal(uploads.length,1);
  c.isPmOrAdmin=()=>true; c.file=null;c.fail=true;
  await c.exportEnterpriseHandoverPack(true);
  assert.equal(c.file,null);
  assert.equal(uploads.length,1);
  assert.match(c.enterprisePackFilename({code:'A/B',name:'字'.repeat(200)},'2026-12-30T00:00:00.001Z'),/^A-B-字+/);
  assert.ok(Buffer.byteLength(c.enterprisePackFilename({code:'字'.repeat(200),name:'字'.repeat(200)},'2026-12-30T00:00:00.001Z')) < 255);
});
test('Drive backup uses a private folder, exact blob, and validates upload destination and receipt',async()=>{
  const owner='owner@demo.test', blob=new Blob(['{"demo":true}'],{type:'application/json'}), name='A-工地.json';
  const events=[];
  let shared=false, foreign=false, badReceipt=false, switchAccount=false;
  const c={URL,window:null,googleAuthState:{user:{email:owner}},
    isPersonalDriveConnected:()=>true,getLocalWorkspaceOwnerEmail:()=>owner,ensurePersonalDriveFolder:async()=>'root',
    driveApiFetch:async(url,opts)=>{
      events.push([url,opts]);
      const json=x=>({json:async()=>x});
      if(url.includes('?fields=id,mimeType'))return json({id:url.includes('/root?')?'root':'backup',mimeType:'application/vnd.google-apps.folder',ownedByMe:true,shared,trashed:false});
      if(url.includes('?q='))return json({files:[{id:'backup'}]});
      if(url.includes('uploadType=resumable')){
        if(switchAccount)c.googleAuthState.user.email='other@demo.test';
        return {headers:{get:()=>foreign?'https://example.test/upload?upload_id=123':'https://www.googleapis.com/upload/drive/v3/files?upload_id=123'}};
      }
      if(opts?.method==='PUT')return json({id:'file',name,size:badReceipt?0:String(blob.size),parents:['backup'],ownedByMe:true,shared:false});
      throw Error('unexpected');
    }};
  c.window=c;
  vm.runInNewContext(section('drive','async function uploadEnterpriseBackupToDrive','let cloudWriteQueue'),c);
  const upload=()=>c.uploadEnterpriseBackupToDrive(blob,name,owner,()=>true);
  assert.equal((await upload()).id,'file');
  assert.equal(events.at(-1)[1].body,blob);
  assert.equal(JSON.parse(events.at(-2)[1].body).parents[0],'backup');
  events.length=0; shared=true;
  await assert.rejects(upload(),/非本人私有/);assert.equal(events.length,1);
  shared=false;foreign=true;events.length=0;
  await assert.rejects(upload(),/網址不正確/);assert.ok(!events.some(e=>e[1]?.method==='PUT'));
  foreign=false;badReceipt=true;
  await assert.rejects(upload(),/完整性/);
  badReceipt=false;switchAccount=true;events.length=0;
  await assert.rejects(upload(),/相同 Google/);assert.ok(!events.some(e=>e[1]?.method==='PUT'));
});
test('permits survive backup and restore, while old v2 backups still open',async()=>{
  const {c,db,docs,pack}=await archiveFixture();
  const legacy=JSON.parse(JSON.stringify(pack));
  legacy.version=3;
  delete legacy.rows.plans;
  delete legacy.counts.plans;
  const v3Checksum=await c.packDigest(legacy);
  await c.verifyPack({text:async()=>JSON.stringify({...legacy,checksum:v3Checksum})});
  legacy.version=2;
  delete legacy.rows.permits;
  delete legacy.counts.permits;
  const checksum=await c.packDigest(legacy);
  const verified=await c.verifyPack({text:async()=>JSON.stringify({...legacy,checksum})});
  await c.restoreCopy(db,{email:'owner',name:'PM'},verified);
  const legacyRisk=['步驟','危害','高','措施','低','負責人'];
  docs.set('projects/a/plans/PL-1',{type:'lifting',status:'approved',attachments:['image'],risks:[legacyRisk]});
  docs.set('projects/a/permits/LT-1',{type:'lifting',status:'approved',diagram:'drawing'});
  await c.exportEnterpriseHandoverPack();
  const updated=await c.verifyPack(c.file);
  assert.equal(updated.counts.plans,1);
  assert.equal(updated.counts.permits,1);
  await c.restoreCopy(db,{email:'owner',name:'PM'},updated);
  assert.equal(docs.get('projects/copy/plans/PL-1').attachments[0],'image');
  assert.deepEqual(Array.from(docs.get('projects/copy/plans/PL-1').risks[0].values),legacyRisk);
  assert.deepEqual(docs.get('projects/a/plans/PL-1').risks,[legacyRisk]);
  assert.deepEqual({...docs.get('projects/copy/permits/LT-1')},docs.get('projects/a/permits/LT-1'));
});
test('enterprise PDF parts stay in complete v5 backups, restore and archived deletion',async()=>{
  const {c,p,db,docs}=await archiveFixture();
  Object.assign(c,{Uint8Array,bytesToBase64:b=>Buffer.from(b).toString('base64'),base64ToBytes:s=>new Uint8Array(Buffer.from(s,'base64'))});
  vm.runInNewContext(section('plans','const WORK_PLAN_PDF_KIND','// Refer to OSHA Construction'),c);
  const bytes=Buffer.concat([Buffer.from('%PDF-1.7\n'),Buffer.alloc(600*1024,32)]);
  const file=Object.assign(new Blob([bytes],{type:'application/pdf'}),{name:'QA證明.pdf'});
  const prepared=await c.prepareWorkPlanAttachments([file],[],false,{email:'owner@demo.test'},'plan-pdf');
  assert.equal(prepared.chunks.length,2);
  docs.set('projects/a/plans/plan-pdf',{type:'lifting',status:'approved',attachments:prepared.attachments});
  for(const chunk of prepared.chunks)docs.set('projects/a/plans/'+chunk.id,chunk.data);
  await c.exportEnterpriseHandoverPack();
  assert.match(c.filename,/-v5\.json$/);
  const pack=await c.verifyPack(c.file);
  assert.equal(pack.version,5);assert.equal(pack.counts.plans,1);assert.equal(pack.counts.pdfFiles,1);assert.equal(pack.counts.pdfParts,2);
  const manifest=prepared.attachments[0];
  assert.deepEqual(Buffer.from(await c.decodeWorkPlanPdf(manifest,id=>docs.get('projects/a/plans/'+id))),bytes);
  const key='projects/a/plans/'+prepared.chunks[0].id, original=docs.get(key);
  docs.delete(key);c.file=null;await c.exportEnterpriseHandoverPack();assert.equal(c.file,null);assert.match(c.message,/缺少資料/);
  docs.set(key,original);
  const corrupt={...original,data:'A'+original.data.slice(1)};
  docs.set(key,corrupt);c.file=null;await c.exportEnterpriseHandoverPack();assert.equal(c.file,null);
  docs.set(key,original);
  await c.restoreCopy(db,{email:'owner',name:'PM'},pack);
  assert.deepEqual(Buffer.from(await c.decodeWorkPlanPdf(manifest,id=>docs.get('projects/copy/plans/'+id))),bytes);
  await c.removeArchivedProject(db,p,pack);
  assert.equal(docs.get('projects/a').status,'purged');assert.ok(![...docs.keys()].some(k=>k.startsWith('projects/a/')));assert.ok(docs.has('projects/copy/plans/'+prepared.chunks[0].id));
  await assert.rejects(c.prepareWorkPlanAttachments([Object.assign(new Blob(['not a pdf'],{type:'application/pdf'}),{name:'bad.pdf'})],[],false,{email:'owner'},'plan'),/格式/);
  await assert.rejects(c.prepareWorkPlanAttachments([Object.assign(new Blob([Buffer.alloc(5*1024*1024+1)],{type:'application/pdf'}),{name:'too-big.pdf'})],[],false,{email:'owner'},'plan'),/5 MB/);
  await assert.rejects(c.prepareWorkPlanAttachments([Object.assign(new Blob(['not an image'],{type:'text/plain'}),{name:'bad.txt'})],[],false,{email:'owner'},'plan'),/照片或 PDF/);
  assert.deepEqual((await c.prepareWorkPlanAttachments([],prepared.attachments,false,{email:'owner'},'v2')).attachments,prepared.attachments);

});
test('deletion verifies backup and all collections, stops on error, resumes after interruption',async()=>{
  const {c,p,db,docs,pack}=await archiveFixture();
  c.fail=true;
  await assert.rejects(c.removeArchivedProject(db,p,pack),/denied/);
  assert.equal(docs.size,6);
  c.fail=false;
  docs.get('projects/a/inspections/i').afterPhoto='updated';
  await assert.rejects(c.removeArchivedProject(db,p,pack),/變更/);
  assert.equal(docs.size,6);
  docs.get('projects/a/inspections/i').afterPhoto='after';
  c.late=true;
  await assert.rejects(c.removeArchivedProject(db,p,pack),/未清除/);
  assert.ok(docs.get('projects/a').deleting);
  assert.equal(docs.size,2);
  c.late=false;
  await c.removeArchivedProject(db,p,pack);
  assert.equal(docs.size,1);assert.equal(docs.get('projects/a').status,'purged');
});

test('enterprise workspace renders stop days, conflict choices, deletion and restore controls',()=>{
  const mount={}, c={addEventListener:noop,escapeHtml:v=>String(v??''),byId:id=>id==='enterpriseProjectsMount'?mount:null,
    localStorage:{getItem:()=>null}, imageSource:x=>x};
  c.window=c;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/presets.js'),'utf8') +
    fs.readFileSync(path.join(__dirname,'../src/workflow-guide.js'),'utf8') +
    fs.readFileSync(path.join(__dirname,'../src/projects.js'),'utf8'),c);
  c.isEnterprisePlanActive=()=>true;c.renderAccountPlanBadges=noop;
  const p={id:'a',name:'工程',adminEmails:['pm'],members:[],contractors:[]};
  const e=c.enterpriseState;
  Object.assign(e,{user:{name:'PM',email:'pm',uid:'u'},selectedProjectId:'a',projects:[p],
    activeSubTab:'dailylog',dailyLogDate:'2026-12-22'});
  c.renderEnterpriseWorkspace();
  assert.match(mount.innerHTML,/業主停工/);
  c.saveDailyLogDraftField('notes','我的草稿');
  e.dailyLogs=[{date:e.dailyLogDate,revision:1,notes:'已存備註'}];
  c.renderEnterpriseWorkspace();
  for(const label of ['我的草稿','已存備註','resolveDayVersion'])assert.ok(mount.innerHTML.includes(label));
  e.activeSubTab='settings';p.status='archived';
  c.renderEnterpriseWorkspace();
  assert.match(mount.innerHTML,/entDeleteBackup/);
  assert.match(mount.innerHTML,/restoreEnterpriseCopy/);
  e.projects=[];c.renderEnterpriseWorkspace();
  assert.match(mount.innerHTML,/restoreEnterpriseCopy/);
});

function workflow() {
  const c=projects();
  Object.assign(c,{crypto:require('node:crypto').webcrypto,Blob,savedMeetings:[],DEFAULT_BRAND_PROFILE:{},
    isArchived:p=>p?.status==='archived',escapeHtml:x=>String(x??''),syncFormFromCurrentMeeting:noop,
    switchTab:noop,persistAllStateImmediately:async()=>true});
  vm.runInNewContext(section('meeting','function generateMeetingKey','function validMeeting')+
    section('app','function getLocalDateString','function escapeHtml')+
    section('projects','function previousDay','function renderEnterpriseWorkspace'),c);
  return c;
}
test('previous-day picker handles year rollover, leap day and multiple meetings',()=>{
  const c=workflow();
  assert.equal(c.previousDay('2027-01-01'),'2026-12-31');
  assert.equal(c.previousDay('2024-03-01'),'2024-02-29');
  const day={date:'2026-12-31',docNo:'1',time:'08:00'};
  const opts=c.yesterdaySources([day,{...day,time:'13:00',docNo:'2'},{...day,date:'2027-01-01'}],'2027-01-01');
  assert.deepEqual(opts.map(m=>m.docNo),['2','1']);
});
test('new work day starts with blank safety confirmations and no old signatures or QR session',()=>{
  const c=workflow();
  const src={docNo:'old',weather:'晴',location:'3F',workSummary:'管線吊裝',signatures:[{name:'林'}],
    hazards:['吊裝','【稽查追蹤】舊缺失'],measures:['圍設','【稽查追蹤】舊措施'],ppe:['安全帽'],preChecks:['A'],
    notApplicable:['B'],photos:['old'],relayKey:'old',notes:'昨日備註',pin:'old'};
  const next=c.newWorkDay(src,{id:'a',name:'甲'},[{status:'closed',description:'結案'},
    {id:'i',status:'open',description:'開口',severity:'critical',location:'高架區'}]);
  assert.notEqual(next.docNo,src.docNo); assert.notEqual(next.pin,src.pin);
  assert.equal(next.weather,'');assert.equal(next.notes,'');assert.equal(next.relayKey,undefined);
  for(const k of ['signatures','photos','notApplicable','preChecks'])assert.equal(next[k].length,0);
  assert.equal(next.hazards.length,2);assert.match(next.hazards[1],/重大停工.*高架區.*開口/);
  assert.match(next.measures[1],/複查合格/);
  assert.equal(src.signatures.length,1);
  assert.equal(next.enterpriseProjectId,'a');
});
test('start day checks server and does not replace the working meeting on save error or project switch',async()=>{
  const c=workflow(), original={docNo:'current'};
  c.currentMeeting=original;
  c.ent.user.uid='u';
  const ref={collection:()=>ref,doc:()=>ref,where:()=>ref,get:async()=>({exists:true,data:()=>({name:'工程'}),docs:[]})};
  c.getProj=()=>({id:'a',name:'工程'});c.getDb=()=>ref;
  c.persistAllStateImmediately=async()=>false;
  await c.startWorkDay('project');
  assert.equal(c.currentMeeting,original);
  c.persistAllStateImmediately=async()=>{c.ent.selectedProjectId='b';return true};
  await c.startWorkDay('project');
  assert.equal(c.currentMeeting,original);
  c.ent.selectedProjectId='a';c.persistAllStateImmediately=async()=>true;
  await c.startWorkDay('project');
  assert.notEqual(c.currentMeeting,original);
  assert.equal(c.currentMeeting.enterpriseProjectId,'a');
});
test('monthly totals separate visits, confirmed worker days, missing counts and cross-month inspections',async()=>{
  const c=workflow(),date='2026-12-01';
  const report=c.monthReport('2026-12',
    [{date,payload:{signatures:[{},{}]}},{date,signersCount:4},{date:'2027-01-01',signersCount:9}],
    [{date,workState:'正常施工',summary:{actualWorkers:3},notes:'=A1'},
      {date:'2026-12-02',workState:'業主停工',summary:{actualWorkers:0}},{date:'2026-12-03'}],
    [{createdAt:'2026-10-05',status:'closed',closedAt:'2026-12-01 11:00'},
      {createdAt:'2026-11-04',status:'open',severity:'critical'},
      {createdAt:'2026-12-31 18:00',status:'closed',closedAt:'2027-01-02'},
      {createdAt:'2027-01-01',status:'open'},{createdAt:'2026-11-01',status:'closed'}]);
  assert.deepEqual(Object.fromEntries(report.stats),{'日誌天數':3,'施工天數':1,'停工天數':1,'會議場次':2,
    '簽到人次':6,'已確認出工人日':3,'人數未填日誌':1,'新增缺失':1,'複查結案':1,'期末待改含前期':2,'其中重大':1,'結案日期不明':1});
  assert.equal(report.rows.length,4);
  const csv=await c.monthCsv('甲,乙',report).text();
  assert.match(csv,/"甲,乙"/);assert.match(csv,/'=A1/);assert.match(csv,/業主停工/);
  assert.throws(()=>c.monthBounds('2026-13'));
});
test('monthly data reads all 81 records and rejects incomplete cached pages',async()=>{
  const c=workflow();
  const docs=Array.from({length:81},(_,i)=>({i,data:()=>i}));
  let start=0;
  const q={startAfter:d=>{start=d.i+1;return q},limit:n=>({get:async()=>({docs:docs.slice(start,start+n)})})};
  assert.equal((await c.monthPages(q,i=>i)).length,81);
  await assert.rejects(c.monthPages({limit:()=>({get:async()=>({metadata:{fromCache:true}})})},noop),/同步/);
});
test('31 activity dates fit on one A4 canvas without hitting the footer',()=>{
  const c=workflow(), labels=[];
  c.nowStr=()=>'';c.document={createElement:()=>({getContext:()=>({scale:noop,fillRect:noop,
    fillText:(s,x,y)=>labels.push([String(s),y])}),toDataURL:()=>''})};
  c.jspdf={jsPDF:class{addImage(img,fmt,x,y,w,h){assert.deepEqual([w,h],[210,297])}output(){return 'pdf'}}};
  const logs=Array.from({length:31},(_,i)=>({date:'2026-12-'+String(i+1).padStart(2,'0')}));
  assert.equal(c.monthPdf('測試',c.monthReport('2026-12',[],logs,[])),'pdf');
  const preview=c.monthPdf('測試',c.monthReport('2026-12',[],logs,[]),true);assert.equal(preview.length,1);assert.match(preview[0],/施工與職安月報 A4 預覽/);
  assert.ok(labels.some(([text,y])=>text==='2026-12-31'&&y<1020));
});
test('enterprise dashboard highlights unresolved critical items and provides both monthly downloads',()=>{
  const mount={},box={}, c={addEventListener:noop,escapeHtml:v=>String(v??''),imageSource:x=>x,
    byId:id=>({enterpriseProjectsMount:mount,yesterdayShortcut:box})[id],localStorage:{getItem:()=>null}};
  c.window=c;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/presets.js'),'utf8') +
    fs.readFileSync(path.join(__dirname,'../src/workflow-guide.js'),'utf8') +
    fs.readFileSync(path.join(__dirname,'../src/projects.js'),'utf8'),c);
  c.isEnterprisePlanActive=()=>true;c.renderAccountPlanBadges=noop;
  const e=c.enterpriseState;
  Object.assign(e,{user:{uid:'u',email:'pm'},projects:[{id:'p',name:'工地',adminEmails:['pm']}],selectedProjectId:'p',
    inspections:[{id:'i',status:'open',severity:'critical',description:'開口未防護'}]});
  c.renderEnterpriseWorkspace();
  assert.match(box.innerHTML,/重大停工/);
  assert.match(mount.innerHTML,/開口未防護/);
  e.inspections[0].status='closed';e.activeSubTab='dailylog';
  c.renderEnterpriseWorkspace();
  assert.equal(box.hidden,true);
  assert.match(mount.innerHTML,/exportWorkMonth\('pdf'\)/);
  assert.match(mount.innerHTML,/exportWorkMonth\('csv'\)/);
});

function roleFixture(){
  const old='old@example.com', next='next@example.com';
  const project={id:'p',name:'工地 A',pmEmail:old,pmName:'甲',status:'active',
    adminEmails:[old],memberEmails:[old,next],members:[{email:old,role:'pm',title:'專案負責人 (PM)'},{email:next,name:'乙',role:'member'}]};
  const live=structuredClone(project), messages=[],logs=[];
  const fields={entHandoverNewEmail:next,entHandoverOldAction:'remove'};
  let callback,deleted=0;
  const user={uid:'u',email:old,delete:async()=>{deleted++}};
  const auth={currentUser:user};
  const privateRows=new Map();
  const cloudRef=key=>({key,collection:name=>cloudQuery(key+'/'+name),get:async()=>({data:()=>structuredClone(privateRows.get(key))})});
  const cloudQuery=key=>({doc:id=>cloudRef(key+'/'+id),get:async opts=>{
    assert.equal(opts.source,'server');
    if(db.cloudFailed)throw Error('cloud cleanup offline');
    return {metadata:{fromCache:!!db.cloudCached},docs:[...privateRows].filter(([k])=>k.startsWith(key+'/')&&k.split('/').length===key.split('/').length+1).map(([k,data])=>({id:k.split('/').at(-1),data:()=>structuredClone(data)}))};
  }});
  const db={privateRows,collection:name=>name==='fieldDraftOwners'?cloudQuery(name):db,doc:()=>db,
    where:(key,op,value)=>({get:async opts=>{
      assert.equal(opts.source,'server');
      if(db.failed)throw Error('offline');
      const matched=(db.projects || [live]).filter(p=>op==='=='?p[key]===value:p[key]?.includes(value));
      return {metadata:{fromCache:!!db.cached},docs:matched.map(p=>({id:p.id,data:()=>structuredClone(p)}))};
    }}),
    runTransaction:async fn=>{
      const writes=[];
      await fn({get:async r=>r?.key?r.get():({data:()=>structuredClone(live)}),update:(_,v)=>writes.push(()=>Object.assign(live,v)),
        set:(_,v)=>writes.push(()=>logs.push(v)),delete:r=>writes.push(()=>privateRows.delete(r.key))});
      if(db.denied)throw Error('denied');
      for(const write of writes)write();
    }};
  const c={addEventListener:noop,escapeHtml:v=>String(v??""),byId:key=>key in fields?{value:fields[key]}:null,showToast:v=>messages.push(v),
    openConfirmDialog:(t,m,fn)=>{messages.push(t+' '+m);callback=fn},firebase:{apps:[{}],auth:()=>auth,firestore:()=>db}};
  c.window=c;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/presets.js'),'utf8') +
    fs.readFileSync(path.join(__dirname,'../src/workflow-guide.js'),'utf8') +
    fs.readFileSync(path.join(__dirname,'../src/projects.js'),'utf8'),c);
  c.refreshEnterpriseProjects=async()=>{};
  Object.assign(c.enterpriseState,{user:{uid:'u',email:old,name:'甲'},projects:[project],selectedProjectId:'p'});
  return {c,live,project,fields,db,auth,logs,messages,old,next,deleted:()=>deleted,
    accept:async()=>{const fn=callback;callback=null;if(fn)await fn()}};
}
test('removing a PM who is also admin transfers that role in the same transaction',async()=>{
  const f=roleFixture();
  await f.c.executeEnterpriseHandover();await f.accept();
  assert.deepEqual([...f.live.adminEmails],[f.next]);
  assert.deepEqual([...f.live.memberEmails],[f.next]);
  assert.equal(f.live.pmEmail,f.next);
  assert.equal(f.logs.length,1);
});
test('deleting the only admin account is blocked even for archived, unloaded projects',async()=>{
  const f=roleFixture();
  f.live.status='archived';f.live.pmEmail=f.next;f.c.enterpriseState.projects=[];
  f.c.deleteEnterpriseAccount();await f.accept();
  assert.equal(f.deleted(),0);
  assert.match(f.messages.join(' '),/工地 A/);
});
test('PM transfer preserves an explicit admin choice, other admins and concurrently added members',async()=>{
  for (const choice of ['keep','retain','remove']) {
    const f=roleFixture();
    f.fields.entHandoverOldAction=choice;
    await f.c.executeEnterpriseHandover();
    assert.equal(f.logs.length,0);
    f.live.adminEmails.push('other@example.com');
    f.live.memberEmails.push('added@example.com');
    f.live.members.push({email:'added@example.com'});
    await f.accept();
    assert.equal(f.live.pmEmail,f.next);
    assert.ok(f.live.memberEmails.includes('added@example.com'));
    assert.ok(f.live.adminEmails.includes('other@example.com'));
    assert.equal(f.live.adminEmails.includes(f.old),choice==='retain');
    assert.equal(f.live.adminEmails.includes(f.next),choice!=='retain');
    assert.equal(f.live.members.some(m=>m.email===f.old),choice!=='remove');
    assert.equal(f.live.members.filter(m=>m.role==='pm').length,1);
    assert.equal(f.logs.length,1);
  }
});
test('non-admin PM cannot award admin privileges by handing over',async()=>{
  const f=roleFixture();
  f.project.adminEmails=f.live.adminEmails=['owner@example.com'];
  await f.c.executeEnterpriseHandover();await f.accept();
  assert.equal(f.live.pmEmail,f.next);
  assert.deepEqual(f.live.adminEmails,['owner@example.com']);
});
test('previous manager can relinquish leftover admin role to existing PM',async()=>{
  const f=roleFixture();
  f.project.pmEmail=f.live.pmEmail=f.next;
  f.project.pmName=f.live.pmName='乙';
  f.live.memberEmails=[f.next];f.live.members=[{email:f.next,role:'pm'}];
  await f.c.executeEnterpriseHandover(true);await f.accept();
  assert.equal(f.live.pmEmail,f.next);
  assert.deepEqual([...f.live.adminEmails],[f.next]);
  assert.equal(f.logs.length,1);
});
test('stale handover, unjoined recipient, identity change and denied write leave no partial updates',async()=>{
  for(const scenario of ['newPM','newRole','recipientLeft','denied','differentUser','differentProject']){
    const f=roleFixture();
    await f.c.executeEnterpriseHandover();
    if(scenario==='newPM')f.live.pmEmail='else@example.com';
    if(scenario==='newRole')f.live.adminEmails=['other@example.com'];
    if(scenario==='recipientLeft')f.live.memberEmails=[f.old];
    if(scenario==='denied')f.db.denied=true;
    if(scenario==='differentUser')f.auth.currentUser={uid:'other'};
    if(scenario==='differentProject')f.c.enterpriseState.selectedProjectId='other';
    const before=structuredClone(f.live);
    await f.accept();
    assert.deepEqual(f.live,before,scenario);
    assert.equal(f.logs.length,0,scenario);
  }
});
test('delete account checks the server after confirmation and fails closed on stale identity, cache and read errors',async()=>{
  for(const scenario of ['pm','admin','cache','offline','changed','none']){
    const f=roleFixture();
    f.db.projects=[];
    f.c.deleteEnterpriseAccount();
    if(scenario==='pm')f.db.projects=[{...f.live,adminEmails:[f.next]}];
    if(scenario==='admin')f.db.projects=[{...f.live,pmEmail:f.next,adminEmails:[f.old,f.next]}];
    if(scenario==='cache')f.db.cached=true;
    if(scenario==='offline')f.db.failed=true;
    if(scenario==='changed')f.auth.currentUser={uid:'other'};
    await f.accept();
    assert.equal(f.deleted(),scenario==='none'?1:0,scenario);
    assert.equal(f.c.enterpriseState.busy,false);
  }
});
test('account deletion cleans only own cloud draft metadata and bodies, aborts Auth deletion on cleanup failure',async()=>{
  for(const scenario of ['ok','offline','cache','denied']){
    const f=roleFixture();f.db.projects=[];
    const meta={projectId:'former-project',draftId:'inspection',kind:'inspection',date:'',version:1,token:'a'.repeat(32),updatedAt:1};
    const body='fieldDraftOwners/u/projects/former-project/drafts/inspection',index='fieldDraftOwners/u/index/former-project::inspection';
    const foreignBody='fieldDraftOwners/other/projects/former-project/drafts/inspection',foreignIndex='fieldDraftOwners/other/index/former-project::inspection';
    for(const [key,row] of [[body,{...meta,payload:{desc:'private'}}],[index,meta],[foreignBody,{...meta,payload:{desc:'other'}}],[foreignIndex,meta]])f.db.privateRows.set(key,row);
    if(scenario==='offline')f.db.cloudFailed=true;
    if(scenario==='cache')f.db.cloudCached=true;
    if(scenario==='denied')f.db.denied=true;
    f.c.deleteEnterpriseAccount();await f.accept();
    assert.equal(f.deleted(),scenario==='ok'?1:0,scenario);
    assert.equal(f.db.privateRows.has(body),scenario!=='ok',scenario);
    assert.equal(f.db.privateRows.has(index),scenario!=='ok',scenario);
    assert.equal(f.db.privateRows.has(foreignBody),true,scenario);
    assert.equal(f.db.privateRows.has(foreignIndex),true,scenario);
  }
});
test('handover page explains admin transfer and shows a separate exit for a former PM',()=>{
  const f=roleFixture(),mount={};
  f.fields.enterpriseProjectsMount=null;
  f.c.byId=id=>id==='enterpriseProjectsMount'?mount:null;
  f.c.escapeHtml=String;f.c.isEnterprisePlanActive=()=>true;f.c.renderAccountPlanBadges=noop;
  f.c.enterpriseState.activeSubTab='handover';
  f.c.renderEnterpriseWorkspace();
  assert.match(mount.innerHTML,/原負責人保留管理權/);
  assert.match(mount.innerHTML,/移交管理權，原負責人退出專案/);
  f.project.pmEmail=f.next;
  f.c.renderEnterpriseWorkspace();
  assert.match(mount.innerHTML,/executeEnterpriseHandover\(true\)/);
});
test('closing a QR session refuses a newer briefing and missing version headers',async()=>{
  for (const other of [true,false]) {
    const r=relay();r.save();const writes=[];
    r.ctx.fetch=async(url,opts)=>{
      if(opts.method) writes.push(opts.method);
      return {ok:true,headers:{get:()=>other?'"v"':null},json:async()=>({revision:other?'different':'r'})};
    };
    await r.close();assert.deepEqual(writes,[]);assert.equal(r.meeting.relayKey,'secret');
  }
});
test('a late signature prevents conditional cleanup until retry',async()=>{
  const r=relay();r.save();const fetch=r.ctx.fetch;
  let condition;
  r.ctx.fetch=async(url,opts)=>{
    if (opts.method==='DELETE'){condition=opts.headers?.['If-Match'];return {ok:false,status:412};}
    return fetch(url,opts);
  };
  await r.close();assert.equal(condition,'"v1"');assert.equal(r.meeting.relayKey,'secret');
  r.ctx.fetch=fetch;await r.close();assert.equal(r.meeting.relayKey,'');
});


test('project retention preflight identifies only relevant nondraft forms and requires external archive acknowledgement',async()=>{
 const {c}=await archiveFixture();
 const rows=[{data:{type:'article213',status:'approved',updatedAt:Date.parse('2026-12-31T10:00:00Z')}},{data:{type:'article213',status:'draft',updatedAt:1}},{data:{kind:'field-form-record-v1',templateId:'builtin-site-inspection-result',status:'pending',date:'2020-01-01'}},{data:{kind:'field-form-record-v1',templateId:'builtin-site-inspection-result',status:'approved'}},{data:{type:'lifting',status:'approved',updatedAt:Date.now()}}];
 const check=c.siteRetentionReview({rows:{plans:rows}},new Date('2027-01-01T00:00:00Z'));
 assert.equal(check.identified,3);assert.equal(check.outstanding,1);assert.equal(check.unknown,1);
 assert.match(c.siteRetentionReviewText({rows:{plans:rows}}),/不是法定期限判定/);
 assert.match(fs.readFileSync(path.join(__dirname,'../src/projects.js'),'utf8'),/entRetentionConfirmed'\)\?\.checked/);
});
