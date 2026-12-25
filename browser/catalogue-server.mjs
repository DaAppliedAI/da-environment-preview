import {createInterface} from 'node:readline';
import {readFileSync} from 'node:fs';
import {appInfo,connections,toolSession} from './tools.mjs';
const apps=JSON.parse(readFileSync(new URL('./catalogue.json',import.meta.url),'utf8'));
const send=toolSession(connections.find(c=>c.id==='catalogue'),()=>appInfo(apps));
for await (const line of createInterface({input:process.stdin,crlfDelay:Infinity})) {
  let reply;
  try{ reply=send(JSON.parse(line)); }
  catch{ reply={jsonrpc:'2.0',id:null,error:{code:-32700,message:'Invalid JSON'}}; }
  if(reply)process.stdout.write(JSON.stringify(reply)+'\n');
}
