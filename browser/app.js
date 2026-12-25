'use strict';
const {apps,icons,skills}=JSON.parse(document.querySelector('#data').textContent);
document.querySelector('#data').remove();
const root=document.querySelector('#root'), dialog=document.querySelector('dialog');
const $=s=>document.querySelector(s);
const escapeText=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const app=id=>apps.find(x=>x.id===id);
const key='da.environment/1/', docKey=id=>key+'file/'+id, installKey=id=>key+'app/'+id;
const installed=a=>localStorage.getItem(installKey(a.id))===a.version;
const enabled=a=>installed(a)?a.id:'discover/'+a.id;
const short=a=>a.name.slice(2);
const icon=(name,size=20)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24"><path fill="currentColor" fill-rule="evenodd" d="${icons[name]}"/></svg>`;
const glyph=(a,active=false)=>`<svg class="${a.id}" aria-hidden="true" width="22" height="22" viewBox="0 0 24 24"><path fill="${active?'currentColor':'none'}" fill-rule="evenodd" stroke="${active?'none':'currentColor'}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" d="${active?a.glyph.filled:a.glyph.outline}"/></svg>`;
const tile=(a,size=44)=>`<img width="${size}" height="${size}" src="${a.tile}" alt="">`;
const link=(url,label,cls='')=>`<a href="#${url}" class="${cls}">${label}</a>`;
const list=(items,fn)=>items.map(fn).join('');
const route=()=>location.hash.slice(1).split('/');
const go=url=>{ if(location.hash==='#'+url) render(); else location.hash=url; };
const search=label=>`<label class="search">${icon('search',18)}<input type="search" aria-label="Search ${label}" placeholder="Search ${label}"></label>`;
let filter='', pinned=false, currentFrame=null;
function notice(message) {
  dialog.setAttribute('aria-label','Da Environment');
  dialog.innerHTML=`<form method="dialog"><h2>Da Environment</h2><p>${escapeText(message)}</p><button class="primary">Close</button></form>`;
  dialog.showModal();
}
function readFile(id) {
  const stored=localStorage.getItem(docKey(id));
  if(!stored)return null;
  const f=JSON.parse(stored);
  if(!/^[a-f0-9-]{36}$/.test(id)||id!==f.id||!app(f.editor)?.html||typeof f.title!=='string'||(f.data&&f.data.id!==f.id)) throw Error('Invalid file');
  return f;
}
function files() {
  const result=[];
  for(let i=0;i<localStorage.length;i++) {
    const k=localStorage.key(i);
    if(k?.startsWith(docKey(''))) {
      const id=k.slice(docKey('').length);
      // Chrome may share storage between local files. Never erase an absent editor's files.
      const stored=localStorage.getItem(k);
      if(stored&&app(JSON.parse(stored)?.editor)?.html)result.push(readFile(id));
    }
  }
  return result.sort((a,b)=>b.time-a.time);
}
function create(a,blank) {
  if(!installed(a))return go('discover/'+a.id);
  const id=crypto.randomUUID();
  const base=blank?'Untitled '+a.noun:a.sample;
  const titles=new Set(files().map(f=>f.title));
  let title=base, n=1;
  while(titles.has(title))title=base+' '+ ++n;
  localStorage.setItem(docKey(id),JSON.stringify({id,title,editor:a.id,time:Date.now(),blank}));
  go(a.id+'/'+id);
}
function launch(a,file) {
  const frame=$('iframe');
  currentFrame=frame;
  const authorize=w=>{
    if(frame!==currentFrame||w!==frame.contentWindow||!installed(a))throw Error('Editor is no longer active');
    const f=readFile(file.id);
    if(!f||f.editor!==a.id)throw Error('File identity changed');
    return f;
  };
  // A narrow integration port for these trusted, compiled-in editors. The frame
  // shares our origin. It is not a security boundary for third-party code.
  window.daEnvironment=Object.freeze({
    blank:file.blank,
    initial(w,seed) {
      const f=authorize(w);
      return {...seed,id:f.id,title:f.title};
    },
    storage(w) {
      const target='da-preview/1/'+file.id;
      function preference(k) {
        if(!k.startsWith(target+'/prefs/'))throw Error('Wrong preference');
        return key+'prefs/'+a.id+'/'+file.id+'/'+k.slice(target.length+7);
      }
      return {
        getItem(k) {
          const f=authorize(w);
          return k===target ? (f.data?JSON.stringify(f.data):null) : localStorage.getItem(preference(k));
        },
        setItem(k,value) {
          const f=authorize(w);
          try {
            if(k!==target)return localStorage.setItem(preference(k),value);
            const data=JSON.parse(value);
            if(data.id!==f.id||typeof data.title!=='string')throw Error('Invalid document');
            localStorage.setItem(docKey(f.id),JSON.stringify({...f,title:data.title,time:Date.now(),data}));
            document.title=data.title+' · '+a.name;
          } catch(e) {
            notice('Your last change could not be stored. Keep this tab open and copy your changes before leaving.');
            throw e;
          }
        },
        removeItem(k) { authorize(w);localStorage.removeItem(preference(k)); }
      };
    }
  });
  frame.srcdoc=a.html;
}
function navigation(active,file) {
  const dest=(url,mark,title)=>`<a aria-label="${title}" title="${title}" href="#${url}" ${active===url?'aria-current="page"':''}>${mark}<span>${title}</span></a>`;
  return `<nav aria-label="Environment" class="${compact()?'compact':''} ${labels()?'':'icons-only'}">
    <a class="brand" href="#discover" aria-label="Da Environment"><svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M5 3h10a12 12 0 0 1 0 24H5q-3 0-3-3V6q0-3 3-3Zm8 10v4a1.5 1.5 0 1 0 3 0v-4a1.5 1.5 0 1 0-3 0Zm5 0v4a1.5 1.5 0 1 0 3 0v-4a1.5 1.5 0 1 0-3 0Z"/></svg></a>
    ${file?`<a href="#${active}" aria-label="Files" title="Files">${icon('folder_open')}<span>Files</span></a>
      <button aria-label="Skills" title="Skills" data-skills="${active}">${icon('menu_book')}<span>Skills</span></button>`:''}
    ${list(apps.filter(installed),a=>dest(a.id,glyph(a,active===a.id),short(a)))}
    <div class="spacer"></div>
    ${dest('discover',icon('apps',22),'Discover')}${dest('settings',icon('settings',22),'Settings')}
  </nav>`;
}
function describe(a) {
  const desk=!!a.members;
  const facts=[['Category',a.kind],['Version',a.version],['Publisher','Da Applied AI Lab'],['Availability','Included offline']];
  return `<div class="crumb">${link('discover','Discover')}${icon('chevron_right',15)}${a.name}</div>
  <header class="identity">${tile(a,84)}<div class="copy"><h1>${a.name}</h1><p>${a.summary}</p></div>
  ${installed(a)?link(a.id,'Open','primary'):`<button class="primary" data-add="${a.id}">Get</button>`}</header>
  ${factList(facts)}
  <div class="release"><picture><source media="(max-width:530px)" srcset="${a.posters.portrait}"><img src="${a.posters.wide}" alt="${desk?'The original DaDesk example launcher':a.sample+' in '+a.name}"></picture>
  <div><h2>What’s new <small>${a.version}</small></h2><p>${a.releaseNotes}</p>
  <h2>Privacy and access</h2><p>Files stay in this browser profile. Clearing site data can erase your work.</p>
  <details><summary>${icon('lock',18)} App access ${icon('expand_more')}</summary>
    ${desk?'<p>Lists file names, types and recent activity. Opens files through their editors.</p><p>Removing Desk keeps your files and editors.</p>':'<p>Reads and saves the file you open and its editor preferences.</p><p>Removing the editor keeps your files. Add it again to reopen them.</p>'}
  </details>
  <details><summary>${icon('layers',18)} Installation details ${icon('expand_more')}</summary>
  <p>Get adds ${a.name} to this browser’s rail. The code is included in this preview. No desktop software is installed.</p>
  <p>${desk?'Desk can request '+a.members.map(id=>app(id).name).join(', ')+'. You choose which to add.':'Works on its own. DaDesk is optional.'}</p>
  <p><a href="${a.repository}/releases/tag/v${a.version}" target="_blank" rel="noopener noreferrer">View the source on GitHub ↗</a></p></details>
  </div></div>`;
}
function dashboard(a) {
  const desk=!!a.members;
  const items=files().filter(f=>desk?a.members.includes(f.editor):a.id===f.editor);
  const editor=desk?app(filter):a;
  const group=desk?a.members.map(app):[a];
  const active=editor?[editor]:group;
  const shown=items.filter(f=>(!editor||editor.id===f.editor)&&(!pinned||localStorage.getItem(key+'pin/'+f.id)));
  const title=short(editor||a);
  const starter=b=>installed(b)?`<button class="starter" data-example="${b.id}"><span class="sheet ${b.id}">${example[b.id]}</span><b>${glyph(b)}${b.sample}</b></button>`:link('discover/'+b.id,`<span class="sheet">${tile(b,55)}</span><b>Get ${b.name} ${icon('chevron_right',15)}</b>`,'starter');
  const visible=active.filter(installed);
  const createButton=b=>`<button class="primary" data-new="${b.id}">${icon('add',18)} New ${b.noun}</button>`;
  const aside=desk?`<aside><h3>Desk</h3>${list([null,...group],x=>`<button data-kind="${x?.id||''}" aria-pressed="${(x?.id||'')===filter}">${x?glyph(x,filter===x.id):icon('apps')} ${x?short(x):'All'}<small>${items.filter(f=>!x||x.id===f.editor).length}</small></button>`)}</aside>`:'';
  return aside+`<main><header><h1>${title}</h1>${search(editor?title.toLowerCase():'files')}
  ${!visible.length?'':editor?createButton(editor):`<details class="menu"><summary class="primary">${icon('add',18)} Create ${icon('expand_more')}</summary><div>${list(visible,b=>`<button data-new="${b.id}">${glyph(b)} ${short(b)}<small>${b.kind}</small></button>`)}</div></details>`}</header>
  <h3>Start something new</h3><div class="templates">
  ${editor&&installed(editor)?`<button class="starter" data-new="${editor.id}"><span class="sheet">${icon('add',32)}</span><b>New ${editor.noun}</b></button>`:''}
  ${list(active,starter)}</div>
  <div class="tabs"><button data-tab="recent" aria-pressed="${!pinned}">Recent</button><button data-tab="pinned" aria-pressed="${pinned}">Pinned</button></div>
  <div class="file heading"><span>Name</span><span>Where</span><span>Modified</span></div>
  ${list(shown,f=>`<div class="file" data-filter="${escapeText(f.title)}">
    ${link(installed(app(f.editor))?f.editor+'/'+f.id:'discover/'+f.editor,glyph(app(f.editor))+'<span>'+escapeText(f.title||'Untitled')+'</span>')}
    <span>${installed(app(f.editor))?'This browser':'Get '+app(f.editor).name}</span><span>${new Date(f.time).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}</span>
    <button class="pin" data-pin="${f.id}" aria-pressed="${!!localStorage.getItem(key+'pin/'+f.id)}" aria-label="Pin ${escapeText(f.title)}">${localStorage.getItem(key+'pin/'+f.id)?'★':'☆'}</button></div>`)}
  <p id="empty" ${shown.length?'hidden':''}>${shown.length?'No files match this search.':pinned?'Use the star beside a file to pin it.':'New files will appear here. Choose a starter above.'}</p></main>`;
}
const example={
  daslides:'<span class="slide">The garden in bloom<small>A spring field guide　·　East Gate Garden</small></span>',
  dadocs:'<span class="page">Garden notes<small>Plants need water. The beds by the gate dry out first.</small><b>Saturday</b><small>Move the watering cans to the front gate.</small></span>',
  dasheets:'<span class="grid">'+list(['Plant','Count','Bed','Daisy','3','East gate','Rose','4','Terrace','Total','7',''],c=>'<span>'+c+'</span>')+'</span>'
};
function render() {
  const [section,id]=route(),a=app(section);
  if(dialog.open)dialog.close();
  currentFrame=null;
  window.daEnvironment=undefined;
  try {
    const file=a?.html&&installed(a)&&id?readFile(id):null;
    if(file&&file.editor!==a.id)throw Error('Wrong editor');
    const active=a&&installed(a)?a.id:section==='settings'?'settings':'discover';
    const detail=section==='discover'?app(id):a&&!installed(a)?a:null;
    document.title=(file?.title||detail?.name||a?.name||(active==='settings'?'Settings':'Discover'))+' · Da Environment';
    let content;
    if(file)content=`<iframe title="${a.name}" allow="fullscreen"></iframe>`;
    else if(a&&!detail)content=dashboard(a);
    else if(active==='settings')content=settings(id);
    else {
      const connector=section==='connector'&&connections.find(c=>c.id===id);
      const skill=section==='skill'&&catalogueSkills().find(s=>s.name===id);
      const page=detail?describe(detail):connector?connectorDetail(connector):skill?skillDetail(skill):
        section==='import'?importPage():discover(id);
      content='<main>'+page+'</main>';
    }
    root.innerHTML=navigation(active,file)+content;
    if(file)launch(a,file);
    else $('main').scrollTop=0;
  } catch {
    root.innerHTML='<main><h1>Can’t open local files</h1><p>Check browser storage and return to this location in the original profile. Saved data was left in place.</p></main>';
  }
}
root.addEventListener('input',event=>{
  if(event.target.type!=='search')return;
  const value=event.target.value.toLowerCase().trim();
  for(const node of root.querySelectorAll('[data-filter]'))node.hidden=!node.dataset.filter.toLowerCase().includes(value);
  const empty=$('#empty');
  empty.hidden=!!$('[data-filter]:not([hidden])');
  for(const group of root.querySelectorAll('.group'))group.hidden=!group.querySelector('[data-filter]:not([hidden])');
});
root.addEventListener('change',event=>{
  if(event.target.id==='chosen'){
    $('[data-tool]').disabled=!event.target.value;
    $('#result').replaceChildren();
  }
});
root.addEventListener('click',event=>{
  const t=event.target.closest('button');
  const menu=$('.menu[open]');
  if(menu&&!menu.contains(event.target))menu.open=false;
  if(!t)return;
  const d=t.dataset;
  try {
    if(d.add) {
      localStorage.setItem(installKey(d.add),app(d.add).version);
      go(d.add);
    } else if(d.remove) {
      localStorage.removeItem(installKey(d.remove));
      render();
    } else if(d.new||d.example)create(app(d.new||d.example),!!d.new);
    else if('kind' in d){filter=d.kind;render();}
    else if(d.tab){pinned=d.tab==='pinned';render();}
    else if(d.pin) {
      const k=key+'pin/'+d.pin;
      if(localStorage.getItem(k))localStorage.removeItem(k);else localStorage.setItem(k,'1');
      render();
      $('[data-pin="'+d.pin+'"]')?.focus();
    } else handleLibrary(d);
  } catch {notice('Allow storage in this browser and check that it has space for your work.');}
});
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('.menu[open]')){ $('.menu').open=false;$('.menu summary').focus(); }});
window.addEventListener('hashchange',()=>{filter='';pinned=false;render();});
window.addEventListener('storage',e=>{
  if(e.key===null||e.key===installKey(route()[0])||(!currentFrame&&e.key?.startsWith(key)))render();
  else if(dialog.open&&e.key===key+'skills')dialog.close();
});
render();
