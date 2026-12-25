import {readFile,readdir,lstat,realpath,writeFile} from 'node:fs/promises';
import {resolve,relative,isAbsolute,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
export const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export const packageRoot=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export function requireNode(version=process.versions.node){const [major,minor]=version.split('.').map(Number);if(major!==24||minor<23)throw Error(`Node >=24.23.0 <25 required; found ${version}. The Mac kit Node 24.18.1 is not qualified; do not replace its toolchain.`);}
export const inside=(parent,child)=>{const r=relative(parent,child);return r===''||(!r.startsWith('..')&&!isAbsolute(r));};
const safe=name=>typeof name==='string'&&!isAbsolute(name)&&name.split('/').every(s=>s&&s!=='.'&&s!=='..')&&!name.includes('\\');
export async function fileHash(path){if(!(await lstat(path)).isFile())throw Error('Regular non-symlink input required: '+path);return sha(await readFile(path));}
export async function integrationInputs(root){const files={};async function walk(dir){for(const e of (await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)){if(['node_modules','.git'].includes(e.name))continue;const path=resolve(dir,e.name);if(e.isSymbolicLink())throw Error('Symlink package input refused');if(e.isDirectory())await walk(path);else if(e.isFile())files[relative(root,path).replaceAll('\\','/')]=await fileHash(path);}}await walk(root);return {files,sha256:sha(JSON.stringify(Object.fromEntries(Object.entries(files).sort(([a],[b])=>a<b?-1:a>b?1:0))))};}
export async function verifyCandidate({sourceRoot,candidateFile,candidateSha256}){
 requireNode();sourceRoot=await realpath(sourceRoot);candidateFile=await realpath(candidateFile);
 if(inside(sourceRoot,candidateFile))throw Error('Candidate descriptor must be outside inventoried source.');
 if(!/^[a-f0-9]{64}$/.test(candidateSha256??''))throw Error('Explicit candidate SHA-256 required.');
 const bytes=await readFile(candidateFile);if(sha(bytes)!==candidateSha256)throw Error('Candidate digest mismatch.');
 const c=JSON.parse(bytes),keys=['format','revision','hostApi','inventorySha256','integrationSourcesSha256','reviewedUpstreamSha256','coverage'];
 if(Object.keys(c).some(k=>!keys.includes(k))||keys.some(k=>!(k in c))||c.format!=='da.runtime-candidate.v1'||!/^[-a-zA-Z0-9._]{1,120}$/.test(c.revision)||c.hostApi!=='0.1.35'||!['upstream-snapshot','combined-source'].includes(c.coverage)||['inventorySha256','integrationSourcesSha256','reviewedUpstreamSha256'].some(k=>!/^[a-f0-9]{64}$/.test(c[k])))throw Error('Invalid candidate descriptor.');
 const manifestPath=resolve(sourceRoot,'INPUTS.json');if(await fileHash(manifestPath)!==c.inventorySha256)throw Error('Inventory digest mismatch.');
 const manifest=JSON.parse(await readFile(manifestPath,'utf8'));if(manifest.revision!==c.revision)throw Error('Candidate revision does not match inventory revision.');
 if(!manifest.files||typeof manifest.files!=='object'||Array.isArray(manifest.files))throw Error('Invalid inventory files.');
 for(const [name,digest]of Object.entries(manifest.files)){if(!safe(name)||!/^[a-f0-9]{64}$/.test(digest))throw Error('Invalid inventory entry: '+name);if(await fileHash(resolve(sourceRoot,name))!==digest)throw Error('Inventory input mismatch: '+name);}
 const pkg=resolve(sourceRoot,'runtime-integration');
 const reviewPath=resolve(pkg,'reviewed-upstream.json');if(c.reviewedUpstreamSha256!=='8fc7fc69ece715b372273acb34f806df8cc61dec4794ebf785eb4dbd03f8b56f'||await fileHash(reviewPath)!==c.reviewedUpstreamSha256)throw Error('Reviewed pin set mismatch.');
 const reviewed=JSON.parse(await readFile(reviewPath,'utf8'));
 if(reviewed.format!=='da.runtime-reviewed-upstream.v1'||Object.keys(reviewed.files).length!==78)throw Error('Unexpected reviewed upstream pin set.');
 for(const [name,digest]of Object.entries(reviewed.files)){if(!safe(name)||manifest.files[name]!==digest||await fileHash(resolve(sourceRoot,name))!==digest)throw Error('Reviewed upstream mismatch: '+name);}
 const integration=await integrationInputs(pkg);if(integration.sha256!==c.integrationSourcesSha256)throw Error('Integration source digest mismatch.');
 if(c.coverage==='combined-source')for(const [name,digest]of Object.entries(integration.files))if(manifest.files['runtime-integration/'+name]!==digest)throw Error('Combined inventory omits/changes integration input: '+name);
 return {candidate:c,candidateSha256,manifest,reviewed,integration,sourceRoot,packageRoot:pkg};
}
export async function createCandidate({sourceRoot,revision,out,coverage}){
 requireNode();sourceRoot=await realpath(sourceRoot);out=resolve(out);const parent=await realpath(dirname(out));if(inside(sourceRoot,resolve(parent,relative(dirname(out),out))))throw Error('Candidate output must be outside source.');
 const manifest=JSON.parse(await readFile(resolve(sourceRoot,'INPUTS.json'),'utf8'));if(manifest.revision!==revision)throw Error('Requested revision must equal the honestly recorded inventory revision.');
 const pkg=resolve(sourceRoot,'runtime-integration'),integration=await integrationInputs(pkg);
 const candidate={format:'da.runtime-candidate.v1',revision,hostApi:'0.1.35',inventorySha256:await fileHash(resolve(sourceRoot,'INPUTS.json')),integrationSourcesSha256:integration.sha256,reviewedUpstreamSha256:await fileHash(resolve(pkg,'reviewed-upstream.json')),coverage};
 await writeFile(out,JSON.stringify(candidate,null,2)+'\n',{flag:'wx'});
 const candidateSha256=await fileHash(out);await verifyCandidate({sourceRoot,candidateFile:out,candidateSha256});return {candidateFile:out,candidateSha256,...candidate};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=Object.fromEntries(process.argv.slice(2).reduce((rows,x,i,a)=>i%2?rows:[...rows,[x,a[i+1]]],[]));
 for(const key of ['--source-root','--revision','--out','--coverage'])if(!args[key])throw Error('Required '+key);
 console.log(JSON.stringify(await createCandidate({sourceRoot:args['--source-root'],revision:args['--revision'],out:args['--out'],coverage:args['--coverage']})));
}
