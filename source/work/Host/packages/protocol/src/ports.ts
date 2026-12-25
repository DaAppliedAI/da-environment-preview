import { z } from 'zod';
import { Id, Key, Namespace } from './common.ts';
import { Entity } from './context.ts';
import { Executor, Scope } from './identity.ts';
import { Answer, ApprovalDecision, ConfirmationAnswer, UserInput } from './interaction.ts';
import { RunEvent, ThreadEvent } from './events.ts';
import { ToolResult, ToolSpec } from './tools.ts';

/*
 * The meeting points. The harness and the App Kit never import each other: a host wires them together through these.
 * Interfaces here are TypeScript types (they describe live objects); commands are zod schemas (they cross processes).
 */

/** What a tool call knows about its run. Passed by the harness to whoever executes the tool. */
export interface ToolCallContext {
  // W8 retrieval: these live capabilities come from the worker, never tool arguments.
  recordView?: import('./retrieval.ts').AuthorizedReadView;
  // W8 retrieval: tools use the run's configured service through that view.
  retriever?: import('./retrieval.ts').Retriever;
  recordWriter?: Pick<RecordStore, 'put'>;
  runId: string;
  callId: string;
  threadId: string;
  /** The person the run works for. A shared scope refuses a call that doesn't say. */
  personId?: string;
  scope: z.infer<typeof Scope>;
  executor: z.infer<typeof Executor>;
  /** Stable for retries of the same call, so a write is never done twice. */
  idempotencyKey: string;
  signal: AbortSignal;
}

/**
 * Anything that offers tools to the harness: an App Kit app's actions, a connector's capabilities, a product module.
 * The harness enforces effects, permissions, schemas and the loop guard; the provider only executes.
 */
export interface ToolProvider {
  readonly id: string;
  /** The tools offered in a scope, to this person: a shared scope offers nothing to someone outside its group. */
  list(scope: z.infer<typeof Scope>, personId?: string): Promise<z.infer<typeof ToolSpec>[]>;
  call(name: string, input: unknown, ctx: ToolCallContext): Promise<z.infer<typeof ToolResult>>;
  // W3 effects: inspect the original intent without dispatching the action again.
  reconcile?(input: import('./effect-intents.ts').EffectIntent, ctx: ToolCallContext): Promise<import('./effect-intents.ts').ReconcileResult>;
}

/** Shared context: the one store of agent-visible facts. Apps and the harness read and write the same store. */
export interface ContextStore {
  get(id: string): Promise<z.infer<typeof Entity> | undefined>;
  query(q: { type?: string; scope?: z.infer<typeof Scope>; text?: string; limit?: number; cursor?: string }): Promise<{ items: z.infer<typeof Entity>[]; next?: string }>;
  /** Writes are versioned: `expectedVersion` makes a stale write fail instead of overwriting newer facts. */
  put(entity: z.infer<typeof Entity>, expectedVersion?: number): Promise<z.infer<typeof Entity>>;
}

/** Where a surface reads a run from. Replays from a sequence number, then continues live, so nothing is lost or shown twice. */
export interface EventSource {
  runEvents(runId: string, afterSeq?: number): AsyncIterable<z.infer<typeof RunEvent>>;
  threadEvents(threadId: string): AsyncIterable<z.infer<typeof ThreadEvent>>;
}

/**
 * Who sent a command, and from where. The harness records it (`decidedBy`, `answeredBy`) and enforces rules that depend on it:
 * an irreversible effect is never approved from a notification.
 */
export const CommandOrigin = z.strictObject({
  personId: Id,
  surface: z.enum(['desktop', 'web', 'phone', 'notification', 'voice', 'api']),
  device: z.string().min(1).max(80).optional(),
});
export type CommandOrigin = z.infer<typeof CommandOrigin>;

