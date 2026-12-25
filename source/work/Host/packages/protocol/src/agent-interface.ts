/** Installed-agent interface. The host owns execution; these contracts own the wire. */
import { z } from 'zod';
import { Question, ApprovalOption } from './interaction.ts';
import { RunStatus, RunEnd, PlanUpdated, HistoryCompaction, SubagentSummary } from './run.ts';
const Key = z.string().min(1);
const Json = z.json();
export const AgentCapabilities = z.strictObject(Object.fromEntries(
  ['steer','interrupt','compact','ask','approvals','plan','subagents','usage','resume','attachments','models','effort'].map(k => [k, z.boolean()])
) as Record<'steer'|'interrupt'|'compact'|'ask'|'approvals'|'plan'|'subagents'|'usage'|'resume'|'attachments'|'models'|'effort', z.ZodBoolean>);
export type AgentCapabilities = z.infer<typeof AgentCapabilities>;
export const AgentUsageWindow = z.strictObject({ id: Key, utilization: z.number().min(0), resetsAt: z.number().optional(), durationMinutes: z.number().positive().optional() });
/** Native offers only; ordering and effort identifiers are reported by the installed agent. */
export const AgentModel = z.strictObject({id:Key,label:Key,description:z.string().optional(),efforts:z.array(Key),defaultEffort:Key.optional(),default:z.boolean().optional()});
export type AgentModel=z.infer<typeof AgentModel>;
export const AgentConnection = z.strictObject({ id: Key, protocol: z.enum(['claude','codex','acp']), installed: z.boolean(), version: z.string().optional(), phase: z.enum(['disconnected','connecting','connected','error']), signedIn: z.enum(['yes','no','unknown']), plan: z.string().optional(), windows: z.array(AgentUsageWindow), models:z.array(AgentModel).optional(), localRuntime:z.boolean().optional(), loginModes:z.array(z.enum(['browser','device'])).optional(), detection:z.strictObject({source:z.enum(['path','standard_location','unavailable'])}).optional(), capabilities: AgentCapabilities, profile: z.enum(['clean','personal']) });
export const AgentAccountProfile=z.strictObject({accountRef:Key,profileId:Key,label:Key,verifiedAt:z.number().int().nonnegative(),revoked:z.boolean(),custody:z.literal('provider-owned-isolated')});
export const AgentAccountRegistry=z.strictObject({provider:Key,digest:z.string().regex(/^[a-f0-9]{64}$/),accounts:z.array(AgentAccountProfile).max(64),stage:z.literal('native-verified-profile-registration')});
export const AgentSelection=z.strictObject({agentId:Key,model:AgentModel,effort:Key.optional()});
export const AgentPair=z.strictObject({writer:AgentSelection,reviewer:AgentSelection,weakerReview:z.boolean(),reason:z.enum(['cross_agent','model_strength','higher_effort','local_second_pass'])});
export type AgentPair=z.infer<typeof AgentPair>;
export const AgentTool = z.strictObject({ name: Key, description: z.string(), inputSchema: z.record(z.string(), Json), effect: z.enum(['read','proposal','write']) });
export type AgentTool = z.infer<typeof AgentTool>;
export const AgentCommand = z.discriminatedUnion('type', [
 z.strictObject({type:z.literal('send'),text:Key,intent:z.enum(['auto','steer','queue','restart']),attachments:z.array(z.string()).optional()}),
 z.strictObject({type:z.literal('interrupt'),holdQueue:z.boolean()}),
 z.strictObject({type:z.literal('forceStop')}),
 z.strictObject({type:z.literal('sendNow'),messageId:Key}),
 z.strictObject({type:z.literal('edit'),messageId:Key,text:Key}),
 z.strictObject({type:z.literal('reorder'),messageIds:z.array(Key)}),
 z.strictObject({type:z.literal('cancel'),messageId:Key}),
 // A chat continuation may only consume the specific Stop shown to the user.
 z.strictObject({type:z.literal('resume'),afterStop:z.number().int().positive().optional()}),
 z.strictObject({type:z.literal('continue')}),
 z.strictObject({type:z.literal('answerQuestion'),requestId:Key,answers:z.record(z.string(),z.array(z.string()))}),
 z.strictObject({type:z.literal('decideApproval'),requestId:Key,decision:z.enum(['allow','deny','allowForSession'])}),
 z.strictObject({type:z.literal('compact')}),
]);
export type AgentCommand = z.infer<typeof AgentCommand>;
export const AgentCommandEnvelope = z.strictObject({runId:Key,idempotencyKey:Key,command:AgentCommand});
export type AgentCommandEnvelope = z.infer<typeof AgentCommandEnvelope>;
export const AgentTurnItem = z.strictObject({ id:Key, kind:z.enum(['message','reasoning','tool','question','approval','plan','compaction','subagent','usage','unknown']), providerId:z.string().optional(), status:z.enum(['pending','running','completed','failed','cancelled','expired']), text:z.string().optional(),toolName:z.string().optional(),input:Json.optional(),requestId:z.string().optional(),raw:Json, plan:PlanUpdated.optional(), compaction:HistoryCompaction.optional(), subagent:SubagentSummary.optional() });
export const AgentProviderTurn = z.strictObject({id:Key,providerThreadId:Key,providerTurnId:z.string().optional(),items:z.array(AgentTurnItem),status:RunStatus});
export const AgentAttempt = z.strictObject({id:Key,runId:Key,turns:z.array(AgentProviderTurn),status:RunStatus,reason:z.enum(['initial','retry','steering_restart','provider_recovery']).optional(),end:RunEnd.optional()});
export const AgentRuntimeRequest = z.strictObject({kind:z.enum(['approval','question','appTool']),status:z.enum(['pending','completed','cancelled','expired']),raw:Json,live:z.boolean(),questions:z.array(Question).optional(),summary:z.string().optional(),options:z.array(ApprovalOption).optional()});
export const AgentInputRun = z.strictObject({id:Key,threadId:Key,inputId:Key,text:z.string(),role:z.enum(['user','system']).optional(),restartContinuationOfRunId:Key.optional(),usageLimitContinuationOfRunId:Key.optional(),status:RunStatus,attemptIds:z.array(Key),queuePosition:z.number().int().nonnegative().optional(),stoppedByPerson:z.boolean(),end:RunEnd.optional()});
export type AgentInputRun=z.infer<typeof AgentInputRun>;
export const AgentDelivery=z.strictObject({id:Key,runId:Key,intent:z.enum(['send','steer']),status:z.enum(['pending','completed','cancelled']),providerMessageId:Key.optional()});
export const AgentThread = z.strictObject({id:Key,connectionId:Key,status:RunStatus,attempts:z.array(AgentAttempt),queue:z.array(z.strictObject({id:Key,text:Key})),queueHeld:z.boolean(),stoppedByPerson:z.boolean(),requests:z.record(z.string(),AgentRuntimeRequest).optional(),runs:z.array(AgentInputRun).optional(),deliveries:z.array(AgentDelivery).optional(),activeRunId:Key.optional(),toolReceiptRecording:z.literal('original-only').optional(),documentReadRecording:z.literal('original-key').optional(),structuredResult:Json.optional(),end:RunEnd.optional()});
/** Compatibility name for the first SDK draft; AgentThread is the conversation snapshot. */
export const AgentRun=AgentThread;
export type AgentThread=z.infer<typeof AgentThread>;
export const AgentCommandReceipt=z.strictObject({seq:z.number().int().positive(),runId:Key,state:AgentThread});
export type AgentCommandReceipt=z.infer<typeof AgentCommandReceipt>;
export const AgentLogin=z.strictObject({loginId:Key,url:z.string().nullable().optional(),code:z.string().nullable().optional()});
export const AgentInstallation=z.strictObject({id:Key,agent:z.enum(['claude','codex','cursor']),state:z.enum(['running','completed','failed'])});
export const AgentEvent = z.looseObject({kind:Key,raw:Json.optional(),state:AgentThread.optional(),status:RunStatus.optional(),run:AgentInputRun.optional(),delivery:AgentDelivery.optional(),windows:z.array(AgentUsageWindow).optional(),items:z.array(AgentTurnItem).optional(),request:AgentRuntimeRequest.optional(),requestId:Key.optional(),plan:PlanUpdated.optional(),compaction:HistoryCompaction.optional(),subagent:SubagentSummary.optional()}).catchall(Json);
export type AgentEvent=z.infer<typeof AgentEvent>;
export const AgentJournalEnvelope = z.strictObject({seq:z.number().int().positive(),runId:Key,idempotencyKey:Key,at:z.number(),event:AgentEvent});
export type AgentJournalEnvelope = z.infer<typeof AgentJournalEnvelope>;

