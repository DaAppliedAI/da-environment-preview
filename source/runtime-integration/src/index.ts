import {nativeBackendClient} from '../../work/Host/packages/backend/src/transport.ts';
import {BACKEND_CONTRACT_VERSION, BackendRefusal} from '../../work/Host/packages/backend/src/client.ts';
import {backendServiceTools} from '../../work/Host/packages/backend/src/service-tools.ts';

export {BackendRefusal};
declare const __DA_TARGET__: Record<string,string>;
export const INTEGRATION_VERSION='0.3.0';
export const COMPATIBILITY=Object.freeze(__DA_TARGET__)
if(COMPATIBILITY.backend!==BACKEND_CONTRACT_VERSION)throw new Error('Backend contract differs from candidate.');;
const names=['backend_references_context','backend_query','backend_list','backend_get','backend_invoke','backend_receipt'];
export const SERVICE_TOOLS=Object.freeze(backendServiceTools.filter(t=>names.includes(t.name)));
export type Gate=(request:{method:'services.call';provider:string;service:'metadata';tool:string;arguments:Record<string,unknown>})=>Promise<{availability:string;result?:unknown;message?:string}>;

/** The adapter is supplied by the trusted owner. Descriptors are compatibility data, never authority. */
export function createRuntimeClient({gate,compatibility,provider='dawlad.metadata'}:{gate:Gate;compatibility:typeof COMPATIBILITY;provider?:string}) {
  for(const [key,value] of Object.entries(COMPATIBILITY))if(compatibility?.[key as keyof typeof COMPATIBILITY]!==value)throw new BackendRefusal('unavailable',`Incompatible ${key}; this interface requires ${value}.`);
  if(typeof gate!=='function')throw new TypeError('A host-admitted gate is required.');
  const backend=nativeBackendClient(gate,provider);
  return Object.freeze({...backend,
    compatibility:COMPATIBILITY,
    async discover(){
      const answer=await gate({method:'services.call',provider,service:'metadata',tool:'backend_references_context',arguments:{}});
      if(answer.availability!=='available')throw new BackendRefusal(answer.availability==='denied'?'denied':'unavailable',answer.message??'Capability discovery unavailable.');
      const context=answer.result as {workspaceId?:unknown;objects?:unknown};
      if(typeof context?.workspaceId!=='string'||!context.workspaceId||!Array.isArray(context.objects)||!context.objects.every(x=>typeof x==='string'))throw new BackendRefusal('uncertain','Invalid discovery context.');
      return {workspaceId:context.workspaceId,objects:[...context.objects],tools:SERVICE_TOOLS,scope:'current-host-binding',authority:'rechecked-by-gate-on-every-call'};
    },
    /** Read-only reconciliation. Caller retains the original request; this never retries it. */
    recover:backend.receipt,
  });
}
