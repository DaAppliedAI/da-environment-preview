export type Availability='available'|'unavailable'|'not-installed'|'disconnected'|'denied'|'conflict'|'uncertain'|'stopped';
export interface ResourceRef {workspaceId:string;owningApp:string;object:string;id:string;revision:number}
export interface BackendRecord {resource:ResourceRef;values:Record<string,unknown>}
export interface ActionRequest {action:'da_record_create'|'da_record_update'|'da_record_undo';object:string;id:string;expectedRevision:number;requestId:string;values?:Record<string,unknown>;undoReceiptId?:string}
export interface ActionReceipt {receiptId:string;requestId:string;state:'committed';resource:ResourceRef;record:BackendRecord;replayed:boolean}
export interface Compatibility {integration:'0.3.0';backend:'0.1.0';hostApi:'0.1.35';source:'{{SOURCE}}';inventorySha256:'{{INVENTORY_SHA256}}';candidateSha256:'{{CANDIDATE_SHA256}}';integrationSourcesSha256:'{{INTEGRATION_SOURCES_SHA256}}';reviewedUpstreamSha256:'{{REVIEWED_UPSTREAM_SHA256}}';objectstack:'18.6.0';mcp:'2025-11-25'}
export type Gate=(request:{method:'services.call';provider:string;service:'metadata';tool:string;arguments:Record<string,unknown>})=>Promise<{availability:string;result?:unknown;message?:string}>;
export const INTEGRATION_VERSION:'0.3.0';
export const COMPATIBILITY:Readonly<Compatibility>;
export const SERVICE_TOOLS:readonly {name:string;description:string;inputSchema:object;outputSchema:object}[];
export class BackendRefusal extends Error {readonly code:Exclude<Availability,'available'>;constructor(code:Exclude<Availability,'available'>,message:string)}
export interface RuntimeClient {
  readonly compatibility:Compatibility;
  discover():Promise<{workspaceId:string;objects:string[];tools:typeof SERVICE_TOOLS;scope:'current-host-binding';authority:'rechecked-by-gate-on-every-call'}>;
  query(object:string,params?:Record<string,unknown>,options?:{signal?:AbortSignal}):Promise<{records:BackendRecord[];total?:number;hasMore:boolean}>;
  list(object:string,options?:{signal?:AbortSignal}):Promise<BackendRecord[]>;
  get(object:string,id:string,options?:{signal?:AbortSignal}):Promise<BackendRecord|null>;
  invoke(request:ActionRequest,options?:{signal?:AbortSignal}):Promise<ActionReceipt>;
  receipt(requestId:string):Promise<ActionReceipt|null>;
  recover(requestId:string):Promise<ActionReceipt|null>;
}
export function createRuntimeClient(options:{gate:Gate;compatibility:Compatibility;provider?:string}):Readonly<RuntimeClient>;
