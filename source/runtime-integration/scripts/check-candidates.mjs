import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,cp} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {verifyCandidate,createCandidate,requireNode,sha,fileHash,packageRoot} from './candidate.mjs';
const [sourceArg,candidateFile,candidateSha256,outArg]=process.argv.slice(2);
if(!outArg)throw Error('Usage: node scripts/check-candidates.mjs SOURCE_ROOT CANDIDATE SHA256 NEW_EXTERNAL_CHECK_DIRECTORY');
const sourceRoot=resolve(sourceArg),out=resolve(outArg);await mkdir(out,{recursive:false});
const base=await verifyCandidate({sourceRoot,candidateFile,candidateSha256}),results=[];
async function rejects(name,work,pattern){await assert.rejects(work,pattern);results.push({name,passed:true});}
await rejects('wrong pinned candidate digest',()=>verifyCandidate({sourceRoot,candidateFile,candidateSha256:'0'.repeat(64)}),/Candidate digest mismatch/);
for(const [key,value,pattern]of [['revision','different-revision',/revision does not match/],['inventorySha256','0'.repeat(64),/Inventory digest mismatch/],['integrationSourcesSha256','0'.repeat(64),/Integration source digest mismatch/],['reviewedUpstreamSha256','0'.repeat(64),/Reviewed pin set mismatch/]]){
 const file=join(out,key+'.json');await writeFile(file,JSON.stringify({...base.candidate,[key]:value}));const alteredHash=await fileHash(file);await rejects('mismatched '+key,()=>verifyCandidate({sourceRoot,candidateFile:file,candidateSha256:alteredHash}),pattern);
}
assert.throws(()=>requireNode('24.18.1'),/Node >=24.23.0/);requireNode('24.23.0');assert.throws(()=>requireNode('26.0.0'),/Node >=24.23.0/);results.push({name:'Node 24.18.1 refused; 24.23.0 accepted; unqualified major refused',passed:true});
const makeClone=async name=>{const dir=join(out,name,'source');await cp(sourceRoot,dir,{recursive:true,filter:path=>!path.split('/').includes('node_modules')});return dir;};
const changed=await makeClone('changed-upstream'),name=Object.keys(base.reviewed.files)[0];
await writeFile(join(changed,name),(await readFile(join(changed,name),'utf8'))+'\n// deliberate isolated mismatch\n');
let manifest=JSON.parse(await readFile(join(changed,'INPUTS.json'),'utf8'));manifest.files[name]=await fileHash(join(changed,name));manifest.revision='fixture.changed-upstream';await writeFile(join(changed,'INPUTS.json'),JSON.stringify(manifest));
await rejects('honestly rehashed inventory cannot authorize changed reviewed upstream',()=>createCandidate({sourceRoot:changed,revision:manifest.revision,coverage:'upstream-snapshot',out:join(out,'changed-upstream.json')}),/Reviewed upstream mismatch/);
const missing=await makeClone('missing-combined');
await rejects('combined inventory must include integration package',()=>createCandidate({sourceRoot:missing,revision:base.candidate.revision,coverage:'combined-source',out:join(out,'missing-combined.json')}),/Combined inventory omits/);
const imported=await makeClone('unreviewed-import'),pkg=join(imported,'runtime-integration');
await cp(join(packageRoot,'node_modules'),join(pkg,'node_modules'),{recursive:true});
await writeFile(join(pkg,'src/index.ts'),(await readFile(join(pkg,'src/index.ts'),'utf8'))+"\nimport '../../work/Host/host/scripts/verify-runtime-packages.mjs';\n");
const newCandidate=await createCandidate({sourceRoot:imported,revision:base.candidate.revision,coverage:'upstream-snapshot',out:join(out,'unreviewed-import.json')});
const build=spawnSync(process.execPath,[join(pkg,'scripts/build.mjs'),'--candidate',newCandidate.candidateFile,'--candidate-sha256',newCandidate.candidateSha256,'--out',join(out,'unreviewed-build')],{encoding:'utf8',timeout:60000});
await writeFile(join(out,'unreviewed-build.log'),build.stdout+build.stderr);assert.notEqual(build.status,0);assert.match(build.stdout+build.stderr,/Actual upstream import closure differs/);results.push({name:'new actual upstream import rejected although candidate and inventory validate',passed:true});
const blocked=spawnSync(process.execPath,[join(packageRoot,'scripts/build.mjs'),'--candidate',candidateFile,'--candidate-sha256',candidateSha256,'--out',join(sourceRoot,'runtime-integration','disallowed-build')],{encoding:'utf8',timeout:60000});assert.notEqual(blocked.status,0);assert.match(blocked.stdout+blocked.stderr,/output must be outside/);results.push({name:'generated output inside inventoried source refused',passed:true});
await verifyCandidate({sourceRoot,candidateFile,candidateSha256});
const report={passed:true,checks:results,sourceUnchanged:true,candidate:base.candidate.revision};await writeFile(join(out,'checks.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
