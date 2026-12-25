import {resolve,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=process.env.DA_RUNTIME_BUILD?resolve(process.env.DA_RUNTIME_BUILD):fileURLToPath(new URL('..',import.meta.url));
export const {createRuntimeClient,COMPATIBILITY,SERVICE_TOOLS}=await import(pathToFileURL(join(root,'dist/index.js')));
export const {openExampleHost}=await import(pathToFileURL(join(root,'dist/example-adapter.js')));
