const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {unzipSync}=require('fflate');
const {createHash}=require('node:crypto');
const url='https://tbm.invalid/Safety/',index=path.join(__dirname,'../index.html');
let browser;
before(async()=>{browser=await require('playwright')[process.env.BROWSER||'chromium'].launch({executablePath:process.env.BROWSER_PATH||undefined});});
after(async()=>browser?.close());
async function fixture(t){
  const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile: true,locale:'zh-TW',timezoneId:'Asia/Taipei'});
  await context.route('**/*',r=>new URL(r.request().url()).origin===new URL(url).origin?r.fulfill({path:index,contentType:'text/html'}):r.abort());
  const p=await context.newPage(),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  t.after(async()=>{await context.close();assert.deepEqual(errors,[]);});
  await p.goto(url);
  await p.waitForFunction(()=>window.currentMeeting&&document.querySelector('#hazardPresetsGrid button'));
  const png=fs.readFileSync(path.join(__dirname,'../icons/icon-192.png')).toString('base64');
  const result=await p.evaluate(async png=>{
    const project={id:'site-pack',code:'QA-225',name:'廠房送審測試',client:'示範業主',contractors:['甲承攬'],pmEmail:'lead@example.test'};
    const user={uid:'pm',email:project.pmEmail,name:'王工'};
    const fileBytes=new Uint8Array(new jspdf.jsPDF().output('arraybuffer'));
    const evidence={kind:WORK_PLAN_PDF_KIND,fileId:'PDF-'+'b'.repeat(32),name:'證明原件.pdf',size:fileBytes.length,sha256:await workPlanPdfHash(fileBytes),parts:1};
    const data='data:image/png;base64,'+png;
    const base={project:project.name,client:project.client,recipient:project.client,status:'approved',root:'PL-QA',revision:1,task:'空調工程',location:'A 區',contractor:'甲承攬',period:'2027 年 1 月',manager:'王工',reason:'初版',details:[{label:'作業資料',value:'測試實際紀錄'}],risks:[['工項','危害','中','防護','低','王工']],procedure:'施作前確認',controls:'防護查核',emergency:'停工及通報',criteria:'公司準則',planner:'王工',submittedBy:user.email,submittedAt:'2026-12-30T12:00:00+08:00',plannerInk:data,reviewInk:data,diagram:data,updatedAt:1,attachments:[evidence]};
    const plan={...base,id:'PL-QA-R01',type:'hotwork',title:'動火作業防火計畫書'};
    const assessment={...base,id:'RA-QA-R01',type:'article213',title:'第 21-3 條自主風險評估紀錄',riskChecks:['已查核'],diagram:'',attachments:[]};
    const notice={id:'CN-'+'c'.repeat(32),kind:CONTRACTOR_NOTICE_KIND,type:CONTRACTOR_NOTICE_TYPE,status:'signed',project:project.name,projectCode:project.code,task:base.task,location:base.location,contractor:base.contractor,noticeDate:'2026-12-31',noticeTime:'08:00',startDate:'2027-01-01',startTime:'08:00',contractDate:'2026-12-31',method:'書面／電子文件',issuerCompany:'測試交付方',issuerName:'王工',issuerRole:'工程師',recipientName:'李工',recipientRole:'承攬人代表人',scope:'測試範圍',environment:'測試環境',assessmentRef:assessment.id,hazards:'測試危害',controls:'測試措施',followup:'查核',emergency:'通報',issuerInk:data,recipientInk:data,confirmed:true,submittedAt:base.submittedAt,updatedAt:2,previousId:''};
    const qualification={id:'QL-'+'d'.repeat(32),kind:'qualification-ledger-v1',type:'qualification-ledger',status:'qualification',category:'person',name:'測試操作員',company:'甲承攬',detail:'操作人員',cert1No:'QA-01',cert1Expiry:'2020-01-01',cert1Ref:'由廠商保管正本',version:1,disabled:false,attachments:[evidence],revisedAt:2};
    const permit={id:'HW-QA01',type:'hotwork',status:'approved',project:project.name,task:base.task,location:base.location,contractor:base.contractor,applicant:'王工',date:'2027-01-01',start:'08:00',end:'18:00',controls:'測試',details:[{label:'測試',value:'紀錄'}],checks:['確認'],applicantInk:data,watchInk:data,reviewInk:data,planId:plan.id,submittedBy:user.email,submittedAt:base.submittedAt,updatedAt:3,version:1};
    const pendingAssessment={...assessment,id:'RA-QA-R02',status:'pending'};
    const draftPlan={...plan,id:'PL-DRAFT-R01',task:'不應送審草稿計畫',status:'draft',author:user.uid};
    const draftPermit={...permit,id:'HW-DRAFT',task:'不應送審草稿許可',status:'draft',author:user.uid};
    const rows={plans:new Map([plan,assessment,notice,qualification,pendingAssessment,draftPlan].map(row=>[row.id,row])),permits:new Map([[permit.id,permit],[draftPermit.id,draftPermit]])};
    rows.plans.set(workPlanPdfPartId(evidence,0),{kind:WORK_PLAN_PDF_CHUNK_KIND,fileId:evidence.fileId,index:0,parts:1,data:bytesToBase64(fileBytes)});
    window.qaPackRows=rows;
    window.qaReads=[];
    window.qaWrites=[];
    window.qaAfterRead=null;
    const doc={get:async()=>({exists:true,data:()=>project}),collection:collection=>({doc:id=>({id,get:async(opts)=>{
      qaReads.push([collection,id,opts?.source]);
      const data=rows[collection].get(id);
      if(window.qaAfterRead)window.qaAfterRead(collection,id);
      return {id,exists:!!data,data:()=>data,metadata:{fromCache:false,hasPendingWrites:false}};
    }}),where:()=>({get:async()=>({docs:[]})})})};
    firebase={apps:[{}],firestore:()=>({collection:()=>({doc:()=>doc}),runTransaction:()=>{qaWrites.push('transaction');throw Error('Unexpected write')}})};
    Object.assign(enterpriseState,{plan:'enterprise',user,projects:[project],selectedProjectId:project.id,plans:[plan,assessment,notice,pendingAssessment,draftPlan],qualifications:[qualification],permits:[permit,draftPermit]});
    getLocalTimeString=()=> '08:00';
    switchTab(5);setEnterpriseSubTab('plans');
    return {pdf:Array.from(fileBytes),part:workPlanPdfPartId(evidence,0),planId:plan.id};
  },png);
  await p.getByRole('button',{name:'建立整合送審文件包',exact:true}).click();
  const modal=p.getByRole('dialog',{name:'整合送審文件包'});
  return {p,modal,...result,png};
}
async function selectAll(modal){
  await modal.locator('details').evaluateAll(rows=>rows.forEach(r=>r.open=true));
  for(const box of await modal.locator('[name=packDocument]').all())await box.check();
}
test('enterprise integrated submission ZIP includes A4 cover, selected snapshots and exact original evidence, no writes',async t=>{
  const {p,modal,pdf,png}=await fixture(t);
  assert.equal(await modal.locator('[name=packDocument]').count(),5,'pending risk assessment cannot be selected as approved');
  await selectAll(modal);
  await modal.locator('[name=packTitle]').fill('QA 專業送審包');
  await modal.locator('[name=packChecklist]').fill('業主指定表單\n確認告知日期');
  await modal.locator('[name=packNote]').fill('業主補充附件為原始照片');
  await modal.locator('[name=packFiles]').setInputFiles({name:'業主要求照片.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  const dl=p.waitForEvent('download',{timeout:90000});
  await modal.getByRole('button',{name:'下載整合送審包 ZIP'}).click();
  const bundle=await dl;
  assert.match(bundle.suggestedFilename(),/^QA-225-廠房送審測試-QA 專業送審包-整合送審包\.zip$/);
  const zip=unzipSync(fs.readFileSync(await bundle.path())),names=Object.keys(zip);
  for(const key of ['00-送審封面與核對清單.pdf','01-作業計畫書-PL-QA-R01/作業計畫書.pdf','02-已核備風險評估-RA-QA-R01/已核備風險評估.pdf','03-承攬商行前危害告知-CCCCCCCC/承攬商行前危害告知.pdf','04-作業許可-HW-QA01/作業許可.pdf','05-人員／機具資格佐證-QL-dddddddddddddddddddddddddddddddd/資格台帳摘要.pdf']){
    // The pack orders documents by category displayed in the selection dialog.
    assert.ok(zip[key],key+' missing: '+names.join(','));
    assert.match(Buffer.from(zip[key]).subarray(0,6).toString(),/^%PDF-/);
    const dims=Buffer.from(zip[key]).toString('latin1').match(/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/);assert.ok(dims&&Math.abs(Number(dims[1])-595.28)<0.1&&Math.abs(Number(dims[2])-841.89)<0.1);
  }
  const docs=names.filter(n=>n.endsWith('證明原件.pdf'));
  assert.equal(docs.length,2);
  for(const n of docs)assert.deepEqual(Buffer.from(zip[n]),Buffer.from(pdf));
  assert.deepEqual(Buffer.from(zip['補充附件/01-業主要求照片.png']),Buffer.from(png,'base64'));
  const manifest=Buffer.from(zip['00-送審清單.txt']).toString('utf8');
  assert.match(manifest,/業主要求・待人工核對：業主指定表單/);
  assert.match(manifest,/外部參考文字，未自動擷取檔案/);
  assert.match(manifest,/已逾效期|已過期|已到期|效期已過/);
  assert.match(manifest,/尚未送件/);
  assert.match(manifest,/CCCCCCCC ｜ CN-cccccccccccccccccccccccccccccccc/);
  assert.match(manifest,new RegExp(createHash('sha256').update(Buffer.from(pdf)).digest('hex')));
  assert.equal(await p.evaluate(()=>qaWrites.length),0);
  assert.ok((await p.evaluate(()=>qaReads)).every(x=>x[2]==='server'));
});
test('integrated pack refuses stale selected version, missing evidence and invalid local file',async t=>{
  const {p,modal,part,planId}=await fixture(t);
  await selectAll(modal);
  await p.evaluate(id=>{qaPackRows.plans.set(id,{...qaPackRows.plans.get(id),status:'superseded'});window.packDownloads=0;triggerBlobDownload=()=>packDownloads++;},planId);
  const button=modal.getByRole('button',{name:'下載整合送審包 ZIP'});
  await button.click();
  await p.waitForFunction(()=>document.querySelector('[aria-label="整合送審文件包"] [role=alert]').textContent.includes('已變更'));
  assert.equal(await p.evaluate(()=>packDownloads),0);
  await p.evaluate(id=>{qaPackRows.plans.set(id,enterpriseState.plans[0]);},planId);
  await p.evaluate(id=>qaPackRows.plans.delete(id),part);
  await button.click();
  await p.waitForFunction(()=>document.querySelector('[aria-label="整合送審文件包"] [role=alert]').textContent.includes('佐證附件缺少'));
  assert.equal(await p.evaluate(()=>packDownloads),0);
  await modal.getByRole('button',{name:'關閉',exact:true}).click();
  await p.getByRole('button',{name:'建立整合送審文件包',exact:true}).click();
  const newModal=p.getByRole('dialog',{name:'整合送審文件包'});
  await newModal.locator('details').evaluateAll(rows=>rows.forEach(r=>r.open=true));
  await newModal.locator('label').filter({hasText:'HW-QA01'}).locator('[name=packDocument]').check();
  await newModal.locator('[name=packFiles]').setInputFiles({name:'fake.pdf',mimeType:'application/pdf',buffer:Buffer.from('invalid')});
  await newModal.getByRole('button',{name:'下載整合送審包 ZIP'}).click();
  await p.waitForFunction(()=>document.querySelector('[aria-label="整合送審文件包"] [role=alert]').textContent.includes('只接受有效'));
  assert.equal(await p.evaluate(()=>packDownloads),0);
});

test('submission bundle local draft resumes selected unchanged references, text and exact attachments; no cloud writes',async t=>{
  const {p,modal,png,planId}=await fixture(t);
  await modal.locator('[name=packTitle]').fill('保留送審草稿');
  await modal.locator('[name=packChecklist]').fill('未完成核對事項');
  await modal.locator('[name=packDocument]').first().check();
  await modal.locator('[name=packFiles]').setInputFiles({name:'草稿附件.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await modal.getByRole('button',{name:'儲存本機草稿'}).click();
  await p.waitForFunction(()=>document.querySelector('[data-pack-progress]').textContent.includes('本機草稿已儲存'));
  await modal.getByRole('button',{name:'關閉',exact:true}).click();
  await p.evaluate(()=>openProfessionalWorkbenchHome());
  await p.getByRole('button',{name:/^(繼續未完成文件|查看我的草稿)$/}).click();
  await p.getByRole('button',{name:'續填整合送審包',exact:true}).click();
  let reopened=p.getByRole('dialog',{name:'整合送審文件包'});
  await p.waitForFunction(()=>document.querySelector('[data-pack-progress]').textContent.includes('已載入本機草稿'));
  assert.equal(await reopened.locator('[name=packTitle]').inputValue(),'保留送審草稿');
  assert.equal(await reopened.locator('[name=packChecklist]').inputValue(),'未完成核對事項');
  assert.equal(await reopened.locator('[name=packDocument]:checked').count(),1);
  assert.match(await reopened.locator('[data-pack-restored-files]').innerText(),/草稿附件.png/);
  const dl=p.waitForEvent('download',{timeout:90000});
  await reopened.getByRole('button',{name:'下載整合送審包 ZIP'}).click();
  const zip=unzipSync(fs.readFileSync(await (await dl).path()));
  assert.deepEqual(Buffer.from(zip['補充附件/01-草稿附件.png']),Buffer.from(png,'base64'));
  assert.equal(await p.evaluate(()=>qaWrites.length),0);
  // Changed source document and a different account cannot silently reuse the selection.
  await reopened.getByRole('button',{name:'關閉',exact:true}).click();
  await p.evaluate(id=>{enterpriseState.plans=enterpriseState.plans.map(r=>r.id===id?{...r,task:'已變更版本'}:r);},planId);
  await p.getByRole('button',{name:'續填本機草稿',exact:true}).click();
  reopened=p.getByRole('dialog',{name:'整合送審文件包'});
  await p.waitForFunction(()=>document.querySelector('[data-pack-progress]').textContent.includes('文件已變更'));
  assert.equal(await reopened.locator('[name=packDocument]:checked').count(),0);
  await reopened.getByRole('button',{name:'關閉',exact:true}).click();
  await p.evaluate(()=>{enterpriseState.user={uid:'other',email:'other@example.test',name:'另一人'};});
  await p.getByRole('button',{name:'續填本機草稿',exact:true}).click();
  await p.waitForFunction(()=>document.querySelector('[data-pack-progress]').textContent.includes('沒有本機草稿'));
  assert.equal(await p.getByRole('dialog',{name:'整合送審文件包'}).locator('[name=packTitle]').inputValue(),'');
});

test('professional workbench distinguishes own unfinished drafts from documents pending supervisor review',async t=>{
  const {p,modal}=await fixture(t);
  await modal.getByRole('button',{name:'關閉',exact:true}).click();
  await p.evaluate(()=>{
    enterpriseState.loadingDetails=false;enterpriseState.detailErrors=[];enterpriseState.partialDetails=[];
    const owned=enterpriseState.plans.find(r=>r.status==='draft');
    enterpriseState.plans.push({...owned,id:'PL-PEER-DRAFT',author:'peer',submittedBy:'peer@example.test'});
    const draft={id:'FF-test',kind:'field-form-record-v1',type:'field-form-record',author:enterpriseState.user.uid,submittedBy:enterpriseState.user.email,status:'draft'};
    enterpriseState.formLibrary=[draft,{...draft,id:'FF-pending',status:'pending'}];
    openProfessionalWorkbenchHome();
  });
  const card=p.locator('#professionalWorkbenchMount');
  const details=card.locator('details').filter({hasText:'我的草稿／待簽認'});
  assert.match(await details.locator('summary').innerText(),/3 筆/);
  const metric=card.getByRole('button',{name:/待主管審核/});
  assert.match(await metric.innerText(),/2 件/);
  await details.locator('summary').click();
  assert.equal(await details.getByRole('button',{name:'工安表單 1',exact:true}).count(),1);
  await details.getByRole('button',{name:'計畫／評估 1',exact:true}).click();
  assert.match(await card.innerText(),/計畫與許可/);
  assert.equal(await p.evaluate(()=>qaWrites.length),0);
});

test('local submission pack X requires two confirms, cancel preserves draft and clear never writes to cloud',async t=>{
 const {p,modal}=await fixture(t);
 await modal.locator('[name=packTitle]').fill('Synthetic local draft');
 await modal.getByRole('button',{name:'儲存本機草稿'}).click();
 await p.waitForFunction(()=>document.querySelector('[data-pack-progress]').textContent.includes('本機草稿已儲存'));
 let n=0;const denySecond=async d=>{n++;if(n===2)await d.dismiss();else await d.accept();};
 p.on('dialog',denySecond);
 await modal.getByRole('button',{name:'刪除本機草稿',exact:true}).click();
 await p.waitForFunction(()=>!document.querySelector('[data-pack-clear-draft]').disabled);
 p.off('dialog',denySecond);assert.equal(n,2);
 p.once('dialog',d=>d.accept());await modal.getByRole('button',{name:'載入本機草稿',exact:true}).click();
 await p.waitForFunction(()=>document.querySelector('[data-pack-progress]').textContent.includes('已載入本機草稿'));
 const accept=d=>d.accept();p.on('dialog',accept);
 await modal.getByRole('button',{name:'刪除本機草稿',exact:true}).click();
 await p.waitForFunction(()=>document.querySelector('[data-pack-progress]').textContent.includes('已刪除本機草稿'));
 p.off('dialog',accept);assert.equal(await modal.locator('[name=packTitle]').inputValue(),'Synthetic local draft');
 p.once('dialog',d=>d.accept());await modal.getByRole('button',{name:'載入本機草稿',exact:true}).click();
 await p.waitForFunction(()=>document.querySelector('[data-pack-progress]').textContent.includes('沒有本機草稿'));
 assert.equal(await p.evaluate(()=>qaWrites.length),0);
});