export const AgentRuntimeBinding=z.strictObject({provider:Key,digest:z.string().regex(/^[a-f0-9]{64}$/),accountRef:Key.optional()});
/** Run creation is separate from sending, so tools and the workspace are fixed before execution. */
export const AgentRunOptions = z.strictObject({
 runtimeBinding:AgentRuntimeBinding.optional(),
 resumeFrom:Key.optional(),conversationKey:Key.optional(),
 nativeMcp:z.strictObject({revision:z.number().int().nonnegative(),servers:z.array(z.strictObject({name:z.string().regex(/^[a-z][a-z0-9_]{0,63}$/),label:z.string().min(1).max(120),url:z.string().url().max(2000)})).max(64)}).optional(),
 runId: Key, agent: z.enum(['claude','codex','acp']), workspace: Key,
 kind:z.enum(['write','review','check']).optional(), context:z.strictObject({brief:z.string(),tasks:Json,page:z.string(),notes:z.string().optional()}).optional(), outputSchema:z.record(z.string(),Json).optional(),
 access:z.enum(['ask','auto','full']).optional(),
 mode:z.enum(['default','plan']).optional(), model: z.string().optional(), effort: z.string().optional(),
 profile: z.enum(['clean','personal']).default('clean'),
 agentId:z.string().optional(), executable: z.string().optional(), args: z.array(z.string()).optional(),
 tools: z.array(AgentTool).default([]),
});
export type AgentRunOptions = z.infer<typeof AgentRunOptions>;
/** Pure app projection; keys are POSIX paths relative to the owned document mirror. */
export const AgentWorkspaceProjection=z.strictObject({files:z.record(Key,z.string()),revision:z.number().int().nonnegative(),pageRevisions:z.record(Key,z.number().int().nonnegative())});
export type AgentWorkspaceProjection=z.infer<typeof AgentWorkspaceProjection>;
export const AgentWorkspaceSave=z.strictObject({saveId:Key,path:Key,content:z.string(),deleted:z.boolean().optional(),baseContent:z.string().optional(),revision:z.number().int().nonnegative(),pageRevisions:z.record(Key,z.number().int().nonnegative()),observedAt:z.number().nonnegative()});
export type AgentWorkspaceSave=z.infer<typeof AgentWorkspaceSave>;
export const AgentWorkspaceSaveResult=z.strictObject({saveId:Key,ok:z.boolean(),groupId:Key.optional(),receipt:Json.optional(),diagnostics:z.array(Json),reason:z.string().optional()});
export type AgentWorkspaceSaveResult=z.infer<typeof AgentWorkspaceSaveResult>;
export const AgentWorkspaceReceipts=z.discriminatedUnion('status',[
 z.strictObject({status:z.literal('pending'),cursor:z.number().int().nonnegative(),results:z.array(AgentWorkspaceSaveResult).length(0),pendingSaves:z.number().int().nonnegative(),reason:Key}),
 z.strictObject({status:z.literal('ready'),cursor:z.number().int().nonnegative(),results:z.array(AgentWorkspaceSaveResult),pendingSaves:z.literal(0)}).refine(v=>(v.cursor===0)===(v.results.length===0),'An empty ready batch has no delivery cursor'),
]);
export type AgentWorkspaceReceipts=z.infer<typeof AgentWorkspaceReceipts>;

