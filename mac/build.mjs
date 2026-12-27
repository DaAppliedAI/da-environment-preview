import {readFileSync as read,writeFileSync as write,cpSync,mkdirSync} from 'node:fs';
import {execFileSync as exec} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';

const dir=fileURLToPath(new URL('.',import.meta.url));
const out=resolve(process.argv[2] || join(dir,'../dist-mac'));
const zip=join(dir,'../archive/Da-Environment-browser.zip');
const hash=b=>createHash('sha256').update(b).digest('hex');
assert.equal(hash(read(zip)), 'bb1a3ec50367a75966c115cfc852e524787451c00e93646a7647ca9e05faad2c');
const browser=exec('unzip',['-p',zip,'Browser/index.html'],{maxBuffer:32*1024*1024,encoding:'utf8'});
const {apps,icons}=JSON.parse(browser.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
const web=join(out,'Workspace');
mkdirSync(web,{recursive:true});
const copy=(src,dest=src)=>cpSync(join(dir,src),join(web,dest),{recursive:true});
for(const name of ['tabs.css','workspace.css','workspace.js','index.html'])copy(name);
copy('../browser/fonts','fonts');
copy('../browser/tokens.css','tokens.css');
for(const name of ['LICENSE','NOTICE.md','THIRD_PARTY_NOTICES.md'])copy('../'+name,name);
exec('unzip',['-oq',zip,'Browser/LICENSES/*','-d',web]);
const bundle={icons,apps:[]};
for(const {html,id,name,tile,sample,noun} of apps){
  bundle.apps.push({id,name,tile,sample,noun});
  if(html)write(join(web,id+'.js'),'register('+JSON.stringify(id)+','+JSON.stringify(html)+');\n');
}
write(join(web,'catalog.js'),'const catalog='+JSON.stringify(bundle)+';\n');
console.log('Desktop workspace ready. Editor scripts load on first use.');
for(const f of ['Preview.swift','build.sh','README.md'])cpSync(join(dir,f),join(out,f));
