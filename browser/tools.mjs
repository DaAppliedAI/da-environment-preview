// Shared by the in-page connection and the catalogue-only stdio process.
// The caller supplies accessors, never a method to evaluate or a filesystem path.
export const protocol = '2025-06-18';
export const connections = [
  {id:'files', name:'File details', icon:'folder_open', action:'Read file details',
   summary:'Check the name and editor of one file you choose.',
   scope:'One selected file', tool:'read_file_info',
   detail:'Returns the file name, the app that opens it and when it last changed. Closing access clears the selection.',
   limit:'The tool cannot read the contents, list other files or change your work.'},
  {id:'catalogue', name:'App catalogue',icon:'apps',action:'List apps',
   summary:'See which apps this build includes and which version each uses.',
   scope:'Bundled apps',tool:'list_apps',
   detail:'Returns the names, IDs and versions supplied by this build. The same tool is available to an external MCP client from the source checkout.',
   limit:'The tool cannot see your files, settings or which apps you have added.'}
];
export function appInfo(apps) {
  return apps.map(({id,name,version})=>({id,name,version}));
}
export function toolSession(entry,read) {
  let state='new';
  const inputSchema={type:'object',properties:{},additionalProperties:false};
  const tool={name:entry.tool,description:entry.summary,inputSchema,
    annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false}};
  return request=>{
    const id=request?.id;
    const response={jsonrpc:'2.0',id:typeof id==='string'||Number.isInteger(id)?id:null};
    const error=(code,message)=>({...response,error:{code,message}});
    const ok=result=>({...response,result});
    if(request?.jsonrpc!=='2.0'||typeof request.method!=='string')return error(-32600,'Invalid request');
    const {method,params={}}=request;
    if(id===undefined) {
      if(method==='notifications/initialized'&&state==='negotiated')state='ready';
      return;
    }
    if(response.id===null)return error(-32600,'Invalid ID');
    if(!params||typeof params!=='object'||Array.isArray(params))return error(-32602,'Invalid parameters');
    if(method==='ping')return ok({});
    if(method==='initialize'&&state==='new'){
      if(typeof params.protocolVersion!=='string'||typeof params.clientInfo?.name!=='string'||
        typeof params.clientInfo.version!=='string'||!params.capabilities||typeof params.capabilities!=='object')
        return error(-32602,'Client information required');
      state='negotiated';
      return ok({protocolVersion:protocol,capabilities:{tools:{}},serverInfo:{name:'da-'+entry.id,version:'0.1.0-dev.1'}});
    }
    if(state!=='ready')return error(-32002,'Initialize this session first');
    if(method==='tools/list')return ok({tools:[tool]});
    if(method!=='tools/call')return error(-32601,'Unknown method');
    const args=params.arguments===undefined?{}:params.arguments;
    if(params.name!==tool.name||!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).length)
      return error(-32602,'Choose the listed tool with no arguments');
    try {
      return ok({content:[{type:'text',text:JSON.stringify(read())}]});
    } catch {
      return ok({isError:true,content:[{type:'text',text:'Access unavailable. Review the connection and selection.'}]});
    }
  };
}
export function readTool(entry,read) {
  const send=toolSession(entry,read);
  const call=(id,method,params)=>send({jsonrpc:'2.0',id,method,params})?.result;
  if(call(1,'initialize',{protocolVersion:protocol,clientInfo:{name:'da-browser',version:'1'},capabilities:{}})?.protocolVersion!==protocol)throw Error('Version');
  call(undefined,'notifications/initialized');
  if(call(2,'tools/list')?.tools[0]?.name!==entry.tool)throw Error('Unexpected tool');
  const result=call(3,'tools/call',{name:entry.tool,arguments:{}});
  if(!result||result.isError)throw Error('Read failed');
  return JSON.parse(result.content[0].text);
}
