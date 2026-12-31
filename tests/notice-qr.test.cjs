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
        if(part==='brief'&&(host&&brief||brief&&!brief.closed&&brief.expiresAt>Date.now()))return response(brief);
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
  await host.evaluate(({id,issuer})=>{
    const project={id:'qr-site',code:'QA-QR',name:'送審廠房',client:'測試業主',pmEmail:'lead@example.test',contractors:['指定承攬商']},user={uid:'pm',email:project.pmEmail,name:'告知人王工'};
    const row={id,kind:CONTRACTOR_NOTICE_KIND,type:CONTRACTOR_NOTICE_TYPE,status:'waiting-recipient',project:project.name,projectCode:project.code,previousId:'',author:user.uid,submittedBy:user.email,submittedAt:'2026-12-30T12:00:00+08:00',updatedAt:Date.now()-50,
      task:'指定工程測試',location:'A區',issuerCompany:'交付方',issuerName:user.name,issuerRole:'工程師',contractor:'指定承攬商',recipientName:'代表人陳工',recipientRole:'承攬人代表人',method:'書面／電子文件',contractDate:'2026-12-30',noticeDate:'2026-12-30',noticeTime:'08:00',startDate:'2027-01-01',startTime:'08:00',scope:'工作範圍',environment:'工作環境',assessmentRef:'測試風險評估',hazards:'現場危害',controls:'防護措施',followup:'後續查核',emergency:'緊急撤離',issuerInk:issuer,recipientInk:'',confirmed:false};
    window.qaQrRows=new Map([[id,row]]);window.qaQrWrites=[];
    const root={get:async()=>({exists:true,data:()=>project}),collection:()=>({doc:docId=>({id:docId,get:async()=>({exists:qaQrRows.has(docId),data:()=>qaQrRows.get(docId),metadata:{fromCache:false,hasPendingWrites:false}})}),where:()=>({get:async()=>({docs:[]})})})};
    firebase={apps:[{}],firestore:()=>({collection:()=>({doc:()=>root}),runTransaction:async fn=>fn({get:ref=>ref.get(),set:(ref,data)=>{qaQrWrites.push({...data});qaQrRows.set(ref.id,data);}})})};
    Object.assign(enterpriseState,{plan:'enterprise',user,projects:[project],selectedProjectId:project.id,plans:[row]});
    window.relayIdentity=async(host,expected)=>({uid:'pm',token:'host-token'});
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.qaCopied=text;}}});
    Object.defineProperty(navigator,'share',{value:async data=>{window.qaShared=data;},configurable:true});
    switchTab(5);setEnterpriseSubTab('notices');window.qaMeetingBefore=JSON.stringify(currentMeeting);
  },{id,issuer});
  return {host,page,state,id,issuer};
}
async function openQr(host){
  await host.getByRole('button',{name:'QR 遠端回簽',exact:true}).click();
  const modal=host.getByRole('dialog',{name:'承攬商告知 QR 回簽'});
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
  await target.scrollIntoViewIfNeeded();
  const r=await target.boundingBox();
  await guest.mouse.move(r.x+r.width*.2,r.y+r.height*.2);await guest.mouse.down();
  await guest.mouse.move(r.x+r.width*.7,r.y+r.height*.8,{steps:10});await guest.mouse.up();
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
  const guest=await page(true);await signGuest(guest,link);
  await guest.waitForFunction(()=>document.querySelector('[data-cn-guest-status]').textContent.startsWith('已安全回傳'));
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
  await host.evaluate(()=>{window.qaRealNow=Date.now;Date.now=()=>qaRealNow()+31*60*1000;});
  await modal.getByRole('button',{name:'一鍵複製回簽連結'}).click();
  assert.equal(await modal.locator('[data-cn-linkarea]').isVisible(),false);
  assert.match(await modal.locator('[data-cn-host-status]').innerText(),/已到期/);
  assert.equal(await host.evaluate(()=>qaQrRows.values().next().value.status),'waiting-recipient');
  assert.equal(await host.evaluate(()=>qaQrWrites.length),0);
  await host.evaluate(()=>{Date.now=qaRealNow;});
});