export const AgentCoreInvocation=z.strictObject({options:AgentRunOptions,prompt:Key,projection:AgentWorkspaceProjection.optional()});
export type AgentCoreInvocation=z.infer<typeof AgentCoreInvocation>;
export const AgentCoreInvocationResult=z.strictObject({state:AgentThread,events:z.array(AgentJournalEnvelope)});
export type AgentCoreInvocationResult=z.infer<typeof AgentCoreInvocationResult>;
export type AgentCoreRunner=(input:AgentCoreInvocation,signal?:AbortSignal)=>Promise<AgentCoreInvocationResult>;
export const AgentToolResult = z.strictObject({requestId:Key,success:z.boolean(),workspaceReceiptCursor:z.number().int().positive().optional(),plan:PlanUpdated.optional(),content:z.array(z.strictObject({type:z.literal('text'),text:z.string()}))});
export const AgentUpload = z.strictObject({uploadId:Key,path:Key});
export type AgentUpload=z.infer<typeof AgentUpload>;
export const TranscriptionStatus=z.strictObject({sessionId:Key.optional(),state:z.enum(['starting','available','unavailable','listening','paused','stopped','denied','error']),onDevice:z.boolean().optional()});
export const TranscriptionEvent=z.strictObject({sessionId:Key,sequence:z.number().int().positive(),state:z.enum(['available','unavailable','listening','paused','stopped','denied','error']).optional(),final:z.boolean().optional(),text:z.string().optional(),segments:z.array(z.strictObject({text:z.string(),start:z.number().nonnegative(),duration:z.number().nonnegative()})).optional(),code:z.string().optional(),onDevice:z.boolean().optional()});
export type TranscriptionEvent=z.infer<typeof TranscriptionEvent>;
export const AgentRpcRequest = z.discriminatedUnion('method', [
 z.strictObject({method:z.literal('transcribe.uploadStart'),params:z.strictObject({runId:Key,name:Key})}),
 z.strictObject({method:z.literal('transcribe.uploadChunk'),params:z.strictObject({runId:Key,uploadId:Key,offset:z.number().int().nonnegative(),data:z.string().max(524288)})}),
 z.strictObject({method:z.literal('transcribe.uploadFinish'),params:z.strictObject({runId:Key,uploadId:Key})}),
 z.strictObject({method:z.literal('transcribe.status'),params:z.strictObject({})}),
 z.strictObject({method:z.literal('transcribe.start'),params:z.strictObject({sessionId:Key,locale:Key.optional()})}),
 z.strictObject({method:z.literal('transcribe.file'),params:z.strictObject({sessionId:Key,runId:Key,path:Key,locale:Key.optional()})}),
 z.strictObject({method:z.literal('transcribe.pause'),params:z.strictObject({sessionId:Key})}),
 z.strictObject({method:z.literal('transcribe.stop'),params:z.strictObject({sessionId:Key})}),
 z.strictObject({method:z.literal('transcribe.subscribe'),params:z.strictObject({sessionId:Key,afterSequence:z.number().int().nonnegative()})}),
 z.strictObject({method:z.literal('workspace.project'),params:z.strictObject({runId:Key,idempotencyKey:Key,projection:AgentWorkspaceProjection})}),
 z.strictObject({method:z.literal('workspace.flush'),params:z.strictObject({runId:Key})}),
 z.strictObject({method:z.literal('workspace.receipts'),params:z.strictObject({runId:Key})}),
 z.strictObject({method:z.literal('workspace.receipt'),params:z.strictObject({runId:Key,result:AgentWorkspaceSaveResult})}),
 z.strictObject({method:z.literal('workspace.release'),params:z.strictObject({runId:Key})}),
 z.strictObject({method:z.literal('create'),params:AgentRunOptions}),
 z.strictObject({method:z.literal('command'),params:AgentCommandEnvelope}),
 z.strictObject({method:z.literal('subscribe'),params:z.strictObject({runId:Key,afterSequence:z.number().int().nonnegative()})}),
 z.strictObject({method:z.literal('snapshot'),params:z.strictObject({runId:Key})}),
 z.strictObject({method:z.literal('uploadStart'),params:z.strictObject({runId:Key,name:z.string().min(1).max(255)})}),
 z.strictObject({method:z.literal('uploadChunk'),params:z.strictObject({runId:Key,uploadId:Key,offset:z.number().int().nonnegative(),data:z.string().max(524288)})}),
 z.strictObject({method:z.literal('uploadFinish'),params:z.strictObject({runId:Key,uploadId:Key})}),
 z.strictObject({method:z.literal('toolResult'),params:z.strictObject({runId:Key,result:AgentToolResult})}),
 z.strictObject({method:z.literal('status'),params:z.strictObject({runtimeBinding:AgentRuntimeBinding.optional(),agent:z.enum(['claude','codex','cursor','acp']),profile:z.enum(['clean','personal']).default('clean')})}),
 z.strictObject({method:z.literal('installStart'),params:z.strictObject({runtimeBinding:AgentRuntimeBinding.optional(),agent:z.enum(['claude','codex','cursor'])})}),
 z.strictObject({method:z.literal('installStatus'),params:z.strictObject({runtimeBinding:AgentRuntimeBinding.optional(),id:Key})}),
 z.strictObject({method:z.literal('loginStart'),params:z.strictObject({runtimeBinding:AgentRuntimeBinding.optional(),agent:z.enum(['claude','codex','cursor','acp']),mode:z.enum(['browser','device']).default('browser')})}),
 z.strictObject({method:z.literal('loginOpen'),params:z.strictObject({runtimeBinding:AgentRuntimeBinding.optional(),loginId:Key})}),
 z.strictObject({method:z.literal('loginCancel'),params:z.strictObject({runtimeBinding:AgentRuntimeBinding.optional(),loginId:Key})}),
 z.strictObject({method:z.literal('loginInput'),params:z.strictObject({runtimeBinding:AgentRuntimeBinding.optional(),loginId:Key,input:z.string().max(8192)})}),
]);
export type AgentRpcRequest = z.infer<typeof AgentRpcRequest>;

export type AgentRun = z.infer<typeof AgentRun>;
export type AgentConnection = z.infer<typeof AgentConnection>;

export type AgentToolResult=z.infer<typeof AgentToolResult>;
