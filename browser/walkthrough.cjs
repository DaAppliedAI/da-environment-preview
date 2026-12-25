// Optional end-to-end check. Uses a temporary profile and the extracted file.
const {chromium}=require('playwright');
const {mkdtempSync,mkdirSync}=require('node:fs');
const {join,resolve}=require('node:path');
const {tmpdir}=require('node:os');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const profile=mkdtempSync(join(tmpdir(),'da-walk-'));
const shots=process.env.DA_SHOTS||profile;
mkdirSync(shots,{recursive:true});
const url=pathToFileURL(resolve(process.argv[2]||'dist/index.html')).href;
const errors=[];
let b,p;
const start=async()=>{
  b=await chromium.launchPersistentContext(profile,{headless:true,ignoreDefaultArgs:['--disable-dev-shm-usage'],executablePath:process.env.CHROME||undefined,timeout:110000,viewport:{width:1440,height:900}});
  p=b.pages()[0];p.setDefaultTimeout(6000);
  p.on('pageerror',e=>{console.error(e.message);errors.push(e.message)});
  p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('Unexpected network request')});
  await p.goto(url);await p.locator('main').waitFor();
};
const shot=async name=>{
  // Let responsive <picture> sources settle before decoding the selected image.
  await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await p.waitForFunction(()=>[...document.images].every(img=>img.complete&&img.naturalWidth>0));
  await p.evaluate(async()=>{await document.fonts.ready; await Promise.all([...document.images].map(img=>img.decode()))});
  for(const f of p.frames().slice(1)) {
    const ok=await f.evaluate(async()=>{
      await Promise.all([...document.images].map(img=>img.decode()));
      return [...document.images].some(img=>img.naturalWidth>0);
    });
    assert.ok(ok,'Editor tile was missing at '+name);
  }
  assert.ok(await p.evaluate(()=>{
    const host=document.querySelector('main');
    if(!host)return true;
    const style=getComputedStyle(host);
    return parseFloat(style.paddingTop)>=24 && parseFloat(style.paddingInlineStart)>=20;
  }), 'Missing host insets at '+name);
  await p.screenshot({path:join(shots,name+'.png')});
  assert.ok(await p.evaluate(()=>[document.documentElement,document.querySelector('main')].every(e=>!e||e.scrollWidth<=e.clientWidth+1)),'Width '+name);
};
const click=selector=>p.locator(selector).first().click();
const add=async id=>{
  await click('nav a[href="#discover"]');
  await click('.poster[href="#discover/'+id+'"]');
  if(id==='daslides'){
    await click('details:first-of-type summary');await shot('02-detail');
  }
  await click('[data-add="'+id+'"]');
  await p.locator('nav a[href="#'+id+'"]').waitFor();
  assert.equal(await p.locator('nav').count(),1);
};
const frame=()=>p.frameLocator('iframe');
const notes=()=>frame().getByRole('textbox',{name:'Speaker notes',exact:true});
const saved=async text=>p.waitForFunction(t=>Object.values(localStorage).some(v=>v.includes(t)),text,{timeout:5000});
const files=()=>p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('da.environment/1/file/')).map(k=>JSON.parse(localStorage[k])));
const cue='Ask which beds get the morning sun.';
(async()=>{
  try{
    await start();
    await shot('01-discover');
    await add('daslides');
    assert.equal(await p.locator('aside').count(),0);
    assert.equal(await p.locator('nav a[href="#dadesk"]').count(),0);
    await shot('03-slides');
    await click('[data-example="daslides"]');await notes().fill(cue);await notes().blur();await saved(cue);
    await shot('04-edit');
    const before=(await files())[0],id=before.id;
    console.log('Slides alone saved',id,before.data.revision);
    await b.close();await start();
    const slideLink='a[href="#daslides/'+id+'"]';
    await click('nav a[href="#daslides"]');await click(slideLink);
    assert.equal(await notes().inputValue(),cue);
    console.log('Profile restart preserved cue');
    await add('dadesk');await shot('05-desk');
    await click(slideLink);assert.equal(await notes().inputValue(),cue);
    await click('nav a[href="#settings"]');await click('[data-remove="dadesk"]');
    await click('nav a[href="#daslides"]');await click(slideLink);
    assert.equal(await notes().inputValue(),cue);
    assert.deepEqual(await files(),[before]);
    console.log('Desk opened same ID and data. Removal preserved both.');
    await add('dadocs');await click('[data-example="dadocs"]');
    await frame().getByText('Plants need water.',{exact:false}).last().dblclick();
    await frame().locator('[contenteditable="true"]').first().waitFor();
    await p.keyboard.press('End');await p.keyboard.type(' Water on Sunday.');await saved('Water on Sunday.');
    await p.reload();await frame().getByText('Water on Sunday.',{exact:false}).last().waitFor();
    await shot('06-docs');console.log('Docs paragraph persisted');
    await add('dasheets');await click('[data-example="dasheets"]');
    const cell=(i,j=2)=>frame().locator('.ss-row').nth(i-1).locator('.ss-cell').nth(j-1);
    assert.equal(await cell(4).textContent(),'7');
    await cell(2).click();const input=frame().getByLabel('Formula bar');
    await input.fill('6');await input.press('Enter');
    await cell(4,5).filter({hasText:'62'}).waitFor();
    await p.reload();assert.equal(await cell(4).textContent(),'10');assert.equal(await cell(4,5).textContent(),'62');
    await shot('07-sheets');console.log('Sheets recalculated to 10 and 62');
    await add('dadesk');await shot('08-desk');
    await click('[data-kind="dasheets"]');await shot('09-filter');
    await click('[data-kind=""]');await click('[data-pin="'+id+'"]');await click('[data-tab="pinned"]');
    assert.equal(await p.locator('.file[data-filter]').count(),1);
    await click('[data-tab="recent"]');await click('.menu summary');await shot('10-create');
    await click('.menu [data-new="dasheets"]');await cell(1).waitFor();
    assert.equal((await cell(1).textContent()).trim(),'');
    assert.equal((await files()).length,4);
    await click('nav a[href="#settings"]');
    await p.getByRole('heading',{name:'Settings',exact:true}).waitFor();
    await p.locator('iframe').waitFor({state:'detached'});
    await shot('11-settings');
    await click('[data-remove="daslides"]');await add('daslides');await click(slideLink);
    assert.equal(await notes().inputValue(),cue);
    await click('nav a[href="#discover"]');
    const query=p.getByRole('searchbox');await query.fill('docs');
    assert.equal(await p.locator('article:visible').count(),1);
    await query.fill('');
    await p.emulateMedia({colorScheme:'dark'});await shot('12-dark');
    await p.setViewportSize({width:390,height:844});await shot('13-mobile');
    await click('.poster[href="#discover/daslides"]');
    await p.getByRole('heading',{name:'DaSlides',exact:true}).waitFor();
    await shot('14-mobile-detail');
    assert.deepEqual(errors,[]);
    console.log('PASS. Offline browser checks only.');
  }catch(e){
    console.error(e);
    if(p&&!p.isClosed()){
      console.error(p.url().split('#')[1],(await p.locator('body').innerText()).slice(0,250));
      await p.screenshot({path:join(shots,'failure.png')});
    }
    process.exitCode=1;
  }finally{await b?.close();}
})();
