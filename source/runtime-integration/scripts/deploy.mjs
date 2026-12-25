import {mkdir,cp,readFile,writeFile,stat} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const [build,outArg]=process.argv.slice(2);if(!build||!outArg)throw Error('Usage: node scripts/deploy.mjs EXTERNAL_BUILD NEW_DEPLOY_DIRECTORY');const output=resolve(outArg);
try{await stat(output);throw Error('Deploy directory must be new.');}catch(e){if(e.code!=='ENOENT')throw e;}
const receipt=JSON.parse(await readFile(resolve(build,'build.json'),'utf8'));if(receipt.passed!==true)throw Error('Successful build receipt required.');
await mkdir(output,{recursive:true});for(const name of ['dist','schemas','target.json','build.json','TARGET.md','README.md','API.md','NATIVE-WIRING.md','CAPABILITIES.json'])await cp(resolve(build,name),resolve(output,name),{recursive:true,errorOnExist:true});
await cp(resolve(root,'DEPENDENCIES.md'),resolve(output,'DEPENDENCIES.md'));
await cp(resolve(root,'test'),resolve(output,'test'),{recursive:true});await mkdir(resolve(output,'example'));for(const name of ['built.mjs','smoke.mjs'])await cp(resolve(root,'example',name),resolve(output,'example',name));
const pkg=JSON.parse(await readFile(resolve(root,'package.json'),'utf8'));pkg.scripts={test:'node --test test/*.test.mjs',smoke:'node example/smoke.mjs'};pkg.main='./dist/index.js';pkg.types='./dist/index.d.ts';pkg.exports={'.':{types:'./dist/index.d.ts',import:'./dist/index.js'},'./example':'./dist/example-adapter.js'};
await writeFile(resolve(output,'package.json'),JSON.stringify(pkg,null,2)+'\n');await cp(resolve(root,'package-lock.json'),resolve(output,'package-lock.json'));console.log(JSON.stringify({deploy:output,identity:receipt.identity}));
