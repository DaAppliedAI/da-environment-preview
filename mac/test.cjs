const {webkit,chromium}=require('playwright'), assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const shots=process.env.DA_SHOTS;
(async()=>{
  const browser=await (process.env.CHROME?chromium:webkit).launch({executablePath:process.env.CHROME||undefined,timeout:115000});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900},colorScheme:'dark'});
    const errors=[],remote=[],requests=[];
    page.on('pageerror',e=>{errors.push(e.message);console.log('ERROR',e.message.slice(0,180))});
    page.on('console',msg=>{if(msg.type()==='error')console.log(msg.text().slice(0,180))});
    page.on('request',r=>{const u=new URL(r.url());if(/^https?:/.test(u.protocol))remote.push(u.host);if(u.protocol==='file:')requests.push(path.basename(u.pathname))});
    const shot=async name=>{if(shots)await page.screenshot({path:path.join(shots,name+'.png')})};
    const click=s=>page.locator(s).first().click();
    page.setDefaultTimeout(7500);
    await page.goto(pathToFileURL(path.resolve(process.argv[2]||'dist-mac/Workspace/index.html')).href);
    await page.locator('[data-view=desk]').waitFor();await page.evaluate(()=>document.fonts.ready);await shot('desk');
    assert(!requests.some(r=>/^da(slides|docs|sheets).js$/.test(r)));
    await page.locator('#rail [data-open=office]').click({button:'right'});await click('#menu button');await shot('office');
    await page.locator('#rail [data-open=agent]').first().click({modifiers:['Meta']});
    await page.getByLabel('Draft',{exact:true}).fill('Unsent switching check');
    await shot('agent');assert.equal(await page.getByRole('tab').count(),3);
    await click('[role=tab][data-open=desk]');await shot('tabs');await click('[role=tab][data-open=agent]');
    assert.equal(await page.locator('textarea').inputValue(),'Unsent switching check');
    await click('[data-task=settings]');await shot('settings');await click('.corner');
    for(const id of ['agent','office']){await click('[role=tab][data-open='+id+']');await click('.tabClose')}
    await click('[data-task=samples]');await shot('samples');
    assert(!requests.includes('daslides.js'));
    await click('[data-example=daslides]');
    const editor=page.frameLocator('iframe[title=DaSlides]');
    const notes=editor.getByRole('textbox',{name:'Speaker notes',exact:true});
    await notes.fill('Saved in the Mac preview');await editor.locator('body').click({position:{x:120,y:70}});
    await page.waitForFunction(()=>Object.values(localStorage).some(x=>x.includes('Saved in the Mac preview')));
    await shot('slides');assert(requests.includes('daslides.js'));assert(!requests.includes('dasheets.js'));
    await click('[role=tab][data-open=desk]');await click('[data-kind=all]');await click('.file button');
    assert.equal(await notes.inputValue(),'Saved in the Mac preview');assert.equal(await page.locator('iframe').count(),1);
    await click('.tabClose');await click('#confirm button:first-child');await notes.waitFor();
    await click('.tabClose');await click('#confirm .primary');await page.reload();await click('.file button');
    assert.equal(await notes.inputValue(),'Saved in the Mac preview');
    await click('.tabClose');await click('#confirm .primary');
    for(const app of ['dadocs','dasheets']){
      await click('[data-task=samples]');await click('[data-example='+app+']');
      await page.frameLocator('iframe').locator('#app > *').first().waitFor();await shot(app);
      await click('.tabClose');await click('#confirm .primary');
    }
    await page.setViewportSize({width:950,height:680});await shot('compact');
    // Delay the next editor response past the host deadline, then retry the same file.
    await page.reload();
    await page.evaluate(()=>{
      const append=document.head.append;
      document.head.append=function(node){
        if(!node.src?.endsWith('dasheets.js'))return append.call(this,node);
        this.append=append;
      };
    });
    await click('[data-task=samples]');await click('[data-example=dasheets]');
    const retry=page.getByRole('button',{name:'Try again'});
    await retry.waitFor({timeout:18000});
    const fileId=await page.locator('[role=tab][aria-selected=true]').getAttribute('data-open');
    await retry.click();
    await page.frameLocator('iframe').locator('#app > *').first().waitFor();
    assert.equal(await page.locator('[role=tab][aria-selected=true]').getAttribute('data-open'),fileId);
    assert.deepEqual(remote,[]);assert.deepEqual(errors,[]);
    console.log('PASS · lazy loading, three tabs, retained draft, file identity, close cancellation, saved note after reload all three editors, bounded timeout and retry');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
