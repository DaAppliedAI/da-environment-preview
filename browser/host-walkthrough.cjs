// Use synthetic data with the full and Slides-only builds. Requires Playwright.
const {chromium}=require('playwright');
const {mkdirSync,mkdtempSync}=require('node:fs');
const {join,resolve}=require('node:path');
const {tmpdir}=require('node:os');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const shots=process.env.DA_SHOTS||mkdtempSync(join(tmpdir(),'da-host-'));
mkdirSync(shots,{recursive:true});
const file=dir=>pathToFileURL(resolve(dir,'index.html')).href;
(async()=>{
  const browser=await chromium.launch({headless:true,timeout:115000,executablePath:process.env.CHROME});
  const problems=[];
  async function newProfile() {
    const p=await browser.newPage({viewport:{width:1440,height:900}});
    p.setDefaultTimeout(6000);
    p.on('pageerror',e=>problems.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))problems.push(r.url().slice(0,100));});
    return p;
  }
  let p=await newProfile();
  const action=(name,role='button')=>p.getByRole(role,{name,exact:true});
  const click=s=>p.locator(s).first().click();
  async function shot(name){
    if(name==='21-skill')await action('Add skill').waitFor();
    if(name==='20-skills')await p.locator('.subnav [aria-current][href="#discover/skills"]').waitFor();
    await p.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(x=>x.decode()));});
    await p.screenshot({path:join(shots,name+'.png')});
    assert.ok(await p.evaluate(()=>[document.documentElement,document.querySelector('main'),...document.querySelectorAll('dialog[open]')].every(x=>!x||x.scrollWidth<=x.clientWidth+1)),name+' overflows');
  }
  const allow=async()=>{await action('Connect').click();await action('Allow access').click();};
  const openSkill=()=>click('a[href="#skill/check-my-work"]');
  try{
    await p.goto(file('dist-daslides'));
    await p.locator('article').first().waitFor();
    assert.equal(await p.locator('article').count(),1);
    await click('.poster');await click('[data-add="daslides"]');await click('[data-example="daslides"]');
    await p.frameLocator('iframe').getByRole('textbox',{name:'Speaker notes',exact:true}).waitFor();
    await shot('15-standalone');
    console.log('Slides-only profile opened a real deck without Desk.');
    await p.context().close();
    p=await newProfile();
    await p.goto(file('dist'));
    await click('a[href="#discover/apps"]');
    await p.locator('.subnav [aria-current][href="#discover/apps"]').waitFor();
    assert.equal(await p.locator('article').count(),3);
    await click('a[href="#discover/connectors"]');await click('a[href="#connector/files"]');
    await action('Connect').waitFor();await shot('16-connector');
    await action('Connect').click();await shot('17-scope');await action('Cancel').click();
    await action('Connect').waitFor();await allow();
    await p.getByText(/open a file in an editor/i).waitFor();
    await click('nav a[href="#discover"]:not(.brand)');await click('.poster[href="#discover/daslides"]');
    await click('[data-add="daslides"]');await click('[data-example="daslides"]');
    await p.frameLocator('iframe').getByRole('textbox',{name:'Speaker notes',exact:true}).waitFor();
    await click('nav a[href="#discover"]:not(.brand)');await click('a[href="#connector/files"]');
    assert.equal(await p.locator('[data-tool]').isDisabled(),true);
    await p.locator('#chosen').selectOption({index:1});await action('Read file details').click();
    await p.locator('#result').getByText('Garden talk').waitFor();
    assert.ok(!/garden in bloom/i.test(await p.locator('#result').innerText()));
    await shot('18-result');
    await p.reload();await action('Disconnect').waitFor();
    assert.equal(await p.locator('#chosen').inputValue(),'');
    await click('nav a[href="#settings"]');await click('a[href="#settings/connections"]');
    await action('File details','link').waitFor();await shot('19-connections');await click('a[href="#connector/files"]');
    await action('Disconnect').click();await click('#approve');await action('Connect').waitFor();
    assert.equal(await p.locator('[data-tool]').count(),0);
    await click('a[href="#discover/connectors"]');await click('a[href="#connector/catalogue"]');
    await allow();await action('List apps').click();
    assert.equal(await p.locator('#result .item').count(),4);
    console.log('Two read-only connectors, cancellation, empty state, one-file scope, reload and disconnect passed.');
    await click('nav a[href="#discover"]:not(.brand)');await click('a[href="#discover/skills"]');
    await shot('20-skills');await openSkill();await shot('21-skill');
    await action('Add skill').click();await p.selectOption('#scope','daslides');await shot('22-add');
    await click('#approve');await p.locator('[role="switch"]').waitFor();
    assert.equal(await p.locator('[role="switch"]').getAttribute('aria-checked'),'false');
    await click('[role="switch"]');await p.reload();
    assert.equal(await p.locator('[role="switch"]').getAttribute('aria-checked'),'true');
    const [download]=await Promise.all([p.waitForEvent('download'),click('[data-export]')]);
    assert.equal(download.suggestedFilename(),'SKILL.md');
    await click('nav a[href="#daslides"]');await click('.file a');await click('nav button[data-skills]');
    await click('dialog summary');await p.locator('dialog').getByText('Check my work').waitFor();
    await shot('23-editor-skill');await p.keyboard.press('Escape');
    await click('nav a[href="#settings"]');await p.locator('a[href="#settings/layout"]').first().waitFor();await shot('24-settings');
    await click('a[href="#settings/layout"]');await click('[data-id="labels"]');await click('[data-id="compact"]');
    await p.reload();await p.locator('nav.compact.icons-only').waitFor();await shot('25-layout');
    await click('[data-id="labels"]');await click('[data-id="compact"]');
    await click('a[href="#settings/storage"]');await p.getByText('1 local file',{exact:true}).waitFor();
    await click('nav a[href="#settings"]');await click('a[href="#import"]');
    const upload=async text=>{
      await p.locator('#source').setInputFiles({name:'SKILL.md',mimeType:'text/markdown',buffer:Buffer.from(text)});
      await click('[data-import]');
    };
    await upload('no metadata');await p.locator('#problem').getByText(/include a name/i).waitFor();
    await upload('---\nname: check-my-work\ndescription: Existing.\n---\nNew instructions');
    await p.locator('#problem').getByText(/already exists/i).waitFor();
    await upload('---\nname: review-minutes\ndescription: Find the missing decisions.\n---\nCheck dates. <em>Keep these tags as text.</em>');
    await action('Add skill').waitFor();await click('#approve');
    await p.getByText('Review minutes',{exact:true}).last().waitFor();
    assert.equal(await p.locator('.instruction em').count(),0);
    await click('[data-forget]');await click('#approve');await p.locator('.preferences').waitFor();
    console.log('Skill enable, scope, editor, export, invalid input, duplicate, safe text, removal and rail preferences passed.');
    for(const [mode,width,height] of [['dark',1440,900],['light',390,844]]){
      await p.emulateMedia({colorScheme:mode});await p.setViewportSize({width,height});
      for(const path of ['settings','settings/connections','settings/layout','discover','discover/skills','connector/files','skill/check-my-work','import']){
        await p.evaluate(hash=>{location.hash=hash},path);
        await p.waitForFunction(hash=>location.hash==='#'+hash&&!!document.querySelector('main'),path);
        await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
        await shot(width+'-'+mode+'-'+path.replace('/','-'));
      }
    }
    await p.goto(file('dist'));
    await click('.poster[href="#discover/dadocs"]');await click('[data-add="dadocs"]');
    await click('[data-example="dadocs"]');
    await p.frameLocator('iframe').getByText('Plants need water.',{exact:false}).last().waitFor();
    await click('nav [data-skills]');await p.locator('dialog').getByText(/Turn on a skill/).waitFor();
    await p.keyboard.press('Escape');
    const before=await p.evaluate(()=>Object.keys(localStorage).filter(k=>k.includes('/file/')).sort());
    assert.equal(before.length,2);
    await p.goto(file('dist-daslides'));
    await p.locator('article').first().waitFor();
    if(await p.locator('nav a[href="#daslides"]').count()){
      await click('nav a[href="#daslides"]');
      await p.locator('.file[data-filter]').first().waitFor();
      assert.equal(await p.locator('.file[data-filter]').count(),1);
      assert.deepEqual(await p.evaluate(()=>Object.keys(localStorage).filter(k=>k.includes('/file/')).sort()),before);
      await click('nav a[href="#discover"]:not(.brand)');await click('a[href="#connector/catalogue"]');await action('Connect').waitFor();
      console.log('Cross-build storage preserved. No permission transferred.');
    }
    assert.deepEqual(problems,[]);console.log('PASS. Offline host, compact widths and dark mode.');
  }catch(e){
    console.error(p.url().split('#')[1],(await p.locator('body').innerText()).slice(0,400),problems.slice(0,1));
    await p.screenshot({path:join(shots,'host-failure.png')});throw e;
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
