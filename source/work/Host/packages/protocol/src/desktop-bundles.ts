import { z } from 'zod';
import { RuntimePlugin, RuntimeBinding, RuntimeServiceCall } from './runtime-plugin.ts';
import { SlotPublishRequest } from './host-slots.ts';
import { HandlerArtifactRef } from './handler-registry.ts';
import { AppManifestV1 } from './app-declaration.ts';
import { Id, Namespace, SemVer, Sha256, Words } from './common.ts';
import { RESERVED_NAME } from './manifests.ts';
import { LAB_PUBLISHER } from './artifacts.ts';
import { ConnectionWorkspaceGate } from './connection-workspace.ts';
import { SharedBotsGate } from './shared-bots.ts';

/** Local document and preference operations. Requests never choose their app identity. */
export const BundlePermission = z.enum(['documents.open', 'documents.save', 'preferences.read', 'preferences.write','skills.manage','agents.run','audio.transcribe','handlers.openWith','runtime.execute','runtime.trustedNative','runtime.network','services.call','connections.read','connections.write','agents.bots']);
export const BUNDLE_PERMISSION_LIMIT = BundlePermission.options.length;
export const BundleSetting = z.discriminatedUnion('type', [
  z.strictObject({name: Namespace, label: Words(80), type: z.literal('string'), default: z.string().max(10000)}),
  z.strictObject({name: Namespace, label: Words(80), type: z.literal('number'), default: z.number().finite()}),
  z.strictObject({name: Namespace, label: Words(80), type: z.literal('boolean'), default: z.boolean()}),
]);
const unique = (values: readonly unknown[]) => new Set(values).size === values.length;
// Extension kinds are declarable. The maintained host still accepts at most five grants per request.
export const GRANTS_PER_REQUEST = 5;
const GrantSet = z.array(BundlePermission).max(GRANTS_PER_REQUEST);
const BundlePermissionSet = z.array(BundlePermission).max(BUNDLE_PERMISSION_LIMIT);
/** Static web apps only; this declaration grants no process, agent or network access. */
/**
 * How the host's sidebar frame is revealed (platform standard §13). The product decides; the host only implements the three
 * modes and the toggle. The boolean stays accepted for existing bundles: true is pinned with the person's toggle, false is no
 * sidebar frame. The object is the new shape, strict: an unknown `reveal` or key refuses the manifest.
 */
export const SidebarReveal = z.enum(['pinned', 'hover', 'hidden']);
export const SidebarDeclaration = z.union([z.boolean(), z.strictObject({ reveal: SidebarReveal, userMayToggle: z.boolean() })]);
export type SidebarDeclaration = z.infer<typeof SidebarDeclaration>;
export const AppManifestV2 = z.strictObject({
  manifestVersion: z.literal(2), spec: z.literal('=0.1.0'), id: Namespace, version: SemVer,
  name: Words(80), publisher: Id, description: z.string().max(4000), icon: Words(300), cover: Words(300).optional(),
  permissions: BundlePermissionSet.refine(unique, 'Duplicate permission'),
  settings: z.array(BundleSetting).max(64).refine(v => unique(v.map(s=>s.name)), 'Duplicate setting'),
  app: AppManifestV1.optional(),
  harness: z.strictObject({ core: z.literal(1) }).optional(),
  runtime: RuntimePlugin.optional(),
  serviceBindings:z.array(RuntimeBinding).max(16).optional(),
  lifecycle: z.strictObject({ viewReady: z.literal(true) }).optional(),
  bundledHandlers:z.array(Namespace).max(64).refine(unique,'Duplicate bundled handler').optional(),
  sidebar: SidebarDeclaration, minHost: SemVer,
  dependencies: z.array(z.strictObject({id: Namespace, version: SemVer, optional: z.literal(true).optional()})).max(64).refine(v=>unique(v.map(d=>d.id)), 'Duplicate dependency'),
}).refine(v=>!v.harness || v.app?.kind!=='handler','The harness must install as its own app, not a handler')
  .refine(v=>!v.bundledHandlers?.includes(v.id),'An app cannot bundle itself')
  .refine(v=>!v.bundledHandlers?.length||v.app?.kind==='main','Only a main app bundles handlers')
  .refine(v=>!v.dependencies.some(d=>d.id===v.id), 'An app cannot depend on itself')
  .refine(v=>!v.runtime?.requires.some(r=>v.dependencies.some(d=>d.id===r.provider&&d.optional===true)), 'runtime.requires cannot use an optional package dependency')
  .refine(v=>!v.dependencies.some(d=>d.optional===true)||(()=>{const [a,b,c]=v.minHost.split('-')[0]!.split('.').map(Number);return a!>0||b!>1||(b===1&&(c!>35||(c===35&&!v.minHost.includes('-'))));})(), 'Optional dependencies require minHost >=0.1.35')
  .refine(v=>!RESERVED_NAME.test(v.name) || v.publisher===LAB_PUBLISHER, 'Reserved lab name');