/** What a surface (the shell, a phone, a notification) may ask the harness to do. Nothing else crosses from UI to runtime. */
export const HarnessCommand = z.discriminatedUnion('command', [
  /** `profile`: one of the product's agent profiles to work as. */
  z.strictObject({ command: z.literal('run'), threadId: Id, agent: Namespace, input: UserInput, clientMessageId: Id, profile: Key.optional(), from: CommandOrigin.optional() }),
  z.strictObject({ command: z.literal('steer'), runId: Id, text: z.string().min(1).max(120_000), clientMessageId: Id }),
  z.strictObject({ command: z.literal('queue.add'), threadId: Id, input: UserInput, clientMessageId: Id, from: CommandOrigin.optional() }),
  z.strictObject({ command: z.literal('queue.remove'), threadId: Id, id: Id }),
  z.strictObject({ command: z.literal('queue.resume'), threadId: Id }),
  z.strictObject({ command: z.literal('answer'), questionId: Id, answer: Answer, from: CommandOrigin.optional() }),
  z.strictObject({ command: z.literal('approve'), approvalId: Id, decision: ApprovalDecision, from: CommandOrigin.optional() }),
  z.strictObject({ command: z.literal('confirm'), confirmationId: Id, answer: ConfirmationAnswer, from: CommandOrigin.optional() }),
  z.strictObject({ command: z.literal('handover.done'), handoverId: Id, result: z.enum(['done', 'skipped']), from: CommandOrigin.optional() }),
  z.strictObject({ command: z.literal('cancel'), runId: Id }),
  z.strictObject({ command: z.literal('retry'), runId: Id }),
  /** The person has looked at the thread: a finished run is no longer unread. */
  z.strictObject({ command: z.literal('thread.seen'), threadId: Id, from: CommandOrigin.optional() }),
]);
export type HarnessCommand = z.infer<typeof HarnessCommand>;

/** Values kept by Settings. Hosts check the catalog before writing; permissions keep their existing store. */
export interface SettingsStore {
  /** Atomic value/revision snapshot: cleared values are absent but retain their revision; unseen entries use 0. */
  getEntry(scope: import('./settings.ts').SettingAddress, id: string): Promise<{ value?: import('./settings.ts').SettingValue; version: number }>;
  get(scope: import('./settings.ts').SettingAddress): Promise<import('./settings.ts').SettingValue[]>;
  set(value: import('./settings.ts').SettingValue, expectedVersion?: number): Promise<import('./settings.ts').SettingValue>;
  clear(scope: import('./settings.ts').SettingAddress, id: string): Promise<void>;
}

/** One store for every kind of context. Hosts keep its authority, history and retirement rules. */
export interface RecordStore {
  forSync(): { items: import('./records.ts').ContextRecord[]; tombstones: import('./records.ts').Tombstone[] } | Promise<{ items: import('./records.ts').ContextRecord[]; tombstones: import('./records.ts').Tombstone[] }>;
  kinds: { register(spec: import('./records.ts').RecordKindSpec): void; get(kind: string): import('./records.ts').RecordKindSpec | undefined; list(): import('./records.ts').RecordKindSpec[] };
  get(id: string): Promise<import('./records.ts').ContextRecord | undefined>;
  // W4 context: existing reads keep their shape; this read retains exact evidence.
  getEnvelope?(id: string, version?: number): Promise<import('./exact-evidence.ts').RecordEnvelope | undefined>;
  history(id: string): Promise<import('./records.ts').ContextRecord[]>;
  query(q: import('./records.ts').RecordQuery): Promise<{ items: import('./records.ts').ContextRecord[]; next?: string; looked: number; matched: number }>;
  // W4 context: an optional evidence argument leaves existing writers unchanged.
  // W8 retrieval: only a trusted run writer sets side metadata.
  put(record: import('./records.ts').ContextRecord, expectedVersion?: number, exactEvidence?: import('./exact-evidence.ts').ExactEvidence[], meta?: { ownerPersonId?: string }): Promise<import('./records.ts').ContextRecord>;
  // W12 lifecycle: omitted options keep the legacy tombstone result.
  forgetRequest?(id: string, by: import('./identity.ts').Actor, options: import('./lifecycle.ts').ForgetOptions): Promise<import('./lifecycle.ts').ForgetReceipt>;
  forget(id: string, by: import('./identity.ts').Actor, options?: import('./lifecycle.ts').ForgetOptions): Promise<import('./records.ts').Tombstone>;
  dependents(id: string): Promise<import('./records.ts').RecordRef[]>;
  sweep(now: number): Promise<number>;
  changes(afterSeq: number, limit?: number): Promise<import('./records.ts').RecordChange[]>;
}
/** Draft access always carries the authenticated person, including history and restore. */
export interface DraftStore {
  create(input: import('./builder.ts').DraftCreate): Promise<import('./builder.ts').AppDraft>;
  get(draftId: string, personId: string): Promise<import('./builder.ts').AppDraft | undefined>;
  list(personId: string): Promise<import('./builder.ts').AppDraft[]>;
  revise(draftId: string, change: import('./builder.ts').DraftChange, expectedRevision: number, personId: string): Promise<import('./builder.ts').AppDraft>;
  restore(draftId: string, revision: number, personId: string, expectedRevision: number): Promise<import('./builder.ts').AppDraft>;
  history(draftId: string, personId: string): Promise<import('./builder.ts').AppDraft[]>;
}

