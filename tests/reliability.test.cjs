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
    fetch:async (_,opts)=>{events.push(opts.method || 'GET');return {ok:true,json:async()=>[{e2ee:'aes-gcm-v1',iv:'i',ct:'c'}]}},
    e2eeDecryptJson:async()=>({name:'QA'}),
    acceptIncomingGuestSignature:s=>meeting.signatures.length?'duplicate':(meeting.signatures.push(s),'added'),
    persistAllStateImmediately:async()=>{events.push('save:'+saved);return saved}
  };
  ctx.window = ctx;
  vm.runInNewContext(section('crypto','const pendingRelaySaves','async function startGuestPage')+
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
    isArchived:x=>x?.status==='archived',getProj:()=>p,getDb:()=>db,triggerBlobDownload:b=>c.file=b});
  vm.runInNewContext(section('projects','const packKeys =','window.deleteEnterpriseProject ='),c);
  await c.exportEnterpriseHandoverPack();
  return {c,p,db,docs,pack:await c.verifyPack(c.file)};
}
test('v2 backup includes four sources and photos, rejects corruption, restores a private copy',async()=>{
  const {c,pack,db,docs}=await archiveFixture();
  assert.deepEqual({...pack.counts},{records:1,handoverLogs:1,inspections:1,dailyLogs:1,photos:4});
  const raw=await c.file.text();
  await assert.rejects(c.verifyPack({text:async()=>raw.replace('before','changed')}));
  await c.restoreCopy(db,{email:'owner',name:'PM'},pack);
  assert.equal(docs.get('projects/copy/inspections/i').afterPhoto,'after');
  assert.deepEqual([...docs.get('projects/copy').memberEmails],['owner']);
  assert.notEqual(docs.get('projects/copy').inviteCode,'OLD');
  assert.equal(docs.get('projects/a').name,'工地');
  c.file=null;c.fail=true;await c.exportEnterpriseHandoverPack();assert.equal(c.file,null);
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
  assert.equal(docs.size,0);
});

test('enterprise workspace renders stop days, conflict choices, deletion and restore controls',()=>{
  const mount={}, c={addEventListener:noop,escapeHtml:v=>String(v??''),byId:id=>id==='enterpriseProjectsMount'?mount:null,
    localStorage:{getItem:()=>null}, imageSource:x=>x};
  c.window=c;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/projects.js'),'utf8'),c);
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