export type AppManifestV2 = z.infer<typeof AppManifestV2>;

/** Read-only compatibility shape; unknown legacy declarations remain inert data. */
export const LegacyBundleManifest = z.looseObject({protocol: z.literal(1), id: Namespace, version: SemVer,
  name: Words(80), publisher: Id, description: z.string().max(4000), runtime: z.enum(['isolated','declarative']),
  permissions: z.array(z.string().min(1).max(100)).max(64), objectType:z.enum(['document','checklist']),developerOnly:z.literal(true)});
/** Parsing is not verification. Verify the retained signed source before admission. */
export function readBundleManifest(source: string) {
  if (source.length > 1_000_000) throw Error('product.manifest_invalid: source too large');
  const value: unknown = JSON.parse(source);
  if (value && typeof value === 'object' && 'manifestVersion' in value)
    return {format:'v2' as const, spec:'=0.1.0' as const, source, declaration:AppManifestV2.parse(value)};
  return {format:'v1' as const, spec:'=0.1.0' as const, source, declaration:LegacyBundleManifest.parse(value)};
}
export const BundleFilePath = z.string().max(300).regex(/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\.[a-zA-Z0-9]+$/);
export const WebBundlePayload = z.strictObject({manifest:AppManifestV2, files:z.record(BundleFilePath,z.string().max(16_000_000)), entry:BundleFilePath,
  legacySource:z.string().max(32_000_000).optional()}).refine(v=>v.entry in v.files && v.manifest.icon in v.files && (!v.manifest.cover || v.manifest.cover in v.files),'Missing entry or artwork');
