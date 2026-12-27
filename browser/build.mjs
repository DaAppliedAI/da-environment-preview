import {execFileSync as exec} from 'node:child_process';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,cpSync,existsSync,readdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {parseSkill} from './skills.mjs';
import {validate, checkMedia,sha,profile} from './contract.mjs';

const root=fileURLToPath(new URL('../', import.meta.url));
const read=f=>readFileSync(f,'utf8');
const load=f=>JSON.parse(read(f));
const browser=join(root,'browser');
const args=process.argv.slice(2);
assert.ok(args.every(x=>x.startsWith('--apps=')||x==='--shell-only')&&args.filter(x=>x.startsWith('--apps=')).length<=1,'Use --apps=id,id or --shell-only');
const selection=args.find(x=>x.startsWith('--apps='))?.slice(7);
const catalogue=load(join(browser,'catalogue.json'));
validate(catalogue);
const apps=profile(catalogue,selection);
const out=join(root,selection===undefined?'dist':'dist-'+apps.map(a=>a.id).join('-'));
const cache=join(root,'.cache');
validate(apps);
const uri=(type,data)=>'data:'+type+';base64,'+data.toString('base64');
const inline=(type,file)=>uri(type,readFileSync(file));
const notices=join(out,'LICENSES');
mkdirSync(cache,{recursive:true});
mkdirSync(notices,{recursive:true});
cpSync(join(root,'LICENSES'),notices,{recursive:true});
for(const name of ['LICENSE','NOTICE.md','THIRD_PARTY_NOTICES.md']) cpSync(join(name==='NOTICE.md'?browser:root,name),join(out,name));

function sources(a) {
  const local=process.env.DA_SOURCES;
  const repo=local ? resolve(local,a.id) : join(cache,'git-'+a.id);
  if(!local && !existsSync(repo)) exec('git',['init','--bare','-q',repo]);
  const git=(...args)=>exec('git',['-C',repo,...args],{maxBuffer:64*1024*1024});
  if(!local) git('fetch','-q','--depth=1',a.repository+'.git','refs/tags/v'+a.version);
  assert.equal(git('rev-parse','--verify',(local?a.commit:'FETCH_HEAD')+'^{commit}').toString().trim(),a.commit);
  const dir=mkdtempSync(join(cache,a.id+'-'));
  exec('tar',['-xf','-','-C',dir],{input:git('archive',a.commit)});
  const record=load(join(dir,'lab/records.json')).find(r=>r.kind==='artifact'&&r.id===a.id);
  assert.equal(record.repository,a.repository);
  assert.equal(record.version,a.version);
  assert.equal(record.path,a.entry);
  assert.equal(record.source,a.repository+'/releases/tag/v'+a.version);
  for(const name of ['LICENSE','LICENSES','THIRD_PARTY_NOTICES.md','NOTICE']) {
    cpSync(join(dir,name),join(notices,a.id,name),{recursive:true});
  }
  return dir;
}

