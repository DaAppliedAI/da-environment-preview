import { z } from 'zod';
import {RuntimeArtifact} from './runtime-artifact.ts';
import { Id, Namespace, SemVer } from './common.ts';
/** MCP tool schemas are signed data; native admission compiles and bounds them. */
const schema = z.record(z.string(), z.unknown());
export const RuntimeTool = z.strictObject({name: Id, description:z.string().min(1).max(1000), inputSchema:schema, outputSchema:schema});
export const RuntimeBinding = z.strictObject({provider:Namespace, service:Id, version:SemVer});
export const RuntimePlugin = z.strictObject({
 /** Explicit shared data-service instance. Caller scope remains native per call. */
 scope:z.enum(['consumer','workspace-v1']).optional(),
 supervision:z.literal('codex-acp/1').optional(),
 artifacts:z.array(RuntimeArtifact).min(1).max(3).optional(),
 /** Omitted fields use host defaults, not ceilings. Increases require fresh execution consent. */
 resourceLimits:z.strictObject({fileSizeBytes:z.number().int().min(1).max(1073741824).optional(),cpuSeconds:z.number().int().min(1).max(3600).optional(),openFiles:z.number().int().min(1).max(256).optional()}).optional(),
 systemData:z.literal('icu-v1').optional(),
 isolation:z.enum(['sandboxed-process-v1','sandboxed-process-tree-v1','trusted-native-v1']).optional(),
 networkOrigins:z.array(z.string().max(2048).regex(/^(https|wss):\/\/[^/?#@\s]+$/)).max(16).refine(v=>new Set(v).size===v.length,'Duplicate origin').optional(),
 protocol:z.literal('mcp'), protocolVersion:z.literal('2025-11-25'),
 targets:z.array(z.strictObject({os:z.enum(['macos','linux']),arch:z.enum(['aarch64','x86_64']),entry:z.string().regex(/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\.bin$/), children:z.array(z.string().regex(/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\.bin$/)).max(2).optional()})).min(1).max(4),
 provides:z.array(z.strictObject({service:Id, version:SemVer, tools:z.array(RuntimeTool).min(1).max(32)})).min(1).max(16),
 requires:z.array(RuntimeBinding).max(16),
}).superRefine((r,ctx)=>{
 if(r.scope==='workspace-v1'&&(r.supervision||r.requires.length||r.provides.some(s=>s.service==='agent'||s.service==='audio')))ctx.addIssue({code:'custom',message:'Workspace services are leaf data capabilities; agent/audio supervision stays consumer-bound'});
 if(!r.supervision&&r.targets.some(t=>(t.children?.length??0)>1))ctx.addIssue({code:'custom',message:'Additional children require supervised B contract'});
 if(r.artifacts){if(r.targets.length!==1)ctx.addIssue({code:'custom',message:'Detached payload bundles are platform-specific'});const t=r.targets[0]!;const artifacts=new Map(r.artifacts.map(a=>[a.role,a]));if(new Set(r.artifacts.map(a=>a.path)).size!==r.artifacts.length||artifacts.size!==r.artifacts.length||r.artifacts.some(a=>a.os!==t.os||a.arch!==t.arch))ctx.addIssue({code:'custom',message:'Unique exact platform payload roles required'});
  if(r.supervision){if(r.isolation!=='sandboxed-process-tree-v1'||r.artifacts.length!==3||t.entry!==artifacts.get('entry')?.path||JSON.stringify(t.children)!==JSON.stringify([artifacts.get('acp')?.path,artifacts.get('app-server')?.path]))ctx.addIssue({code:'custom',message:'Exact signed three-process B tree required'});}
  else if(r.artifacts.length!==1||r.artifacts[0]?.role!=='entry'||t.entry!==r.artifacts[0]?.path||(t.children?.length??0)!==0)ctx.addIssue({code:'custom',message:'Detached service has one declared entry'});
 }else if(r.supervision)ctx.addIssue({code:'custom',message:'Supervised B requires all three signed detached payloads'});
}).refine(r=>r.systemData===undefined||(r.isolation===undefined||r.isolation==='sandboxed-process-v1'),'System data bootstrap requires confinement');
export type RuntimePlugin=z.infer<typeof RuntimePlugin>;
export const RuntimeServiceCall=z.strictObject({method:z.literal('services.call'),provider:Namespace,service:Id,tool:Id,arguments:z.record(z.string(),z.unknown())});

/** Portable reference service profiles. Implementations remain independent of these libraries. */
const objectSchema=(properties:Record<string,unknown>,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false});
const keySchema={type:'string',minLength:1,maxLength:100};
const revisionSchema={type:'integer',minimum:0,maximum:1000000};
const serviceTool=(name:string,inputSchema:Record<string,unknown>,outputSchema:Record<string,unknown>)=>({name,description:`${name}: honor the host principal, revisions and durable idempotency; inspect receipts before retrying an uncertain write.`,inputSchema,outputSchema});
/** Revision 0 means absent. Keys and operation identities are scoped to _meta.da.appId. */
export const RuntimeMemoryTools=[
 serviceTool('memory_get',objectSchema({key:keySchema}),objectSchema({value:{},revision:revisionSchema})),
 serviceTool('memory_put',objectSchema({key:keySchema,value:{},expectedRevision:revisionSchema,idempotencyKey:keySchema}),objectSchema({revision:revisionSchema})),
] as const;
/** Deterministic conformance profile; a production execution service can declare richer tools. */
export const RuntimeExecutionTools=[
 serviceTool('execution_run',objectSchema({id:keySchema,left:revisionSchema,right:revisionSchema}),objectSchema({id:keySchema,state:{const:'completed'},result:{type:'integer',minimum:0,maximum:2000000}})),
] as const;
