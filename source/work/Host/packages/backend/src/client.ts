/** Public consumer boundary v0.1. Identity is bound by the host, never by action input. */
import type {QueryParams} from '@object-ui/types';
export const BACKEND_CONTRACT_VERSION = '0.1.0' as const;
export type BackendAvailability = 'available' | 'unavailable' | 'not-installed' | 'disconnected' | 'denied' | 'conflict' | 'uncertain' | 'stopped';
export interface ResourceRef {
  workspaceId: string;
  owningApp: string;
  object: string;
  id: string;
  revision: number;
}
export interface SelectionContext {
  resource: ResourceRef;
  anchor: {kind: 'text'; start: number; end: number; quote: string};
  /** Consumer-owned admitted source identity; this field never grants course access. */
  source?: {courseId:string;sourceId:string;sourceRevision:string};
}
export interface BackendRecord {
  resource: ResourceRef;
  values: Record<string, unknown>;
}
export interface ActionRequest {
  action: 'da_record_create' | 'da_record_update' | 'da_record_undo';
  object: string;
  id: string;
  expectedRevision: number;
  requestId: string;
  values?: Record<string, unknown>;
  undoReceiptId?: string;
}
export interface ActionReceipt {
  receiptId: string;
  requestId: string;
  state: 'committed';
  resource: ResourceRef;
  record: BackendRecord;
  replayed: boolean;
}
export class BackendRefusal extends Error {
  readonly code: Exclude<BackendAvailability, 'available'>;
  constructor(code: Exclude<BackendAvailability, 'available'>, message: string) {super(message); this.name = 'BackendRefusal'; this.code = code;}
}
/** UI and agent callers share this port. A fixture may implement it without a server. */
export interface BackendClient {
  /** Optional on fixture implementations. Real adapters preserve upstream query semantics or refuse explicitly. */
  query?(object:string,params?:QueryParams,options?:{signal?:AbortSignal}):Promise<{records:BackendRecord[];total?:number;hasMore:boolean}>;
  list(object: string, options?: {signal?: AbortSignal}): Promise<BackendRecord[]>;
  get(object: string, id: string, options?: {signal?: AbortSignal}): Promise<BackendRecord | null>;
  invoke(request: ActionRequest, options?: {signal?: AbortSignal}): Promise<ActionReceipt>;
  receipt(requestId: string): Promise<ActionReceipt | null>;
}
/** Existing owning-app/agent paths are injected; references alone confer no access. */
export interface BackendContextPorts {
  openResource(resource: ResourceRef): Promise<unknown>;
  submitSelection(selection: SelectionContext): Promise<unknown>;
}