/** The App Kit supplies checks and sandboxes; the harness supplies tools and the person's wait. */
export interface AppBuilder {
  check(draft: import('./builder.ts').AppDraft, scope: z.infer<typeof Scope>, personId: string): Promise<import('./builder.ts').DraftCheck>;
  access(manifest: unknown): Promise<import('./builder.ts').AccessSummary>;
  previewData(draft: import('./builder.ts').AppDraft, binding: import('./components.ts').Binding, mode: 'sample' | 'yours', ctx: ToolCallContext): Promise<import('./builder.ts').DraftDataResult>;
  previewAction(draft: import('./builder.ts').AppDraft, action: string, input: unknown, ctx: ToolCallContext, mode?: 'sample' | 'yours'): Promise<z.infer<typeof ToolResult>>;
  install(draft: import('./builder.ts').AppDraft, consent: import('./builder.ts').InstallConsent): Promise<import('./builder.ts').AppDraft>;
}

/**
 * Durable delivery of existing cancel/steer commands. This port is optional for hosts to adopt later.
 * Submit/get authenticate and authorize before looking up an id, including duplicate submissions.
 * Worker methods run only on a trusted host and validate the current lease inside each transaction.
 * See docs/workstreams/M5-command-inbox.md for event, replay, ordering and locality obligations.
 */
export interface CommandInbox {
  /** Parse input; bind authenticated person; check run access/locality. Store once with server order/time. */
  submit(input: unknown, authenticatedPersonId: string): Promise<import('./command-inbox.ts').InboxResult>;
  /** Authorized read of a receipt and its payload. An inaccessible id must not reveal whether it exists. */
  get(id: string, authenticatedPersonId: string): Promise<{
    command: import('./command-inbox.ts').InboxCommand;
    result: import('./command-inbox.ts').InboxResult;
  } | undefined>;
  // W2 dispatch: the cursor is the last server order, scoped to one read pass.
  /** Pending entries in server order. Every fresh pass starts at the first page. */
  pending(runId: string, lease: { holder: string; token: number }, limit: number, after?: number): Promise<Array<{
    command: import('./command-inbox.ts').InboxCommand;
    result: Extract<import('./command-inbox.ts').InboxResult, { state: 'accepted' }>;
  }>>;
  /**
   * Recheck lease, original receipt, and the stored event at eventSeq in one transaction, then settle.
   * Never trust a caller-supplied event. Retrying the same terminal result returns it unchanged.
   */
  settle(result: Exclude<import('./command-inbox.ts').InboxResult, { state: 'accepted' }>, lease: { holder: string; token: number }): Promise<import('./command-inbox.ts').InboxResult>;
}

// W3 effects: optional journal; each write checks this worker's current lease.
export interface EffectJournal {
  prepare(intent: import('./effect-intents.ts').EffectIntent, fence: import('./effect-intents.ts').EffectFence): Promise<import('./authority.ts').PortResult<import('./effect-intents.ts').EffectIntent>>;
  move(intentId: string, from: import('./effect-intents.ts').EffectIntentState, to: import('./effect-intents.ts').EffectIntentState, patch: import('./effect-intents.ts').EffectIntentPatch, fence: import('./effect-intents.ts').EffectFence): Promise<import('./authority.ts').PortResult<import('./effect-intents.ts').EffectIntent>>;
  get(intentId: string): Promise<import('./authority.ts').PortResult<import('./effect-intents.ts').EffectIntent | undefined>>;
  byRun(runId: string): Promise<import('./authority.ts').PortResult<import('./effect-intents.ts').EffectIntent[]>>;
}