// The three pinned examples use the same transaction adapter. Supply a per-file
// identity and storage port before mounting the upstream editor unchanged.
function compile(a,dir) {
  const entry=join(dir,a.entry);
  let src=read(entry);
  const change=(from,to)=>{
    assert.equal(src.split(from).length,2,'Review upstream entry before adapting '+a.id);
    src=src.replace(from,()=>to);
  };
  const env='(window.parent as any).daEnvironment';
  change(', doc, localStorage)',', '+env+'.initial(window, doc), '+env+'.storage(window))');
  if(a.id==='dasheets') {
    change('const host = localHost','if ('+env+'.blank) {doc.sheets[0].cells={}; doc.sheets[0].name="Sheet 1";}\n  const host = localHost');
  } else {
    const heading=a.id==='daslides'?'New presentation':'New document';
    change('compileHtml(', 'compileHtml('+env+'.blank ? \'<section data-page style="padding:72px"><h1>'+heading+'</h1><p>Start writing here.</p></section>\' : ');
  }
  writeFileSync(entry,src);
  const run=(...args)=>exec('npm',args,{cwd:dir,stdio:'inherit'});
  run('ci','--ignore-scripts','--no-audit','--no-fund');
  run('run','build');
  const dist=join(dir,'dist',a.id);
  cpSync(join(dist,'license.md'),join(notices,a.id,'compiled.md'));
  let html=read(join(dist,'index.html')).replace(/<link rel="icon"[^>]*>/g,'')
    .replace(/<link rel="stylesheet"[^>]*href="\.\/([\w.-]+\.css)"[^>]*>/g,(_,name)=>'<style>'+read(join(dist,name))+'</style>');
  // Vite can emit a separate SVG for an icon containing a gradient. A srcdoc
  // frame has no asset directory, so resolve those URLs here as well.
  html=html.replace(/new URL\(`([\w.-]+\.svg)`,import\.meta\.url\)\.href/g,
    (_,name)=>JSON.stringify(inline('image/svg+xml',join(dist,name))));
  assert.ok(!html.includes('import.meta.url'),'Unbundled editor asset in '+a.id);
  assert.ok(html.includes('<script type="module">') && !/<link rel="stylesheet"|<script[^>]+ src=/.test(html));
  return html;
}
const lock=sha(read(import.meta.filename)+JSON.stringify(apps)+read(join(browser,'contract.mjs')));
const built=join(cache,lock+'.json');
if(process.argv.includes('--shell-only')) {
  for(const a of apps.filter(a=>!a.members))assert.ok(existsSync(join(notices,a.id,'compiled.md')));
  apps.splice(0,apps.length,...load(built));
} else {
  const seen=new Set();
  for(const a of apps) {
    const dir=sources(a);
    a.tile=inline('image/svg+xml',join(dir,a.tile));
    for(const [key,name] of Object.entries(a.posters)) {
      const bytes=readFileSync(join(dir,name));
      checkMedia(key,bytes);
      assert(!seen.has(sha(bytes)),'Duplicate artwork');
      seen.add(sha(bytes));
      a.posters[key]=uri('image/png',bytes);
    }
    if(a.members) {
      const collection=load(join(dir,'apps',a.id,'collection.json'));
      assert.equal(collection.name,a.name);
      assert.deepEqual(collection.editors.map(x=>x.id),catalogue.find(x=>x.id===a.id).members);
      for(const item of collection.editors) {
        const editor=apps.find(x=>x.id===item.id);
        if(!editor)continue;
        assert.equal(editor.name,item.name);
        assert.equal(editor.kind,item.kind);
        assert.match(item.sample,/^[^<>"&\x00-\x1f]{2,80}$/);
        editor.sample=item.sample;
      }
    } else {
      a.html=compile(a,dir);
      // A standalone editor can supply the starter without fetching DaDesk.
      a.sample=({daslides:'Garden talk',dadocs:'Garden notes',dasheets:'Plant inventory'})[a.id];
      assert.ok(a.sample,'Provide a starter for '+a.id);
    }
    a.bytes=Buffer.byteLength(a.html||JSON.stringify(a.members));
  }
  writeFileSync(built,JSON.stringify(apps));
}
const skills=readdirSync(join(browser,'skills')).sort().map(name=>{
  const skill=parseSkill(read(join(browser,'skills',name,'SKILL.md')));
  assert.equal(skill.name,name);
  return skill;
});
const scripts=['tools.mjs','skills.mjs','library.js','app.js'].map(name=>{
  const source=read(join(browser,name)).replace(/^export /gm,'');
  assert.ok(!/<\/script/i.test(source));
  return source;
}).join('\n');
let css=read(join(browser,'tokens.css'))+(read(join(browser,'app.css'))+read(join(browser,'library.css'))).replace(/url\((\w+\.woff2)\)/g,(_,file)=>'url('+inline('font/woff2',join(browser,'fonts',file))+')');
const json=JSON.stringify({apps,skills,icons:load(join(browser,'solar.json'))}).replaceAll('<','\\u003c');
const html='<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Discover · Da Environment</title><style>'+css+'</style></head><body><div id="root"></div><dialog></dialog><script id="data" type="application/json">'+json+'</script><script>'+scripts+'</script></body></html>';
writeFileSync(join(out,'index.html'),html);
console.log('Da Environment',Buffer.byteLength(html),sha(html));