export type WebBundlePayload = z.infer<typeof WebBundlePayload>;
export const BundlePublicKey = z.strictObject({kty:z.literal('EC'),crv:z.literal('P-256'),x:z.string().regex(/^[\w-]{43}$/),y:z.string().regex(/^[\w-]{43}$/)});
export const BundleSignature = z.string().regex(/^[A-Za-z0-9+/]{86}==$/);
export const SignedWebBundle = z.strictObject({payload:WebBundlePayload,keyId:Id,signature:BundleSignature});
export type SignedWebBundle = z.infer<typeof SignedWebBundle>;
export const PublisherCertificate = z.strictObject({keyId:Id,publisher:Id,publicKey:BundlePublicKey,signature:BundleSignature});
export const CatalogEntry = z.strictObject({id:Namespace,version:SemVer,publisher:Id,keyId:Id,sha256:Sha256,size:z.number().int().positive().max(64_000_000),payloadDownloadBytes:z.number().int().nonnegative().max(768_000_000).optional(),iconUrl:z.string().url(),bundleUrl:z.string().url(),signature:BundleSignature});
export type CatalogEntry = z.infer<typeof CatalogEntry>;
export const CatalogRevocations = z.strictObject({sequence:z.number().int().nonnegative(),keys:z.array(Id).max(1000),bundles:z.array(Sha256).max(10000),signature:BundleSignature});
export const StaticCatalog = z.strictObject({version:z.literal(1),sequence:z.number().int().nonnegative(),publishers:z.array(PublisherCertificate).max(1000),releaseKey:PublisherCertificate,entries:z.array(CatalogEntry).max(10000),revocations:CatalogRevocations,signature:BundleSignature});
export type StaticCatalog = z.infer<typeof StaticCatalog>;
// URL format only; the native transport and signed catalog still require verification.
const catalogUrl = z.string().url().max(2048);
const documentKey=z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
/** Companion wire strings carry the EXISTING agent RPC/tool/result JSON, validated again natively. */
const companionKey=z.string().min(1).max(200);
const companionWire=z.string().min(1).max(1_048_576);
export const BundleCompanionTarget=z.strictObject({appId:Namespace,documentRef:companionKey,expectedRevision:companionKey,selection:z.string().max(262144)});
export const BundleCompanionSourceRef=z.strictObject({sourceId:companionKey,revision:companionKey});
export const BundleCompanionProposalRef=z.strictObject({appId:Namespace,documentRef:companionKey,proposalGroupId:companionKey,baseRevision:companionKey});
const companionOpen=z.strictObject({method:z.literal('agent_companion_open'),conversationId:companionKey.optional(),newConversation:z.boolean().optional(),idempotencyKey:companionKey.optional()});
const companionBind=z.strictObject({method:z.literal('agent_companion_bind'),conversationId:companionKey,target:BundleCompanionTarget,courseScope:z.string().max(1000),contextSourceRefs:z.array(BundleCompanionSourceRef).max(100),idempotencyKey:companionKey});
const companionRequest=z.strictObject({method:z.literal('agent_companion_request'),conversationId:companionKey,contextId:companionKey.optional(),rpc:companionWire});
const companionTools=z.strictObject({method:z.literal('agent_companion_tools'),contextId:companionKey,tools:companionWire,revoke:z.boolean().optional()});
const companionResult=z.strictObject({method:z.literal('agent_companion_result'),contextId:companionKey,requestId:companionKey,idempotencyKey:companionKey,result:companionWire,proposalRef:BundleCompanionProposalRef.optional()});
export const HandlerDocumentReference = HandlerArtifactRef.pick({authority:true,revision:true}).extend({docId:Id});
export const GateRequest=z.discriminatedUnion('method',[
 SharedBotsGate,
 ConnectionWorkspaceGate,
 RuntimeServiceCall,
 z.strictObject({method:z.literal('agents.providers')}),
 z.strictObject({method:z.literal('agents.accounts'),provider:Namespace,digest:Sha256}),
 z.strictObject({method:z.literal('agents.history'),runId:z.string().min(1).max(200),afterSequence:z.number().int().nonnegative().default(0)}),
 z.strictObject({method:z.literal('skills.library'),operation:z.enum(['read','replace']),requestId:z.string().uuid(),expectedRevision:z.number().int().nonnegative().optional(),state:z.string().max(2_000_000).optional()}),
 SlotPublishRequest,
 companionTools,companionResult,
 z.strictObject({method:z.literal('places.current'),place:Id}),
 z.strictObject({method:z.literal('lifecycle.saveResume'),state:z.unknown().refine(v=>v!==undefined)}),
 z.strictObject({method:z.literal('lifecycle.disposeReady'),disposeId:z.string().uuid()}),
 z.strictObject({method:z.literal('lifecycle.viewReady')}),
 z.strictObject({method:z.literal('lifecycle.viewFailed'),reason:z.enum(['data_unavailable','load_failed','incompatible_host']),detail:z.string().max(200).optional()}),
 z.strictObject({method:z.literal('audio.transcribe'),payload:z.string().max(1_048_576)}),
 z.strictObject({method:z.literal('agents.run'),continuity:z.string().uuid().optional(),payload:z.string().max(1_048_576)}),
 z.strictObject({method:z.literal('documents.open'),key:documentKey}),
 z.strictObject({method:z.literal('documents.reference'),key:documentKey}),
 z.strictObject({method:z.literal('documents.openReference'),reference:HandlerDocumentReference,requestId:z.string().min(1).max(200).refine(value=>value.length<=200,'Maximum 200 UTF16 units').optional()}),
 z.strictObject({method:z.literal('documents.saveReference'),reference:HandlerDocumentReference,value:z.string().max(8_000_000)}),
 z.strictObject({method:z.literal('handlers.openWith'),reference:HandlerDocumentReference,type:Id,handlerId:Id.optional(),placement:z.enum(['in-place','tab']).optional()}),
 z.strictObject({method:z.literal('documents.save'),key:documentKey,value:z.string().max(8_000_000)}),
 z.strictObject({method:z.literal('documents.compareSave'),key:documentKey,expectedSha256:Sha256.nullable(),value:z.string().max(8_000_000)}),
 z.strictObject({method:z.literal('preferences.read'),key:Namespace}),
 z.strictObject({method:z.literal('preferences.readMany'),keys:z.array(Namespace).min(1).max(64).refine(unique,'Duplicate setting')}),
 z.strictObject({method:z.literal('preferences.write'),key:Namespace,value:z.union([z.string().max(10000),z.number().finite(),z.boolean()])}),
]);
export type GateRequest=z.infer<typeof GateRequest>;
/** Trusted test-page/native controls; the main-frame secret is transported separately. */
// Shared display hints. No profile, permissions, app state or writable settings.
export const HostAppearance=z.strictObject({
 mode:z.enum(['light','dark']),text:z.enum(['small','default','large']),reduceMotion:z.boolean(),
});
export type HostAppearance=z.infer<typeof HostAppearance>;
export const HostPresentation=z.strictObject({role:z.enum(['main','joined','current-under-none']),railPlaces:z.boolean(),activePlace:Id.nullable()});
export type HostPresentation=z.infer<typeof HostPresentation>;
export const BundleHostRequest=z.discriminatedUnion('method',[
 z.strictObject({method:z.literal('extension_status'),id:Namespace}),
 z.strictObject({method:z.literal('extension_set_enabled'),id:Namespace,enabled:z.boolean()}),
 z.strictObject({method:z.literal('extension_history'),id:Namespace}),
 z.strictObject({method:z.literal('extension_rollback'),id:Namespace,digest:Sha256}),
 z.strictObject({method:z.literal('extension_impact'),id:Namespace}),
 companionOpen,companionBind,companionRequest,
 z.strictObject({method:z.literal('slots.snapshot')}),
 z.strictObject({method:z.literal('list')}),
 z.strictObject({method:z.literal('list_apps')}),
 z.strictObject({method:z.literal('catalog_offers')}),
 z.strictObject({method:z.literal('catalog_issues')}),
 z.strictObject({method:z.literal('channel.import'),body:z.string().min(1).max(8000000)}),
 z.strictObject({method:z.literal('channel.check')}),
 z.strictObject({method:z.literal('hostUpdate.check')}),
 z.strictObject({method:z.literal('hostUpdate.install'),offer:Sha256}),
 z.strictObject({method:z.literal('submission.list')}),
 z.strictObject({method:z.literal('submission.github'),repository:z.string().max(190),commit:z.string().regex(/^[a-f0-9]{40}$/),file:z.string().max(95)}),
 z.strictObject({method:z.literal('market.guidance'),service:z.enum(['gmail','googledrive','googlecalendar','slack','github'])}),
 z.strictObject({method:z.literal('market.linked')}),
 z.strictObject({method:z.literal('market.catalog'),category:z.string().regex(/^[a-z0-9&-]{1,80}$/).optional(),service:z.string().regex(/^[A-Za-z0-9_-]{1,160}$/).optional(),query:z.string().max(120).optional(),cursor:z.string().min(1).max(2048).optional()}),
 z.strictObject({method:z.literal('market.logo'),logo:z.string().max(384)}),
 z.strictObject({method:z.literal('market.accounts'),service:z.string().regex(/^[A-Za-z0-9_-]{1,160}$/),operation:z.enum(['list','begin','check','revoke','forget']),account:z.string().max(160).optional()}),
 z.strictObject({method:z.literal('submission.save'),body:z.string().min(1).max(4000000)}),
 z.strictObject({method:z.literal('settings.models'),digest:Sha256}),
 z.strictObject({method:z.literal('settings.mcp'),expectedRevision:z.number().int().nonnegative().optional(),servers:z.array(z.strictObject({name:z.string().regex(/^[a-z][a-z0-9_]{0,63}$/),label:z.string().min(1).max(120),url:z.string().url().max(2000)})).max(64).optional()}),
 z.strictObject({method:z.literal('settings.localAgents')}),
 z.strictObject({method:z.literal('settings.localAgent'),provider:z.enum(['dawlad.local-codex','dawlad.local-claude-code']),operation:z.enum(['status','loginStart','loginOpen','loginCancel']),loginId:z.string().min(1).max(240).optional()}),
 z.strictObject({method:z.literal('settings.connectedScope'),enabled:z.boolean().optional(),expectedRevision:z.number().int().nonnegative().optional()}),
 z.strictObject({method:z.literal('settings.allAccess'),mode:z.enum(['ask','auto','full']),codex:z.number().int().nonnegative(),claude:z.number().int().nonnegative()}),
 z.strictObject({method:z.literal('settings.localAccess'),provider:z.enum(['dawlad.local-codex','dawlad.local-claude-code']),mode:z.enum(['ask','auto','full']).optional(),expectedRevision:z.number().int().nonnegative().optional()}),
 z.strictObject({method:z.literal('settings.read'),id:Namespace,key:Namespace}),
 z.strictObject({method:z.literal('settings.write'),id:Namespace,key:Namespace,digest:Sha256,expectedRevision:z.number().int().nonnegative(),value:z.union([z.boolean(),z.number().finite(),z.string().max(10000)])}),
 z.strictObject({method:z.literal('settings.skills'),operation:z.enum(['read','replace']),requestId:z.string().uuid(),expectedRevision:z.number().int().nonnegative().optional(),state:z.string().max(2000000).optional()}),
 z.strictObject({method:z.literal('runtime_storage')}),
 z.strictObject({method:z.literal('list_pending_cleanups')}),
 z.strictObject({method:z.literal('retry_cleanup'),id:Namespace}),
 z.strictObject({method:z.literal('review_grants'),id:Namespace}),
 z.strictObject({method:z.literal('apply_grants'),id:Namespace,digest:Sha256,grants:GrantSet.refine(unique,'Duplicate grant')}),
 z.strictObject({method:z.literal('get_progress'),id:Namespace}),
 z.strictObject({method:z.literal('cancel_get'),id:Namespace}),
 z.strictObject({method:z.literal('handlers.resolve'),type:Id}),
 z.strictObject({method:z.literal('handlers.setDefault'),type:Id,handlerId:Id,expectedVersion:z.number().int().nonnegative()}),
 z.strictObject({method:z.literal('handler_dispatch'),dispatchId:z.string().uuid()}),
 z.strictObject({method:z.literal('dock.follow'),enabled:z.boolean().optional()}),
 z.strictObject({method:z.literal('get_main_app')}),
 z.strictObject({method:z.literal('begin_open'),id:Namespace}),
 z.strictObject({method:z.literal('dispose_begin'),session:z.string().uuid(),reason:Id}),
 z.strictObject({method:z.literal('dispose_status'),session:z.string().uuid(),disposeId:z.string().uuid()}),
 z.strictObject({method:z.literal('dispose_finish'),session:z.string().uuid(),disposeId:z.string().uuid(),closeAnyway:z.boolean().optional(),crashed:z.boolean().optional()}),
 z.strictObject({method:z.literal('presentation'),session:z.string().uuid()}),
 z.strictObject({method:z.literal('set_place'),session:z.string().uuid(),place:Id}),
 z.strictObject({method:z.literal('set_main_app'),id:Namespace.optional()}),
 ...(['catalog','journal','launch','refresh_local_catalog'] as const).map(method=>z.strictObject({method:z.literal(method)})),
 z.strictObject({method:z.literal('painted'),appReady:z.boolean().optional()}),
 z.strictObject({method:z.literal('refresh'),url:catalogUrl}),
 // Return the verified installed AppManifestV2 without activating updates or changing a session.
 z.strictObject({method:z.literal('inspect'),id:Namespace}),
 z.strictObject({method:z.literal('open'),id:Namespace,generation:z.number().int().nonnegative().optional()}),
 z.strictObject({method:z.literal('update'),id:Namespace,digest:Sha256.optional()}),
 ...(['get','remove'] as const).map(method=>z.strictObject({method:z.literal(method),id:Namespace})),
 ...(['loaded','failed'] as const).map(method=>z.strictObject({method:z.literal(method),session:z.string().uuid()})),
 z.strictObject({method:z.literal('grant'),id:Namespace,grants:GrantSet.refine(unique,'Duplicate grant')}),
 // Add declared access to this prepared session without replacing grants or ending the session; return null.
 z.strictObject({method:z.literal('allow'),session:z.string().uuid(),grants:GrantSet.refine(unique,'Duplicate grant')}),
 z.strictObject({method:z.literal('gate'),session:z.string().uuid(),request:GateRequest}),
]);
export type BundleHostRequest=z.infer<typeof BundleHostRequest>;

