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
  return {get length(){return data.size;},key:i=>[...data.keys()][i]??null,getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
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
  // The isolated client exercises browser account-switch events, including
  // invalidation of pending plan autosaves before local storage is cleared.
  const events=new Map();
  c.CustomEvent=class {constructor(type,init={}){this.type=type;this.detail=init.detail??null;}};
  c.addEventListener=(type,fn)=>{if(!events.has(type))events.set(type,new Set());events.get(type).add(fn);};
  c.removeEventListener=(type,fn)=>events.get(type)?.delete(fn);
  c.dispatchEvent=event=>{for(const fn of events.get(event.type)||[])fn(event);return true;};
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
    part('relay','function briefingKey','function openGuestQrModal'),
    part('relay','function acceptIncomingGuestSignature','function validBrief'),
    part('guest','function getCurrentMeetingBriefObject','function buildGuestSigningUrl'),
    part('guest','let guestRemoteRoster','let guestSignedNamesSet'),
    part('guest','const GUEST_SIGNED_DOCS_KEY','function resetGuestForNextWorker')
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
  c.driveApiFetch=async(url,opts)=>{if(!opts)return {headers:{get:()=>'"rev"'},json:async()=>url.endsWith('fields=version')?{version:'4'}:url.endsWith('alt=media')?uploads[0][1]:{files:[]}};
    uploads.push([opts.method,JSON.parse(await opts.body.text())]);return {ok:true,json:async()=>({id:'file',version:'5'})}};
  await Promise.all(Array.from({length:5},()=>c.saveCurrentProjectToDrive()));
  assert.equal(uploads.length,1);assert.equal(uploads[0][0],'POST');
  assert.equal('workerRoster' in uploads[0][1],false);assert.equal(c.currentMeeting.cloudProjectFileId,'file');
  await c.saveCurrentProjectToDrive();assert.equal(uploads[1][0],'PATCH');
});
test('Drive retry after lost acknowledgement finds and updates existing file',async()=>{
  const c=client(),ops=[];
  c.driveApiFetch=async(url,opts)=>{
    if(!opts)return {headers:{get:()=>'"rev"'},json:async()=>url.endsWith('fields=version')?{version:'1'}:url.endsWith('alt=media')?{meeting:structuredClone(c.currentMeeting)}:{files:ops.length?[{id:'x'}]:[]}};
    ops.push(opts.method);if(ops.length===1)throw Error('network');
    return {ok:true,json:async()=>({id:'x',version:'2'})};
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
    writes.push(opts);c.remote=JSON.parse(await opts.body.text());return {ok:true,json:async()=>({id:'db',version:String(Number(c.version)+1)})};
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
test('opening an old single Drive project never drops newer local ink',async()=>{
  const c=workspace();c.currentMeeting.signatures=[{id:'onsite',...lin,signatureDataUrl:ink}];
  c.currentMeeting.updatedAt=10;c.upsertCurrentIntoSavedList();
  await c.loadCloudProjectByFileId('x');
  // Workspace files cannot be opened as a project.
  assert.equal(c.currentMeeting.signatures.length,1);
  c.driveApiFetch=async()=>({json:async()=>({meeting:c.remote.savedMeetings[0]})});
  await c.loadCloudProjectByFileId('x');
  assert.deepEqual([...c.currentMeeting.signatures.map(s=>s.id)].sort(),['onsite','sig1']);
});
test('a stale meeting deletion cannot silently erase new signatures',async()=>{
  const c=workspace();
  vm.runInNewContext(part('app','function deleteSavedMeeting','window.cabinetViewState'),c);
  Object.assign(c,{formatDisplayDocNo:String,generateMeetingKey:()=> 'remove',openConfirmDialog:(a,b,fn)=>fn(),renderSavedRecordsList:noop});
  await c.deleteSavedMeeting('doc');await c.trigger();
  assert.equal(c.remote.savedMeetings.find(m=>m.docNo==='doc')?.signatures[0].id,'sig1');
});
test('standalone save refuses newer cloud content and preserves remote ink on compatible updates',async()=>{
  const c=workspace();c.currentMeeting.cloudProjectFileId='file';
  const fetch=c.driveApiFetch;c.driveApiFetch=async(url,opts)=>{
    if(url.endsWith('?alt=media'))return {headers:{get:()=>'"v5"'},json:async()=>({meeting:c.remote.savedMeetings[0]})};
    if(!opts)return fetch(url,opts);
    c.writes.push(opts);return {ok:true,json:async()=>({id:'file',version:'6'})};
  };
  await c.saveCurrentProjectToDrive();assert.equal(c.writes.length,0);
  assert.match(c.msg,/雲端專案較新/);
  c.currentMeeting.updatedAt=3;
  await c.saveCurrentProjectToDrive();assert.equal(c.writes.length,1,c.msg);
  assert.equal(JSON.parse(await c.writes[0].body.text()).meeting.signatures[0].id,'sig1');
  assert.equal(c.writes[0].headers['If-Match'],'"v5"');
});
test('local storage failure during load keeps the previous meeting available',async()=>{
  const c=workspace(),before=c.currentMeeting;c.persistAllStateImmediately=async()=>false;
  c.driveApiFetch=async()=>({json:async()=>({meeting:{docNo:'other',projectName:'new'}})});
  await c.loadCloudProjectByFileId('x');
  assert.equal(c.currentMeeting.docNo,before.docNo);
  assert.doesNotMatch(c.msg,/已載入專案/);
});
test('switching accounts clears branding, lists and pending actions',async()=>{
  const c=workspace();c.STORAGE_KEYS.BRAND='brand';c.localStorage.setItem('brand','old');
  c.cloudDrivePdfFiles=['old'];c.cloudDriveProjectFiles=['old'];c._pendingCloudAction='uploadPdf';
  const keys=['safesite_plan_autosave_v1:site|uid|a@demo.test|height|new','safesite_plan_emergency_preset_v1:site|uid'];
  keys.forEach(k=>c.localStorage.setItem(k,'private synthetic text'));
  c.localStorage.setItem('unrelated-setting','keep');
  let invalidated=false;
  c.addEventListener('safesite-clear-plan-drafts',()=>{invalidated=true;assert.ok(keys.every(k=>c.localStorage.getItem(k)!==null),'invalidate pending edits before cleanup');});
  assert.equal(await c.resetLocalWorkspaceForAccountSwitch(),true);
  assert.equal(invalidated,true);
  keys.forEach(k=>assert.equal(c.localStorage.getItem(k),null));
  assert.equal(c.localStorage.getItem('unrelated-setting'),'keep');
  assert.equal(c.localStorage.getItem('brand'),null);assert.equal(c.brandProfile.name,'default');
  assert.equal(c.cloudDrivePdfFiles.length+c.cloudDriveProjectFiles.length,0);
  assert.equal(c._pendingCloudAction,null);
});
test('a stale tab cannot persist its old workspace after another tab switched owner',async()=>{
  const c=workspace();c.setLocalWorkspaceOwnerEmail('b@demo.test');
  assert.equal(await c.persistAllStateImmediately(true),false);
  assert.equal(c.localStorage.getItem('tbm_snapshot_v6'),null);
});
test('delayed folder lookup cannot assign a folder to the next account',async()=>{
  const c=workspace();Object.assign(c,{PERSONAL_DRIVE_FOLDER_NAME:'tbm',saveGoogleAuthPersistence:noop,updateGoogleAccountUi:noop});
  vm.runInNewContext(part('drive','async function ensurePersonalDriveFolder','function buildSafeDriveAppProperties'),c);
  c.driveApiFetch=async()=>({json:async()=>{c.googleAuthState.user={email:'b@demo.test'};return {files:[{id:'old'}]}}});
  await assert.rejects(c.ensurePersonalDriveFolder());assert.ok(!c.googleAuthState.folderId);
});
test('Drive monotonic version jump succeeds after conditional write, non-advancing version rejects',async()=>{
  const c=workspace(),f=c.driveApiFetch;
  c.driveApiFetch=async(url,opts)=>{
    if(opts)return {ok:true,json:async()=>({id:'db',version:'7'})};
    if(url.endsWith('fields=etag,version'))return {json:async()=>({version:'5',etag:'"rev5"'})};
    const res=await f(url);return {...res,headers:{get:()=>null}};
  };
  await c.syncDatabaseToCloud(false);assert.doesNotMatch(c.msg||'',/競爭|並行|同時|版本衝突|失敗/);c.msg='';c.driveApiFetch=async(url,opts)=>{if(opts)return {ok:true,json:async()=>({id:'db',version:'5'})};if(url.endsWith('fields=etag,version'))return {json:async()=>({version:'5',etag:'"rev5"'})};const res=await f(url);return {...res,headers:{get:()=>null}};};await c.syncDatabaseToCloud(false);assert.match(c.msg,/競爭|並行|同時|版本衝突/);
});
function compiledApp(){
  const c={window:null,console,document:{addEventListener:noop,querySelector:()=>null,getElementById:()=>null,querySelectorAll:()=>[]},
    location:{search:'',hostname:'test'},localStorage:storage(),sessionStorage:storage(),URLSearchParams,TextEncoder,TextDecoder,crypto,structuredClone,
    navigator:{userAgent:''},clearTimeout:noop,setTimeout:noop,addEventListener:noop,AbortSignal,clearInterval:noop};
  c.window=c;
  const page=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
  const app=[...page.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)].find(s=>s[1].includes('function persistAllStateImmediately'));
  vm.runInNewContext(app[1],c);
  Object.assign(c,{renderRosterChips:noop,renderFullscreenRosterStrip:noop,renderRosterModalList:noop,renderSignedWorkersList:noop,
    showToast:m=>c.msg=m,showSaveStatus:noop,storeBundle:async()=>true,renderProgress:noop,renderQuickHistoryDropdown:noop,
    renderQrModalSignedChips:noop,updateKpiDashboardStrip:noop,currentMeeting:{docNo:'compiled',updatedAt:10,signatures:[]},
    workerRoster:[lin],isPersonalDriveConnected:()=>false});
  c.document.getElementById=()=>({value:'',classList:{add:noop,remove:noop}});
  c.initRoster();c.upsertCurrentIntoSavedList();return c;
}
test('built application keeps meeting revision unchanged on roster edits',()=>{
  const c=compiledApp();c.deleteWorkerFromRoster(0);
  assert.equal(c.currentMeeting.updatedAt,10);
  assert.equal(JSON.parse(c.localStorage.getItem('tbm_snapshot_v6')).workerRoster.length,0);
});
test('assembled page does not discard a published collection key on late edits',async()=>{
  const c=compiledApp(),m=c.currentMeeting;
  Object.assign(m,{projectName:'工程',relayRevision:'r1',relayKey:'k',relayPublished:true});
  m.relayBasis=c.briefingKey(m);c.upsertCurrentIntoSavedList();c.syncFormFromCurrentMeeting=noop;
  m.projectName='新案';await c.persistAllStateImmediately(true);
  assert.equal(c.currentMeeting.relayKey,'k');assert.equal(c.currentMeeting.projectName,'工程');
});
test('assembled page rejects same QR ID with different ink',()=>{
  const c=compiledApp(),sig={...lin,id:'gsig_one',docNo:'compiled',signatureDataUrl:ink};
  assert.equal(c.acceptIncomingGuestSignature(sig,true),'added');
  assert.equal(c.acceptIncomingGuestSignature(sig,true),'duplicate');
  assert.equal(c.acceptIncomingGuestSignature({...sig,signatureDataUrl:ink+'A'},true),false);
});
test('assembled page clears stale selection when handing phone to next guest',()=>{
  const c=compiledApp();Object.assign(c,{hideOfflineCode:noop,clearGuestCanvas:noop,renderGuestRosterPicker:noop,renderGuestSelfProfiles:noop,requestAnimationFrame:noop});
  vm.runInNewContext("selectedGuestWorkerId='a';guestRemoteRoster=[{name:'林',contractor:'甲',workerId:'a'},{name:'林',contractor:'甲',workerId:'b'}]",c);
  c.resetGuestForNextWorker();assert.equal(c.guestSigningIdentity('林','甲'),undefined);
});
test('two devices converge over 100 offline edits, repeated pulls, removals and delayed snapshots',()=>{
  const a=workspace(),b=workspace(),expected=new Set(),stale=[];
  for(let i=1;i<=100;i++){
    const c=i%2?a:b;
    c.currentMeeting.signatures.push({id:'s'+i,...lin,signatureDataUrl:ink});
    expected.add('s'+i);
    if (i%7===0) {
      const id=c.currentMeeting.signatures[0].id;
      (c.currentMeeting.deletedSignatureIds ||= []).push(id);
      c.currentMeeting.signatures=c.currentMeeting.signatures.filter(s=>s.id!==id);
      expected.delete(id);
    }
    c.currentMeeting.updatedAt=i+1;c.upsertCurrentIntoSavedList();
    const snapshot=x=>({savedMeetings:structuredClone(x.savedMeetings),...x.rosterSnapshot()});
    if (i%3===0) stale.push(snapshot(c));
    if (i%4===0) {
      a.mergeCloudDatabaseIntoLocal(snapshot(b));
      b.mergeCloudDatabaseIntoLocal(snapshot(a));
      if (stale.length) a.mergeCloudDatabaseIntoLocal(stale.shift());
      for(const x of [a,b])assert.deepEqual([...x.currentMeeting.signatures.map(s=>s.id)].sort(),[...expected].sort());
    }
  }
});
test('built page never uploads a project to an account that changed during folder lookup',async()=>{
  const c=compiledApp();c.googleAuthState.user={email:'a'};c.isPersonalDriveConnected=()=>true;
  c.ensurePersonalDriveFolder=async()=>{c.googleAuthState.user={email:'b'};return 'folder'};
  let attempts=0;c.driveApiFetch=async()=>{attempts++;throw Error('unexpected upload')};
  await c.saveCurrentProjectToDrive();assert.equal(attempts,0);
});
test('assembled expiry cleanup skips a newer QR revision without any delete',async()=>{
  const c=compiledApp();Object.assign(c.currentMeeting,{relayExpiresAt:1,relayRevision:'old',relayKey:'key'});
  c.upsertCurrentIntoSavedList();const events=[];
  Object.assign(c,{relayEndpoint:()=>'mock',detectRemoteRelayType:()=>'firebase',fetch:async(url,opts)=>{
    events.push(opts.method||'GET');return {ok:true,headers:{get:()=>'"v"'},json:async()=>({revision:'new'})};
  }});
  await c.cleanupExpiredRemoteRelays();assert.deepEqual(events,['GET']);assert.equal(c.currentMeeting.relayKey,'key');
});
test('assembled QR publishing requires matching remote revision and conditional write',async()=>{
  const c=compiledApp();Object.assign(c.currentMeeting,{relayRevision:'local',relayKey:'k'});
  let revision='other';const writes=[];
  Object.assign(c,{normalizeRemoteRelayUrl:x=>x,detectRemoteRelayType:()=>'firebase',isWebCryptoAvailable:()=>true,
    getCurrentMeetingBriefObject:()=>({docNo:'compiled',revision:'local'}),e2eeEncryptJson:async()=>({ct:'data',iv:'iv'}),
    e2eeDecryptJson:async()=>({docNo:'compiled',revision:'local'}),
    fetch:async(url,opts)=>{if(opts.method==='PUT')writes.push(opts.headers['If-Match']);
      return {ok:true,headers:{get:()=>'"remote"'},json:async()=>({docNo:'compiled',revision,e2ee:'aes-gcm-v1',iv:'iv',ct:'cipher',expiresAt:Date.now()+60000})}}});
  let reason='';
  assert.equal(await c.pushMeetingBriefToRemote('mock',m=>reason=m),false);assert.equal(writes.length,0);assert.match(reason,/版本不同/);
  revision='local';assert.equal(await c.pushMeetingBriefToRemote('mock'),true);assert.deepEqual(writes,['"remote"']);
  c.e2eeDecryptJson=async()=>null;
  assert.equal(await c.pushMeetingBriefToRemote('mock',m=>reason=m),false);assert.equal(writes.length,1);assert.match(reason,/金鑰不一致/);
});
test('built page preserves the second meeting and new signature after roster-only deletion',async()=>{
  const c=compiledApp();c.setLocalWorkspaceOwnerEmail('a@demo.test');c.moveRosterOwner('a@demo.test');
  c.googleAuthState={user:{email:'a@demo.test'},dbFileId:'db'};
  const remote={savedMeetings:[{...c.currentMeeting,updatedAt:11,signatures:[{...lin,id:'incoming',signatureDataUrl:ink}]},{docNo:'other'}]};
  let payload;
  Object.assign(c,{Blob,isPersonalDriveConnected:()=>true,ensurePersonalDriveFolder:async()=>'folder',syncFormFromCurrentMeeting:noop,
    setTimeout:fn=>{c.trigger=fn},driveApiFetch:async(url,opts)=>{
      if(opts){payload=JSON.parse(await opts.body.text());return {json:async()=>({id:'db',version:'7'})};}
      return {headers:{get:()=>'"rev"'},json:async()=>url.endsWith('fields=version')?{version:'6'}:remote};
    }});
  c.document.getElementById=()=>({value:'',classList:{contains:()=>false}});
  c.deleteWorkerFromRoster(0);assert.equal(await c.trigger(),true,c.msg);
  assert.equal(payload.savedMeetings.length,2);assert.equal(payload.savedMeetings[0].signatures[0].id,'incoming');
  assert.equal(payload.workerRoster.length,0);
});
test('built page never shows full PDF archive success if database sync failed',async()=>{
  const c=compiledApp();Object.assign(c,{isFreePlanActive:()=>false,meetingAudit:()=>({ready:true}),isPersonalDriveConnected:()=>true,
    computePdfArchiveRevision:()=>1,buildExportFilename:()=> 'a.pdf',generateSinglePagePdfBlob:async()=>({}),
    uploadPdfToPersonalDriveOAuth:async()=>true,syncDatabaseToCloud:async()=>false,listPersonalDrivePdfFiles:noop});
  await c.exportAndUploadPdfToDrive();assert.match(c.msg,/PDF 已上傳，會議資料同步未確認/);
});

function guestPhone(target='分包乙',last='舊廠丙') {
  const c=compiledApp(),fields={};
  const el=id=>fields[id]||=( {value:'',classList:{add:noop,remove:noop}} );
  c.document.getElementById=el;
  Object.assign(c,{requestAnimationFrame:noop,clearGuestCanvas:noop,renderGuestRosterPicker:noop,renderGuestSelfProfiles:noop,
    loadGuestSelfProfiles:()=>last?[{name:'甲員',contractor:last,role:'工頭'}]:[]});
  vm.runInNewContext("guestPageParams={contractor:'主承甲'}",c);
  c.applyGuestMeetingBrief({contractor:'主承甲',targetContractor:target});
  return {c,fields};
}
test('targeted QR stays on target for next signer and ignores a mismatched remembered profile',()=>{
  for(const last of ['舊廠丙','分包乙','']){
    const {c,fields}=guestPhone('分包乙',last);
    assert.equal(fields.guestDefaultContractor.textContent,'分包乙');
    assert.equal(fields.guestInputContractor.value,'分包乙');
    assert.equal(fields.guestInputName?.value||'',last==='分包乙'?'甲員':'');
    c.resetGuestForNextWorker();assert.equal(fields.guestInputContractor.value,'分包乙');
    assert.equal(fields.guestInputName.value,'');
  }
});
test('explicit profile mismatch requires confirmation, unrestricted QR retains personal defaults',()=>{
  const {c,fields}=guestPhone();c.confirm=()=>false;
  c.applyGuestWorkerSelection('舊員','舊廠丙','工頭','local');
  assert.equal(fields.guestInputName.value,'');
  c.confirm=()=>true;c.applyGuestWorkerSelection('舊員','舊廠丙','工頭','local');
  assert.equal(fields.guestInputContractor.value,'分包乙');assert.equal(fields.guestInputName.value,'舊員');
  const open=guestPhone('','舊廠丙');assert.equal(open.fields.guestInputContractor.value,'舊廠丙');
  open.c.resetGuestForNextWorker();assert.equal(open.fields.guestInputContractor.value,'主承甲');
});
test('all report page types omit draft badge and mark blank forms',()=>{
  const c=compiledApp();c.currentMeeting=c.createDefaultMeeting(true);
  const pages=()=>[c.buildA4Page1Html([],0,3),c.buildA4ContinuationPageHtml([],0,2,3,0),
    c.buildA4HazardContinuationPageHtml([],0,[],0,0,0,3,3)];
  for (const page of pages()) assert.doesNotMatch(page,/草稿/);
  c.meetingAudit=()=>({ready:true});
  for (const page of pages()) assert.doesNotMatch(page,/草稿/);
  c.currentMeeting.isBlankSheet=true;
  for (const page of pages()) assert.match(page,/空白簽名表/);
});
test('missing, weak or stale validator prevents workspace and project writes',async()=>{
  for (const meta of [{version:'5'},{version:'5',etag:'W/"old"'},{version:'6',etag:'"new"'}]) {
    const c=workspace();c.currentMeeting.cloudProjectFileId='file';let requests=0;
    c.driveApiFetch=async(url,opts)=>{
      if (opts){requests++;throw Error('unsafe write')}
      return {headers:{get:()=>null},json:async()=>url.endsWith('fields=version')?{version:'5'}:
        url.endsWith('fields=etag,version')?meta:url.includes('/file?')?{meeting:c.currentMeeting}:c.remote};
    };
    assert.equal(await c.syncDatabaseToCloud(),false);
    await c.saveCurrentProjectToDrive();assert.equal(requests,0);assert.match(c.msg,/版本衝突/);
  }
});
test('fallback validator binds both writes to the checked file version with no unconditional retry',async()=>{
  for (const project of [true,false]){
    const c=workspace();c.currentMeeting.cloudProjectFileId='file';const writes=[];
    c.driveApiFetch=async(url,opts)=>{
      if (opts){writes.push([url,opts]);throw Error('412')}
      return {headers:{get:()=>null},json:async()=>url.endsWith('fields=version')?{version:'5'}:
        url.endsWith('fields=etag,version')?{version:'5',etag:'"v5"'}:project?{meeting:c.currentMeeting}:c.remote};
    };
    if(project) await c.saveCurrentProjectToDrive();else await c.syncDatabaseToCloud();
    assert.equal(writes.length,1);assert.match(writes[0][0],/upload\/drive\/v2\/files/);
    assert.equal(writes[0][1].method,'PUT');assert.equal(writes[0][1].headers['If-Match'],'"v5"');
    assert.match(c.msg,/412/);
  }
});
test('two simultaneous workspace writers without media ETag converge on retry after a conditional rejection',async()=>{
  const a=workspace(),b=workspace();
  let db={savedMeetings:[]},version=1,attempts=0,release;
  const both=new Promise(resolve=>release=resolve);
  for(const [device,id] of [[a,'A'],[b,'B']]){
    device.currentMeeting.signatures=[{...lin,id,signatureDataUrl:ink}];
    device.upsertCurrentIntoSavedList();
    device.driveApiFetch=async(url,opts)=>{
      if(!opts){
        const snapshot=structuredClone(db),v=String(version);
        return {json:async()=>url.endsWith('alt=media')?snapshot:{version:v,etag:'"'+v+'"'}};
      }
      const body=JSON.parse(await opts.body.text());
      if(++attempts===2)release();
      await both;
      if(opts.headers['If-Match']!=='"'+version+'"')throw Error('412');
      db=body;const next=String(++version);return {ok:true,json:async()=>({id:'db',version:next})};
    };
  }
  const result=await Promise.all([a.syncDatabaseToCloud(),b.syncDatabaseToCloud()]);
  assert.equal(result.filter(Boolean).length,1);assert.equal(attempts,2);
  const retry=result[0]?b:a;assert.equal(await retry.syncDatabaseToCloud(),true);
  assert.deepEqual(db.savedMeetings[0].signatures.map(s=>s.id).sort(),['A','B']);
});
test('target changed by host rejects a signature prepared against the previous QR',async()=>{
  const {c,fields}=guestPhone('乙','');
  let uploaded=false;
  Object.assign(c,{cropSignatureCanvasToDataUrl:()=>ink,validBrief:()=>true,briefingKey:()=> 'same',
    fetchMeetingBriefFromRemote:async()=>({targetContractor:'丙'}),uploadGuestSigToRemote:async()=>{uploaded=true;return {ok:true}},
    hideOfflineCode:noop,getLocalTimeString:()=> '08:30'});
  vm.runInNewContext("guestPageParams.content='same';guestPageParams.docNo='d';guestPageParams.key='key';guestHasInk=true;guestSigCanvas={};",c);
  c.document.getElementById('guestRead').checked=true;
  c.document.getElementById('guestInputName').value='林';
  await c.submitGuestSignature();assert.equal(uploaded,false);assert.match(c.msg,/會議已更新/);
});

test('a slow Drive response cannot reopen a previous project after switching meetings',async()=>{
  const c=workspace();let complete;
  c.driveApiFetch=async()=>({json:()=>new Promise(resolve=>complete=resolve)});
  const pending=c.loadCloudProjectByFileId('slow');await new Promise(resolve=>setImmediate(resolve));
  c.currentMeeting={docNo:'active',projectName:'新工程',signatures:[]};
  complete({meeting:{docNo:'old',projectName:'舊工程'}});await pending;
  assert.equal(c.currentMeeting.docNo,'active');
});
test('failed restore must not revive a deleted meeting on the next cloud save',async()=>{
  const c=workspace();c.docRemovals=new Map([['remove1','other']]);await c.syncDatabaseToCloud();
  const save=c.persistAllStateImmediately;c.persistAllStateImmediately=async()=>false;
  await c.restoreMissingMeetings();c.persistAllStateImmediately=save;
  await c.syncDatabaseToCloud();assert.equal(c.remote.savedMeetings.length,1);
  assert.equal(c.docRestores.has('remove1'),false);
});
test('guest retry retains the first signing time and ID only for identical ink',async()=>{
  const {c}=guestPhone('乙','');const sent=[];
  let stamp='08:00',drawing=ink;
  Object.assign(c,{cropSignatureCanvasToDataUrl:()=>drawing,validBrief:()=>true,briefingKey:()=> 'same',
    fetchMeetingBriefFromRemote:async()=>({targetContractor:'乙'}),uploadGuestSigToRemote:async(_,s)=>{sent.push(s);return {ok:false}},
    btoa,e2eeEncryptJson:async()=>({iv:'i',ct:'c'}),getLocalTimeString:()=>stamp});
  vm.runInNewContext("guestPageParams.content='same';guestPageParams.docNo='d';guestPageParams.key='key';guestHasInk=true;guestSigCanvas={};",c);
  c.document.getElementById('guestRead').checked=true;
  c.document.getElementById('guestInputName').value='林';
  c.document.getElementById('guestOfflineCodeBox').scrollIntoView=noop;
  await c.submitGuestSignature();stamp='08:05';await c.submitGuestSignature();
  drawing=ink+'BBBB';await c.submitGuestSignature();
  assert.equal(sent.length,3);assert.equal(sent[1].id,sent[0].id);
  assert.notEqual(sent[2].id,sent[0].id);assert.equal(sent[1].time,'08:00');
});
test('two project loads in reverse response order keep the last requested file',async()=>{
  const c=workspace(),pending=[];
  c.driveApiFetch=url=>new Promise(resolve=>pending.push(()=>resolve({json:async()=>({meeting:{docNo:url.includes('first?')?'FIRST':'SECOND',projectName:'工程'}})})));
  const first=c.loadCloudProjectByFileId('first'),second=c.loadCloudProjectByFileId('second');
  pending[0]();await first;assert.equal(c.currentMeeting.docNo,'doc');
  pending[1]();await second;assert.equal(c.currentMeeting.docNo,'SECOND');
});
test('worker selection stays fixed during guest submission and is released on failure',async()=>{
  const {c,fields}=guestPhone('乙','');let finish;
  Object.assign(c,{cropSignatureCanvasToDataUrl:()=>ink,validBrief:()=>false,
    fetchMeetingBriefFromRemote:()=>new Promise(resolve=>finish=resolve),getLocalTimeString:()=> '08:30'});
  vm.runInNewContext("guestPageParams.docNo='d';guestHasInk=true;guestSigCanvas={};",c);
  c.document.getElementById('guestRead').checked=true;
  c.document.getElementById('guestInputName').value='林';
  const task=c.submitGuestSignature();
  c.applyGuestWorkerSelection('吳','乙','工頭','roster','worker2');
  assert.equal(fields.guestInputName.value,'林');assert.ok(fields.guestSignFormCard.inert);
  finish({__closed:true});await task;
  assert.ok(!fields.guestSignFormCard.inert);assert.equal(c.guestSending,false);
  c.applyGuestWorkerSelection('吳','乙','工頭','roster','worker2');assert.equal(fields.guestInputName.value,'吳');
});
test('failed offline encryption never displays a plaintext signature or stale code',async()=>{
  const {c}=guestPhone();const code=c.document.getElementById('guestOfflineCodeText');
  code.value='stale';c.document.getElementById('guestOfflineCodeBox').scrollIntoView=noop;
  vm.runInNewContext("guestPageParams.key='k'",c);c.e2eeEncryptJson=async()=>null;c.btoa=btoa;
  await c.showOfflineCode({id:'test',name:'林',signatureDataUrl:ink},{});
  assert.equal(code.value,'');assert.match(c.msg,/加密失敗/);
});
test('encrypted guest code stays available after failed host save and retries without duplicate ink',async()=>{
  const {c}=guestPhone();Object.assign(c,{btoa,atob,getLocalTimeString:()=> '08:32'});
  c.currentMeeting.relayKey=c.generateRelayKey();c.currentMeeting.relayRevision='r1';
  vm.runInNewContext('guestPageParams.key=currentMeeting.relayKey',c);
  c.document.getElementById('guestOfflineCodeBox').scrollIntoView=noop;
  await c.showOfflineCode({...lin,id:'gsig_rec',docNo:'compiled',revision:'r1',signatureDataUrl:ink},{});
  const code=c.document.getElementById('guestOfflineCodeText').value;
  assert.match(code,/^TBM_SIG_E2EE:/);
  const input=c.document.getElementById('offlineGuestCodeInput');input.value=code;
  let saved=false;c.persistAllStateImmediately=async()=>saved;
  await c.importOfflineGuestCode();assert.equal(c.currentMeeting.signatures.length,1);
  assert.ok(input.value===code);assert.match(c.msg,/未存/);
  saved=true;await c.importOfflineGuestCode();
  assert.equal(input.value,'');assert.equal(c.currentMeeting.signatures.length,1);
});

test('blank PDF never swaps out the live meeting or restores over another project',async()=>{
  const c=compiledApp(),first=c.currentMeeting,next={docNo:'next'};
  let release,sheet;
  c.prompt=()=> '16';c.triggerBlobDownload=noop;
  c.generateSinglePagePdfBlob=async m=>{sheet=m;await new Promise(resolve=>release=resolve);return {}};
  const pending=c.downloadBlankPaperSheetPdf(),during=c.currentMeeting;
  c.currentMeeting=next;release();await pending;
  assert.equal(c.currentMeeting,next);assert.equal(during,first);
  assert.equal(sheet.isBlankSheet,true);assert.equal(sheet.signatures.length,16);
  assert.equal(first.signatures.length,0);
});
test('report freezes meeting and branding before waiting for fonts',async()=>{
  const c=compiledApp();let snapshot,brand;
  c.currentMeeting.hazards=['舊'];c.brandProfile={name:'原公司'};
  c.document.createElement=()=>({style:{},remove:noop});c.document.body={appendChild:noop};
  c.buildA4PagesPlan=(m,b)=>{snapshot=m;brand=b;return {pagesHtml:[]}};
  const pending=c.forEachReportPage(noop);
  c.currentMeeting.hazards[0]='新';c.brandProfile.name='新公司';c.currentMeeting={};
  await pending;assert.equal(snapshot.hazards[0],'舊');assert.equal(brand.name,'原公司');
});
test('delayed IndexedDB write matches the localStorage snapshot',async()=>{
  const c=compiledApp();let stored;
  c.storeBundle=async b=>{stored=b;return true};
  const pending=c.persistAllStateImmediately(false);
  c.currentMeeting.signatures.push({name:'later'});c.savedMeetings.length=0;
  await pending;
  const local=JSON.parse(c.localStorage.getItem('tbm_snapshot_v6'));
  assert.deepEqual(JSON.parse(JSON.stringify(stored)),local);
});
function localPad(){
  const c=compiledApp(),fields={};
  c.document.getElementById=id=>fields[id]??={value:'',classList:{add:noop,remove:noop,toggle:noop}};
  Object.assign(c,{meetingAudit:()=>({}),cropSignatureCanvasToDataUrl:()=>ink,flashFieldAttention:noop,
    clearInlineCanvas:()=>c.cleared=true,clearFullscreenCanvas:noop,openConfirmDialog:()=>c.dialog=true});
  c.currentMeeting.contractor='甲';
  vm.runInNewContext('inlineHasInk=true;fsHasInk=true;',c);
  for(const id of ['signerNameInput','fsSignerName']) c.document.getElementById(id).value='林';
  return {c,fields};
}
test('local signature waits for storage, blocks double taps and retries the original ID',async()=>{
  const {c,fields}=localPad();let release;
  c.persistAllStateImmediately=()=>new Promise(resolve=>release=resolve);
  const pending=c.submitInlineSignature();c.submitInlineSignature();
  const first=c.currentMeeting.signatures[0];
  assert.ok(first);assert.ok(!c.cleared);assert.ok(!c.dialog);
  release(false);await pending;
  assert.equal(fields.signerNameInput.value,'林');assert.match(c.msg,/未能|未確認/);
  c.persistAllStateImmediately=async()=>true;
  await c.submitInlineSignature();
  assert.equal(c.currentMeeting.signatures.length,1);assert.equal(c.currentMeeting.signatures[0],first);
  assert.ok(!c.dialog);assert.ok(c.cleared);assert.equal(fields.signerNameInput.value,'');
});
test('finishing a fullscreen save cannot clear a new meeting signer',async()=>{
  const {c,fields}=localPad();let release;
  c.persistAllStateImmediately=()=>new Promise(resolve=>release=resolve);
  const pending=c.submitFullscreenSignature(true);
  c.currentMeeting={docNo:'other',signatures:[]};fields.fsSignerName.value='王';
  release(true);await pending;
  assert.ok(!c.cleared);assert.equal(fields.fsSignerName.value,'王');
});
test('failed image decoding stops report capture and releases the staging DOM',async()=>{
  const c=compiledApp();let removed=false,captured=false;
  c.document.createElement=()=>({style:{},remove:()=>removed=true,firstElementChild:{
    querySelectorAll:()=>[{decode:async()=>{throw Error('broken')}}]}});
  c.document.body={appendChild:noop};c.buildA4PagesPlan=()=>({pagesHtml:['one']});
  c.html2canvas=async()=>{captured=true;return {}};
  await assert.rejects(c.forEachReportPage(noop),/圖片/);
  assert.equal(removed,true);assert.equal(captured,false);
});
test('100 blank places stay on the requested project across all report pages',()=>{
  const c=compiledApp(),m=c.createDefaultMeeting(true);
  Object.assign(m,{projectName:'原工地',isBlankSheet:true,signatures:Array(100).fill(null)});
  c.currentMeeting={...m,projectName:'其他工地',isBlankSheet:false};
  c.measureHtmlFitsA4=html=>html.length<30000;
  const pages=c.buildA4PagesPlan(m).pagesHtml;
  assert.ok(pages.length>1);
  for(const html of pages){assert.match(html,/原工地/);assert.doesNotMatch(html,/其他工地/);assert.match(html,/空白簽名表/)}
  assert.match(pages.at(-1),/～100 位/);
});
test('native PDF upload warns when workspace sync is unconfirmed',async()=>{
  const c=compiledApp();Object.assign(c,{isFreePlanActive:()=>false,meetingAudit:()=>({ready:true}),isGasNativeMode:()=>true,
    computePdfArchiveRevision:()=>1,buildExportFilename:()=> 'a.pdf',generateSinglePagePdfBlob:async()=>({}),
    blobToBase64:async()=>'',callGasNativeServer:async()=>true,syncDatabaseToCloud:async()=>false});
  await c.exportAndUploadPdfToDrive();assert.match(c.msg,/PDF 已上傳，會議資料同步未確認/);
});
test('100 rapid signature taps with a rejected write keep the same worker and allow retry',async()=>{
  const {c,fields}=localPad();let writes=0;
  c.workerRoster=[{...lin,workerId:'one'},{...lin,workerId:'two'}];c.selectedSignerId='two';
  c.persistAllStateImmediately=async()=>{writes++;throw Error('quota')};
  await Promise.all(Array.from({length:100},()=>c.submitFullscreenSignature(true)));
  assert.equal(writes,1);assert.equal(c.currentMeeting.signatures.length,1);
  assert.equal(c.currentMeeting.signatures[0].workerId,'two');assert.equal(fields.fsSignerName.value,'林');
  c.persistAllStateImmediately=async()=>true;await c.submitFullscreenSignature(true);
  assert.ok(!c.dialog);assert.equal(c.currentMeeting.signatures.length,1);assert.ok(c.cleared);
});
test('auto-remembering a new worker does not invalidate a pending signature retry',async()=>{
  const {c}=localPad();c.workerRoster=[];c.document.getElementById('autoSaveWorkerToRoster').checked=true;
  c.persistAllStateImmediately=async()=>false;await c.submitInlineSignature();
  assert.equal(c.workerRoster.length,1);assert.ok(c.workerRoster[0].workerId);
  c.persistAllStateImmediately=async()=>true;await c.submitInlineSignature();
  assert.ok(!c.dialog);assert.ok(c.cleared);assert.equal(c.currentMeeting.signatures.length,1);
});
test('fullscreen worker selection clears both pads before changing the inline name',()=>{
  const {c,fields}=localPad();let fullscreen=false;
  c.clearFullscreenCanvas=()=>fullscreen=true;
  c.workerRoster=[{...lin,name:'王',workerId:'w2'}];
  c.selectWorkerForSigning(0,true);
  assert.equal(fields.signerNameInput.value,'王');assert.ok(fullscreen);assert.ok(c.cleared);
});
test('document switch resets same-name selection and fullscreen fields',()=>{
  const {c,fields}=localPad();
  Object.assign(c,{selectedSignerId:'old',renderYesterdayShortcut:noop,renderLiveWeatherMeta:noop,requestAnimationFrame:noop,
    renderHazardPresetsGrid:noop,renderHazardsAndMeasures:noop,renderPpeList:noop,renderPreChecksList:noop,
    renderSitePhotosPreview:noop,renderSavedRecordsList:noop});
  vm.runInNewContext("lastDoc='previous'",c);
  c.syncFormFromCurrentMeeting();
  assert.equal(c.selectedSignerId,'');assert.equal(fields.fsSignerName.value,'');assert.equal(fields.fsSignerContractor.value,'甲');
});
function signedRecord(){
  const {c,fields}=localPad();
  const sig={...lin,id:'gsig_1',signatureDataUrl:ink};
  c.currentMeeting.signatures=[sig];c.upsertCurrentIntoSavedList();
  Object.assign(c,{openConfirmDialog:(_,__,fn)=>c.accept=fn,updateRosterContractorSuggestions:noop,
    deleteGuestSigFromRemote:async()=>{c.remote=true;return true}});
  return {c,fields,sig};
}
test('failed local deletion keeps guest ink and does not call the relay',async()=>{
  const {c,sig}=signedRecord();
  c.localStorage.setItem=()=>{throw Error('full')};c.storeBundle=async()=>false;
  c.deleteSignatureRecord(0);await c.accept();
  assert.ok(!c.remote);assert.equal(c.currentMeeting.signatures[0],sig);
  assert.equal(c.savedMeetings[0].signatures[0].id,sig.id);
  assert.ok(!c.currentMeeting.deletedSignatureIds?.includes(sig.id));assert.match(c.msg,/未確認/);
});
test('guest deletion waits for confirmed storage before relay cleanup',async()=>{
  const {c}=signedRecord();let release;
  c.persistAllStateImmediately=()=>new Promise(r=>release=r);
  c.deleteSignatureRecord(0);const save=c.accept();assert.ok(!c.remote);
  release(true);await save;assert.ok(c.remote);assert.equal(c.currentMeeting.signatures.length,0);
});
test('failed role update keeps original ink and the edit can be retried',async()=>{
  const {c,fields,sig}=signedRecord();c.openEditSignedWorkerModal(0);
  fields.editSignedRoleInput.value='工頭';c.persistAllStateImmediately=async()=>false;
  await c.saveEditedSignedWorker();assert.equal(sig.role,lin.role);assert.match(c.msg,/未確認/);
  c.persistAllStateImmediately=async()=>true;await c.saveEditedSignedWorker();
  assert.equal(sig.role,'工頭');assert.equal(sig.signatureDataUrl,ink);assert.match(c.msg,/已更新/);
});
test('a reorder during the storage wait cannot delete another signer',async()=>{
  const {c}=signedRecord();let release;
  const list=c.currentMeeting.signatures;list.push({...lin,id:'second'});
  c.persistAllStateImmediately=()=>new Promise(r=>release=r);
  c.deleteSignatureRecord(0);const write=c.accept();
  list.reverse();release(true);await write;
  assert.deepEqual(list.map(s=>s.id),['second']);
});
test('successful guest removal is durable in the meeting and history before relay cleanup',async()=>{
  const {c}=signedRecord();let bundle;
  c.storeBundle=async b=>{bundle=b;return true};
  c.deleteSignatureRecord(0);await c.accept();
  assert.ok(c.remote);
  for(const b of [bundle,JSON.parse(c.localStorage.getItem('tbm_snapshot_v6'))]){
    for(const m of [b.currentMeeting,b.savedMeetings[0]]){
      assert.equal(m.signatures.length,0);assert.ok(m.deletedSignatureIds.includes('gsig_1'));
    }
  }
});
test('manual identity edits invalidate selected worker and existing ink',()=>{
  const {c}=localPad();c.selectedSignerId='old';c.resetSignerIdentity();
  assert.equal(c.selectedSignerId,'');assert.ok(c.cleared);
});
test('a later sign-in from an older device preserves a corrected role in either merge order',async()=>{
  const {c,fields,sig}=signedRecord(),other=structuredClone(c.currentMeeting);
  c.openEditSignedWorkerModal(0);fields.editSignedRoleInput.value='工頭';await c.saveEditedSignedWorker();
  other.updatedAt=c.currentMeeting.updatedAt+500;
  other.signatures.push({...lin,id:'second',name:'王',signatureDataUrl:ink});
  for (const pair of [[other,c.currentMeeting],[c.currentMeeting,other]]){
    const merged=c.mergeMeetingPair(...pair);
    assert.equal(merged.signatures.length,2);
    assert.equal(merged.signatures.find(s=>s.id===sig.id).role,'工頭');
    assert.equal(merged.signatures.find(s=>s.id===sig.id).signatureDataUrl,ink);
  }
});
test('role save follows the live signature after a cloud refresh replaces objects',async()=>{
  const {c,fields}=signedRecord();let release;
  c.persistAllStateImmediately=()=>new Promise(r=>release=r);
  c.openEditSignedWorkerModal(0);fields.editSignedRoleInput.value='工頭';
  const pending=c.saveEditedSignedWorker();
  c.currentMeeting.signatures=structuredClone(c.currentMeeting.signatures);
  release(true);await pending;
  assert.equal(c.currentMeeting.signatures[0].role,'工頭');
  assert.equal(c.savedMeetings[0].signatures[0].role,'工頭');
});
test('deletion keeps other remote removals received while waiting for storage',async()=>{
  const {c}=signedRecord();let release;
  c.persistAllStateImmediately=()=>new Promise(r=>release=r);
  c.deleteSignatureRecord(0);const pending=c.accept();
  c.currentMeeting.deletedSignatureIds=['other'];
  release(true);await pending;
  assert.ok(c.currentMeeting.deletedSignatureIds.includes('other'));
  assert.ok(c.currentMeeting.deletedSignatureIds.includes('gsig_1'));
});
test('concurrent different edits at the same role revision stop sync instead of losing a correction',()=>{
  const {c,sig}=signedRecord();Object.assign(sig,{role:'工頭',roleRevision:1});
  const other=structuredClone(c.currentMeeting);
  other.signatures[0].role='監工';other.updatedAt++;
  assert.throws(()=>c.mergeMeetingPair(c.currentMeeting,other),/衝突/);
  other.signatures[0].roleRevision=2;
  assert.equal(c.mergeMeetingPair(other,c.currentMeeting).signatures[0].role,'監工');
  other.deletedSignatureIds=[sig.id];
  assert.equal(c.mergeMeetingPair(other,c.currentMeeting).signatures.length,0);
});
test('a deleted signature cannot be reported as successfully edited during a delayed role save',async()=>{
  const {c,fields}=signedRecord();let release;
  c.persistAllStateImmediately=()=>new Promise(r=>release=r);
  c.openEditSignedWorkerModal(0);fields.editSignedRoleInput.value='工頭';
  const pending=c.saveEditedSignedWorker();
  c.currentMeeting.signatures=[];release(true);await pending;
  assert.equal(c.currentMeeting.signatures.length,0);assert.match(c.msg,/重新核對/);
});
function historyApp(){
  const c=compiledApp();
  Object.assign(c,{openConfirmDialog:(_,__,fn)=>c.accept=fn,renderSavedRecordsList:noop,syncFormFromCurrentMeeting:noop,
    generateMeetingKey:()=> 'removed',createDefaultMeeting:()=>({docNo:'empty',signatures:[],isDefaultUnmodified:true})});
  return c;
}
test('failed history deletion keeps the current meeting and does not queue a cloud removal',async()=>{
  const c=historyApp(),original=c.currentMeeting;
  c.isPersonalDriveConnected=()=>true;c.setTimeout=()=>c.scheduled=true;
  c.localStorage.setItem=()=>{throw Error('quota')};c.storeBundle=async()=>false;
  c.deleteSavedMeeting(original.docNo);await c.accept();
  assert.equal(c.currentMeeting,original);assert.equal(c.savedMeetings.length,1);
  assert.ok(!c.docRemovals?.size);assert.ok(!c.scheduled);assert.match(c.msg,/未確認/);
});
test('history cannot replace a pending signature when selecting the current document again',()=>{
  const c=historyApp();c.currentMeeting.signatures.push({...lin,id:'new',signatureDataUrl:ink});
  c.loadSavedMeetingByDocNo(c.currentMeeting.docNo);
  assert.equal(c.currentMeeting.signatures[0]?.id,'new');
});
test('history delete confirmation refuses live edits newer than the history row',async()=>{
  const c=historyApp();c.deleteSavedMeeting(c.currentMeeting.docNo);
  c.currentMeeting.signatures.push({...lin,id:'new',signatureDataUrl:ink});await c.accept();
  assert.equal(c.currentMeeting.signatures[0]?.id,'new');assert.ok(!c.docRemovals?.size);
});
test('a newer role revision survives a stale deletion even if the other device clock lags',async()=>{
  const c=historyApp(),m=c.currentMeeting;
  m.signatures=[{...lin,id:'a',signatureDataUrl:ink}];c.upsertCurrentIntoSavedList();
  const other=structuredClone(m);other.updatedAt--;Object.assign(other.signatures[0],{role:'工頭',roleRevision:1});
  c.deleteSavedMeeting(m.docNo);await c.accept();assert.equal(c.savedMeetings.length,0);
  c.reconcileWorkspace({savedMeetings:[other]});
  assert.equal(c.savedMeetings[0]?.signatures[0].role,'工頭');
});
test('successful history deletion stores replacement, deletion marker and clean signer fields together',async()=>{
  const c=historyApp();let bundle;c.storeBundle=async data=>{bundle=data;return true};
  c.document.getElementById=()=>({value:'previous'});
  c.deleteSavedMeeting(c.currentMeeting.docNo);await c.accept();
  await vm.runInNewContext('saveQueue',c);
  for(const b of [bundle,JSON.parse(c.localStorage.getItem('tbm_snapshot_v6'))]){
    assert.equal(b.currentMeeting.docNo,'empty');assert.equal(b.savedMeetings.length,0);
    assert.equal(b.docRemovals[0][1].docNo,'compiled');assert.equal(b.uiState.docNo,'empty');assert.equal(b.uiState.signerName,'');
  }
});
test('reopening after deletion keeps the replacement and rejects an old cloud copy',async()=>{
  const c=historyApp(),old=structuredClone(c.currentMeeting);
  c.savedMeetings.push({docNo:'second',signatures:[],projectName:'工程二'});
  c.deleteSavedMeeting(old.docNo);await c.accept();
  const reopened=historyApp();reopened.localStorage=c.localStorage;reopened.readIdbValue=async()=>null;
  await reopened.restoreAllLocalState();
  assert.equal(reopened.currentMeeting.docNo,'second');assert.equal(reopened.docRemovals.size,1);
  reopened.reconcileWorkspace({savedMeetings:[old]});
  assert.deepEqual(Array.from(reopened.savedMeetings,m=>m.docNo),['second']);
});
test('a different document fallback never restores the previous signer from the bundle',async()=>{
  const c=historyApp(),fields={};
  c.document.getElementById=id=>fields[id]??={value:''};
  c.readIdbValue=async()=>({savedAt:5,currentMeeting:null,savedMeetings:[{docNo:'second',signatures:[]}],
    uiState:{docNo:'deleted',signerName:'陳',signerRole:'工頭',signerContractor:'舊廠'}});
  await c.restoreAllLocalState();
  assert.equal(c.currentMeeting.docNo,'second');assert.ok(!fields.signerNameInput?.value);assert.ok(!fields.signerContractorInput?.value);
});
test('a resolved role conflict syncs the revised role and both original signatures',async()=>{
  const {c,sig,fields}=signedRecord();Object.assign(sig,{roleRevision:1,role:'工頭'});
  const other=structuredClone(c.currentMeeting);other.signatures[0].role='監工';
  other.signatures.push({...lin,id:'second',name:'王',signatureDataUrl:ink});
  assert.throws(()=>c.mergeMeetingPair(c.currentMeeting,other),/衝突/);
  c.openEditSignedWorkerModal(0);fields.editSignedRoleInput.value='監工';await c.saveEditedSignedWorker();
  const merged=c.mergeMeetingPair(c.currentMeeting,other);
  assert.equal(merged.signatures.length,2);assert.equal(merged.signatures[0].role,'監工');
  assert.equal(merged.signatures[0].roleRevision,2);
});
function fieldApp(){
  const c=historyApp(),fields={};
  c.document.getElementById=id=>fields[id]??={value:'',classList:{add:noop,remove:noop}};
  c.currentMeeting=c.createDefaultMeeting(false);
  Object.assign(c.currentMeeting,{isDefaultUnmodified:false,date:'2026-01-01',time:'07:00',location:'原址',weather:'晴天',photos:[]});
  for(const k of ['Date','Time','Location','Weather']) c.document.getElementById('input'+k).value=c.currentMeeting[k.toLowerCase()];
  c.navigator.geolocation={getCurrentPosition:resolve=>resolve({coords:{latitude:24,longitude:120}})};
  c.fetch=async()=>({ok:true,json:async()=>({address:{city:'台中'},current:{temperature_2m:21,weather_code:2,wind_speed_10m:8}})});
  c.renderSitePhotosPreview=noop;
  return {c,fields};
}
test('signed meeting clock shortcuts cannot change the displayed date and time',()=>{
  const {c,fields}=fieldApp();c.currentMeeting.signatures.push({...lin,id:'s',signatureDataUrl:ink});
  c.getLocalDateString=()=> '2026-02-02';c.getLocalTimeString=()=> '11:00';
  c.syncNowDateTime();c.setTodayDate();c.setNowTime();
  assert.equal(fields.inputDate.value,'2026-01-01');assert.equal(fields.inputTime.value,'07:00');
  assert.doesNotMatch(c.msg||'',/已更新|已同步/);
});
test('late GPS address does not overwrite a manually entered floor',async()=>{
  const {c,fields}=fieldApp();const pending=c.fetchLiveLocationAddress();
  fields.inputLocation.value=c.currentMeeting.location='B棟四樓';await pending;
  assert.equal(fields.inputLocation.value,'B棟四樓');assert.equal(c.currentMeeting.location,'B棟四樓');
});
test('manual weather wins over late GPS response',async()=>{
  const {c,fields}=fieldApp();const pending=c.fetchLiveLocationWeather();
  fields.inputWeather.value=c.currentMeeting.weather='雨天';await pending;
  assert.equal(c.currentMeeting.weather,'雨天');assert.equal(fields.inputWeather.value,'雨天');
});
test('missing weather values do not produce a zero degree observation',async()=>{
  const {c}=fieldApp();c.fetch=async()=>({ok:true,json:async()=>({current:{temperature_2m:null,weather_code:null,wind_speed_10m:null}})});
  await c.fetchLiveLocationWeather();assert.notEqual(c.currentMeeting.weatherTemp,0);assert.match(c.msg,/無法取得/);
});
function photoApp(){
  const {c}=fieldApp();
  c.FileReader=class{readAsDataURL(){this.onload({target:{result:ink}})}};
  c.Image=class{constructor(){c.image=this;this.width=600;this.height=400}};
  c.document.createElement=()=>({getContext:()=>({drawImage:noop,measureText:()=>({width:50}),fillRect:noop,fillText:noop}),toDataURL:()=>ink});
  c.handlePhotoUpload({target:{files:[{}]}});return c;
}
test('photo save failure retains the preview but never confirms a durable attachment',async()=>{
  const c=photoApp();c.persistAllStateImmediately=async()=>false;
  await c.image.onload();assert.equal(c.currentMeeting.photos[0],ink);assert.match(c.msg,/未確認/);
});
test('photo read failure is visible and cannot attach anything',()=>{
  const {c}=fieldApp();c.FileReader=class{readAsDataURL(){this.onerror?.()}};
  c.handlePhotoUpload({target:{files:[{}]}});assert.match(c.msg||'',/無法讀取/);assert.equal(c.currentMeeting.photos.length,0);
});
test('GPS and clock shortcuts persist without overwriting unrelated fields',async()=>{
  const {c,fields}=fieldApp();c.currentMeeting.notes='保留';
  c.getLocalDateString=()=> '2026-12-23';c.getLocalTimeString=()=> '08:15';
  await c.fetchLiveLocationWeather();await c.fetchLiveLocationAddress();await c.syncNowDateTime();
  const saved=JSON.parse(c.localStorage.getItem('tbm_snapshot_v6')).currentMeeting;
  assert.equal(saved.location,'台中');assert.equal(saved.weather,'多雲');assert.equal(saved.weatherTemp,21);
  assert.equal(saved.date,fields.inputDate.value);assert.equal(saved.time,'08:15');assert.equal(saved.notes,'保留');
});
test('clock and GPS leave a published QR briefing unchanged',async()=>{
  const {c,fields}=fieldApp();Object.assign(c.currentMeeting,{relayKey:'k',relayPublished:true});
  await c.fetchLiveLocationWeather();await c.fetchLiveLocationAddress();await c.syncNowDateTime();
  assert.equal(fields.inputDate.value,'2026-01-01');assert.equal(fields.inputLocation.value,'原址');
  assert.equal(fields.inputWeather.value,'晴天');assert.match(c.msg,/鎖定/);
});
test('late GPS and photo completion cannot affect the next meeting',async()=>{
  const c=photoApp();let release;
  c.persistAllStateImmediately=()=>new Promise(resolve=>release=resolve);
  const photo=c.image.onload();const gps=c.fetchLiveLocationAddress();
  c.currentMeeting={docNo:'other',location:'新案',photos:[]};c.msg='新案';
  release(true);await Promise.all([photo,gps]);
  assert.equal(c.msg,'新案');assert.equal(c.currentMeeting.photos.length,0);assert.equal(c.currentMeeting.location,'新案');
});
test('real snapshot of a successful photo upload contains the attachment',async()=>{
  const c=photoApp();await c.image.onload();
  assert.equal(JSON.parse(c.localStorage.getItem('tbm_snapshot_v6')).currentMeeting.photos[0],ink);
  assert.match(c.msg,/已加入現場/);
});
test('100 repeated history confirmations commit once and keep a second meeting intact',async()=>{
  const c=historyApp();let writes=0;
  c.savedMeetings.push({docNo:'second',signatures:[{...lin,id:'s',signatureDataUrl:ink}]});
  c.storeBundle=async()=>{writes++;return true};
  c.deleteSavedMeeting(c.currentMeeting.docNo);
  await Promise.all(Array.from({length:100},()=>c.accept()));
  assert.equal(writes,1);assert.equal(c.docRemovals.size,1);
  assert.equal(c.currentMeeting.docNo,'second');assert.equal(c.currentMeeting.signatures[0].id,'s');
});
test('a failed photo removal keeps the evidence and warns the operator',async()=>{
  const {c}=fieldApp();c.currentMeeting.photos=[ink];c.upsertCurrentIntoSavedList();
  c.persistAllStateImmediately=async()=>false;
  await c.removeSitePhoto(0);
  assert.equal(c.currentMeeting.photos[0],ink);assert.equal(c.savedMeetings.find(row=>row.docNo===c.currentMeeting.docNo).photos[0],ink);assert.match(c.msg,/未確認/);
});
test('rapid photo removal clicks do not delete the adjacent evidence',async()=>{
  const {c}=fieldApp(),second='data:image/png;base64,BBBB';c.currentMeeting.photos=[ink,second];
  await Promise.all([c.removeSitePhoto(0),c.removeSitePhoto(0)]);
  assert.equal(c.currentMeeting.photos.length,1);assert.equal(c.currentMeeting.photos[0],second);
  assert.equal(JSON.parse(c.localStorage.getItem('tbm_snapshot_v6')).currentMeeting.photos[0],second);
});
test('a later signature cannot drop evidence or revive a deleted legacy photo',async()=>{
  const {c}=fieldApp(),m=c.currentMeeting;
  const remote=structuredClone(m);m.photos=[ink];remote.updatedAt=Date.now()+5000;
  remote.signatures=[{...lin,id:'new',signatureDataUrl:ink}];
  for(const pair of [[m,remote],[remote,m]])assert.deepEqual([...c.mergeMeetingPair(...pair).photos],[ink]);
  remote.photos=[ink];await c.removeSitePhoto(0);
  const saved=JSON.parse(c.localStorage.getItem('tbm_snapshot_v6')).currentMeeting;
  assert.equal(c.mergeMeetingPair(saved,remote).photos.length,0);
});
test('concurrent photo additions converge and overflow stops before overwriting evidence',()=>{
  const c=compiledApp(),a=c.createDefaultMeeting(false),b=structuredClone(a);
  a.photos=[ink];b.photos=['data:image/png;base64,BBBB'];
  const both=c.mergeMeetingPair(a,b),reverse=c.mergeMeetingPair(b,a);
  assert.equal(both.photos.length,2);assert.deepEqual(both.photoIds,reverse.photoIds);
  assert.deepEqual(both.photos,reverse.photos);
  assert.throws(()=>c.mergeMeetingPair(both,{...a,photos:['data:image/png;base64,CCCC']}),/照片/);
});
test('re-adding a deleted photo gives it a new identity that survives an old snapshot',async()=>{
  const c=photoApp(),m=c.currentMeeting;
  await c.image.onload();const previous=structuredClone(m);
  await c.removeSitePhoto(0);await c.image.onload();
  assert.notEqual(m.photoIds[0],previous.photoIds[0]);
  const merged=c.mergeMeetingPair(previous,m);
  assert.deepEqual([...merged.photos],[ink]);assert.equal(merged.photoIds[0],m.photoIds[0]);
});
test('cloud refresh updates the preview and an obsolete delete button cannot target a different image',async()=>{
  const c=compiledApp(),m=c.currentMeeting=c.createDefaultMeeting(false),el={};
  c.document.getElementById=id=>el[id]??={value:'',classList:{add:noop,remove:noop}};
  m.photos=[ink];c.upsertCurrentIntoSavedList();c.renderSitePhotosPreview();
  const old=el.sitePhotosPreview.innerHTML.match(/onclick="([^"]+)"/)[1];
  const remote=structuredClone(m);remote.photos=['data:image/png;base64,BBBB'];remote.updatedAt++;
  c.mergeCloudDatabaseIntoLocal({savedMeetings:[remote]},true);
  assert.match(el.sitePhotosPreview.innerHTML,/BBBB/);
  const before=[...m.photos];await vm.runInNewContext(old,c);assert.deepEqual([...m.photos],before);
});
test('report identifies unsigned, incomplete, ready and blank sheets separately',()=>{
  const c=compiledApp(),m=c.currentMeeting=c.createDefaultMeeting(false);
  const html=()=>c.buildA4Page1Html(m.signatures,m.signatures.length,1);
  assert.match(html(),/未簽名/);assert.doesNotMatch(html(),/紙本空白簽到表/);
  m.signatures=[{...lin,id:'s',signatureDataUrl:ink}];assert.match(html(),/待補齊/);
  c.meetingAudit=()=>({ready:true});assert.match(html(),/正式紀錄/);
  m.isBlankSheet=true;m.signatures=[null,null];assert.match(html(),/紙本空白簽到表/);
  assert.doesNotMatch(html(),/未簽名|正式紀錄/);
});
test('duplicate signatures count once per worker, preserving namesakes and every signature row',()=>{
  const c=compiledApp(),m=c.currentMeeting=c.createDefaultMeeting(false);
  m.signatures=['one','one','two'].map((workerId,i)=>({...lin,workerId,id:'s'+i,signatureDataUrl:ink}));
  const html=c.buildA4Page1Html(m.signatures,3,1);
  assert.match(html,/實到 2 人.*簽名 3 筆/);assert.equal(html.split(ink).length-1,3);
  assert.match(c.buildA4ContinuationPageHtml(m.signatures.slice(2),2,2,2,3),/實到 2 人/);
  assert.equal(c.meetingAudit(m).items.find(i=>i.key==='signatures').label,'已簽 2 人');
});
test('enterprise CSV and archive distinguish repeat signatures and uncertain legacy headcounts',async()=>{
  const c=compiledApp(),rows=[1,2].map(id=>({...lin,id:'sig'+id,workerId:'same',signatureDataUrl:ink}));
  let csv;
  Object.assign(c,{ent:{records:[{payload:{signatures:rows}},{signersCount:4}]},getProj:()=>({name:'測試'}),
    requireDetails:()=>true,isEnterprisePlanActive:()=>true,Blob,URL:{createObjectURL:b=>{csv=b;return 'blob:x'}}});
  c.document.createElement=()=>({click:noop});
  vm.runInNewContext(part('projects','const getEnterpriseMeetingData','function recordAttendanceLabel')+
    part('projects','window.exportEnterpriseRecordsCsv =','window.renderEnterpriseWorkspace = renderEnterpriseWorkspace'),c);
  c.exportEnterpriseRecordsCsv();
  const lines=(await csv.text()).split('\r\n');
  assert.match(lines[0],/實到人數,簽名筆數,人數待核對/);
  assert.deepEqual(lines[1].split(',').slice(10,13),['1','2','否']);
  assert.deepEqual(lines[2].split(',').slice(10,13),['','4','是']);
});
test('legacy attendance groups only within a contractor and flags unverified duplicates',()=>{
  const c=compiledApp(),s={...lin,signatureDataUrl:ink};
  const m={signatures:[s,s,{...s,contractor:'乙'},{...s,workerId:'w1'},{...s,workerId:'w2'}]};
  assert.equal(c.meetingAttendance(m).people,3);assert.equal(c.meetingAttendance(m).needsCheck,true);
  assert.equal(c.meetingAttendance(m).entries,5);
});
test('a third photo blocks workspace merge without changing local evidence',()=>{
  const c=compiledApp(),m=c.currentMeeting=c.createDefaultMeeting(false);
  m.photos=[ink,'data:image/png;base64,BBBB'];c.upsertCurrentIntoSavedList();
  const original=JSON.stringify(c.savedMeetings);
  assert.throws(()=>c.reconcileWorkspace({savedMeetings:[{...m,photos:['data:image/png;base64,CCCC']}]}),/照片/);
  assert.equal(JSON.stringify(c.savedMeetings),original);assert.equal(m.photos.length,2);
});
test('same legacy photo in both slots remains independently removable after reload',async()=>{
  const {c}=fieldApp(),m=c.currentMeeting;m.photos=[ink,ink];const offline=structuredClone(m);
  await c.removeSitePhoto(0);
  const stored=JSON.parse(c.localStorage.getItem('tbm_snapshot_v6')).currentMeeting;
  const merged=c.mergeMeetingPair(offline,stored);
  assert.equal(merged.photos.length,1);assert.equal(merged.deletedPhotoIds.length,1);
  assert.notEqual(merged.photoIds[0],merged.deletedPhotoIds[0]);
});
test('standalone Drive upload persists merged photo identities and refreshes the local preview',async()=>{
  const c=workspace(),fetch=c.driveApiFetch;let refreshed=0;
  c.renderSitePhotosPreview=()=>refreshed++;
  Object.assign(c.currentMeeting,{updatedAt:3,cloudProjectFileId:'file',photos:[ink]});
  c.remote.savedMeetings[0].photos=['data:image/png;base64,BBBB'];
  c.driveApiFetch=async(url,opts)=>{
    if(url.endsWith('?alt=media'))return {headers:{get:()=>'"v5"'},json:async()=>({meeting:c.remote.savedMeetings[0]})};
    if(!opts)return fetch(url,opts);
    c.writes.push(opts);return {ok:true,json:async()=>({id:'file',version:'6'})};
  };
  await c.saveCurrentProjectToDrive();assert.equal(c.writes.length,1,c.msg);
  const uploaded=JSON.parse(await c.writes[0].body.text()).meeting;
  assert.equal(uploaded.photos.length,2);assert.deepEqual([...c.currentMeeting.photoIds],uploaded.photoIds);
  assert.equal(refreshed,1);
  assert.deepEqual(JSON.parse(c.localStorage.getItem('tbm_snapshot_v6')).currentMeeting.photos,uploaded.photos);
});
test('photo removal propagates independently from sign-ins in 100 alternating sync rounds',()=>{
  const c=compiledApp(),a=c.createDefaultMeeting(false);
  a.photos=[ink];const b=structuredClone(a);
  b.deletedPhotoIds=c.meetingPhotoIds(b);b.photos=[];
  let state=b;
  for(let i=0;i<100;i++){
    const other={...a,updatedAt:a.updatedAt+i,signatures:[{...lin,id:'s'+i,workerId:'worker',signatureDataUrl:ink}]};
    state=i%2?c.mergeMeetingPair(state,other):c.mergeMeetingPair(other,state);
    assert.equal(state.photos.length,0);assert.equal(state.signatures.length,i+1);
  }
  assert.equal(c.meetingAttendance(state).people,1);
});
test('report filename and all page types carry the same status',()=>{
  const c=compiledApp(),m=c.currentMeeting=c.createDefaultMeeting(false);
  const check=status=>{
    for(const text of [c.buildExportFilename('pdf'),c.buildA4Page1Html(m.signatures,m.signatures.length,3),
      c.buildA4ContinuationPageHtml([],0,2,3,m.signatures.length),c.buildA4HazardContinuationPageHtml([],0,[],0,0,0,3,3)])
      assert.ok(text.includes(status),status);
  };
  check('未簽名');m.signatures=[{...lin,signatureDataUrl:ink}];check('待補齊');
  c.meetingAudit=()=>({ready:true});check('正式紀錄');m.isBlankSheet=true;m.signatures=[null];check('空白簽名表');
});
function archiveViewerApp(){
  const c=compiledApp(),m=c.currentMeeting=c.createDefaultMeeting(false),els={};
  c.document.getElementById=id=>els[id]??={value:'',style:{},classList:{add:noop,remove:noop},querySelectorAll:()=>[],clientWidth:400,
    showModal(){this.open=true},close(){this.open=false;this.onclose?.()}};
  c.switchTab=noop;c.syncFormFromCurrentMeeting=noop;c.requestAnimationFrame=fn=>fn();
  c.measureHtmlFitsA4=()=>true;
  c.enterpriseState.records=[{id:'old',payload:{...structuredClone(m),projectName:'舊檔案'}}];
  Object.assign(m,{projectName:'現場最新版',photos:[ink],signatures:[{...lin,id:'new',signatureDataUrl:ink}]});
  c.savedMeetings=[{docNo:'second',signatures:[]}];c.upsertCurrentIntoSavedList();
  return {c,m,els};
}
test('reading an older enterprise snapshot cannot replace local ink when changing meetings',async()=>{
  const {c,m}=archiveViewerApp();
  await c.openEnterpriseRecordInViewer('old');
  c.loadSavedMeetingByDocNo('second');await vm.runInNewContext('saveQueue',c);
  const saved=JSON.parse(c.localStorage.getItem('tbm_snapshot_v6')).savedMeetings.find(row=>row.docNo===m.docNo);
  assert.equal(saved.signatures.length,1);assert.equal(saved.photos[0],ink);assert.equal(saved.projectName,'現場最新版');
});
test('whole meeting deletion preserves unseen photos despite equal or slower device clocks',async()=>{
  for(const skew of [-5000,0,5000]){
    const c=historyApp(),m=c.currentMeeting,other=structuredClone(m);
    other.photos=[ink];other.photoIds=['new'];other.updatedAt+=skew;
    c.deleteSavedMeeting(m.docNo);await c.accept();c.reconcileWorkspace({savedMeetings:[other]});
    assert.equal(c.savedMeetings[0]?.photos[0],ink);assert.ok(c.docRestores.has('removed'));
  }
});
test('ambiguous legacy signers mark every page and filename for review even when all fields are filled',()=>{
  const c=compiledApp(),m=c.currentMeeting=c.createDefaultMeeting(false);
  vm.runInNewContext("for(const k of Object.keys(basicInfo))currentMeeting[k]='a';currentMeeting.preChecks=[...DEFAULT_PRE_CHECKS]",c);
  m.hazards=['高處'];m.measures=['護欄'];m.signatures=[1,2].map(id=>({...lin,id:'s'+id,signatureDataUrl:ink}));
  for(const html of [c.buildExportFilename('pdf'),c.buildA4Page1Html(m.signatures,2,3),
    c.buildA4ContinuationPageHtml(m.signatures,0,2,3,2),c.buildA4HazardContinuationPageHtml([],0,[],0,0,0,3,3)]){
    assert.match(html,/待核對/);assert.doesNotMatch(html,/正式紀錄/);
  }
  m.signatures.forEach((s,i)=>s.workerId='w'+i);
  assert.match(c.buildExportFilename('pdf'),/正式紀錄/);
});
test('archive preview, print, PDF, PNG and sharing all use the detached snapshot',async()=>{
  const {c,m,els}=archiveViewerApp();
  const initial=JSON.stringify(c.savedMeetings),downloads=[];
  c.openEnterpriseRecordInViewer('old');
  assert.equal(els.archiveViewer.open,true,c.msg);
  assert.match(els.archiveSheet.innerHTML,/舊檔案/);
  assert.doesNotMatch(els.archiveSheet.innerHTML,/現場最新版/);
  c.enterpriseState.records[0].payload.projectName='更新後的遠端檔案';
  let printed,shared;
  c.document.getElementById('printPages').remove=noop;
  c.document.createElement=()=>({});c.document.body={appendChild:el=>printed=el.innerHTML};
  c.mountPrintPages();assert.equal(printed,els.archiveSheet.innerHTML);
  c.generateSinglePagePdfBlob=async snapshot=>({snapshot});
  c.triggerBlobDownload=(blob,name)=>downloads.push({blob,name});
  c.forEachReportPage=async(fn,snapshot)=>{await fn({toBlob:cb=>cb({snapshot})},0,1);return 1};
  c.File=class{constructor([blob],name){this.blob=blob;this.name=name}};
  c.navigator.canShare=()=>true;c.navigator.share=async data=>shared=data.files[0];
  for(const kind of ['pdf','png','share']) await c.exportArchiveView(kind);
  assert.equal(downloads.length,2);assert.ok(shared);
  for(const {blob,name} of [...downloads,shared]){
    assert.equal(blob.snapshot.projectName,'舊檔案');assert.match(name,/舊檔案/);
  }
  c.closeArchiveViewer();assert.equal(els.archiveViewer.open,false);assert.equal(els.archiveSheet.innerHTML,'');
  assert.equal(c.currentMeeting,m);assert.equal(JSON.stringify(c.savedMeetings),initial);
  assert.equal(c.localStorage.getItem('tbm_snapshot_v6'),null);
});
test('closing the archive suppresses late downloads and repeated taps create one export',async()=>{
  const {c,els}=archiveViewerApp();let release,attempts=0,downloads=0;
  c.openEnterpriseRecordInViewer('old');
  c.generateSinglePagePdfBlob=async()=>{attempts++;await new Promise(r=>release=r);return {}};
  c.triggerBlobDownload=()=>downloads++;
  const first=c.exportArchiveView('pdf');await c.exportArchiveView('pdf');
  assert.equal(attempts,1);c.closeArchiveViewer();c.openEnterpriseRecordInViewer('old');
  release();await first;assert.equal(downloads,0);assert.equal(els.archiveNotice.textContent,'');
});
test('known photos and previously removed photos do not revive an intentionally deleted document',async()=>{
  for(const removed of [true,false]){
    const c=historyApp(),m=c.currentMeeting;
    m.photos=[ink];const old=structuredClone(m);
    if(removed){m.deletedPhotoIds=c.meetingPhotoIds(m);m.photos=[]}
    c.upsertCurrentIntoSavedList();c.deleteSavedMeeting(m.docNo);await c.accept();
    const snapshot=JSON.parse(c.localStorage.getItem('tbm_snapshot_v6'));
    const reopened=historyApp();reopened.localStorage=c.localStorage;reopened.readIdbValue=async()=>snapshot;
    await reopened.restoreAllLocalState();reopened.reconcileWorkspace({savedMeetings:[old]});
    assert.equal(reopened.savedMeetings.length,0);
  }
});
test('a newly attached copy of a known image has a new ID and survives stale deletion',async()=>{
  const c=historyApp(),m=c.currentMeeting;m.photos=[ink];m.photoIds=['first'];c.upsertCurrentIntoSavedList();
  const changed={...structuredClone(m),photoIds:['second'],deletedPhotoIds:['first']};
  c.deleteSavedMeeting(m.docNo);await c.accept();
  c.reconcileWorkspace({savedMeetings:[changed]});
  assert.equal(c.savedMeetings[0].photoIds[0],'second');
});
test('a delayed archive export cannot replace or download the next live meeting',async()=>{
  const {c,m}=archiveViewerApp();let release,download;
  c.openEnterpriseRecordInViewer('old');
  c.generateSinglePagePdfBlob=async data=>{await new Promise(r=>release=r);return data};
  c.triggerBlobDownload=blob=>download=blob;
  const pending=c.exportArchiveView('pdf');c.currentMeeting=c.createDefaultMeeting(false);const next=c.currentMeeting;
  release();await pending;c.closeArchiveViewer();
  assert.equal(download.projectName,'舊檔案');assert.equal(c.currentMeeting,next);
  assert.equal(m.signatures.length,1);assert.equal(m.photos[0],ink);
});
function personalRosterCtx(email='a@demo.test'){
  const c=client();
  c.PERSONAL_ROSTER_FILENAME='TBM_PERSONAL_ROSTER_V1.json';
  c.rosterAutoSyncDebounce=null;
  c.googleAuthState={accessToken:'tok',expiresAt:Date.now()+600000,user:{email},folderId:'fld1',folderUrl:'',dbFileId:'db1',rosterFileId:null};
  c.window.googleAuthState=c.googleAuthState;
  c.isPersonalDriveConnected=()=>!!(c.googleAuthState.accessToken && c.googleAuthState.user?.email);
  c.ensurePersonalDriveFolder=async()=>c.googleAuthState.folderId;
  c.saveGoogleAuthPersistence=noop;
  c.updateRosterContractorSuggestions=noop;
  c.renderRosterChips=noop;
  c.renderFullscreenRosterStrip=noop;
  c.renderRosterModalList=noop;
  c.byId=()=>null;
  c.buildMultipartRelatedBody=(meta,blob)=>({contentType:'multipart/related',body:blob,meta});
  c.Blob=class FakeBlob{constructor(parts){this.parts=parts;} async text(){return this.parts.join('');}};
  c.setLocalWorkspaceOwnerEmail(email);
  c.moveRosterOwner(email);
  vm.runInNewContext(
    (()=>{const d=fs.readFileSync(path.join(__dirname,'../src/drive.js'),'utf8');return d.slice(d.indexOf('// ==================== Independent Personal Roster Cloud Sync ===================='));})(),
    c
  );
  return c;
}
test('personal roster uploads TBM_PERSONAL_ROSTER_V1.json independently and pulls immediately on another device',async()=>{
  let cloudFile=null, version=1;
  const devA=personalRosterCtx('a@demo.test');
  devA.workerRoster=[devA.writeRosterPerson({name:'張三',contractor:'甲廠商',role:'領班'})];
  devA.driveApiFetch=async(url,opts)=>{
    if(!opts && url.includes('files?q=')) return {ok:true,json:async()=>({files:cloudFile?[{id:'rf1'}]:[]})};
    if(opts?.method==='POST'){
      cloudFile=JSON.parse(await opts.body.text());
      return {ok:true,json:async()=>({id:'rf1'})};
    }
    throw Error('unexpected '+url);
  };
  assert.equal(await devA.syncRosterToCloud(true),true);
  assert.equal(devA.googleAuthState.rosterFileId,'rf1');
  assert.equal(cloudFile.schema,'tbm_roster_v1');
  assert.equal(cloudFile.workerRoster[0].name,'張三');

  const devB=personalRosterCtx('a@demo.test');
  devB.workerRoster=[];
  devB.driveApiFetch=async(url)=>{
    if(url.includes('files?q=')) return {ok:true,json:async()=>({files:[{id:'rf1'}]})};
    if(url.includes('alt=media')) return {ok:true,headers:{get:()=>'"v'+version+'"'},json:async()=>structuredClone(cloudFile)};
    throw Error('unexpected '+url);
  };
  assert.equal(await devB.pullRosterFromCloud(true,true),true);
  assert.equal(devB.workerRoster.length,1);
  assert.equal(devB.workerRoster[0].name,'張三');
  assert.equal(devB.workerRoster[0].contractor,'甲廠商');
});
test('personal roster update merges remote additions and retries once on 412 conflict',async()=>{
  let version=3, attempts=0;
  let cloudFile={schema:'tbm_roster_v1',rosterOwner:'a@demo.test',workerRoster:[{name:'李四',contractor:'乙廠商',role:'施工人員',workerId:'w-remote',changedAt:10,restoredAt:10}],rosterRemoved:{}};
  const devA=personalRosterCtx('a@demo.test');
  devA.googleAuthState.rosterFileId='rf1';
  devA.workerRoster=[devA.writeRosterPerson({name:'王五',contractor:'甲廠商',role:'領班'})];
  devA.driveApiFetch=async(url,opts)=>{
    if(!opts && url.endsWith('fields=version')) return {ok:true,json:async()=>({version:String(version)})};
    if(!opts && url.includes('alt=media')) return {ok:true,headers:{get:()=>'"v'+version+'"'},json:async()=>structuredClone(cloudFile)};
    if(opts?.method==='PATCH'){
      attempts++;
      if(attempts===1){ version=4; throw Error('雲端版本衝突，已停止覆寫。請先同步再重試。'); }
      version=5;
      cloudFile=JSON.parse(await opts.body.text());
      return {ok:true,json:async()=>({id:'rf1',version:String(version)})};
    }
    throw Error('unexpected '+url);
  };
  assert.equal(await devA.syncRosterToCloud(true),true);
  assert.equal(attempts,2);
  assert.deepEqual(cloudFile.workerRoster.map(w=>w.name).sort(),['李四','王五']);
});
test('personal roster refuses cross-account pull or upload after owner switch',async()=>{
  const devA=personalRosterCtx('a@demo.test');
  devA.workerRoster=[];
  devA.googleAuthState.rosterFileId='rf1';
  devA.driveApiFetch=async()=>({ok:true,headers:{get:()=>'"v1"'},json:async()=>({schema:'tbm_roster_v1',rosterOwner:'other@demo.test',workerRoster:[{name:'他帳號人員',contractor:'丙',role:'施工人員',workerId:'w-x',changedAt:9,restoredAt:9}],rosterRemoved:{}})});
  assert.equal(await devA.pullRosterFromCloud(true,true),false);
  assert.equal(devA.workerRoster.length,0);
  devA.setLocalWorkspaceOwnerEmail('b@demo.test');
  assert.equal(await devA.syncRosterToCloud(true),false);
});
