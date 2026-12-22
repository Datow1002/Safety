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
    section('projects','function getTodayLocalIso','window.saveDailyLogRecord ='),ctx);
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

test('deletion verifies all collections and stops on error or a late write',async()=>{
  const c=projects(), p={id:'a',name:'Test',status:'archived',inviteCode:'demo'};
  vm.runInNewContext(section('projects','async function deleteSubcollectionDocs','window.deleteEnterpriseProject ='),c);
  c.isAdmin=()=>true; c.isArchived=x=>x?.status==='archived';
  const keys=['records','handoverLogs','inspections','dailyLogs'];
  const rows=new Set(keys), deleted=[];
  let fail=true, late=false;
  const snapshot={data:()=>p};
  const ref={get:async()=>snapshot,collection:key=>({firestore:db,limit:n=>({get:async opts=>{
    assert.equal(opts.source,'server');
    if(fail && key==='inspections')throw Error('denied');
    return {empty:!rows.has(key)&&!(n===1&&late),docs:[{ref:key}]};
  }})})};
  function db(){}
  db.collection=name=>({doc:()=>name==='projects'?ref:'invite'});
  db.batch=()=>({delete:key=>rows.delete(key),commit:async()=>{}});
  db.runTransaction=fn=>fn({get:async r=>r===ref?snapshot:{exists:true,data:()=>({projectId:'a'})},delete:r=>deleted.push(r)});
  await assert.rejects(c.removeArchivedProject(db,p),/denied/);
  assert.equal(deleted.length,0);
  fail=false;late=true;
  await assert.rejects(c.removeArchivedProject(db,p),/未清除/);
  assert.equal(deleted.length,0);
  late=false;
  await c.removeArchivedProject(db,p);
  assert.equal(rows.size,0);
  assert.deepEqual(deleted,['invite',ref]);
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
  Object.assign(c,{TextEncoder,nowStr:()=>'',isArchived:()=>false,loadDetails:async()=>{},
    byId:id=>({value:c.fields[id]||''}),fields:{},showToast:msg=>c.message=msg});
  Object.assign(c.ent,{dailyLogs:[],records:[],inspections:[]});
  c.getDb=()=>({collection:c.getDb,doc:c.getDb,set:async data=>c.saved=data});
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