export const RawBundleFilePath=z.string().min(1).max(300).regex(/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/).refine(v=>v.split('/').every(part=>part!=='.'&&part!=='..'),'Unsafe file path');
/** Raw archive header; byte content follows this signed declaration in listed order. */
export const RawBundlePayload=z.strictObject({format:z.literal(2),manifest:AppManifestV2,entry:RawBundleFilePath,
 files:z.array(z.strictObject({path:RawBundleFilePath,sha256:Sha256,size:z.number().int().nonnegative().max(64_000_000)})).min(1).max(4096),
}).refine(v=>unique(v.files.map(f=>f.path)),'Duplicate file')
 .refine(v=>[v.entry,v.manifest.icon,...(v.manifest.cover?[v.manifest.cover]:[])].every(path=>v.files.some(f=>f.path===path)),'Missing entry or artwork');
export type RawBundlePayload=z.infer<typeof RawBundlePayload>;
export const SignedRawBundle=z.strictObject({payload:RawBundlePayload,keyId:Id,signature:BundleSignature});
export type SignedRawBundle=z.infer<typeof SignedRawBundle>;
/** Distribution configuration; catalogUrl is used only by an explicit refresh. */
export const HostLaunchSettings=z.strictObject({homeApp:Namespace.optional(),catalogUrl:catalogUrl.optional(),channelUrl:catalogUrl.optional(),localChannel:z.boolean().optional()});
export type HostLaunchSettings=z.infer<typeof HostLaunchSettings>;
export function selectHomeApp(installed:readonly string[],input:HostLaunchSettings):string|undefined{
 const settings=HostLaunchSettings.parse(input);if(settings.homeApp){if(!installed.includes(settings.homeApp))throw Error('host.home_missing');return settings.homeApp;}return installed.length===1?installed[0]:undefined;
}
export const BundleOpenResult=z.strictObject({resume:z.unknown().optional(),presentation:HostPresentation.optional(),session:z.string().uuid(),payload:z.union([RawBundlePayload,WebBundlePayload]),grants:GrantSet.refine(unique,'Duplicate grant'),assetBase:z.string().url()});
export type BundleOpenResult=z.infer<typeof BundleOpenResult>;
export const BundleLaunchResult=z.union([z.null(),z.strictObject({id:Namespace,name:Words(80)})]);
export type BundleLaunchResult=z.infer<typeof BundleLaunchResult>;

