// Host-owned catalogue, permissions, local skill library and settings.
// Markup parameters come from the reviewed catalogue. User text is escaped.
function hostTabs(items,selected) {
  return `<div class="subnav">${list(items,([id,label])=>`<a href="#${id}" ${selected===id?'aria-current="page"':''}>${label}</a>`)}</div>`;
}
function mark(name,large=false) {
  return `<span class="symbol ${name} ${large?'large':''}">${icon(name,large?40:23)}</span>`;
}
function row(symbol,title,summary,action='',url='',filterText='') {
  return `<div class="row item" ${filterText?'data-filter="'+escapeText(filterText)+'"':''}>${symbol}
    <div class="copy">${url?link(url,'<strong>'+title+'</strong>'):'<strong>'+title+'</strong>'}<p>${summary}</p></div>${action}</div>`;
}
function crumb(from,label,current) {
  return `<div class="crumb">${link(from,label)}${icon('chevron_right',15)}${current}</div>`;
}
function factList(facts) {
  return `<dl>${list(facts,([label,value])=>`<div><dt>${label}</dt><dd>${value}</dd></div>`)}</dl>`;
}
function skillList() {
  const added=JSON.parse(localStorage.getItem(key+'skills')||'[]');
  return added.map(record=>({...parseSkill(record.text),scope:record.scope,on:record.on}));
}
function catalogueSkills() {
  const added=skillList();
  return [...skills,...added.filter(s=>!skills.some(x=>x.name===s.name))];
}
function writeSkills(records) {
  localStorage.setItem(key+'skills',JSON.stringify(records.map(s=>({text:skillText(s),scope:s.scope,on:s.on}))));
}
function skillName(s) {
  const title=s.name.replaceAll('-',' ');
  return title[0].toUpperCase()+title.slice(1);
}
function scopeName(s) {
  return s.scope==='*'?'All editors':app(s.scope)?.name||'Editor unavailable';
}
function connectionKey(c) {
  return key+'connection/1/'+apps.map(a=>a.id+'@'+a.version).join(',')+'/'+c.id;
}
function connected(c) {return localStorage.getItem(connectionKey(c))==='allowed';}
function connectionRow(c) {
  const url='connector/'+c.id;
  return row(mark(c.icon),c.name,c.summary,link(url,connected(c)?'Manage':'View','soft'),url,c.name+' '+c.summary+' mcp connector');
}
function skillRow(s,manage=false) {
  const saved=skillList().find(x=>x.name===s.name);
  const url='skill/'+s.name;
  const status=saved?(saved.on?'On':'Off')+' · '+scopeName(saved):'';
  return row(mark('menu_book'),skillName(s),manage?status:escapeText(s.description),
    manage?toggle(saved.on,'skill',s.name,skillName(s)):link(url,saved?'Manage':'View','soft'),url,s.name+' '+skillName(s)+' '+s.description);
}
function toggle(on,kind,id,label) {
  return `<button class="switch" role="switch" aria-label="${label}" aria-checked="${on}" data-switch="${kind}" data-id="${id}"><span></span></button>`;
}
function catalogueSection(name,body,url='') {
  return `<section class="group"><div class="bar"><h2>${name}</h2>${url?link(url,'See all '+icon('chevron_right',15)):''}</div>${body}</section>`;
}
function discover(view) {
  const tabs=[['discover','For you'],['discover/apps','Apps'],['discover/connectors','Connectors'],['discover/skills','Skills']];
  if(apps.some(a=>a.members))tabs.push(['discover/collections','Collections']);
  tabs.push(['discover/added','Added here']);
  const mode=tabs.some(x=>x[0]==='discover/'+view)?view:'';
  const all=!mode, added=mode==='added';
  const shown=apps.filter(a=>all||(added?installed(a):mode==='apps'?!a.members:mode==='collections'&&a.members));
  const available=connections.filter(c=>all||mode==='connectors'||(added&&connected(c)));
  const recipes=added?skillList():(all||mode==='skills'?catalogueSkills():[]);
  const cards=`<div class="catalogue">${list(shown,a=>`<article data-filter="${a.name} ${a.kind} ${a.summary}">
    ${link('discover/'+a.id,`<picture><source media="(max-width:530px)" srcset="${a.posters.wide}"><img src="${a.posters.banner}" alt="Preview ${a.name}"></picture>`,'poster')}
    <div class="row">${tile(a)}<div class="copy">${link('discover/'+a.id,'<strong>'+a.name+'</strong>')}<p>${a.summary}</p></div>
    ${link(enabled(a),installed(a)?'Open':'View','soft')}</div></article>`)}</div>`;
  const length=shown.length+available.length+recipes.length;
  return `<header class="library-head"><div><h1>Discover</h1><p>Da Environment　·　Research Preview</p></div>
    ${search('apps, skills and connectors')}${link('import',icon('add',17)+' Add skill','soft')}</header>
    ${hostTabs(tabs,mode?'discover/'+mode:'discover')}
    ${shown.length?catalogueSection(mode==='collections'?'Collections':all?'Featured':'Apps',cards):''}
    <div class="lists ${all||added?'paired':''}">
    ${available.length?catalogueSection('Connectors',list(available,connectionRow),all?'discover/connectors':''):''}
    ${recipes.length?catalogueSection('Skills',list(recipes,x=>skillRow(x)),all?'discover/skills':''):''}</div>
    <p id="empty" ${length?'hidden':''}>${length?'No matches. Try another name.':'Nothing added yet. Choose an app, connector or skill in Discover.'}</p>`;
}
function identity(symbol,title,caption,action) {
  return `<header class="identity">${symbol}<div class="copy"><h1>${title}</h1><p>${caption}</p></div>${action}</header>`;
}
function connectorDetail(c) {
  const active=connected(c);
  const usesFile=c.id==='files';
  const options=usesFile?files():[];
  const read=usesFile&&!options.length?
    `<p>Open a file in an editor first. Its name will appear here.</p>${link('discover/apps','Browse apps','soft')}`:
    `${usesFile?`<label class="field">Choose a file<select id="chosen"><option value="">Select one file</option>${list(options,f=>`<option value="${f.id}">${escapeText(f.title)} · ${app(f.editor).name}</option>`)}</select></label>`:''}
     <button class="primary" data-tool="${c.id}" ${usesFile?'disabled':''}>${c.action}</button>
     <div id="result" role="status"></div>`;
  return crumb('discover/connectors','Connectors',c.name)+identity(mark(c.icon,true),c.name,c.summary,
    `<button class="${active?'soft':'primary'}" data-connect="${c.id}">${active?'Disconnect':'Connect'}</button>`)+
    `<div class="columns"><section>
    <h2>${active?'Try this tool':'What it can read'}</h2><p>${c.detail}</p>
    ${active?read:''}
    <h2>Privacy and access</h2><p>${c.limit} The connection runs inside this browser. No sign-in or network request is needed.</p>
    <details><summary>${icon('link_1')} MCP tool ${icon('expand_more')}</summary>
    <code>${c.tool}</code><p>Read only · Model Context Protocol ${protocol}. ${usesFile?'Choose a file each time you open this page.':'This page lists the apps selected at build time.'}</p></details></section>
    ${information([['Status',active?'Connected':'Not connected'],['Access',c.scope],['Runs in','This browser'],['Made by','Da Applied AI Lab']])}</div>`;
}
function information(items) {
  return `<section class="facts"><h3>Information</h3>${list(items,([name,value])=>`<div><span>${name}</span><strong>${value}</strong></div>`)}</section>`;
}
function runTool(id) {
  const c=connections.find(x=>x.id===id);
  const selected=$('#chosen')?.value;
  const result=readTool(c,()=>{
    if(!connected(c))throw Error('Disconnected');
    if(id==='catalogue')return appInfo(apps);
    if(!selected)throw Error('Select a file');
    const f=readFile(selected);
    return {name:f.title,editor:app(f.editor).name,modified:new Date(f.time).toLocaleString()};
  });
  $('#result').innerHTML=`<h3>${icon('check_circle_fill',18)} What the tool returned</h3>`+
    (Array.isArray(result)?list(result,x=>row(tile(app(x.id),34),x.name,x.version)):
      row(tile(apps.find(a=>a.name===result.editor),36),escapeText(result.name),result.editor+' · '+result.modified));
}
function skillDetail(skill) {
  const saved=skillList().find(x=>x.name===skill.name);
  const s=saved||skill;
  const local=!skills.some(x=>x.name===s.name);
  const manage=saved?`<button class="soft" data-forget="${s.name}">Remove</button>`:
    `<button class="primary" data-review="${s.name}">Add skill</button>`;
  const permission=local?'Imported text is untrusted. Review each line before sharing it.':'Review the instructions before using them with an agent.';
  return crumb('discover/skills','Skills',skillName(s))+identity(mark('menu_book',true),skillName(s),escapeText(s.description),manage)+
    `<div class="columns"><section>
    ${saved?row('',scopeName(s),s.on?'Available from Skills in the editor':'Turn on to show in the editor',toggle(s.on,'skill',s.name,skillName(s))):''}
    <h2>What it tells the agent</h2>
    <div class="instruction">${escapeText(s.body)}</div>
    <button data-export="${s.name}" class="soft">${icon('download',18)} Save SKILL.md</button>
    <h2>Access</h2><p>${permission} Adding a skill stores text. It grants no access to files or accounts. This preview has no running agent.</p></section>
    ${information([['Source',local?'Local file':'Da Applied AI Lab'],['Available in',saved?scopeName(s):'Your choice'],['Status',saved?saved.on?'On':'Off':'Not added'],['Format','SKILL.md']])}</div>`;
}
function skillReview(s,imported=false) {
  const file=imported?`<div class="instruction">${escapeText(s.body)}</div>`:'';
  modal(`<h2>Add ${escapeText(skillName(s))}?</h2><p>${escapeText(s.description)}</p>${file}
    <label class="field">Where should it appear?<select id="scope"><option value="*">All editors</option>${list(apps.filter(a=>!a.members),a=>`<option value="${a.id}">${a.name}</option>`)}</select></label>
    <p>Starts off. Enable it in Settings or on its skill page. No instructions will run.</p>`,'Add skill',()=>{
      const records=skillList();
      if(records.some(x=>x.name===s.name))throw Error('This name is already in your library.');
      writeSkills([...records,{...s,scope:$('#scope').value,on:false}]);
      go('skill/'+s.name);
    });
}
function importPage() {
  return crumb('discover/skills','Skills','Add skill')+`<div class="reader"><h1>Add a skill</h1>
    <p>Choose one SKILL.md file. Review its instructions before adding it to this browser.</p>
    <label class="field">Skill file<input id="source" type="file" accept=".md,text/markdown,text/plain"></label>
    <p role="alert" id="problem"></p><button class="primary" data-import>Review skill</button>
    <h2>File format</h2><p>Up to 32 KB. Use plain text for the two fields below. Scripts, folders and extra fields are unsupported.</p>
    <pre class="instruction">---\nname: review-a-plan\ndescription: Check a plan for missing decisions.\n---\n\nList assumptions and unresolved questions.</pre></div>`;
}
async function importSkill() {
  const input=$('#source'),problem=$('#problem');
  const file=input.files[0];
  try {
    if(!file||!file.name.toLowerCase().endsWith('.md')||file.size>32768)throw Error('Choose a Markdown file up to 32 KB.');
    const s=parseSkill(await file.text());
    if(!input.isConnected||input.files[0]!==file||dialog.open)return;
    if(catalogueSkills().some(item=>item.name===s.name))throw Error('Choose a new name. That skill already exists.');
    problem.textContent='';
    skillReview(s,true);
  } catch(e){problem.textContent=e.message;}
}
function modal(html,action,confirm) {
  dialog.innerHTML=html+`<div class="actions"><button class="soft" id="cancel">Cancel</button><button class="primary" id="approve">${action}</button></div>`;
  dialog.setAttribute('aria-label',dialog.querySelector('h2').textContent);
  $('#cancel').onclick=()=>dialog.close();
  $('#approve').onclick=()=>{
    dialog.close();
    try {confirm();}catch(e){notice(e.message);}
  };
  dialog.showModal();
}
function settings(view) {
  const pages=[['settings','Apps and skills','apps'],['settings/connections','Connections','link_1'],
    ['settings/layout','Layout','tune'],['settings/storage','Storage','folder_open'],['settings/about','About','info']];
  const [routeId,title]=pages.find(x=>x[0]==='settings/'+view)||pages[0];
  const saved=skillList();
  const section=(name,body,href,text)=>`<section class="group"><div class="bar"><h3>${name}</h3>${href?link(href,text+' '+icon('chevron_right',15)):''}</div>${body}</section>`;
  let summary,body;
  if(routeId==='settings/connections'){
    summary='Choose what a tool can read. Disconnecting keeps your files.';
    body=section('Connected',list(connections.filter(connected),connectionRow)||'<p>No active connections.</p>','discover/connectors','Find more')+
      section('Available here',list(connections.filter(c=>!connected(c)),connectionRow)||'<p>All included connectors are connected.</p>')+
      section('Accounts','<p>These tools work offline. Remote services and account sign-in are unavailable in this edition.</p>');
  }else if(routeId==='settings/layout'){
    summary='Choose how to move between apps.';
    body=section('Rail',row(mark('description'),'Show names under icons','Point to an icon to see its name when labels are hidden.',toggle(labels(),'layout','labels','Show names under icons'))+
      row(mark('layers'),'Compact rail','Leave more space for the active editor on desktop.',toggle(compact(),'layout','compact','Compact rail')))+
      section('Workspace','<p>Open Desk for its file sidebar. Open an editor directly to work across the full window.</p>');
  }else if(routeId==='settings/storage'){
    const stored=files();
    summary='This browser keeps your work in the current profile and file location.';
    body=section('Local files',list(apps.filter(a=>a.html),a=>{
      const count=stored.filter(f=>f.editor===a.id).length;
      return row(tile(a),a.name,count+' local '+(count===1?'file':'files'),link(enabled(a),installed(a)?'Open':'View','soft'));
    }))+section('Keeping your work','<p>Removing an app leaves the files here. Add the same app again to open them. Clearing site data or moving this page may make your work unavailable. Use sample data and keep a separate backup.</p>');
  }else if(routeId==='settings/about'){
    summary='Da Environment · Research Preview';
    body=section('Browser edition',row(mark('info'),'0.1.0-dev.1','Da Applied AI Lab')+
      row(mark('apps'),'Included in this build',apps.map(a=>a.name).join(' · ')))+
      section('Availability','<p>Editors, local tools and skill files work in this browser. The desktop installer, cloud services and a live agent are outside this build.</p>');
  }else{
    summary='Manage your apps and choose which instructions appear in each editor.';
    body=section('Apps',list(apps,a=>row(tile(a),a.name,installed(a)?'Added to this browser':'Available in Discover',
      installed(a)?`<button class="soft" data-remove="${a.id}" aria-label="Remove ${a.name}">Remove</button>`:link('discover/'+a.id,'View','soft'),'discover/'+a.id)),
      'discover/apps','Browse apps')+
      section('Skills',list(saved,s=>skillRow(s,true))||'<p>Added skills appear here. You decide when to turn them on.</p>','discover/skills','Browse skills')+
      link('import',icon('add',16)+' Add from a file','soft');
  }
  return `<aside class="settings-nav"><h1>Settings</h1>${list(pages,([url,label,symbol])=>`<a href="#${url}" ${url===routeId?'aria-current="page"':''}>${icon(symbol,19)} ${label}</a>`)}</aside>
    <main><div class="preferences"><h2>${title}</h2><p>${summary}</p>${body}</div></main>`;
}
function labels(){return localStorage.getItem(key+'layout/labels')!=='off';}
function compact(){return localStorage.getItem(key+'layout/compact')==='on';}
function editorSkills(a){
  const available=skillList().filter(s=>s.on&&(s.scope==='*'||s.scope===a.id));
  dialog.innerHTML=`<h2>Skills for ${a.name}</h2>${list(available,s=>`<details><summary>${icon('menu_book')} ${skillName(s)} ${icon('expand_more')}</summary>
    <div class="instruction">${escapeText(s.body)}</div><button class="soft" data-save="${s.name}">Save SKILL.md</button></details>`)||'<p>Turn on a skill for this editor in Settings.</p>'}
    <p>Review these instructions before sharing them. No agent runs here.</p><form method="dialog"><button class="primary">Close</button></form>`;
  dialog.setAttribute('aria-label','Skills for '+a.name);
  for(const b of dialog.querySelectorAll('[data-save]')) b.onclick=()=>downloadSkill(available.find(s=>s.name===b.dataset.save));
  dialog.showModal();
}
function downloadSkill(s) {
  const url=URL.createObjectURL(new Blob([skillText(s)],{type:'text/markdown'}));
  const a=document.createElement('a');a.href=url;a.download='SKILL.md';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
}
function handleLibrary(d) {
  if(d.connect) {
    const c=connections.find(x=>x.id===d.connect);
    const enabled=connected(c);
    modal(`<h2>${enabled?'Disconnect':'Connect'} ${c.name}?</h2><p>${enabled?'This tool will stop reading from this browser. Your files stay where they are.':c.detail}</p>
      <p>${c.limit}</p>`,enabled?'Disconnect':'Allow access',()=>{
      if(enabled)localStorage.removeItem(connectionKey(c));
      else localStorage.setItem(connectionKey(c),'allowed');
      render();
    });
  }else if(d.tool)runTool(d.tool);
  else if(d.review)skillReview(catalogueSkills().find(x=>x.name===d.review));
  else if('import' in d)void importSkill();
  else if(d.export)downloadSkill(catalogueSkills().find(x=>x.name===d.export));
  else if(d.forget){
    modal('<h2>Remove this skill?</h2><p>This removes your local copy and its settings. Save SKILL.md first if you need a copy.</p>','Remove',()=>{
      writeSkills(skillList().filter(x=>x.name!==d.forget));go('settings');
    });
  }else if(d.switch){
    if(d.switch==='layout'){
      const on=d.id==='compact'?compact():labels();
      localStorage.setItem(key+'layout/'+d.id,on?'off':'on');
    }else writeSkills(skillList().map(x=>x.name===d.id?{...x,on:!x.on}:x));
    const top=$('main').scrollTop;
    render();$('main').scrollTop=top;
    $('[data-switch][data-id="'+d.id+'"]')?.focus({preventScroll:true});
  }else if(d.skills)editorSkills(app(d.skills));
}
