import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,mkdir} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
const root=process.env.DA_RUNTIME_BUILD?resolve(process.env.DA_RUNTIME_BUILD):resolve(dirname(fileURLToPath(import.meta.url)),'..');
const runtimeEntry=createRequire(join(root,'package.json')).resolve('@objectstack/runtime');
const runtimeRequire=createRequire(runtimeEntry);
const restRequire=createRequire(runtimeRequire.resolve('@objectstack/rest'));
const excelEntry=restRequire.resolve('exceljs'),excelRequire=createRequire(excelEntry),ExcelJS=excelRequire(excelEntry);
const excelRoot=dirname(excelEntry),cfFile=join(excelRoot,'lib/xlsx/xform/sheet/cf-ext/cf-rule-ext-xform.js'),readerFile=join(excelRoot,'lib/stream/xlsx/workbook-reader.js');
const cfRequire=createRequire(cfFile),readerRequire=createRequire(readerFile);
const uuid=cfRequire('uuid'),unzipper=readerRequire('unzipper');
const versions={objectstack:JSON.parse(await readFile(join(dirname(runtimeEntry),'../package.json'),'utf8')).version,exceljs:excelRequire('./package.json').version,unzipper:readerRequire('unzipper/package.json').version,uuid:cfRequire('uuid/package.json').version};
const receipts=process.env.DA_COMPAT_OUTPUT?resolve(process.env.DA_COMPAT_OUTPUT):await mkdtemp(join(tmpdir(),'runtime-exceljs-compat-'));
await mkdir(receipts,{recursive:true});
const digest=async p=>createHash('sha256').update(await readFile(p)).digest('hex');
async function receipt(name,value){await writeFile(join(receipts,name+'.json'),JSON.stringify({passed:true,versions,...value},null,2)+'\n');}
const rule=()=>({type:'iconSet',iconSet:'3Triangles',priority:1,showValue:true,cfvo:[{type:'percent',value:0},{type:'percent',value:33},{type:'percent',value:67}]});

test('ExcelJS resolves patched scoped leaves and real conditional-format UUID paths',{timeout:30000},async()=>{
  assert.deepEqual(versions,{objectstack:'18.6.0',exceljs:'4.4.0',unzipper:'0.12.5',uuid:'11.1.1'});
  const original=JSON.parse(await readFile(join(excelRoot,'package.json'),'utf8'));assert.equal(original.dependencies.unzipper,'^0.10.11');assert.equal(original.dependencies.uuid,'^8.3.0');
  const cfText=await readFile(cfFile,'utf8'),readerText=await readFile(readerFile,'utf8');assert(cfText.includes("const {v4: uuidv4} = require('uuid')"));assert(readerText.includes('unzip.Parse({forceStream: true})'));
  assert.equal(typeof uuid.v4,'function');assert.equal(typeof unzipper.Parse,'function');
  const CfRule=cfRequire(cfFile),ids=new Set();
  for(let i=0;i<32;i++){const model=rule();new CfRule().prepare(model);assert.match(model.x14Id,/^\{[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}\}$/);assert(uuid.validate(model.x14Id.slice(1,-1)));assert.equal(uuid.version(model.x14Id.slice(1,-1)),4);ids.add(model.x14Id);}
  assert.equal(ids.size,32);
  const xml=new CfRule().toXml(rule());const id=xml.match(/\bid="\{([0-9a-f-]+)\}"/i)?.[1];assert(id);assert(uuid.validate(id));assert.equal(uuid.version(id),4);
  await receipt('uuid-consumer',{consumer:'ExcelJS prepare() and renderIconSet fallback, no mocked generator',preparedIds:32,renderedId:id,paths:{excelEntry,uuid:cfRequire.resolve('uuid'),unzipper:readerRequire.resolve('unzipper')},consumerSha256:{conditionalFormatting:await digest(cfFile),streamingReader:await digest(readerFile)}});
});