/** Trusted native event detail; title is owning-store metadata, never app input. */
/** Notification only: a closed handler never proves a document was saved. */
export const HandlerClosedEvent=z.strictObject({dispatchId:z.string().uuid(),placement:z.enum(['in-place','tab']),outcome:z.enum(['flushed','forced','crashed']),receiptId:z.string().uuid()});
export type HandlerClosedEvent=z.infer<typeof HandlerClosedEvent>;
export const HandlerOpenEvent = z.strictObject({dispatchId:z.string().uuid(),placement:z.enum(['in-place','tab']),title:z.string().max(200).nullable()});
/** Native's handler resolution for one file type (HANDLER-REGISTRY.md). */
export const HandlerResolutionValue = z.strictObject({fileType:z.string(),status:z.enum(['ready','choice-required','no-handler']),defaultHandler:z.string().nullable(),candidates:z.array(z.string()),version:z.number().int().nonnegative()});
/**
 * The two openWith refusals native returns to the trusted shell, which answers both with the Open with sheet. Neither
 * prepares a session or dispatch. title is the owning store's metadata (as on HandlerOpenEvent), null when unreadable.
 * Native returns this shape to the trusted host. The host-owned chooser keeps the original product request pending
 * until selection returns the successful Open result; cancellation/refusal rejects it. No-handler rejects handler.no_handler.
 */
export const HandlerOpenRefusal = z.discriminatedUnion('kind',[
 z.strictObject({kind:z.literal('choice-required'),reference:HandlerDocumentReference,resolution:HandlerResolutionValue,title:z.string().max(200).nullable()}),
 z.strictObject({kind:z.literal('no-handler'),reference:HandlerDocumentReference,resolution:HandlerResolutionValue,title:z.string().max(200).nullable()}),
]);
export type HandlerOpenRefusal=z.infer<typeof HandlerOpenRefusal>;

/** Incomplete removals outlive installation rows. Native retains the display name and list position. */
export const BundlePendingCleanup=z.strictObject({id:Namespace,name:Words(80),position:z.number().int().nonnegative(),reason:Words(300)});
export type BundlePendingCleanup=z.infer<typeof BundlePendingCleanup>;
