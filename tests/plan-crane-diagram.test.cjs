const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const vm=require('node:vm');
const source=name=>fs.readFileSync(path.join(__dirname,'..','src',name),'utf8');
function api(){
  const context=vm.createContext({escapeHtml:value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch])});
  vm.runInContext(source('permits.js')+'\n'+source('plan-crane-diagram.js')+'\nthis.qa={isPlanCranePlanningDetail,planCranePlanningDetails,planCranePlanningGroups,planCraneDiagramRows,workTransportInitial,PERMIT_TYPES};',context);
  return context.qa;
}
const machine=id=>({section:'machines',id,key:'name',label:id+'｜機具名稱／識別',value:'測試吊車 '+id});
function card(id,values){
  return {dataset:{planCraneMachine:id},querySelector(selector){
    const key=/data-plan-crane-input="([^"]+)"/.exec(selector)?.[1];
    return key?{value:values[key]||''}:null;
  }};
}
const form=(...cards)=>({querySelectorAll:()=>cards});

test('crane supplemental rows preserve safe partial drafts and scope per existing machine',()=>{
  const a=api(),base=[machine('M01'),machine('M02')];
  const f=form(card('M01',{tonnage:'50',scope:'A區設備確認',radius:'12.5'}),card('M02',{tonnage:'',scope:''}),card('M03',{tonnage:'100',scope:'已移除'}));
  const extras=a.planCranePlanningDetails(f,base,false);
  assert.equal(extras.length,10);
  assert.ok(extras.every(a.isPlanCranePlanningDetail));
  assert.ok(extras.every(row=>row.id!=='M03'));
  assert.equal(extras.find(r=>r.id==='M02'&&r.key==='cranePlanningTonnageV1').value,'');
  const draft=a.planCranePlanningGroups([...base,...extras]);
  assert.equal(draft.get('M01').radius,'12.5');
  assert.equal(draft.get('M02').scope,'');
  assert.throws(()=>a.planCranePlanningDetails(f,base,true),/M02/);
  assert.throws(()=>a.planCranePlanningDetails(form(card('M01',{tonnage:'0',scope:'施工'})),base,true),/M01/);
  const ok=a.planCranePlanningDetails(form(card('M01',{tonnage:'50',scope:'A區'})),base,true);
  assert.equal(ok.length,5);
  assert.ok(!base.some(a.isPlanCranePlanningDetail),'original machine details unchanged');
});
test('conceptual crane print is isolated from actual work transport capacity, escaped and explicitly non-scale',()=>{
  const a=api(),labels=a.PERMIT_TYPES.lifting.fields,base=[machine('M01'),
    {section:'machines',id:'M01',key:labels[2],label:'機具實際型式',value:'實際型式 X'},
    {section:'cargo',id:'L01',key:'name',label:'吊物',value:'設備'},
    {section:'operations',id:'W01',key:'name',label:'工況',value:'試驗'},
    {section:'operations',id:'W01',key:'machineRef',ref:'M01',value:'M01'},
    {section:'operations',id:'W01',key:'cargoRef',ref:'L01',qty:'1',value:'L01'},
    {section:'operations',id:'W01',key:labels[3],label:'作業半徑',value:'8'},
    {section:'operations',id:'W01',key:labels[5],label:'該工況額定荷重',value:'1650'}
  ];
  const extras=a.planCranePlanningDetails(form(card('M01',{tonnage:'50',scope:'A區 <img src=x onerror=1>',radius:'12.5',height:'14'})),base,true);
  const details=[...base,...extras];
  const rows=a.planCraneDiagramRows({type:'lifting',details});
  assert.equal(rows.length,1);
  assert.match(rows[0],/非比例/);
  assert.match(rows[0],/非機型荷重/);
  assert.match(rows[0],/原廠荷重表/);
  assert.match(rows[0],/50 t/);
  assert.match(rows[0],/12\.5 m/);
  assert.match(rows[0],/14 m/);
  assert.match(rows[0],/&lt;img src=x onerror=1&gt;/);
  assert.doesNotMatch(rows[0],/<img src=x/);
  assert.doesNotMatch(rows[0],/1650/);
  assert.equal(a.planCraneDiagramRows({type:'moving',details}).length,0);
  assert.equal(a.planCraneDiagramRows({type:'lifting',details:base}).length,0);
  const reconstructed=a.workTransportInitial('lifting',labels,details);
  assert.equal(reconstructed.operations[0].values[labels[3]],'8');
  assert.equal(reconstructed.operations[0].values[labels[5]],'1650');
  assert.equal(reconstructed.machines[0].values[labels[2]],'實際型式 X');
  assert.equal(reconstructed.machines[0].values.cranePlanningTonnageV1,'50');
});