test('benign XLSX write/read retains values and UUID-backed extension XML',{timeout:30000},async()=>{
  const path=join(receipts,'ordinary.xlsx'),wb=new ExcelJS.Workbook();wb.creator='synthetic-runtime-compat';const ws=wb.addWorksheet('Synthetic');
  ws.addRow(['Label','Units','Formula','Date','Link','Flag']);ws.addRow(['Résumé <&> β',3,{formula:'B2+B3',result:8},new Date('2026-12-24T00:00:00.000Z'),{text:'Synthetic link',hyperlink:'https://example.invalid/synthetic'},true]);ws.addRow(['Second',5]);ws.getCell('D2').numFmt='yyyy-mm-dd';ws.mergeCells('A6:B6');ws.getCell('A6').value='Merged synthetic';ws.addConditionalFormatting({ref:'B2:B3',rules:[rule()]});
  await wb.xlsx.writeFile(path);
  const read=new ExcelJS.Workbook();await read.xlsx.readFile(path);const actual=read.getWorksheet('Synthetic');assert.equal(actual.getCell('A2').value,'Résumé <&> β');assert.equal(actual.getCell('B2').value,3);assert.deepEqual(actual.getCell('C2').value,{formula:'B2+B3',result:8});assert.equal(actual.getCell('D2').value.toISOString(),'2026-12-24T00:00:00.000Z');assert.equal(actual.getCell('E2').value.hyperlink,'https://example.invalid/synthetic');assert.equal(actual.getCell('F2').value,true);assert.equal(actual.getCell('B6').value,'Merged synthetic');
  const zip=await unzipper.Open.file(path),entry=zip.files.find(x=>x.path==='xl/worksheets/sheet1.xml');assert(entry);const xml=(await entry.buffer()).toString();const ids=[...xml.matchAll(/\{([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\}/ig)].map(x=>x[1]);assert(ids.length);assert(ids.every(x=>uuid.validate(x)&&uuid.version(x)===4));
  await receipt('xlsx-roundtrip',{file:path,sha256:await digest(path),retained:['unicode/XML text','numbers','formula/cached result','date','hyperlink value','boolean','merged value'],extensionUuid:ids[0]});
});

test('real unzipper Parse supports ordinary and streaming-written XLSX reads',{timeout:30000},async()=>{
  const regular=join(receipts,'reader-ordinary.xlsx'),normal=new ExcelJS.Workbook();normal.addWorksheet('Normal').addRows([['Label','N'],['α',1],['β',2]]);await normal.xlsx.writeFile(regular);
  const streamPath=join(receipts,'streamed.xlsx'),writer=new ExcelJS.stream.xlsx.WorkbookWriter({filename:streamPath,useSharedStrings:true,useStyles:true});const sheet=writer.addWorksheet('Streamed');sheet.addRow(['Label','N','Double']).commit();for(let i=1;i<=100;i++)sheet.addRow([`Synthetic ${i}`,i,i*2]).commit();sheet.commit();await writer.commit();
  const outputs=[];
  for(const [file,input,expectedCount,expectedSum]of [[regular,regular,3,3],[streamPath,createReadStream(streamPath),101,5050]]){
    const reader=new ExcelJS.stream.xlsx.WorkbookReader(input,{worksheets:'emit',sharedStrings:'cache',styles:'cache',hyperlinks:'ignore',entries:'emit'});let count=0,sum=0,sheets=0;
    for await(const worksheet of reader){sheets++;for await(const row of worksheet){count++;if(typeof row.getCell(2).value==='number'){sum+=row.getCell(2).value;if(file===streamPath){assert.equal(row.getCell(1).value,`Synthetic ${row.getCell(2).value}`);assert.equal(row.getCell(3).value,row.getCell(2).value*2);}}}}
    assert.equal(sheets,1);assert.equal(count,expectedCount);assert.equal(sum,expectedSum);outputs.push({file,sha256:await digest(file),sheets,rows:count,sum,inputKind:typeof input==='string'?'filename':'Node readable stream'});
  }
  await receipt('xlsx-streaming',{consumer:'ExcelJS WorkbookReader using actual unzipper.Parse({forceStream:true}), entry.pipe/autodrain and async iteration',outputs});
});
