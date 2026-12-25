import {build} from 'esbuild';
import {mkdir,writeFile,readFile,realpath,stat} from 'node:fs/promises';
import {resolve,dirname,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {verifyCandidate,inside,sha,fileHash} from './candidate.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const args=Object.fromEntries(process.argv.slice(2).reduce((rows,x,i,a)=>i%2?rows:[...rows,[x,a[i+1]]],[]));
for(const key of ['--candidate','--candidate-sha256','--out'])if(!args[key])throw Error('Required '+key);
const v=await verifyCandidate({sourceRoot:resolve(root,'..'),candidateFile:args['--candidate'],candidateSha256:args['--candidate-sha256']});
const out=resolve(args['--out']);await mkdir(dirname(out),{recursive:true});if(inside(v.sourceRoot,resolve(await realpath(dirname(out)),out.split('/').at(-1))))throw Error('Build output must be outside inventoried source.');
try{await stat(out);throw Error('Build output must be new.');}catch(e){if(e.code!=='ENOENT')throw e;}
const identity={integration:'0.3.0',backend:'0.1.0',hostApi:v.candidate.hostApi,source:v.candidate.revision,inventorySha256:v.candidate.inventorySha256,candidateSha256:v.candidateSha256,integrationSourcesSha256:v.candidate.integrationSourcesSha256,reviewedUpstreamSha256:v.candidate.reviewedUpstreamSha256,objectstack:'18.6.0',mcp:'2025-11-25'};
await mkdir(resolve(out,'dist'),{recursive:true});
const result=await build({absWorkingDir:root,entryPoints:{index:'src/index.ts','example-adapter':'example/adapter.ts'},outdir:resolve(out,'dist'),bundle:true,packages:'external',platform:'node',target:'node24',format:'esm',metafile:true,define:{__DA_TARGET__:JSON.stringify(identity)},plugins:[{name:'reviewed-owned-contract',setup(builder){builder.onResolve({filter:/^zod$/},()=>({path:createRequire(resolve(root,'package.json')).resolve('zod')}));builder.onResolve({filter:/^@dawlad\//},a=>{if(a.path!=='@dawlad/spec')throw Error('Unreviewed private import '+a.path);return {path:resolve(root,'../work/Host/packages/protocol/src/index.ts')};});}}]});
for(const output of Object.values(result.metafile.outputs))for(const item of output.imports)if(item.path.startsWith('@dawlad/'))throw Error('Private dependency escaped bundling.');
const actual={};for(const name of Object.keys(result.metafile.inputs)){const full=resolve(root,name);if(!inside(v.sourceRoot,full))throw Error('Input escaped inventoried source: '+name);if(!inside(root,full)){const path=relative(v.sourceRoot,full);actual[path]=await fileHash(full);}}
if(JSON.stringify(Object.entries(actual).sort())!==JSON.stringify(Object.entries(v.reviewed.files).sort()))throw Error('Actual upstream import closure differs from reviewed pins.');
// Recheck after compilation: no changed input can be blessed by a successful earlier admission.
await verifyCandidate({sourceRoot:v.sourceRoot,candidateFile:args['--candidate'],candidateSha256:args['--candidate-sha256']});
const replacements={'{{SOURCE}}':identity.source,'{{INVENTORY_SHA256}}':identity.inventorySha256,'{{CANDIDATE_SHA256}}':identity.candidateSha256,'{{INTEGRATION_SOURCES_SHA256}}':identity.integrationSourcesSha256,'{{REVIEWED_UPSTREAM_SHA256}}':identity.reviewedUpstreamSha256};
const render=s=>Object.entries(replacements).reduce((s,[from,to])=>s.replaceAll(from,to),s);
await writeFile(resolve(out,'dist/index.d.ts'),render(await readFile(resolve(root,'index.d.ts'),'utf8')));
const outputPackage=JSON.parse(await readFile(resolve(root,'package.json'),'utf8'));outputPackage.scripts={};await writeFile(resolve(out,'package.json'),JSON.stringify(outputPackage,null,2)+'\n');await writeFile(resolve(out,'package-lock.json'),await readFile(resolve(root,'package-lock.json')));
await writeFile(resolve(out,'target.json'),JSON.stringify({identity,candidate:v.candidate},null,2)+'\n');
await writeFile(resolve(out,'dist/source-pins.json'),JSON.stringify({identity,upstream:actual,integration:v.integration.files},null,2)+'\n');
const {SERVICE_TOOLS,COMPATIBILITY}=await import(resolve(out,'dist/index.js'));if(JSON.stringify(COMPATIBILITY)!==JSON.stringify(identity))throw Error('API target identity mismatch.');
await mkdir(resolve(out,'schemas'));await writeFile(resolve(out,'schemas/service-tools.json'),JSON.stringify({compatibility:identity,tools:SERVICE_TOOLS},null,2)+'\n');
const caps=JSON.parse(render(await readFile(resolve(root,'CAPABILITIES.json'),'utf8')));caps.compatibility=identity;await writeFile(resolve(out,'CAPABILITIES.json'),JSON.stringify(caps,null,2)+'\n');
for(const name of ['README.md','API.md','NATIVE-WIRING.md'])await writeFile(resolve(out,name),render(await readFile(resolve(root,name),'utf8')));
await writeFile(resolve(out,'TARGET.md'),`# Runtime target\n\nSource revision: ${identity.source}\n\nInventory SHA-256: ${identity.inventorySha256}\n\nCandidate SHA-256: ${identity.candidateSha256}\n\nInterface: ${identity.integration}; host API ${identity.hostApi}; ObjectStack ${identity.objectstack}.\n\nRequires Node >=24.23.0 <25. Mac kit Node 24.18.1 is unqualified.\n`);
await writeFile(resolve(out,'build.json'),JSON.stringify({passed:true,identity,inventoryFiles:Object.keys(v.manifest.files).length,verifiedUpstreamImports:Object.keys(actual).length,outputsOutsideSource:true},null,2)+'\n');
console.log(JSON.stringify({passed:true,out,identity,verifiedInputs:Object.keys(v.manifest.files).length,verifiedUpstreamImports:Object.keys(actual).length}));
