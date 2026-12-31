const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const helper=fs.readFileSync(path.resolve(__dirname,'../src/plan-emergency-diagram.js'),'utf8');
const fieldCss=fs.readFileSync(path.resolve(__dirname,'../src/field.css'),'utf8');
test('Emergency diagram opt-in preserves notes, restores draft and import, validates actual fields and renders bounded A4',async()=>{
  const browser=await chromium.launch({...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{})});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:960}});
    await page.setContent('<!doctype html><html><head></head><body><form><label>緊急應變 <textarea name="emergency" maxlength="650" required></textarea></label><button type="submit">送審</button></form></body></html>');
    await page.addStyleTag({content:'*,::before,::after{box-sizing:border-box}\n'+fieldCss});
    await page.addScriptTag({content:'function escapeHtml(v){return String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll("\\"","&quot;").replaceAll("\'","&#39;")}\n'+helper});
    await page.evaluate(()=>{
      const f=document.querySelector('form');f.elements.emergency.value='原有緊急應變說明\n第二行';
      bindPlanEmergencyDiagram(f);window.events=0;f.elements.emergency.addEventListener('input',()=>window.events++);
    });
    assert.equal(await page.locator('[name=emergency]').inputValue(),'原有緊急應變說明\n第二行');
    assert.equal(await page.locator('[data-plan-emergency-controls]').isVisible(),false);
    await page.locator('[data-plan-emergency-toggle]').click();
    assert.equal(await page.locator('[data-plan-emergency-manual]').inputValue(),'原有緊急應變說明\n第二行');
    assert.equal(await page.locator('[name=emergency]').isVisible(),false);
    assert.equal(await page.evaluate(()=>document.querySelector('form').checkValidity()),false);
    await page.locator('[data-plan-emergency-field=site]').fill('現場王主任 0900測試');
    await page.locator('[data-plan-emergency-field=rescue]').fill('救援小組確認後協助');
    await page.locator('[data-plan-emergency-field=route]').fill('集合點、救護車動線');
    await page.locator('[data-plan-emergency-field=branch]').fill('設備、人員、事件分別處置');
    await page.locator('[data-plan-emergency-field=follow]').fill('調查改善後回報');
    assert.equal(await page.evaluate(()=>document.querySelector('form').checkValidity()),true);
    const saved=await page.locator('[name=emergency]').inputValue();
    assert.match(saved,/現場王主任 0900測試/);assert.match(saved,/原有緊急應變說明/);
    assert.ok(saved.length<=650);
    assert.ok(await page.evaluate(()=>window.events)>=6);
    const diagram=await page.evaluate(()=>planEmergencyDiagramRows({emergency:document.querySelector('[name=emergency]').value}).join(''));
    assert.match(diagram,/八小時內向轄區勞動檢查機構通報/);
    assert.match(diagram,/現場王主任/);
    assert.match(diagram,/第二行/);
    // Source reuse writes the original field and fires input; old generated
    // values must disappear without changing the imported manual text.
    await page.evaluate(()=>{const raw=document.querySelector('[name=emergency]');raw.value='來源手動緊急應變說明';raw.dispatchEvent(new Event('input',{bubbles:true}));});
    assert.equal(await page.locator('[data-plan-emergency-controls]').isVisible(),false);
    assert.equal(await page.locator('[name=emergency]').inputValue(),'來源手動緊急應變說明');
    await page.evaluate(text=>{const raw=document.querySelector('[name=emergency]');raw.value=text;raw.dispatchEvent(new Event('input',{bubbles:true}));},saved);
    assert.equal(await page.locator('[data-plan-emergency-field=site]').inputValue(),'現場王主任 0900測試');
    page.on('dialog',dialog=>dialog.accept());
    await page.locator('[data-plan-emergency-toggle]').click();
    assert.equal(await page.locator('[name=emergency]').inputValue(),'原有緊急應變說明\n第二行');
    // Render max-length fields in the same-width CSS print shell.
    const result=await page.evaluate(()=>{
      const value=planEmergencySerialize('',Object.fromEntries(PLAN_EMERGENCY_FIELDS.map(([key,,n])=>[key,'測'.repeat(n)])));
      const sample=document.createElement('div');sample.className='plan-print';
      sample.innerHTML='<section><article class="permit-sheet">'+planEmergencyDiagramRows({emergency:value}).join('')+'</article></section>';
      document.body.append(sample);
      const el=sample.querySelector('[data-plan-emergency-diagram]'),rect=el.getBoundingClientRect();
      return {width:rect.width,height:rect.height,valueLength:value.length,escaped:planEmergencyDiagramRows({emergency:'原文 <img src=x onerror=alert(1)>'}).join('').includes('&lt;img')};
    });
    assert.ok(result.valueLength<=650);assert.ok(result.width>650&&result.width<720,JSON.stringify(result));
    assert.ok(result.height<850,JSON.stringify(result));assert.ok(result.escaped);
  }finally{await browser.close();}
});

