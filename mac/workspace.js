'use strict';
const $ = s=>document.querySelector(s);
const esc = v=>String(v).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const apps = catalog.apps.filter(a=>a.sample);
const names={desk:'DaDesk',office:'Office',agent:'DaAgent',...Object.fromEntries(apps.map(a=>[a.id,a.name]))};
const titles={dadocs:'Documents',dasheets:'Sheets',daslides:'Slides'};
const prefix='da.reproduction/1/';
const views=new Map(), docs=new Map(), scripts=new Map();
const rail=$('#rail'), tabs=$('.tabs'), menu=$('#menu'), settings=$('#settings');
let active, statusTimer,filter='all',list='Recent',samples=false;
const icon=(name,w=20)=>'<svg width="'+w+'" height="'+w+'" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="'+catalog.icons[name]+'"/></svg>';
function badge(id,n=24){
  if(id==='desk'||id==='office'||id==='agent'){
    const d={desk:'M3 2h9a10 10 0 1 1 0 20H3ZM9 3v18M3 12h6M13 9v4m4-4v4',office:'M3 3h18v14H10l-6 5v-5H3Z',agent:'M1 1h10a11 11 0 0 1 0 22H1l8-11zM0 3l6 9-6 9 3-9ZM13 10v4h1v-4Zm4 0v4h1v-4Z'}[id];
    return '<span class="badge" style="background:'+({agent:'#4537bc',office:'#275bc9',desk:n<20?'#ece9e4':'transparent'}[id])+';width:'+n+'px;height:'+n+'px"><svg width="'+n*.8+'" height="'+n*.8+'" viewBox="0 0 24 24"><path d="'+d+'" fill-rule="evenodd" '+(id==='desk'?'fill="none" stroke="'+(n<20?'#161513':'currentColor')+'" stroke-width="2" stroke-linecap="round"':'fill="currentColor"')+'/></svg></span>';
  }
  const a=apps.find(x=>x.id===(docs.get(id)?.editor||id));
  return a?'<img alt="" width="'+n+'" height="'+n+'" src="'+a.tile+'">':icon('description',n);
}
function tell(message){
  const s=$('#status');s.textContent=message;s.hidden=false;clearTimeout(statusTimer);statusTimer=setTimeout(()=>s.hidden=true,4300);
}
function get(k){return localStorage.getItem(prefix+k)}
function save(k,v){localStorage.setItem(prefix+k,v)}
function preference(k,v){try{save(k,v)}catch{tell('This setting could not be saved. Check local storage.')}}
const key=id=>'file/'+id;
const label=id=>docs.get(id)?.title||names[id];
const limit=navigator.connection?.saveData||(navigator.deviceMemory??8)<=4||(navigator.hardwareConcurrency??8)<=4?3:6;
function action(name,content,attr=''){return '<button '+attr+' title="'+esc(name)+'" aria-label="'+esc(name)+'">'+content+'</button>'}
function controls(){
  const open=(id,n=28)=>action(names[id],badge(id,n),'data-open="'+id+'" aria-current="'+(active===id)+'"');
  rail.innerHTML=action('Switch open work','<b style="font-size:19px">D</b> ﹀','class="brand" data-task="switch"')+
    action('New file',icon('add',19),'class="round" data-task="new"')+open('desk',24)+open('office',24)+'<hr>'+
    open('agent')+open('dadocs')+action('Samples',icon('add',20),'class="outlined" data-task="samples"')+
    action('Agent',badge('agent',16)+'Agent','class="stack" data-open="agent"')+
    '<div class="grow"></div>'+action('Settings',icon('settings'),'data-task="settings"')+
    action('Local profile','<span class="avatar" style="background:var(--ink);color:var(--canvas)">A</span>','data-task="profile"');
  const mode=get('tabs')||'always';
  tabs.hidden=mode==='never'||(mode==='automatic'&&views.size<2);
  document.body.classList.toggle('single',tabs.hidden);
  tabs.innerHTML=[...views].filter(([id,v])=>id===active||get('fold')!=='1'||Date.now()-v.last<86400000).map(([id])=>
    '<div class="tab" '+(id===active?'data-active':'')+'>'+
    action(label(id),badge(id,16)+'<span>'+esc(label(id))+'</span>','class="tabMain" role="tab" aria-selected="'+(id===active)+'" data-open="'+id+'"')+
    (id===active?action('Close '+label(id),icon('close',16),'class="tabClose" data-close="'+id+'"'):'')+'</div>').join('');
  tabs.querySelector('[data-active]')?.scrollIntoView({block:'nearest',inline:'nearest'});
}
function popup(anchor,entries,xy){
  menu.replaceChildren();
  for(const [name,run] of entries){
    const b=document.createElement('button');b.textContent=name;
    b.onclick=()=>{menu.hidden=true;run()};menu.append(b);
  }
  menu.hidden=false;
  const rect=anchor.getBoundingClientRect();
  menu.style.left=Math.max(8,Math.min(innerWidth-menu.offsetWidth-10,xy?.[0]??rect.right+4))+'px';
  menu.style.top=Math.max(8,Math.min(innerHeight-menu.offsetHeight-10,xy?.[1]??rect.top))+'px';
  menu.firstChild?.focus();
}
function capacity(){if(views.size<limit)return true;tell('Close a tab before opening another. Your current work stays open.');return false}
function openView(id){
  if(apps.some(a=>a.id===id)){filter=id;list='Recent';samples=false;openView('desk');return}
  if(!label(id)||(!views.has(id)&&!capacity()))return;
  if(active)views.get(active).last=Date.now();
  let view=views.get(id);
  if(!view){
    const el=document.createElement('section');el.className='surface'+(['office','desk'].includes(id)?' light':'');el.dataset.view=id;
    $('#views').append(el);
    view={el,last:Date.now()};views.set(id,view);
    if(id==='agent')agent(el);else if(id==='office')office(el);else if(id!=='desk')editor(id,view);
  }
  active=id;
  for(const [key,v] of views)v.el.hidden=key!==active;
  if(id==='desk')desk(view.el);
  controls();
}
function closeView(id){
  const view=views.get(id);if(!view)return;
  const finish=()=>{
    if(views.get(id)!==view)return;
    clearTimeout(view.timer);view.el.remove();views.delete(id);
    if(active===id){active=null;openView([...views].sort((a,b)=>b[1].last-a[1].last)[0]?.[0]||'desk')}else controls();
  };
  if(view.failedSave){tell('The last save failed. Keep this tab open and copy your changes.');return}
  if(docs.has(id)&&view.frame){
    const dlg=$('#confirm');
    dlg.innerHTML='<h2>Close this editor?</h2><p>Check that the last change has saved before closing.</p><div class="row"><button>Keep editing</button><button class="primary">Close tab</button></div>';
    dlg.querySelector('button').onclick=()=>dlg.close();
    dlg.querySelector('.primary').onclick=()=>{dlg.close();if(!view.failedSave)finish()};dlg.showModal();
  }else finish();
}
function newFile(a){
  if(!capacity())return;
  const id=crypto.randomUUID();
  let title=a.sample,n=1;
  while([...docs.values()].some(f=>f.title===title))title=a.sample+' '+ ++n;
  const f={id,editor:a.id,title,time:Date.now()};
  try{save(key(id),JSON.stringify(f))}catch{tell('Could not create a local file. Check storage.');return}
  docs.set(id,f);samples=false;filter='all';list='Recent';openView(id);
}
function desk(el){
  const rows=[...docs.values()].sort((a,b)=>b.time-a.time);
  const kind=(id,title)=>'<button data-kind="'+id+'" aria-pressed="'+(!samples&&filter===id)+'">'+(id==='all'?icon('apps',15):badge(id,17))+esc(title)+'<small>'+rows.filter(f=>id==='all'||f.editor===id).length+'</small></button>';
  el.innerHTML='<aside><h3>DaDesk</h3>'+kind('all','All files')+['dadocs','dasheets','daslides'].map(id=>kind(id,titles[id])).join('')+
    '<button data-task="samples" aria-pressed="'+samples+'">'+icon('layers',16)+'Samples</button><small>Recent</small>'+
    rows.slice(0,5).map(f=>'<button data-open="'+f.id+'">'+badge(f.id,16)+esc(f.title)+'</button>').join('')+
    '<div class="grow"></div><small>Research preview · Local files</small></aside>'+
    '<div class="pane"><header><h1>'+(samples?'Samples':titles[filter]||'DaDesk')+'</h1><div class="grow"></div><input type="search" placeholder="Search your desk" aria-label="Search your desk"><button data-task="new" class="primary">'+icon('add',17)+'New '+icon('expand_more',15)+'</button></header>'+
    (samples?'<div class="grid">'+apps.map((a,i)=>'<button class="example" data-example="'+a.id+'"><span class="paper '+a.id+'">'+['The garden in bloom<small>A spring field guide · East Gate Garden</small>','Garden notes<small>Saturday · Water the beds by the gate.</small>','Plant      Count     Bed\nDaisy        3         East gate\nRose         4         Terrace'][i]+'</span><b>'+badge(a.id,17)+esc(a.sample)+'</b></button>').join('')+'</div>':
    '<div class="row">'+['Recent','Starred','Made by the agent','Shared with you'].map(t=>'<button aria-pressed="'+(t===list)+'" data-list="'+t+'">'+t+'</button>').join('')+'</div><div id="files"></div>')+'<p class="empty"></p></div>';
  const search=el.querySelector('input');
  function update(){
    const matches=t=>t.toLowerCase().includes(search.value.trim().toLowerCase());
    const shown=rows.filter(f=>(filter==='all'||f.editor===filter)&&matches(f.title)&&(list==='Recent'||(list==='Starred'&&get('star/'+f.id))));
    if(samples)el.querySelectorAll('.example').forEach(b=>b.hidden=!matches(b.querySelector('b').textContent));
    else el.querySelector('#files').innerHTML=shown.map(f=>'<div class="file"><button data-open="'+f.id+'">'+badge(f.id,19)+esc(f.title)+'</button><small>'+new Date(f.time).toLocaleString()+'</small>'+action('Star '+f.title,get('star/'+f.id)?'★':'☆','data-star="'+f.id+'"')+'</div>').join('');
    el.querySelector('.empty').textContent=samples||shown.length?'':list==='Recent'?'Nothing here yet. Choose Samples to start.':list==='Starred'?'No starred files.':'Shared services are offline in this preview.';
  }
  search.oninput=update;update();
}
function agent(el){
  el.innerHTML='<aside><h2>DaAgent</h2><button data-task="new">'+icon('add',16)+'New file</button><button data-open="office">'+icon('apps',16)+'Da Colleagues</button><button data-open="desk">'+icon('folder',16)+'Desk</button><small>Private chats</small><button aria-pressed="true">Draft</button></aside><div class="pane agent"><h1>Good '+(new Date().getHours()<12?'morning':new Date().getHours()<18?'afternoon':'evening')+'</h1><div class="composer"><textarea aria-label="Draft" placeholder="Write a local draft…"></textarea><div class="row"><small>Offline · No model connected</small><div class="grow"></div><small role="status">Saved locally</small></div></div></div>';
  const t=el.querySelector('textarea');t.value=get('draft')||'';
  t.oninput=()=>{
    const v=views.get('agent');try{save('draft',t.value);v.failedSave=false}catch{v.failedSave=true}
    el.querySelector('[role=status]').textContent=v.failedSave?'Save failed. Copy your draft.':'Saved locally';
  };
}
function office(el){
  const rooms=[['Product & release','Noor','Kade','Amara'],['Research & Knowledge','Dumpling','Freya','Inés'],['People & Organisation','Maya','Kwame','Jin'],['Environment & Studio','Kenji','Elena','Luca']];
  el.innerHTML='<div class="pane"><header><h1>Office</h1><button aria-pressed="true">Floor</button><button>List</button><div class="grow"></div><span class="chip">Sample roster · Offline</span></header><input type="search" aria-label="Search the office" placeholder="Search the office"><div class="grid"></div></div>';
  const area=el.querySelector('.grid'),search=el.querySelector('input');
  function paint(){
    area.innerHTML=rooms.map(([room,...people])=>{
      const visible=people.filter(p=>(room+' '+p).toLowerCase().includes(search.value.toLowerCase()));
      return visible.length?'<section class="room"><h3>'+room+'</h3>'+visible.map(p=>'<div class="person"><span class="avatar">'+p[0]+'</span>'+p+'<div class="grow"></div><small>Idle</small></div>').join('')+'</section>':'';
    }).join('')||'<p>No matches</p>';
  }
  const buttons=el.querySelectorAll('button');
  buttons.forEach((b,i)=>b.onclick=()=>{buttons.forEach(x=>x.setAttribute('aria-pressed',x===b));area.style.gridTemplateColumns=i?'1fr':''});
  search.oninput=paint;paint();
}
function preferences(){
  settings.innerHTML='<aside><h2>Settings</h2><small>ENVIRONMENT</small><button aria-pressed="true">'+icon('apps',17)+'Windows and tabs</button></aside><div class="pane"><button class="corner" aria-label="Close settings">'+icon('close')+'</button><h1>Windows and tabs</h1><div class="row"><div class="grow">Tabs<br><small>Automatic shows tabs when two or more items are open.</small></div><select aria-label="Tabs"><option value="always">Always</option><option value="automatic">Automatic</option><option value="never">Never</option></select></div><label class="row"><div class="grow">Fold unused tabs after a day<br><small>Find them in Switch open work. Your work stays open.</small></div><input type="checkbox" role="switch"></label><p class="empty">This local preview keeps up to '+limit+' views open. Switch between them using the rail or the D menu.</p></div>';
  const select=settings.querySelector('select'),fold=settings.querySelector('input');
  select.value=get('tabs')||'always';fold.checked=get('fold')==='1';
  select.onchange=()=>{preference('tabs',select.value);controls()};
  fold.onchange=()=>{preference('fold',fold.checked?'1':'0');controls()};
  settings.querySelector('.corner').onclick=()=>settings.close();settings.showModal();
}
// The only scripts accepted here are the three reviewed, local editors.
function register(id,html){if(apps.some(a=>a.id===id))scripts.set(id,html)}
function editor(id,v){
  const f=docs.get(id),el=v.el;
  const live=()=>views.get(id)===v&&!v.stopped;
  function fail(){
    if(!live())return;
    v.stopped=true;clearTimeout(v.timer);
    el.innerHTML='<div class="pane"><h2>Can’t open '+esc(f.title)+'</h2><p class="empty">Check that you extracted the full workspace folder. Saved files remain in place.</p><button class="primary">Try again</button><button data-open="desk">Return to DaDesk</button></div>';
    el.querySelector('.primary').onclick=()=>{const next={el,last:Date.now()};views.set(id,next);editor(id,next)};
  }
  el.innerHTML='<div class="pane" role="status">Opening '+esc(names[f.editor])+'…</div>';
  const ready=()=>v.frame?.contentDocument?.querySelector('#app > *');
  v.timer=setTimeout(()=>{if(!ready()&&!v.failedSave)fail()},12000);
  function mount(){
    if(!live())return;
    if(!scripts.has(f.editor))return fail();
    const frame=document.createElement('iframe');frame.title=names[f.editor];v.frame=frame;
    frame.onload=()=>{if(live()&&ready())clearTimeout(v.timer)};
    frame.srcdoc=scripts.get(f.editor);el.replaceChildren(frame);
  }
  if(scripts.has(f.editor))return mount();
  const script=document.createElement('script');
  script.src=f.editor+'.js';script.onerror=fail;script.onload=mount;document.head.append(script);
}
function owner(w){
  for(const [id,v] of views)if(!v.stopped&&v.frame?.contentWindow===w&&docs.has(id))return docs.get(id);
  throw Error('Inactive editor');
}
window.daEnvironment=Object.freeze({
  blank:false,
  initial(w,seed){const f=owner(w);return {...seed,id:f.id,title:f.title}},
  storage(w){
    const file=owner(w),target='da-preview/1/'+file.id;
    function pref(k){if(!k.startsWith(target+'/prefs/'))throw Error('Wrong preference');return 'prefs/'+file.id+'/'+k.slice(target.length+7)}
    return {
      getItem(k){const f=owner(w);return k===target?(f.data?JSON.stringify(f.data):null):get(pref(k))},
      setItem(k,value){
        const f=owner(w),v=views.get(f.id);
        if(k!==target)return save(pref(k),value);
        try{
          const data=JSON.parse(value);
          if(data.id!==f.id||typeof data.title!=='string')throw Error('Wrong document');
          const next={...f,title:data.title,data,time:Date.now()};
          save(key(f.id),JSON.stringify(next));v.failedSave=false;
          docs.set(f.id,next);clearTimeout(v.timer);if(f.title!==next.title)controls();
          if(active==='desk')desk(views.get('desk').el);
        }catch(e){v.failedSave=true;tell('Save failed. Copy your changes before leaving.');throw e}
      },
      removeItem(k){owner(w);localStorage.removeItem(prefix+pref(k))}
    };
  }
});
document.addEventListener('contextmenu',e=>{
  const b=e.target.closest('[data-open]');if(!b)return;
  const id=b.dataset.open;if(!names[id]&&!docs.has(id))return;
  e.preventDefault();
  const options=[[views.has(id)?'Switch to tab':'Open in new tab',()=>openView(id)]];
  if(views.has(id))options.push(['Close tab',()=>closeView(id)]);
  popup(b,options,[e.clientX,e.clientY]);
});
document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target))menu.hidden=true});
document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  const d=b.dataset;
  if(d.open)openView(d.open);
  if(d.close)closeView(d.close);
  if(d.example)newFile(apps.find(x=>x.id===d.example));
  if(d.kind){filter=d.kind;list='Recent';samples=false;openView('desk')}
  if(d.list){list=d.list;openView('desk')}
  if(d.star){preference('star/'+d.star,get('star/'+d.star)?'':'1');openView('desk')}
  if(d.task==='samples'){samples=true;openView('desk')}
  if(d.task==='new')popup(b,apps.map(a=>[a.name+' · '+a.sample,()=>newFile(a)]));
  if(d.task==='settings')preferences();
  if(d.task==='profile')tell('Local research profile · No sign-in or sync');
  if(d.task==='switch')popup(b,[...[...views.keys()].map(id=>[label(id),()=>openView(id)]),['Close current tab',()=>closeView(active)],['Windows and tabs',preferences]]);
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape')menu.hidden=true;
  if(e.key==='Tab'&&e.ctrlKey){e.preventDefault();const ids=[...views.keys()];openView(ids[(ids.indexOf(active)+(e.shiftKey?-1:1)+ids.length)%ids.length])}
});
try{
  for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i);if(!k.startsWith(prefix+'file/'))continue;
    const f=JSON.parse(localStorage.getItem(k));
    if(!/^[0-9a-f-]{36}$/.test(f.id)||prefix+key(f.id)!==k||!apps.some(a=>a.id===f.editor)||typeof f.title!=='string')throw Error('Invalid file');
    docs.set(f.id,f);
  }
  openView('desk');
}catch{document.querySelector('#views').textContent='Could not read the local workspace. Check storage access. Your original data was left in place.'}
