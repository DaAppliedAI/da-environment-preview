import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),out=resolve(process.argv[2]??'');if(!process.argv[2])throw Error('Supply the external build output directory.');
await mkdir(resolve(out,'typecheck'),{recursive:true});
let consumer=await readFile(resolve(root,'test/public-types.ts'),'utf8');consumer=consumer.replace("'../index.js'","'../dist/index.js'");await writeFile(resolve(out,'typecheck/public-types.mts'),consumer);
await writeFile(resolve(out,'typecheck/tsconfig.json'),JSON.stringify({compilerOptions:{target:'ES2024',module:'NodeNext',moduleResolution:'NodeNext',strict:true,types:[],lib:['ES2024','DOM'],noEmit:true},files:['public-types.mts']}));
const result=spawnSync(process.execPath,[resolve(root,'node_modules/typescript/bin/tsc'),'-p',resolve(out,'typecheck/tsconfig.json')],{stdio:'inherit'});if(result.status!==0)process.exit(result.status??1);
