const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const noop=()=>{}, crypto=require('node:crypto').webcrypto;
function part(file,a,b) {
  const src=fs.readFileSync(path.join(__dirname,'../src/'+file+'.js'),'utf8');
  const start=src.indexOf(a), end=src.indexOf(b,start+1);
  assert.ok(start>=0&&end>start,a);
  return src.slice(start,end);
}
function storage() {
  const data=new Map();
  return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
}
const lin={name:'林',contractor:'甲',role:'施工人員'}, ink='data:image/png;base64,AAAA';
function client(workers=[lin],localStorage=storage()) {
  const fields={newRosterName:{value:'林'},newRosterContractor:{value:'甲'},newRosterRole:{value:'工頭'},autoSaveWorkerToRoster:{checked:true}};
  const c={fields,crypto,TextEncoder,Blob,structuredClone,localStorage,sessionStorage:storage(),STORAGE_KEYS:{},
    document:{getElementById:k=>fields[k],querySelectorAll:()=>[]},workerRoster:structuredClone(workers),
    currentMeeting:{docNo:'doc',projectName:'工程',contractor:'甲',signatures:[]},editingRosterIdx:-1,
    renderRosterChips:noop,renderFullscreenRosterStrip:noop,renderSignedWorkersList:noop,renderRosterModalList:noop,
    persistAllStateImmediately:noop,syncFormFromCurrentMeeting:noop,showToast:m=>c.msg=m,cancelEditRosterWorker:noop,
    updateRosterContractorSuggestions:noop,getLocalTimeString:()=>'',validMeeting:()=>true,upsertCurrentIntoSavedList:noop,
    closeCloudProjectsModal:noop,switchTab:noop,getAllowGuestRosterPick:()=>true,googleAuthState:{user:{email:'a@demo.test'}},
    guestPageParams:{revision:'1'},savedMeetings:[],isPersonalDriveConnected:()=>true,ensurePersonalDriveFolder:async()=>'folder',
    buildSafeDriveAppProperties:obj=>obj,buildMultipartRelatedBody:(_,blob)=>({body:blob}),PROJECT_FILE_PREFIX:'P',
    listPersonalDriveProjectFiles:noop,renderCloudProjectsModalList:noop,confirm:()=>true};
  c.window=c;
  vm.runInNewContext([
    part('reports','function sha256HexSync','function computeMeetingIntegrityCode'),
    part('meeting','const byId','function generateMeetingKey'),
    part('drive','const LOCAL_OWNER_EMAIL_KEY','async function finalizeGoogleAccountSignIn'),
    part('roster','const rosterKey =','function openEditRosterWorker'),
    part('roster','function addWorkerToRosterFromModal','function renderRosterModalList'),
    part('drive','function signatureSyncId','function renderDrivePdfFilesList'),
    part('drive','const driveProjectSaves','function confirmDeleteCloudProject'),
    part('signing','function commitWorkerSignature','function selectWorkerForSigning'),
    part('relay','function acceptIncomingGuestSignature','function validBrief'),
    part('guest','function getCurrentMeetingBriefObject','function buildGuestSigningUrl'),
    part('guest','let guestRemoteRoster','let guestSignedNamesSet'),
    part('guest','const GUEST_SIGNED_DOCS_KEY','async function submitGuestSignature')
  ].join('\n'),c);
  c.setLocalWorkspaceOwnerEmail('a@demo.test');c.initRoster();
  return c;
}
test('old Drive files and database sync cannot repopulate removed people, signatures remain',async()=>{
  const c=client();c.deleteWorkerFromRoster(0);
  c.driveApiFetch=async()=>({json:async()=>({workerRoster:[lin],meeting:{docNo:'OLD',projectName:'P',signatures:[lin]}})});
  await c.loadCloudProjectByFileId('old');
  c.mergeCloudDatabaseIntoLocal({workerRoster:[lin]});
  assert.equal(c.workerRoster.length,0); assert.equal(c.currentMeeting.signatures.length,1);
  assert.equal(client([lin],c.localStorage).workerRoster.length,0);
});
test('deletion of unclassified worker is independent of active contractor',()=>{
  const blank={...lin,contractor:''},c=client([blank]);
  c.deleteWorkerFromRoster(0); c.currentMeeting.contractor='乙';
  c.mergeCloudDatabaseIntoLocal({workerRoster:[blank]});
  assert.equal(c.workerRoster.length,0);
});
test('auto-save respects removals for local and QR signing but still admits newcomers',()=>{
  const c=client();c.deleteWorkerFromRoster(0);
  c.commitWorkerSignature('林','甲','工頭',ink);
  c.acceptIncomingGuestSignature({...lin,id:'gsig_123456',docNo:'doc',signatureDataUrl:ink},true);
  assert.equal(c.workerRoster.length,0);assert.equal(c.currentMeeting.signatures.length,2);
  c.commitWorkerSignature('林','乙','工頭',ink);assert.equal(c.workerRoster[0].contractor,'乙');
});
test('manual restoration supersedes stale cloud deletions; a newer deletion wins',()=>{
  const a=client(), b=client();a.deleteWorkerFromRoster(0);const removed=a.rosterSnapshot();
  b.mergeRoster(removed);assert.equal(b.workerRoster.length,0);
  b.addWorkerToRosterFromModal(); b.mergeRoster(removed);
  assert.equal(b.workerRoster.length,1);
  a.mergeRoster(b.rosterSnapshot());assert.equal(a.workerRoster.length,1);
  a.deleteWorkerFromRoster(0);b.mergeRoster(a.rosterSnapshot());assert.equal(b.workerRoster.length,0);
});
test('editing a worker preserves ID and rejects old names from earlier snapshots',()=>{
  const c=client(), prior=c.rosterSnapshot();
  c.editingRosterIdx=0;c.fields.newRosterName.value='林二';c.addWorkerToRosterFromModal();
  c.mergeRoster(prior);c.mergeRoster({workerRoster:[lin]});
  assert.equal(c.workerRoster.length,1);assert.equal(c.workerRoster[0].name,'林二');
  assert.equal(c.workerRoster[0].workerId,prior.workerRoster[0].workerId);
});
test('account switch isolates deletion history, including when switching back',async()=>{
  const c=client();c.deleteWorkerFromRoster(0);
  await c.resetLocalWorkspaceForAccountSwitch();c.setLocalWorkspaceOwnerEmail('b@demo.test');c.moveRosterOwner('b@demo.test');
  c.mergeRoster({workerRoster:[lin]});assert.equal(c.workerRoster.length,1);
  await c.resetLocalWorkspaceForAccountSwitch();c.setLocalWorkspaceOwnerEmail('a@demo.test');c.moveRosterOwner('a@demo.test');
  c.mergeRoster({workerRoster:[lin]});assert.equal(c.workerRoster.length,0);
});
test('QR identifies contractor and name together, including local duplicate checks by revision',()=>{
  const other={...lin,contractor:'乙'},c=client([lin,other]);c.currentMeeting.signatures=[lin];
  const b=c.getCurrentMeetingBriefObject(),keys=c.signedGuestKeys(b,b.roster);
  assert.equal(keys.has(c.guestWorkerKey(lin)),true);
  assert.equal(keys.has(c.guestWorkerKey(other)),false);
  assert.equal(c.signedGuestKeys({signedNames:['林']},b.roster).size,0);
  c.markGuestSignedDocLocally('d',c.guestWorkerKey(lin));
  assert.ok(c.hasGuestSignedDocLocally('d',c.guestWorkerKey(lin)));
  assert.equal(c.hasGuestSignedDocLocally('d',c.guestWorkerKey(other)),false);
  c.guestPageParams.revision='2';assert.equal(c.hasGuestSignedDocLocally('d',c.guestWorkerKey(lin)),false);
});
test('Drive first save deduplicates concurrent taps and excludes the workspace roster',async()=>{
  const c=client(),uploads=[];
  c.driveApiFetch=async(url,opts)=>{if(!opts)return {json:async()=>({files:[]})};
    uploads.push([opts.method,JSON.parse(await opts.body.text())]);return {ok:true,json:async()=>({id:'file'})}};
  await Promise.all(Array.from({length:5},()=>c.saveCurrentProjectToDrive()));
  assert.equal(uploads.length,1);assert.equal(uploads[0][0],'POST');
  assert.equal('workerRoster' in uploads[0][1],false);assert.equal(c.currentMeeting.cloudProjectFileId,'file');
  await c.saveCurrentProjectToDrive();assert.equal(uploads[1][0],'PATCH');
});
test('Drive retry after lost acknowledgement finds and updates existing file',async()=>{
  const c=client(),ops=[];
  c.driveApiFetch=async(url,opts)=>{
    if(!opts)return {json:async()=>({files:ops.length?[{id:'x'}]:[]})};
    ops.push(opts.method);if(ops.length===1)throw Error('network');
    return {ok:true,json:async()=>({id:'x'})};
  };
  await c.saveCurrentProjectToDrive();await c.saveCurrentProjectToDrive();
  assert.deepEqual(ops,['POST','PATCH']);
});
function enterprise(failure) {
  const input={value:'空調案'},button={textContent:'建立'},docs=new Map(),attempts=[];
  let seq=0;
  const ref=path=>({id:path.split('/').pop(),path,collection:k=>ref(path+'/'+k),
    doc:(id='P'+ ++seq)=>ref(path+'/'+id),where:()=>({get:async()=>({docs:[...docs.keys()].filter(k=>/^projects\/[^/]+$/.test(k)).map(ref)})})});
  const db={collection:ref,batch:()=>{const queue=[];return {set:(r,data)=>queue.push([r.path,data]),
    commit:async()=>{attempts.push(queue);if(failure==='deny'&&attempts.length===1)throw Error('denied');
      queue.forEach(([k,v])=>docs.set(k,v));if(failure==='lost'&&attempts.length===1)throw Error('network')}}}};
  const c={crypto,TextEncoder,sessionStorage:storage(),getDb:()=>db,byId:k=>({entNewProjName:input,entCreateProject:button})[k],
    nowStr:()=>'',showToast:noop,ent:{projects:[],user:{uid:'u',email:'a',name:'林'}},
    refreshEnterpriseProjects:async()=>{c.ent.projects=[{id:c.ent.selectedProjectId}]}};
  c.window=c;
  vm.runInNewContext(part('reports','function sha256HexSync','function computeMeetingIntegrityCode')+
    part('projects','const pendingProjectCreates','window.joinEnterpriseProjectByCode'),c);
  return {c,attempts,docs,button};
}
test('enterprise creation submits three writes once for 20 taps',async()=>{
  const {c,attempts,docs,button}=enterprise();
  await Promise.all(Array.from({length:20},()=>c.createEnterpriseProjectPrompt()));
  assert.equal(attempts.length,1);assert.equal(docs.size,3);assert.equal(button.disabled,false);
});
test('failed batch and lost acknowledgement are both retryable without duplicate projects',async()=>{
  for(const mode of ['deny','lost']){
    const {c,attempts,docs,button}=enterprise(mode);
    await c.createEnterpriseProjectPrompt();assert.equal(docs.size,mode==='deny'?0:3);
    assert.equal(button.disabled,false);await c.createEnterpriseProjectPrompt();
    assert.equal(docs.size,3);assert.equal(c.ent.selectedProjectId,'P1');
    assert.equal(attempts.length,mode==='deny'?2:1);
  }
});
test('migration preserves legacy deletions beyond 500 entries across restart',()=>{
  const local=storage(),key=JSON.stringify(['林','甲']);
  local.setItem('tbm_deleted_worker_keys_v1',JSON.stringify([key]));
  const c=client([lin],local);
  assert.equal(c.workerRoster.length,0);
  c.mergeRoster({deletedWorkerKeys:Array.from({length:510},(_,i)=>JSON.stringify([String(i),'乙']))});
  const next=client([lin],local);
  assert.equal(Object.keys(next.rosterSnapshot().rosterRemoved).filter(k=>k.startsWith('[')).length,511);
  assert.equal(next.workerRoster.length,0);
});
test('fresh device accepts same account only and repeated sync is stable',()=>{
  const c=client([]),snapshot=client().rosterSnapshot();
  c.mergeRoster({...snapshot,rosterOwner:'other@demo.test'});
  assert.equal(c.workerRoster.length,0);
  c.mergeRoster(snapshot); c.mergeRoster(snapshot);
  assert.equal(c.workerRoster.length,1);
  assert.equal(c.workerRoster[0].workerId,snapshot.workerRoster[0].workerId);
});
test('legacy flat project keeps signatures but sheds embedded roster fields',async()=>{
  const c=client([]);
  c.driveApiFetch=async()=>({json:async()=>({workerRoster:[lin],rosterRemoved:{},docNo:'OLD',projectName:'P',signatures:[lin]})});
  await c.loadCloudProjectByFileId('old');
  assert.equal(c.currentMeeting.workerRoster,undefined);
  assert.equal(c.currentMeeting.signatures.length,1);
  assert.equal(c.workerRoster.length,0);
});
test('daily PDF template fills contractor and paginates 0, 1 and 4 photos',async()=>{
  const c={window:null,byId:()=>null,addEventListener:noop,escapeHtml:String,showToast:noop,imageSource:x=>x||'',triggerBlobDownload:noop};
  c.window=c;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/projects.js'),'utf8'),c);c.isEnterprisePlanActive=()=>true;
  let stage,images,added;
  c.document={body:{appendChild:noop},createElement:()=>stage={style:{},remove:noop,querySelectorAll:s=>s==='img'?[]:stage.innerHTML.match(/class="dl-pdf-page"/g)}};
  c.html2canvas=async()=>({toDataURL:()=>''});
  c.jspdf={jsPDF:class{addImage(){images++}addPage(){added++}output(){}}};
  const date='2026-12-23';
  Object.assign(c.enterpriseState,{user:{name:'甲'},selectedProjectId:'1',projects:[{id:'1',name:'A',contractors:['空調甲廠']} ]});
  for(let k of [0,1,4]){
   c.enterpriseState.dailyLogs=[{date,summary:{contractors:[],actualWorkers:0,totalHeadcount:0},photos:Array.from({length:k},(_,i)=>({dataUrl:'data:image/jpeg;base64,AAAA',caption:'TEST'+i}))}];images=0;added=0;
   await c.downloadDailyLogA4Pdf(date);
   assert.equal(images,k?2:1);
   assert.equal(added,k?1:0);
   assert.equal((stage.innerHTML.match(/TEST/g)||[]).length,k);
   assert.match(stage.innerHTML,/主要承攬商<\/th>\s*<td[^>]*>空調甲廠<\/td>/);
  }
});

