/** shared-agent/1.1 boundaries. Runtime signals and authenticated principals never enter serialized props. */
import {z} from 'zod';
const Id=z.string().min(1).max(256);
export const Binding=z.strictObject({consumerId:Id,taskId:Id,attemptId:Id,scopeId:Id,scopeRevision:Id});
export type Binding=z.infer<typeof Binding>;
export const Ref=z.strictObject({kind:Id,id:Id,revision:Id,scopeId:Id});
export type Ref=z.infer<typeof Ref>;
export const Refusal=z.strictObject({kind:z.literal('refused'),reason:z.enum(['unsupported','stale','revoked','closed','cancelled','out-of-scope','conflict','request-mismatch']),message:z.string().max(2048),next:z.string().max(2048)});
export type Refusal=z.infer<typeof Refusal>;
export const Uncertain=z.strictObject({kind:z.literal('unknown'),requestId:Id,next:z.literal('reconcile')});
export type Uncertain=z.infer<typeof Uncertain>;
export type Result<T>={kind:'ok';value:T}|Refusal|Uncertain;
export const resultSchema=<T extends z.ZodType>(value:T)=>z.discriminatedUnion('kind',[z.strictObject({kind:z.literal('ok'),value}),Refusal,Uncertain]);
export const Receipt=z.strictObject({id:Id,requestId:Id,binding:Binding,operation:Id,target:Ref,state:z.enum(['proposed','rejected','committed','undone']),beforeRevision:Id,afterRevision:Id,proposalId:Id.optional(),reversesReceiptId:Id.optional()});
export type Receipt=z.infer<typeof Receipt>;
export const ColorPair=z.strictObject({light:z.string().regex(/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/),dark:z.string().regex(/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/)});
export const ThemePortV1=z.strictObject({version:z.literal('theme/1'),mode:z.enum(['light','dark']),accents:z.strictObject({accent:ColorPair,'accent-2':ColorPair,'accent-tint':ColorPair,'on-accent':ColorPair}),adapter:z.strictObject({id:Id,version:Id}),root:z.literal('dk-root')});
export type ThemePortV1=z.infer<typeof ThemePortV1>;
export const ContextSnapshot=z.strictObject({binding:Binding,revision:Id,refs:z.array(Ref).max(100)});
export type ContextSnapshot=z.infer<typeof ContextSnapshot>;
export type Call={requestId:string;binding:Binding;signal:AbortSignal};
export const SerializedCall=z.strictObject({requestId:Id,binding:Binding});
export const Anchor=z.strictObject({ref:Ref,blockId:Id,rangeId:Id.optional()});
export type Anchor=z.infer<typeof Anchor>;
export const EditorState=z.strictObject({document:Ref,baseRevision:Id,supportedOps:z.array(Id).max(64),scope:z.strictObject({read:z.array(Anchor).max(100),write:z.array(Anchor).max(100)})});
export type EditorState=z.infer<typeof EditorState>;
export const Proposal=z.strictObject({id:Id,document:Ref,baseRevision:Id,anchors:z.array(Anchor).max(100),preview:z.strictObject({schema:Id,value:z.json()}),receipt:Receipt});
export type Proposal=z.infer<typeof Proposal>;
export const ToolDescriptor=z.strictObject({id:Id,schemaVersion:Id,inputSchema:z.json(),outputSchema:z.json()});
export type ToolDescriptor=z.infer<typeof ToolDescriptor>;
export type Reconciliation={receipts:readonly Receipt[];state:'pending'|'settled'|'not-dispatched'};
export type Cancellation={state:'cancel-requested'|'settled';receipts:readonly Receipt[]};
export interface ContextPortV1 {version:'context/1';current(call:Call):Promise<Result<ContextSnapshot>>;replace(call:Call,next:ContextSnapshot):Promise<Result<ContextSnapshot>>;resolve(call:Call,ref:Ref,limit:{maxBytes:number}):Promise<Result<{ref:Ref;content:string}>>;subscribe(fn:(event:{kind:'replaced'|'changed'|'revoked'|'closed';scopeId:string;revision:string})=>void):()=>void;}
export interface EditorPortV1 {version:'editor/1';state(call:Call):Promise<Result<EditorState>>;read(call:Call,input:{anchors:readonly Anchor[];maxBytes:number}):Promise<Result<{revision:string;content:unknown;anchors:readonly Anchor[];sources:readonly Ref[]}>>;selection(call:Call):Promise<Result<readonly Anchor[]>>;propose(call:Call,input:{document:Ref;baseRevision:string;anchors:readonly Anchor[];change:{schema:string;value:unknown}}):Promise<Result<Proposal>>;keep(call:Call,input:{proposalIds:readonly string[];expectedRevision:string}):Promise<Result<readonly Receipt[]>>;reject(call:Call,input:{proposalIds:readonly string[]}):Promise<Result<readonly Receipt[]>>;undo(call:Call,input:{receiptIds:readonly string[];expectedRevision:string}):Promise<Result<readonly Receipt[]>>;readback(call:Call,input:{document:Ref;receiptId?:string;maxBytes:number}):Promise<Result<{document:Ref;savedRevision:string;saved:unknown;receipts:readonly Receipt[]}>>;reveal(call:Call,anchor:Anchor):Promise<Result<{revealed:boolean}>>;reconcile(call:Call,requestId:string):Promise<Result<Reconciliation>>;cancel(call:Call,requestId:string):Promise<Result<Cancellation>>;subscribe(fn:(event:{kind:'changed'|'permission-changed'|'closed';document:Ref})=>void):()=>void;}
export interface ToolPortV1 {version:'tool/1';permitted(call:Call):Promise<Result<{revision:string;handlers:readonly ToolDescriptor[];unavailable:readonly {control:string;reason:string}[]}>>;invoke(call:Call,input:{toolId:string;schemaVersion:string;capabilityRevision:string;arguments:unknown}):Promise<Result<{output:unknown;receipts:readonly Receipt[]}>>;reconcile(call:Call,requestId:string):Promise<Result<Reconciliation>>;cancel(call:Call,requestId:string):Promise<Result<Cancellation>>;}
export const PortVersions=z.strictObject({theme:z.literal('theme/1'),context:z.literal('context/1'),editor:z.literal('editor/1'),tool:z.literal('tool/1')});
const Hash=z.string().regex(/^[a-f0-9]{64}$/);
export const InstallationLock=z.strictObject({contract:z.enum(['shared-agent/1.1','shared-agent/1.3','shared-agent/1.4']),packages:z.array(z.strictObject({name:Id,version:Id,sha256:Hash})).length(8),source:z.strictObject({repo:Id,commit:z.string().regex(/^[a-f0-9]{40}$/)}),host:z.strictObject({build:Id,driverHash:Hash,acp:z.literal('1')}),ports:PortVersions,adapters:z.array(z.strictObject({id:Id,version:Id})).max(32),skills:z.array(z.strictObject({id:Id,revision:Id})).max(12),registrationDigest:Hash.optional(),state:z.strictObject({skills:z.literal('skills-state/1'),mcp:z.literal('mcp-state/1')})}).superRefine((lock,ctx)=>{const expected=new Map(['spec','app-kit-agents','app-kit-ui','app-kit-tokens','app-kit-runtime','app-kit-catalog','agent-skills','agent-mcp'].map(name=>['@dawlad/'+name,name.startsWith('agent-')?(lock.contract==='shared-agent/1.1'?'0.1.0':lock.contract==='shared-agent/1.3'?'0.1.2':'0.1.3'):(lock.contract==='shared-agent/1.1'?'0.2.0':lock.contract==='shared-agent/1.3'?'0.2.2':'0.2.3')]));if(new Set(lock.packages.map(p=>p.name)).size!==8||lock.packages.some(p=>expected.get(p.name)!==p.version))ctx.addIssue({code:'custom',message:'Exact eight-package family required'});});
/** Equality is exact for 0.x; saved state and revocations must also be readable/current. */
export function validateInstallationLock(candidate:unknown,expected:unknown,stateReadable=true,revocationsCurrent=true):Result<z.infer<typeof InstallationLock>>{const c=InstallationLock.safeParse(candidate),e=InstallationLock.safeParse(expected);if(!c.success||!e.success||!stateReadable||!revocationsCurrent||stable(c.data)!==stable(e.data))return{kind:'refused',reason:'unsupported',message:'Incompatible installation or saved state',next:'Install the reviewed exact lock and migrate state'};return{kind:'ok',value:c.data};}
export function stable(value:unknown):string {if(Array.isArray(value))return '['+value.map(stable).join(',')+']';if(value&&typeof value==='object')return '{'+Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+':'+stable(v)).join(',')+'}';return JSON.stringify(value);}
// Payload validators are separate from local function/AbortSignal objects.
export const ContextResolveInput=z.strictObject({ref:Ref,limit:z.strictObject({maxBytes:z.number().int().positive().max(2000000)})});
export const EditorProposeInput=z.strictObject({document:Ref,baseRevision:Id,anchors:z.array(Anchor).min(1).max(100),change:z.strictObject({schema:Id,value:z.json()})});
export const ToolInvokeInput=z.strictObject({toolId:Id,schemaVersion:Id,capabilityRevision:Id,arguments:z.json()});
const LocalFunction=z.custom<(...args:never[])=>unknown>(value=>typeof value==='function');
export const ContextPortSchema=z.strictObject({version:z.literal('context/1'),current:LocalFunction,replace:LocalFunction,resolve:LocalFunction,subscribe:LocalFunction});
export const ToolPortSchema=z.strictObject({version:z.literal('tool/1'),permitted:LocalFunction,invoke:LocalFunction,reconcile:LocalFunction,cancel:LocalFunction});
export const EditorPortSchema=z.strictObject({version:z.literal('editor/1'),state:LocalFunction,read:LocalFunction,selection:LocalFunction,propose:LocalFunction,keep:LocalFunction,reject:LocalFunction,undo:LocalFunction,readback:LocalFunction,reveal:LocalFunction,reconcile:LocalFunction,cancel:LocalFunction,subscribe:LocalFunction});