test('trade-specific emergency scenarios are opt-in, editable and selected by actual plan type, with required real resources and legacy compatibility',async()=>{
  const browser=await chromium.launch({...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{})});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:960}});
    await page.setContent('<!doctype html><form><label>緊急應變 <textarea name="emergency" maxlength="1800" required></textarea></label><button type="submit">送審</button></form>');
    await page.addScriptTag({content:'function escapeHtml(v){return String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll("\\"","&quot;").replaceAll("\'","&#39;")}\n'+helper});
    const cases=await page.evaluate(()=>{
      const types=['lifting','confined','height','hotwork','panel-loto','excavation','moving'];
      const presets=[{id:'tower-crane',group:'fall'},{id:'deep-excavation',group:'collapse'},{id:'tall-scaffold',group:'collapse'},{id:'petrochemical-turnaround',group:'fire'},{id:'confined-sewer',group:'confined'},{id:'film-water',group:'water'}];
      return {types:types.map(x=>planEmergencyTemplate(x)),mixed:planEmergencyTemplate('article213',presets),legacy:planEmergencyParse(planEmergencySerialize('原文',Object.fromEntries(PLAN_EMERGENCY_FIELDS.map(([k])=>[k,'']))))};
    });
    assert.equal(cases.types.length,7);assert.equal(new Set(cases.types.map(x=>x.title)).size,7);
    assert.ok(cases.types.every(x=>x.prompts.length>=3));
    assert.match(cases.mixed.prompts.join(' '),/落水/);assert.match(cases.mixed.prompts.join(' '),/受困/);assert.match(cases.mixed.prompts.join(' '),/吊物墜落/);
    assert.ok(cases.mixed.prompts.join('；').length<=600);
    assert.equal(cases.legacy.version,1);assert.equal(cases.legacy.manual,'原文');
    await page.evaluate(()=>{const form=document.querySelector('form');form.elements.emergency.value='原先救援備註';bindPlanEmergencyDiagram(form,'confined');});
    assert.equal(await page.locator('[name=emergency]').inputValue(),'原先救援備註');
    assert.match(await page.locator('[data-plan-emergency-editor]').innerText(),/局限空間作業/);
    await page.locator('[data-plan-emergency-toggle]').click();
    const scenario=page.locator('[data-plan-emergency-field=scenario]');
    const resources=page.locator('[data-plan-emergency-field=resources]');
    assert.match(await scenario.inputValue(),/禁止未受訓者擅入/);
    assert.doesNotMatch(await scenario.inputValue(),/吊物墜落/);
    for(const key of ['site','owner','rescue','route','branch','follow','resources'])assert.equal(await page.locator('[data-plan-emergency-field='+key+']').inputValue(),'');
    assert.equal(await page.evaluate(()=>document.querySelector('form').checkValidity()),false);
    await scenario.fill('現場核對修改：人員受困須啟動救援及隔離');
    await resources.fill('示範：現場支援及演練安排待權責人員確認');
    assert.match(await page.locator('[name=emergency]').inputValue(),/現場核對修改/);
    assert.match(await page.locator('[name=emergency]').inputValue(),/原先救援備註/);
    const data=await page.evaluate(()=>{let raw=document.querySelector('[name=emergency]').value;let parsed=planEmergencyParse(raw);let valid=true;try{validatePlanEmergencyTemplate(raw)}catch{valid=false;}return {parsed,valid,html:planEmergencyDiagramRows({emergency:raw}).join('')};});
    assert.equal(data.parsed.version,2);assert.equal(data.valid,false);
    assert.match(data.html,/現場核對修改/);assert.match(data.html,/救援器材、支援及演練安排/);
    assert.match(data.html,/法定通報/);
    await page.locator('[data-plan-emergency-bank]').evaluate(el=>el.open=true);
    for(const box of await page.locator('[data-plan-emergency-prompt]').all())await box.uncheck();
    await page.locator('[data-plan-emergency-prompt="1"]').check();
    const dismiss=d=>d.dismiss();page.on('dialog',dismiss);
    await page.locator('[data-plan-emergency-apply]').click();
    page.off('dialog',dismiss);
    assert.equal(await scenario.inputValue(),'現場核對修改：人員受困須啟動救援及隔離');
    const accept=d=>d.accept();page.on('dialog',accept);
    await page.locator('[data-plan-emergency-apply]').click();
    page.off('dialog',accept);
    assert.match(await scenario.inputValue(),/禁止未受訓者擅入/);
    assert.doesNotMatch(await scenario.inputValue(),/監測警報/);
    assert.equal(await resources.inputValue(),'示範：現場支援及演練安排待權責人員確認');
    const saved=await page.locator('[name=emergency]').inputValue();
    await page.evaluate(text=>{const raw=document.querySelector('[name=emergency]');raw.value=text;raw.dispatchEvent(new Event('input',{bubbles:true}));},saved);
    assert.match(await scenario.inputValue(),/禁止未受訓者擅入/);
    const legacy=await page.evaluate(()=>planEmergencySerialize('舊表文字',Object.fromEntries(PLAN_EMERGENCY_FIELDS.map(([k])=>[k,'']))));
    await page.evaluate(text=>{const raw=document.querySelector('[name=emergency]');raw.value=text;raw.dispatchEvent(new Event('input',{bubbles:true}));},legacy);
    assert.equal(await scenario.isVisible(),false);assert.equal(await page.locator('[name=emergency]').inputValue(),legacy);
    assert.equal(await page.locator('[data-plan-emergency-manual]').inputValue(),'舊表文字');
  }finally{await browser.close();}
});