function workspace(){
  const c=client(),backups=new Map(),writes=[];
  Object.assign(c,{clearTimeout:noop,setTimeout:fn=>{c.trigger=fn},cloudAutoSyncDebounce:0,
    showSaveStatus:noop,storeBundle:async(data,key)=>{backups.set(key,structuredClone(data));return true},
    readIdbValue:async key=>backups.get(key),updateKpiDashboardStrip:noop,renderQuickHistoryDropdown:noop,
    renderProgress:noop,brandProfile:{name:'舊',updatedAt:1},DEFAULT_BRAND_PROFILE:{name:'default'},applyBrandProfileToUi:noop,
    createDefaultMeeting:()=>({docNo:'blank',isDefaultUnmodified:true}),version:'5',backups,writes});
  for(const k of ['signerNameInput','signerContractorInput','signerRoleInput']) c.fields[k]={value:''};
  vm.runInNewContext([part('app','function meetingDedupeKey','function saveDraftUiState'),
    part('meeting','function validMeeting','async function readIdbValue'),
    part('meeting','let livePreviewTimer','function showSaveStatus'),
    part('meeting','function persistAllStateImmediately','function computePdfArchiveRevision'),
    part('relay','function briefingKey','function openGuestQrModal'),
    part('drive','let cloudWriteQueue','async function listPersonalDrivePdfFiles')].join('\n'),c);
  c.googleAuthState.dbFileId='db';
  c.currentMeeting.updatedAt=1;c.upsertCurrentIntoSavedList();
  c.remote={savedMeetings:[{...c.currentMeeting,updatedAt:2,signatures:[{...lin,id:'sig1',signatureDataUrl:ink}]},
    {docNo:'other'}],brandProfile:{name:'新',updatedAt:2}};
  c.driveApiFetch=async(url,opts)=>{
    if (url.endsWith('fields=version')) return {json:async()=>({version:c.version})};
    if (!opts) return {headers:{get:()=>'"rev5"'},json:async()=>structuredClone(c.remote)};
    writes.push(opts);c.remote=JSON.parse(await opts.body.text());return {ok:true};
  };
  return c;
}
test('roster-only deletion keeps meeting timestamp, newer signatures, other remote meetings and branding',async()=>{
  const c=workspace();c.deleteWorkerFromRoster(0);assert.equal(c.currentMeeting.updatedAt,1);
  await c.trigger();assert.equal(c.writes.length,1,c.msg);
  assert.equal(c.writes[0].headers['If-Match'],'"rev5"');
  assert.equal(c.remote.savedMeetings.length,2);assert.equal(c.remote.savedMeetings[0].signatures[0].id,'sig1');
  assert.equal(c.remote.brandProfile.name,'新');assert.equal(c.currentMeeting.signatures.length,1);
});
test('same briefing unions distinct signatures and honors explicit deletions on pull and push',async()=>{
  const c=workspace();c.currentMeeting.signatures=[{...lin,id:'local'}];c.upsertCurrentIntoSavedList();
  c.mergeCloudDatabaseIntoLocal(c.remote);assert.equal(c.currentMeeting.signatures.length,2);
  c.currentMeeting.deletedSignatureIds=['sig1'];c.upsertCurrentIntoSavedList();
  await c.syncDatabaseToCloud();assert.equal(c.writes.length,1,c.msg);
  assert.deepEqual(c.remote.savedMeetings[0].signatures.map(s=>s.id),['local']);
});
test('conflicting signed briefings, wrong owner and malformed records block upload',async()=>{
  for(const mode of ['brief','owner','bad','ink']){
    const c=workspace();
    if(mode==='brief'){c.currentMeeting.signatures=[{...lin,id:'before'}];c.upsertCurrentIntoSavedList();c.remote.savedMeetings[0].location='B';}
    if(mode==='owner')c.remote.rosterOwner='other';
    if(mode==='bad')c.remote.savedMeetings.push({});
    if(mode==='ink'){c.currentMeeting.signatures=[{...lin,id:'sig1',signatureDataUrl:'different'}];c.upsertCurrentIntoSavedList();}
    await c.syncDatabaseToCloud();assert.equal(c.writes.length,0);assert.match(c.msg,/同步失敗/);
  }
});
test('version change or failed backup prevents stale upload',async()=>{
  for (const ok of [true,false]){
    const c=workspace();c.storeBundle=async()=>{c.version='6';return ok};
    await c.syncDatabaseToCloud();assert.equal(c.writes.length,0);assert.match(c.msg,/同步失敗/);
  }
});
test('intentional removal survives sync and explicit recovery survives the next write',async()=>{
  const c=workspace();c.docRemovals=new Map([['remove1','other']]);
  await c.syncDatabaseToCloud();assert.equal(c.remote.savedMeetings.length,1);
  await c.restoreMissingMeetings();assert.equal(c.savedMeetings.length,2);
  await c.syncDatabaseToCloud();assert.equal(c.remote.savedMeetings.length,2,c.msg);
  assert.equal(c.remote.savedMeetings[0].signatures.length,1);
});
test('deletion follows original ID even if offline peer renamed it',()=>{
  const a=client(),b=client();a.deleteWorkerFromRoster(0);b.editingRosterIdx=0;
  b.fields.newRosterName.value='林二';b.addWorkerToRosterFromModal();a.mergeRoster(b.rosterSnapshot());
  assert.equal(a.workerRoster.length,0);b.mergeRoster(a.rosterSnapshot());assert.equal(b.workerRoster.length,0);
});
test('legacy inherited contractor cannot reintroduce unassigned worker',()=>{
  const local=storage();local.setItem('tbm_deleted_worker_keys_v1',JSON.stringify([JSON.stringify(['林','甲'])]));
  const c=client([],local);c.mergeRoster({workerRoster:[{...lin,contractor:''},{...lin,contractor:'乙'}]});
  assert.equal(c.workerRoster.length,1);assert.equal(c.workerRoster[0].contractor,'乙');
});
test('ambiguous QR roster requires explicit selection and tracks only selected worker',()=>{
  const c=client([lin,{...lin,contractor:''}]);
  c.currentMeeting.signatures=[{...lin,workerId:c.workerRoster[1].workerId}];
  c.brief=c.getCurrentMeetingBriefObject();const [x,y]=c.brief.roster;
  vm.runInNewContext('guestRemoteRoster=brief.roster',c);
  assert.equal(c.guestSigningIdentity('林','甲'),undefined);
  vm.runInNewContext('selectedGuestWorkerId=brief.roster[1].workerId',c);
  assert.equal(c.guestSigningIdentity('林','甲').workerId,y.workerId);
  assert.notEqual(c.guestWorkerKey(x),c.guestWorkerKey(y));
  assert.deepEqual([...c.brief.signedWorkerKeys],[c.guestWorkerKey(y)]);
});
test('existing enterprise name requires explicit confirmation',async()=>{
  const {c,attempts}=enterprise();c.ent.projects=[{name:'空調案'}];c.confirm=()=>false;
  await c.createEnterpriseProjectPrompt();assert.equal(attempts.length,0);
  c.confirm=()=>true;await c.createEnterpriseProjectPrompt();assert.equal(attempts.length,1);
});
test('legacy signature without ID stays deleted after repeated sync',async()=>{
  const c=workspace(),sig=c.remote.savedMeetings[0].signatures[0];delete sig.id;
  c.currentMeeting.deletedSignatureIds=[c.signatureSyncId(sig)];c.upsertCurrentIntoSavedList();
  await c.syncDatabaseToCloud();assert.equal(c.writes.length,1,c.msg);assert.equal(c.remote.savedMeetings[0].signatures.length,0);
});
test('onsite and incoming QR signatures retain distinct IDs under same effective contractor',()=>{
  const c=client([lin,{...lin,contractor:''}]);
  vm.runInNewContext(part('roster','function rosterIdentityLabel','function renderRosterChips'),c);
  const [a,b]=c.workerRoster;c.selectedSignerId=b.workerId;
  c.commitWorkerSignature('林','甲','工頭',ink);
  assert.equal(c.isRosterWorkerSigned(a),false);assert.equal(c.isRosterWorkerSigned(b),true);
  c.acceptIncomingGuestSignature({...a,id:'gsig_test',signatureDataUrl:ink,docNo:'doc'},true);
  assert.equal(c.isRosterWorkerSigned(a),true);
});
test('signature confirmation follows ID after reorder and refuses a changed meeting',async()=>{
  const c=workspace();c.openConfirmDialog=(_,__,fn)=>{c.accept=fn};
  vm.runInNewContext(part('roster','function deleteSignatureRecord','let signedEditTarget'),c);
  const sigs=c.currentMeeting.signatures=[{name:'A',id:'s1'},{name:'B',id:'s2'}];
  c.deleteSignatureRecord(0);sigs.reverse();await c.accept();
  assert.deepEqual(sigs.map(s=>s.id),['s2']);
  c.deleteSignatureRecord(0);c.currentMeeting.docNo='other';await c.accept();
  assert.equal(sigs.length,1);
});
