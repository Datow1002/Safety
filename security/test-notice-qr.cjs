const {initializeTestEnvironment,assertSucceeds,assertFails}=require('@firebase/rules-unit-testing');
const {createMockUserToken}=require('@firebase/util');
const fs=require('node:fs');
const projectId=process.env.NOTICE_QR_TEST_PROJECT||'demo-safesite-security';
const port=Number(process.env.NOTICE_QR_TEST_PORT||9008);
const route='n1_'+'a'.repeat(64),route2='n1_'+'b'.repeat(64),route3='n1_'+'c'.repeat(64),route4='n1_'+'d'.repeat(64);
const host={uid:'host',provider:'google.com'},guest={uid:'guest',provider:'anonymous'},other={uid:'other',provider:'anonymous'};
const path=(r='brief',key=route)=>'notice_qr/'+key+'/'+r;
const revision='d'.repeat(64),expiry=Date.now()+1200000;
const brief={ownerUid:'host',revision,expiresAt:expiry,closed:false,iv:'ABCDEFGHIJKLMNOP',ct:'Y2lwaGVy'};
const response={guestUid:'guest',revision,iv:'ABCDEFGHIJKLMNOP',ct:'Y2lwaGVy'};
async function request(identity,endpoint,method='GET',body){
  const url=new URL('http://127.0.0.1:'+port+'/'+endpoint+'.json');url.searchParams.set('ns',projectId);
  if(identity)url.searchParams.set('auth',createMockUserToken({sub:identity.uid,user_id:identity.uid,firebase:{sign_in_provider:identity.provider}},projectId));
  const r=await fetch(url,{method,headers:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(5000)});
  if(!r.ok){const e=new Error('PERMISSION_DENIED: '+await r.text());e.code='PERMISSION_DENIED';throw e;}
  return r.json();
}
(async()=>{
  const env=await initializeTestEnvironment({projectId,database:{host:'127.0.0.1',port,rules:fs.readFileSync(__dirname+'/database.rules.json','utf8')}});
  let count=0;
  const ok=async(label,p)=>{await assertSucceeds(p);console.log('PASS allow',label);count++;};
  const no=async(label,p)=>{await assertFails(p);console.log('PASS deny',label);count++;};
  try{
    await no('unauthenticated publish',request(null,path(),'PUT',brief));
    await no('anonymous account publish',request(guest,path(),'PUT',{...brief,ownerUid:'guest'}));
    await no('spoof host',request(host,path(),'PUT',{...brief,ownerUid:'other'}));
    await no('excess lifetime',request(host,path(),'PUT',{...brief,expiresAt:Date.now()+72*60*60*1000+6*60*1000}));
    await no('extra plaintext field',request(host,path(),'PUT',{...brief,recipientName:'secret'}));
    await ok('Google owner publishes unique encrypted brief',request(host,path(),'PUT',brief));
    await no('enumerate sessions',request(guest,'notice_qr'));
    await no('enumerate session branches',request(guest,'notice_qr/'+route));
    await no('unauthenticated exact route',request(null,path()));
    await ok('authenticated guest exact route ciphertext',request(guest,path()));
    await no('host changes content',request(host,path(),'PATCH',{ct:'dGFtcGVy'}));
    await no('guest changes content',request(guest,path(),'PATCH',{ct:'dGFtcGVy'}));
    await no('guest closes session',request(guest,path(),'PUT',{ownerUid:'host',revision,expiresAt:expiry,closed:true}));
    await no('signature without existing brief',request(guest,path('return',route2),'PUT',response));
    await no('signature wrong revision',request(guest,path('return'),'PUT',{...response,revision:'e'.repeat(64)}));
    await no('signature guest impersonation',request(other,path('return'),'PUT',response));
    await no('anonymous unauthenticated signature',request(null,path('return'),'PUT',response));
    await no('host submitting to own slot',request(host,path('return'),'PUT',{...response,guestUid:'host'}));
    await no('signature plaintext extra field',request(guest,path('return'),'PUT',{...response,name:'someone'}));
    await ok('one-time guest response',request(guest,path('return'),'PUT',response));
    await no('guest reads response',request(guest,path('return')));
    await no('outsider reads response',request(other,path('return')));
    await ok('owner reads response',request(host,path('return')));
    await no('duplicate guest writes',request(guest,path('return'),'PUT',response));
    await no('different guest writes second response',request(other,path('return'),'PUT',{...response,guestUid:'other'}));
    await no('guest deletes response',request(guest,path('return'),'DELETE'));
    await no('owner deletes before close',request(host,path('return'),'DELETE'));
    await no('owner deletes live brief',request(host,path(),'DELETE'));
    const tombstone={ownerUid:'host',revision,expiresAt:expiry,closed:true};
    await ok('owner closes irreversibly deleting brief ciphertext',request(host,path(),'PUT',tombstone));
    await no('guest reads closed brief',request(guest,path()));
    await no('reopen closed session',request(host,path(),'PUT',brief));
    await ok('owner cleanup',request(host,path('return'),'DELETE'));
    await no('late guest after cleanup',request(guest,path('return'),'PUT',response));
    await no('owner removes revocation marker',request(host,path(),'DELETE'));
    // 72-hour issuance is accepted; existing expirations are immutable and revocation remains permanent.
    const longBrief={...brief,expiresAt:Date.now()+72*60*60*1000};
    await ok('72-hour encrypted notice creation',request(host,path('brief',route4),'PUT',longBrief));
    await ok('guest reads three-day link',request(guest,path('brief',route4)));
    await no('owner cannot extend existing expiry',request(host,path('brief',route4),'PATCH',{expiresAt:longBrief.expiresAt+60000}));
    await no('owner cannot alter expiry while revoking',request(host,path('brief',route4),'PUT',{ownerUid:'host',revision,expiresAt:longBrief.expiresAt+60000,closed:true}));
    await ok('one return on long-lived link',request(guest,path('return',route4),'PUT',response));
    await no('duplicate return on long-lived link',request(other,path('return',route4),'PUT',{...response,guestUid:'other'}));
    await ok('revoke three-day link early',request(host,path('brief',route4),'PUT',{ownerUid:'host',revision,expiresAt:longBrief.expiresAt,closed:true}));
    await no('revoked three-day link cannot be accessed',request(guest,path('brief',route4)));
    await ok('owner cleans encrypted response',request(host,path('return',route4),'DELETE'));
    // Verify server time on a short-lived session without privileged seed writes.
    await ok('short-lived session',request(host,path('brief',route3),'PUT',{...brief,expiresAt:Date.now()+800}));
    await new Promise(resolve=>setTimeout(resolve,1100));
    await no('notice owner cannot enumerate TBM path',request(host,'tbm_briefs'));
    await no('notice route cannot create TBM signature',request(guest,'tbm_sigs/'+route+'/anything','PUT',{...response,id:'anything',docNo:'notice',uploadedAt:Date.now(),e2ee:'aes-gcm-v1'}));
    await no('expired guest read',request(guest,path('brief',route3)));
    await no('expired guest sign',request(guest,path('return',route3),'PUT',response));
    await ok('owner can read expired metadata to purge',request(host,path('brief',route3)));
    console.log('NOTICE QR RULE ASSERTIONS:',count);
  }finally{await env.cleanup();}
})().catch(e=>{console.error(e);process.exitCode=1});
