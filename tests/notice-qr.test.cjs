const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs');
const url='https://tbm.invalid/Safety/',index=path.join(__dirname,'../index.html');
let browser;
before(async()=>{browser=await require('playwright')[process.env.BROWSER||'chromium'].launch({executablePath:process.env.BROWSER_PATH||undefined});});
after(async()=>browser?.close());
async function fixture(t){
  const state={sessions:new Map(),calls:[],requests:[]};
  const contexts=[],errors=[];
  async function page(guest=false){
    const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true,locale:'zh-TW',timezoneId:'Asia/Taipei'});
    contexts.push(ctx);
    await ctx.addInitScript(guest=>document.addEventListener('DOMContentLoaded',()=>{
      window.relayIdentity=async(host,expected)=>host?{uid:'pm',token:'host-token'}:{uid:guest?'guest':'guest-host-other',token:'guest-token'};
    },{capture:true,once:true}),guest);
    await ctx.route('**/*',async r=>{
      const req=r.request(),u=new URL(req.url());
      state.requests.push({guest,url:req.url()});
      if(u.origin===new URL(url).origin)return r.fulfill({path:index,contentType:'text/html'});
      if(!u.hostname.endsWith('firebasedatabase.app'))return r.abort();
      const token=u.searchParams.get('auth'),host=token==='host-token',authed=host||token==='guest-token',method=req.method();
      const response=(json,status=200)=>r.fulfill({json,status,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'GET,PUT,DELETE,OPTIONS','access-control-allow-headers':'content-type'}});
      if(method==='OPTIONS')return response({});
      const parts=u.pathname.match(/^\/notice_qr\/(n1_[a-f0-9]{64})\/(brief|return)\.json$/);
      state.calls.push([method,u.pathname,token]);
      if(!parts||!authed)return response({},403);
      const [,key,part]=parts;
      const session=state.sessions.get(key)||{},brief=session.brief;
      if(method==='GET'){
        if(part==='brief'&&(host&&brief||brief&&!brief.closed&&brief.expiresAt>(state.serverNow||Date.now())))return response(brief);
        if(part==='return'&&host&&brief)return response(session.return||null);
        return response({},403);
      }
      if(method==='PUT'){
        const data=req.postDataJSON();
        if(part==='brief'&&host&&(!brief||(!brief.closed&&data.closed&&data.revision===brief.revision))){session.brief=data;state.sessions.set(key,session);return response(data);}
        if(part==='return'&&!host&&brief&&!brief.closed&&brief.expiresAt>Date.now()&&!session.return&&data.revision===brief.revision){session.return=data;return response(data);}
      }
      if(method==='DELETE'&&part==='return'&&host&&brief?.closed){delete session.return;return response(null);}
      return response({},403);
    });
    const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
    return p;
  }
  t.after(async()=>{for(const c of contexts)await c.close();assert.deepEqual(errors,[]);});
  const host=await page(false);await host.goto(url);await host.waitForFunction(()=>window.currentMeeting&&document.querySelector('#hazardPresetsGrid button'));
  const id='CN-'+'a'.repeat(32),issuer='data:image/png;base64,'+fs.readFileSync(path.join(__dirname,'../icons/icon-192.png')).toString('base64');
  async function hydrate(p,seed=null){await p.evaluate(({id,issuer,seed})=>{
    const project={id:'qr-site',code:'QA-QR',name:'送審廠房',client:'測試業主',pmEmail:'lead@example.test',contractors:['指定承攬商']},user={uid:'pm',email:project.pmEmail,name:'告知人王工'};
    const row=seed||{id,kind:CONTRACTOR_NOTICE_KIND,type:CONTRACTOR_NOTICE_TYPE,status:'waiting-recipient',project:project.name,projectCode:project.code,previousId:'',author:user.uid,submittedBy:user.email,submittedAt:'2026-12-30T12:00:00+08:00',updatedAt:Date.now()-50,
      task:'指定工程測試',location:'A區',issuerCompany:'交付方',issuerName:user.name,issuerRole:'工程師',contractor:'指定承攬商',recipientName:'代表人陳工',recipientRole:'承攬人代表人',method:'書面／電子文件',contractDate:'2026-12-30',noticeDate:'2026-12-30',noticeTime:'08:00',startDate:'2027-01-01',startTime:'08:00',scope:'工作範圍',environment:'工作環境',assessmentRef:'測試風險評估',hazards:'現場危害',controls:'防護措施',followup:'後續查核',emergency:'緊急撤離',issuerInk:issuer,recipientInk:'',confirmed:false};
    window.qaQrRows=new Map([[id,row]]);window.qaQrWrites=[];
    const root={get:async()=>({exists:true,data:()=>project}),collection:()=>({doc:docId=>({id:docId,get:async()=>({exists:qaQrRows.has(docId),data:()=>qaQrRows.get(docId),metadata:{fromCache:false,hasPendingWrites:false}})}),where:()=>({get:async()=>({docs:[]})})})};
    firebase={apps:[{}],firestore:()=>({collection:()=>({doc:()=>root}),runTransaction:async fn=>fn({get:ref=>ref.get(),set:(ref,data)=>{qaQrWrites.push({...data});qaQrRows.set(ref.id,data);}})})};
    Object.assign(enterpriseState,{plan:'enterprise',user,projects:[project],selectedProjectId:project.id,plans:[row]});
    window.relayIdentity=async(host,expected)=>host?{uid:'pm',token:'host-token'}:{uid:'guest-host-other',token:'guest-token'};
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.qaCopied=text;}}});
    Object.defineProperty(navigator,'share',{value:async data=>{window.qaShared=data;},configurable:true});
    switchTab(5);setEnterpriseSubTab('notices');window.qaMeetingBefore=JSON.stringify(currentMeeting);
  },{id,issuer,seed});}
  await hydrate(host);
  return {host,page,state,id,issuer,hydrate};
}
async function openQr(host){
  await host.getByRole('button',{name:'QR 遠端回簽',exact:true}).click();
  const modal=host.getByRole('dialog',{name:'承攬商告知 QR 回簽'});
  await modal.locator('[data-cn-create], [data-cn-link]').first().waitFor({state:'visible'});
  if(await modal.locator('[data-cn-create]').isVisible())await modal.locator('[data-cn-create]').click();
  await modal.locator('[data-cn-link]').waitFor({state:'visible'});
  const link=await modal.locator('[data-cn-link]').inputValue();
  assert.ok(link);
  return {modal,link};
}
async function signGuest(guest,link){
  await guest.goto(link);
  await guest.locator('[data-cn-self]').waitFor({state:'visible'});
  assert.match(await guest.locator('[data-cn-guest-content]').innerText(),/指定工程測試.*代表人陳工/s);
  assert.equal(await guest.locator('#guestContent').isVisible(),false);
  await guest.locator('[data-cn-self]').check();
  const target=guest.locator('#cn-guest-pad');
  await target.locator('..').locator('[data-expand-signature]').click();
  const overlay=guest.locator('dialog.field-sign-fullscreen');await overlay.waitFor();
  const pad=overlay.locator('#fieldFullscreenSigCanvas'),r=await pad.boundingBox();
  await guest.mouse.move(r.x+r.width*.2,r.y+r.height*.2);await guest.mouse.down();
  await guest.mouse.move(r.x+r.width*.7,r.y+r.height*.8,{steps:10});await guest.mouse.up();
  await overlay.locator('[data-field-sign-confirm]').click();await overlay.waitFor({state:'hidden'});
  assert.equal(await target.getAttribute('data-ink'),'true');
  await guest.locator('[data-cn-submit]').click();
}
test('contractor QR separate guest route, one encrypted return, host must review, actual transaction preserves issuer ink and TBM',async t=>{
  const {host,page,state,id,issuer}=await fixture(t);
  let {modal,link}=await openQr(host);
  const parsed=new URL(link);assert.equal(parsed.search,'');assert.match(parsed.hash,/^#n=[A-Za-z0-9_-]{43}$/);
  const legacy=new URL(url);legacy.search='?g=1&cn=1';legacy.hash='k='+parsed.hash.slice(3);
  assert.ok(link.length<legacy.href.length);
  assert.equal(parsed.href.includes(id),false);
  assert.equal(parsed.href.includes('代表人'),false);
  await modal.getByRole('button',{name:'一鍵複製回簽連結'}).click();
  assert.equal(await host.evaluate(()=>qaCopied),link);
  await modal.getByRole('button',{name:'複製傳送文字'}).click();
  const copied=await host.evaluate(()=>qaCopied);
  assert.match(copied,/本人.*不需登入.*勿轉傳/s);assert.ok(copied.endsWith('\n'+link));
  assert.equal(copied.includes('代表人陳工'),false,'message does not duplicate recipient name');
  await modal.getByRole('button',{name:'手機分享'}).click();
  const shared=await host.evaluate(()=>qaShared);
  assert.equal(shared.url,link);assert.match(shared.text,/回傳後尚須告知人核對歸檔/);
  await host.evaluate(()=>{navigator.clipboard.writeText=async()=>{throw Error('clipboard blocked');};});
  await modal.getByRole('button',{name:'一鍵複製回簽連結'}).click();
  assert.match(await modal.locator('[data-cn-host-status]').innerText(),/未允許自動複製/);
  assert.equal(await modal.locator('[data-cn-link]').inputValue(),link);
  await host.evaluate(()=>Object.defineProperty(navigator,'share',{value:async()=>{throw new DOMException('cancelled','AbortError');},configurable:true}));
  await modal.getByRole('button',{name:'手機分享'}).click();
  assert.match(await modal.locator('[data-cn-host-status]').innerText(),/已取消分享；未確認交付/);
  const encrypted=[...state.sessions.values()][0].brief;
  assert.ok(Math.abs(encrypted.expiresAt-Date.now()-72*60*60*1000)<60000,'new link expires in 72 hours');
  assert.equal(JSON.stringify(encrypted).includes(issuer),false);
  assert.equal(JSON.stringify(encrypted).includes('代表人'),false);
  const plain=await host.evaluate(async ({enc,key})=>e2eeDecryptJson(enc.iv,enc.ct,key),{enc:encrypted,key:parsed.hash.slice(3)});
  assert.equal(plain.content.recipientName,'代表人陳工');
  assert.equal(Object.hasOwn(plain,'issuerInk'),false);
  assert.equal(Object.hasOwn(plain.content,'issuerInk'),false);
  assert.equal(await host.evaluate(()=>qaQrWrites.length),0);
  // Same original tab can close and reopen the modal, preserving the exact ticket.
  await modal.getByRole('button',{name:'關閉視窗'}).click();
  ({modal,link}=await openQr(host));
  assert.equal(link,parsed.href);
  const guest=await page(true);await guest.addInitScript(()=>{const realNow=Date.now;Date.now=()=>realNow()+48*60*60*1000;});const firstAutoDownload=guest.waitForEvent('download');await signGuest(guest,link);
  await guest.waitForFunction(()=>document.querySelector('[data-cn-guest-status]').textContent.startsWith('已安全回傳'));
  const firstPdf=await firstAutoDownload;assert.match(firstPdf.suggestedFilename(),/回簽副本\.pdf$/);
  assert.equal(await host.evaluate(()=>qaQrRows.values().next().value.status),'waiting-recipient');
  const second=await page(true);await signGuest(second,legacy.href);
  await second.waitForFunction(()=>document.querySelector('[data-cn-guest-status]').textContent.includes('尚未確認回傳'));
  await modal.getByRole('button',{name:'確認收到回簽'}).click();
  const accept=modal.getByRole('button',{name:'確認並歸檔雙方簽認'});
  await accept.click();
  assert.match(await modal.locator('[role=status]').innerText(),/請先確認/);
  assert.equal(await host.evaluate(()=>qaQrWrites.length),0);
  await modal.locator('[data-cn-accept-check]').check();await accept.click();
  await host.waitForFunction(()=>document.querySelector('[data-cn-host-status]').textContent.includes('暫存'));
  const row=await host.evaluate(id=>qaQrRows.get(id),id);
  assert.equal(row.status,'signed');assert.equal(row.issuerInk,issuer);assert.match(row.recipientInk,/^data:image\/png;base64,/);
  assert.equal(await host.evaluate(()=>qaMeetingBefore===JSON.stringify(currentMeeting)),true);
  assert.equal(await host.evaluate(()=>qaQrWrites.length),1);
  const stored=[...state.sessions.values()][0];assert.equal(stored.brief.closed,true);assert.equal(Object.hasOwn(stored.brief,'ct'),false);assert.equal(stored.return,undefined);
  assert.ok(state.calls.every(x=>x[1].startsWith('/notice_qr/')));
  const guestRequests=state.requests.filter(x=>x.guest).map(x=>x.url);
  assert.ok(guestRequests.some(x=>new URL(x).pathname==='/Safety/'&&new URL(x).search===''));
  assert.ok(guestRequests.some(x=>new URL(x).search==='?g=1&cn=1'));
  assert.ok(guestRequests.every(x=>!x.includes(parsed.hash.slice(3))),'raw key not sent as HTTP path, query or header URL');
  assert.ok(guestRequests.every(x=>!x.startsWith('https://accounts.google.com/gsi/')),'notice guests do not load Google host login');
});
test('old exact version cannot be archived after notice change; owner revokes stale ticket and reissues a new independent link',async t=>{
  const {host,page,state,id}=await fixture(t);
  const {modal,link}=await openQr(host),guest=await page(true);
  const legacy=new URL(url);legacy.search='?g=1&cn=1';legacy.hash='k='+new URL(link).hash.slice(3);
  await signGuest(guest,legacy.href); // Previously issued v1 link also produces a successful encrypted return.
  await guest.waitForFunction(()=>document.querySelector('[data-cn-guest-status]').textContent.startsWith('已安全回傳'));
  await host.evaluate(id=>{const row={...qaQrRows.get(id),controls:'新版措施',updatedAt:qaQrRows.get(id).updatedAt+1};qaQrRows.set(id,row);enterpriseState.plans=[row];},id);
  await modal.getByRole('button',{name:'確認收到回簽'}).click();
  await host.waitForFunction(()=>document.querySelector('[data-cn-host-status]').textContent.includes('已變更'));
  assert.equal(await modal.locator('[data-cn-accept]').count(),0);
  assert.equal(await host.evaluate(()=>qaQrWrites.length),0);
  await modal.getByRole('button',{name:'關閉視窗'}).click();
  await host.getByRole('button',{name:'QR 遠端回簽',exact:true}).click();
  const stale=host.getByRole('dialog',{name:'承攬商告知 QR 回簽'});
  host.once('dialog',d=>d.accept());
  await stale.getByRole('button',{name:'作廢舊連結並清除暫存'}).click();
  await host.waitForFunction(()=>document.querySelector('[data-cn-host-status]').textContent.includes('舊場次已作廢'));
  await stale.getByRole('button',{name:'關閉視窗'}).click();
  const next=await openQr(host);assert.notEqual(next.link,link);
  assert.equal(state.sessions.size,2);assert.equal([...state.sessions.values()][0].brief.closed,true);
  assert.equal(await host.evaluate(()=>qaQrWrites.length),0);
});

test('same-tab reload retains only current-account QR keys; account switch and signout forget previous secrets',async t=>{
  const {host,id}=await fixture(t),{modal,link}=await openQr(host);
  const keyName='safesite-cn-qr-v1:pm:qr-site:'+id;
  await host.evaluate(()=>{sessionStorage.setItem('safesite-cn-qr-v1:other:site:doc','other');sessionStorage.setItem('unrelated-test','preserved');forgetForeignNoticeQrTickets('pm');});
  assert.equal(await host.evaluate(()=>sessionStorage.getItem('safesite-cn-qr-v1:other:site:doc')),null);
  assert.equal(await host.evaluate(k=>JSON.parse(sessionStorage.getItem(k)).key,keyName),new URL(link).hash.slice(3));
  await modal.getByRole('button',{name:'關閉視窗'}).click();
  await host.reload();
  await host.waitForFunction(()=>window.currentMeeting);
  await host.evaluate(()=>forgetForeignNoticeQrTickets('pm'));
  assert.equal(await host.evaluate(k=>JSON.parse(sessionStorage.getItem(k)).key,keyName),new URL(link).hash.slice(3));
  await host.evaluate(()=>forgetForeignNoticeQrTickets('next-user'));
  assert.equal(await host.evaluate(k=>sessionStorage.getItem(k),keyName),null);
  await host.evaluate(()=>{sessionStorage.setItem('safesite-cn-qr-v1:next-user:site:doc','temporary');forgetForeignNoticeQrTickets();});
  assert.equal(await host.evaluate(()=>sessionStorage.getItem('safesite-cn-qr-v1:next-user:site:doc')),null);
  assert.equal(await host.evaluate(()=>sessionStorage.getItem('unrelated-test')),'preserved');
});

test('compact notice URL validates fragment before lookup, supports same-tab hash navigation and expired/invalid states',async t=>{
  const {host,page,state,id}=await fixture(t);
  const {modal,link}=await openQr(host);
  const parsed=new URL(link);
  const guest=await page(true);
  // A fragment-only link can be followed inside the already-open first-party host tab.
  await guest.goto(url);await guest.waitForFunction(()=>window.currentMeeting&&document.querySelector('#hazardPresetsGrid button'));
  const followHash=async hash=>{
    const loaded=guest.waitForEvent('domcontentloaded');
    await guest.evaluate(value=>location.hash=value,hash);
    await loaded;
  };
  await followHash(parsed.hash);
  await guest.locator('[data-cn-self]').waitFor({state:'visible'});
  assert.match(await guest.locator('[data-cn-guest-status]').innerText(),/有效至 \d{4}\/\d{2}\/\d{2}.*台灣時間/);
  assert.equal(await guest.locator('#hostMainHeader').isVisible(),false);
  assert.equal(await guest.locator('#mainWorkspace').isVisible(),false);
  assert.equal(await guest.locator('#hostMobileBottomNav').isVisible(),false);
  assert.match(await guest.locator('[data-cn-guest-content]').innerText(),/代表人陳工/);
  // Ambiguous/truncated fragment takes a safe guest error route with no server lookup.
  const before=state.calls.length;
  await followHash('#n='+parsed.hash.slice(3)+'&k=unexpected');
  await guest.waitForFunction(()=>document.querySelector('[data-cn-guest-status]')?.textContent.includes('無法開啟此告知簽認'));
  assert.equal(await guest.locator('#hostMainHeader').isVisible(),false);
  assert.equal(await guest.locator('[data-cn-self]').count(),0);
  assert.equal(state.calls.length,before);
  await followHash('#n');
  await guest.waitForFunction(()=>document.querySelector('[data-cn-guest-status]')?.textContent.includes('無法開啟此告知簽認'));
  assert.equal(await guest.locator('[data-cn-self]').count(),0);
  // A valid but different full-length key cannot decrypt or access the pending notice.
  const another=await host.evaluate(()=>generateRelayKey());
  await followHash('#n='+another);
  await guest.waitForFunction(()=>document.querySelector('[data-cn-guest-status]')?.textContent.includes('無法開啟此告知簽認'));
  assert.equal(await guest.locator('[data-cn-self]').count(),0);
  // Opening the correct key again in the same tab returns to its original notice.
  await followHash(parsed.hash);
  await guest.locator('[data-cn-self]').waitFor({state:'visible'});
  // Expiry blocks both legacy and compact guest URLs on a fresh open.
  [...state.sessions.values()][0].brief.expiresAt=Date.now()-1;
  await guest.reload();
  await guest.waitForFunction(()=>document.querySelector('[data-cn-guest-status]')?.textContent.includes('無法開啟此告知簽認'));
  assert.equal(await guest.locator('[data-cn-self]').count(),0);
  const legacy=new URL(url);legacy.search='?g=1&cn=1';legacy.hash='k='+parsed.hash.slice(3);
  await guest.goto(legacy.href);
  await guest.waitForFunction(()=>document.querySelector('[data-cn-guest-status]')?.textContent.includes('無法開啟此告知簽認'));
  assert.equal(await guest.locator('[data-cn-self]').count(),0);
  // Expired owner link is hidden instead of copying a stale credential.
  await host.evaluate(()=>{window.qaRealNow=Date.now;Date.now=()=>qaRealNow()+73*60*60*1000;});
  await modal.getByRole('button',{name:'一鍵複製回簽連結'}).click();
  assert.equal(await modal.locator('[data-cn-linkarea]').isVisible(),false);
  assert.match(await modal.locator('[data-cn-host-status]').innerText(),/已到期/);
  assert.equal(await host.evaluate(()=>qaQrRows.values().next().value.status),'waiting-recipient');
  assert.equal(await host.evaluate(()=>qaQrWrites.length),0);
  await host.evaluate(()=>{Date.now=qaRealNow;});
});

test('notice QR return dialog has mobile-safe card layout, accessible controls, status and centered scan code',async t=>{
  const {host,page,state,id}=await fixture(t);
  const {modal,link}=await openQr(host);
  const badge=modal.locator('[data-cn-badge]'),frame=modal.locator('[data-cn-qrbox]');
  assert.equal(await badge.innerText(),'收件中');
  assert.equal((await modal.innerText()).includes(id),false,'full private record ID is not displayed');
  assert.equal(await modal.locator('.cn-qr-safety').getAttribute('open'),null);
  assert.match(await modal.locator('.cn-qr-essential').innerText(),/非身分證明.*勿登出/s);
  assert.match(await modal.locator('.cn-qr-meta').innerText(),/代表人陳工.*指定承攬商.*有效期限.*台灣時間/s);
  await modal.locator('.cn-qr-safety summary').click();
  assert.match(await modal.locator('.cn-qr-safety').innerText(),/原告知人.*加密備份檔.*復原碼.*關閉視窗只收合/s);
  await modal.locator('.cn-qr-safety summary').click();
  for(const width of [320,390,1280]){
    await host.setViewportSize({width,height:width>400?900:780});
    await modal.evaluate(el=>el.scrollTop=0);
    if(process.env.QR_VISUAL==='1')await host.screenshot({path:'/tmp/qr-polish-'+width+'.png'});
    const layout=await modal.evaluate(el=>{
      const r=el.getBoundingClientRect(),panel=el.querySelector('.cn-qr-panel'),scan=el.querySelector('.cn-qr-scan'),frame=el.querySelector('[data-cn-qrbox]');
      const a=scan.getBoundingClientRect(),b=frame.getBoundingClientRect(),primary=el.querySelector('[data-cn-copy]').getBoundingClientRect(),share=el.querySelector('.cn-qr-share-panel').getBoundingClientRect();
      const qr=[...frame.querySelectorAll('canvas,img')].find(node=>getComputedStyle(node).display!=='none');
      const q=qr.getBoundingClientRect(),canvas=frame.querySelector('canvas');
      const colors=canvas.getContext('2d').getImageData(0,0,canvas.width,1).data;
      let finder=0;while(finder<canvas.width&&colors[finder*4]<128&&colors[finder*4+3]>0)finder++;
      const moduleWidth=(finder/7)*(q.width/canvas.width);
      const controls=[...el.querySelectorAll('button')].filter(e=>e.getClientRects().length);
      return {width:r.width,clientWidth:el.clientWidth,scrollWidth:el.scrollWidth,panelWidth:panel.clientWidth,panelScroll:panel.scrollWidth,
        centered:Math.abs((a.x+a.width/2)-(b.x+b.width/2)),qrWidth:q.width,qrHeight:q.height,frameWidth:b.width,copyFull:Math.abs(primary.width-share.width)<2,
        quietZone:(b.width-q.width)/2-parseFloat(getComputedStyle(frame).borderLeftWidth),moduleWidth,copyBottom:primary.bottom,qrTop:b.top,modalBottom:r.bottom,controls:controls.map(x=>({text:x.textContent,height:x.getBoundingClientRect().height,width:x.getBoundingClientRect().width})),
        frameColor:getComputedStyle(frame).backgroundColor,headerPosition:getComputedStyle(el.querySelector('.cn-qr-header')).position};
    });
    assert.equal(layout.scrollWidth<=layout.clientWidth+2,true,'dialog must not overflow horizontally: '+width);
    assert.equal(layout.panelScroll<=layout.panelWidth+2,true,'panel must not overflow horizontally: '+width);
    assert.ok(layout.centered<=2,'QR frame centered in scan column '+width);
    assert.ok(layout.qrWidth>=170&&Math.abs(layout.qrWidth-layout.qrHeight)<=1,'QR remains legible square '+width);
    assert.ok(layout.moduleWidth>0&&layout.quietZone>=4*layout.moduleWidth-1,'QR white quiet zone at least four modules '+JSON.stringify(layout));
    assert.equal(layout.frameColor,'rgb(255, 255, 255)');
    assert.equal(layout.copyFull,true,'copy action fills its column '+width);
    if(width<=390){assert.ok(layout.copyBottom<=layout.modalBottom,'primary copy visible on initial mobile viewport '+width);assert.ok(layout.copyBottom<=layout.qrTop,'mobile copy shown above QR '+width);}
    assert.ok(layout.controls.every(btn=>btn.height>=43),'touch targets stay 44px-ish '+JSON.stringify(layout.controls));
    assert.equal(layout.headerPosition,'sticky');
  }
  // Under narrow and wider mobile layouts, recipients can still read, acknowledge and sign.
  const guest=await page(true);await guest.goto(link);
  await guest.locator('[data-cn-self]').waitFor({state:'visible'});
  for(const width of [320,390]){
    await guest.setViewportSize({width,height:780});
    const size=await guest.locator('[data-cn-guest-content]').evaluate(el=>({client:el.clientWidth,scroll:el.scrollWidth}));
    assert.ok(size.scroll<=size.client+2,'recipient notice must fit mobile width '+width);
    assert.equal(await guest.locator('[data-cn-submit]').isEnabled(),true);
  }
  await signGuest(guest,link);
  await guest.waitForFunction(()=>document.querySelector('[data-cn-guest-status]').textContent.startsWith('已安全回傳'));
  await host.setViewportSize({width:320,height:780});
  await modal.getByRole('button',{name:'確認收到回簽'}).click();
  await modal.locator('[data-cn-accept-check]').waitFor();
  assert.equal(await badge.innerText(),'待人工核對');
  await modal.locator('[data-cn-accept-check]').check();
  await modal.getByRole('button',{name:'確認並歸檔雙方簽認'}).click();
  await host.waitForFunction(()=>document.querySelector('[data-cn-host-status]').textContent.includes('正式歸檔'));
  assert.equal(await badge.innerText(),'已歸檔');
  assert.equal(await modal.locator('[data-cn-linkarea]').isVisible(),false);
  assert.equal(await host.evaluate(()=>qaQrRows.values().next().value.status),'signed');
  assert.equal(await host.evaluate(()=>qaQrWrites.length),1);
});

test('recipient PDF is generated only after confirmed return; failure retries locally, A4 copy has disclosed data and recipient signature only',async t=>{
  const {host,page,state,id,issuer}=await fixture(t);
  const {link}=await openQr(host),guest=await page(true);
  // Inject only the first PDF rendering failure, after real UI submission.
  await guest.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
    const original=window.html2canvas;
    window.qaReceiptPrint=[];window.qaReceiptFailed=false;
    window.html2canvas=(el,opts)=>{
      if(el.closest('.cn-receipt-print')){
        if(!qaReceiptFailed){qaReceiptFailed=true;throw Error('mock rendering failure');}
        qaReceiptPrint.push({text:el.innerText,images:[...el.querySelectorAll('img')].map(i=>i.getAttribute('src'))});
      }
      return original(el,opts);
    };
  },{capture:true,once:true}));
  await signGuest(guest,link);
  await guest.locator('[data-cn-receipt-retry]').waitFor({state:'visible'});
  assert.match(await guest.locator('[data-cn-guest-status]').innerText(),/^已安全回傳/);
  assert.match(await guest.locator('[data-cn-receipt-status]').innerText(),/已回傳成功.*不會再次送出/);
  assert.equal(await guest.locator('[data-cn-receipt-download]').isVisible(),false);
  const putCount=()=>state.calls.filter(x=>x[0]==='PUT'&&x[1].endsWith('/return.json')).length;
  assert.equal(putCount(),1);
  const automatic=guest.waitForEvent('download');
  await guest.locator('[data-cn-receipt-retry]').click();
  const download=guest.locator('[data-cn-receipt-download]');await download.waitFor({state:'visible',timeout:30000});
  const autoResult=await automatic;assert.match(autoResult.suggestedFilename(),/回簽副本\.pdf$/);
  assert.match(await guest.locator('[data-cn-receipt-status]').innerText(),/確認下載是否完成/);
  assert.equal(putCount(),1);
  const rendered=await guest.evaluate(()=>qaReceiptPrint);
  assert.ok(rendered.length>=1);
  const combined=rendered.map(p=>p.text).join('\n');
  for(const str of ['回簽副本／待告知人核對歸檔（非正式核備）','指定工程測試','代表人陳工','現場危害','防護措施','緊急撤離','承攬商代表人／代理人簽名'])assert.ok(combined.includes(str),str);
  assert.ok(!combined.includes(id));assert.ok(!combined.includes(link.split('#n=')[1]));
  assert.ok(rendered.every(p=>p.text.includes('非正式核備')));
  const record=[...state.sessions.values()][0].return,key=link.split('#n=')[1];
  const plain=await host.evaluate(({record,key})=>e2eeDecryptJson(record.iv,record.ct,key),{record,key});
  assert.deepEqual(rendered.flatMap(p=>p.images),[plain.ink]);
  assert.notEqual(plain.ink,issuer);
  const bytes=Buffer.from(await guest.evaluate(async()=>Array.from(new Uint8Array(await(await fetch(document.querySelector('[data-cn-receipt-download]').href)).arrayBuffer()))));
  assert.equal(bytes.subarray(0,5).toString(),'%PDF-');
  const box=/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(bytes.toString('latin1'));assert.ok(box);assert.ok(Math.abs(Number(box[1])-595.28)<.1);assert.ok(Math.abs(Number(box[2])-841.89)<.1);
  assert.equal(bytes.includes(Buffer.from(key)),false);
  assert.equal(bytes.includes(Buffer.from(id)),false);
  await guest.locator('[data-cn-receipt-preview]').click();
  const receiptPreview=guest.locator('dialog.work-paper-preview-dialog[open]');
  await receiptPreview.locator('.work-live-paper').first().waitFor();
  assert.match(await receiptPreview.locator('.work-live-pages').innerText(),/非正式核備/);
  assert.deepEqual(await receiptPreview.locator('.work-live-pages img').evaluateAll(img=>img.map(x=>x.getAttribute('src'))),[plain.ink]);
  assert.equal(putCount(),1);assert.equal((await guest.evaluate(()=>qaReceiptPrint)).length,rendered.length);
  await receiptPreview.getByRole('button',{name:'關閉',exact:true}).click();
  const wait=guest.waitForEvent('download');await download.click();const result=await wait;
  assert.match(result.suggestedFilename(),/回簽副本\.pdf$/);
  assert.equal(putCount(),1);
  // Duplicate rejected by server must never get a receipt, even with a valid signature.
  const duplicate=await page(true);await signGuest(duplicate,link);
  await duplicate.waitForFunction(()=>document.querySelector('[data-cn-guest-status]').textContent.includes('尚未確認回傳'));
  assert.equal(await duplicate.locator('[data-cn-receipt-download]').count(),0);
});

test('explicit encrypted host recovery across isolated browser contexts rejects tamper, wrong scope/version, missing/revoked/expired tickets and retains actual guest signature',async t=>{
 const {host,page,state,id,hydrate}=await fixture(t),{modal,link}=await openQr(host);
 const rawKey=new URL(link).hash.slice(3);
 const savedOriginal=await host.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('safesite-cn-qr-v1:')).map(k=>JSON.parse(sessionStorage.getItem(k)))[0]);
 await modal.locator('[data-cn-export-area] summary').click();
 await modal.locator('[data-cn-export]').click();
 await modal.locator('[data-cn-export-code]').waitFor({state:'visible'});
 const code=await modal.locator('[data-cn-export-code]').inputValue();assert.match(code,/^[A-Za-z0-9_-]{43}$/);assert.notEqual(code,rawKey);
 const dl=host.waitForEvent('download');await modal.locator('[data-cn-download-recovery]').click();const d=await dl;
 const buffer=fs.readFileSync(await d.path()),encrypted=JSON.parse(buffer.toString());
 assert.deepEqual(Object.keys(encrypted).sort(),['ct','iv','kind']);
 for(const secret of [rawKey,code,id,'qr-site','代表人陳工','ownerUid'])assert.equal(buffer.toString().includes(secret),false);
 assert.equal(await host.evaluate(code=>JSON.stringify(Object.entries(localStorage)).includes(code)||JSON.stringify(Object.entries(sessionStorage)).includes(code),code),false);
 const original=await host.evaluate(id=>qaQrRows.get(id),id);
 const route=[...state.sessions.keys()][0],initialBrief={...state.sessions.get(route).brief};
 const replacement=await page(false);await replacement.goto(url);await replacement.waitForFunction(()=>window.currentMeeting);await hydrate(replacement,original);
 assert.equal(await replacement.evaluate(()=>Object.keys(sessionStorage).some(k=>k.startsWith('safesite-cn-qr-v1:'))),false);
 await replacement.getByRole('button',{name:'QR 遠端回簽',exact:true}).click();
 const m=replacement.getByRole('dialog',{name:'承攬商告知 QR 回簽'});await m.locator('[data-cn-recover]').waitFor();
 const writes=()=>state.calls.filter(x=>x[0]==='PUT').length;
 const before=writes();assert.equal(before,1);
 const file=async obj=>m.locator('[data-cn-recovery-file]').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(obj))});
 const attempt=async(obj,c)=>{
   await file(obj);await m.locator('[data-cn-recovery-code]').fill(c);await m.locator('[data-cn-recover]').click();
 };
 const deny=async(obj,c,pattern)=>{
   await attempt(obj,c);await replacement.waitForFunction(()=>document.querySelector('[data-cn-recovery-error]')?.textContent);
   assert.match(await m.locator('[data-cn-recovery-error]').innerText(),pattern);
   assert.equal(writes(),before);assert.equal(await m.locator('[data-cn-link]').count(),0);
   assert.equal(await replacement.evaluate(()=>Object.keys(sessionStorage).some(k=>k.startsWith('safesite-cn-qr-v1:'))),false);
 };
 await deny(encrypted,'A'.repeat(43),/解密|格式/);
 const tampered={...encrypted,ct:(encrypted.ct[0]==='A'?'B':'A')+encrypted.ct.slice(1)};
 await deny(tampered,code,/解密/);
 // Authenticated envelope is not itself an authorization proof.
 const verified=await host.evaluate(({encrypted,code})=>unsealNoticeRecovery(encrypted,code),{encrypted,code});
 for(const field of ['ownerUid','projectId','id']){
   const forged=await host.evaluate(async({verified,field,code})=>{
     const t={...verified,[field]:field==='id'?'CN-'+'b'.repeat(32):'another'};
     const sealed=await e2eeEncryptJson(t,code);return {kind:NOTICE_RECOVERY_KIND,iv:sealed.iv,ct:sealed.ct};
   },{verified,field,code});
   await deny(forged,code,/不屬於/);
 }
 await replacement.evaluate(id=>{const r=qaQrRows.get(id);qaQrRows.set(id,{...r,updatedAt:r.updatedAt+1,task:'異動'});},id);
 await deny(encrypted,code,/已變更/);
 await replacement.evaluate(row=>qaQrRows.set(row.id,row),original);
 state.sessions.delete(route);await deny(encrypted,code,/未確認|遺失|不符/);state.sessions.set(route,{brief:{...initialBrief}});
 state.sessions.get(route).brief={...initialBrief,ownerUid:'other'};await deny(encrypted,code,/不符/);
 state.sessions.get(route).brief={ownerUid:'pm',revision:initialBrief.revision,expiresAt:initialBrief.expiresAt,closed:true};
 await deny(encrypted,code,/已作廢|不符/);state.sessions.get(route).brief={...initialBrief};
 state.serverNow=initialBrief.expiresAt+1;await deny(encrypted,code,/未確認|已失效/);delete state.serverNow;
 // Prior recipient actually returns through the original link, not a second ticket.
 const guest=await page(true);await signGuest(guest,link);await guest.waitForFunction(()=>document.querySelector('[data-cn-guest-status]').textContent.startsWith('已安全回傳'));
 const putsAfterGuest=writes();assert.equal(putsAfterGuest,before+1);
 await attempt(encrypted,code);await m.locator('[data-cn-link]').waitFor({state:'visible'});
 assert.equal(await m.locator('[data-cn-link]').inputValue(),link);assert.equal(writes(),putsAfterGuest);
 const installed=await replacement.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('safesite-cn-qr-v1:')).map(k=>JSON.parse(sessionStorage.getItem(k)))[0]);
 assert.equal(installed.key,rawKey);assert.equal(installed.expiresAt,savedOriginal.expiresAt);assert.equal(installed.recovered,true);
 assert.ok(state.calls.some(x=>x[2]==='guest-token'&&x[0]==='GET'));
 // Reopened recovered key cannot republish if its server route disappears.
 await m.getByRole('button',{name:'關閉視窗'}).click();
 const originalSession=state.sessions.get(route);state.sessions.delete(route);
 await replacement.getByRole('button',{name:'QR 遠端回簽',exact:true}).click();
 await replacement.waitForFunction(()=>document.querySelector('[data-cn-host-status]')?.textContent.includes('不會建立替代連結'));
 assert.equal(writes(),putsAfterGuest);assert.equal(await m.locator('[data-cn-link]').count(),0);
 await m.getByRole('button',{name:'關閉視窗'}).click();state.sessions.set(route,originalSession);
 const restored=await openQr(replacement);assert.equal(restored.link,link);
 await restored.modal.getByRole('button',{name:'確認收到回簽'}).click();
 await restored.modal.locator('[data-cn-accept]').waitFor();
 assert.equal(await replacement.evaluate(()=>qaQrWrites.length),0);
 await restored.modal.locator('[data-cn-accept-check]').check();await restored.modal.locator('[data-cn-accept]').click();
 await replacement.waitForFunction(()=>qaQrWrites.length===1);
 assert.equal(await replacement.evaluate(id=>qaQrRows.get(id).status,id),'signed');
 assert.equal(state.sessions.get(route).brief.closed,true);
});
