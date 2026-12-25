// W16 followups: the public stream carries only admitted and queued message occurrences.
import { ThreadMessageEvent } from './threads.ts';
// W10 release: command reads and tombstone writes keep a separate format.
import { StoredFormatError, STORED_FORMATS } from './stored-format.ts';
// W10 release: refuse newer formats before decoding recovery fields.
import { storedFormat } from './stored-format.ts';
import { z } from 'zod';
import { Id, Sha256, Timestamp, Words } from './common.ts';
import { ERROR_CODES, ErrorFamily, HarnessError, Owner } from './errors.ts';
import { Principal, portResult } from './authority.ts';
import type { PortResult } from './authority.ts';
import { Answer, Approval, ApprovalDecision, Confirmation, ConfirmationAnswer, Handover, Question, UserInput } from './interaction.ts';
import { RunEnd, RunStatus } from './run.ts';
import { ExactEvidence, RecordEnvelope } from './exact-evidence.ts';
import { ContextManifest } from './deliveries.ts';
import { EngineDescriptor } from './engine-descriptor.ts';
import { RunEvent } from './events.ts';
import { HostDescriptor } from './host-descriptor.ts';
import { Frontier, RecallRequest, RecallResult } from './retrieval.ts';
// W14 task client: W7 owns every task and thread payload and applied value.
import { THREAD_PAYLOADS, THREAD_APPLIED, TASK_PAYLOADS, TASK_APPLIED } from './task-operations.ts';
import { Thread, ThreadRef } from './threads.ts';
import { Task, TaskRef, TaskState, TaskAttempt, TaskAcceptance } from './tasks.ts';

export const HARNESS_CONTRACT = 'harness/0.1' as const;
export const COMMAND_HORIZON_MS = 7 * 24 * 60 * 60 * 1000;
export const ADMISSION_LIMITS = Object.freeze({ maxEnvelopeBytes: 256 * 1024, maxIdentifierCharacters: 200, maxEventBatch: 200, commandHorizonMs: COMMAND_HORIZON_MS });
export const ContractError = z.strictObject({ code: ErrorFamily, owner: Owner, message: Words(2000), correlationId: Id,
  retry: z.enum(['never', 'after_change', 'same_intent', 'reconcile_first']), details: z.json().optional() });
export type ContractError = z.infer<typeof ContractError>;
export const Result = <S extends z.ZodType>(value: S) => z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), value }), z.strictObject({ ok: z.literal(false), error: ContractError }),
]);
export type Result<T> = z.infer<ReturnType<typeof Result<z.ZodType<T>>>>;

/** Table retry classes map never→never, after_fix/after_user→after_change, now/after_wait→same_intent.
 * Uncertain effects always require reconciliation first, even when an older error suggested retrying. */
export function toContractError(raw: HarnessError): ContractError {
  const error = HarnessError.parse(raw);
  const info = Object.hasOwn(ERROR_CODES, error.code) ? ERROR_CODES[error.code] : undefined;
  const retry = info?.retry ?? 'never';
  return ContractError.parse({ code: info?.family ?? 'internal_error', owner: error.owner, message: error.message,
    correlationId: error.correlationId ?? error.traceId,
    retry: info?.family === 'effect_uncertain' ? 'reconcile_first' : retry === 'never' ? 'never' : retry === 'now' || retry === 'after_wait' ? 'same_intent' : 'after_change',
    ...(error.fields ? { details: { fields: error.fields } } : {}),
  });
}

const WaitRef = z.strictObject({ kind: z.literal('wait'), id: Id, revision: z.int().min(1) });
const evidence = z.array(ExactEvidence).max(100);
export const DecisionResponse = z.discriminatedUnion('kind', [
  z.strictObject({ wait: WaitRef, kind: z.literal('approval'), intentId: Id, argumentsSha256: Sha256, answer: ApprovalDecision }),
  z.strictObject({ wait: WaitRef, kind: z.literal('question'), answer: Answer }),
  z.strictObject({ wait: WaitRef, kind: z.literal('confirmation'), answer: ConfirmationAnswer, evidence }),
  z.strictObject({ wait: WaitRef, kind: z.literal('handover'), result: z.enum(['done', 'skipped']), evidence }),
]);
export type DecisionResponse = z.infer<typeof DecisionResponse>;

/** This table owns operation registration. Additional workstreams add one schema entry here. */
export const OPERATION_PAYLOADS = {
  // W14 task client: registered without changing the service contracts.
  'thread.ensureMain': THREAD_PAYLOADS.ensureMain,
  'thread.branch': THREAD_PAYLOADS.branch,
  'thread.archive': THREAD_PAYLOADS.archive,
  'thread.resume': THREAD_PAYLOADS.resume,
  'task.create': TASK_PAYLOADS.create,
  'task.start': TASK_PAYLOADS.start,
  'task.retry': TASK_PAYLOADS.retry,
  'task.submit': TASK_PAYLOADS.submit,
  'task.accept': TASK_PAYLOADS.accept,
  'task.review': TASK_PAYLOADS.review,
  'task.revise': TASK_PAYLOADS.revise,
  'task.reopen': TASK_PAYLOADS.reopen,
  'task.assign': TASK_PAYLOADS.assign,
  'task.cancel': TASK_PAYLOADS.cancel,
  'thread.post': z.strictObject({ threadId: Id, agent: Id.optional(), input: UserInput, profile: Id.optional() }),
  'run.cancel': z.strictObject({ runId: Id, includeChildren: z.boolean(), reason: Words(2000) }),
  'run.steer': z.strictObject({ runId: Id, input: UserInput, applyAt: z.literal('next_safe_boundary') }),
  'decision.resolve': DecisionResponse,
  // W12 lifecycle: omitted mode keeps suppression as the public default.
  'record.forget': z.strictObject({ id: Id, reason: Words(2000), mode: z.enum(['suppress', 'suppress_and_purge']).optional() }),
  'app.action': z.strictObject({ appId: Id, action: Id, input: z.json() }),
} as const;
export type OperationName = keyof typeof OPERATION_PAYLOADS;
const command = <N extends OperationName>(operation: N) => z.strictObject({ contract: z.literal(HARNESS_CONTRACT), operation: z.literal(operation), requestId: Id, payload: OPERATION_PAYLOADS[operation] });
export const CommandInput = z.discriminatedUnion('operation', [command('thread.post'), command('run.cancel'), command('run.steer'), command('decision.resolve'), command('record.forget'), command('app.action'),
  // W14 task client: operation-correlated variants retain W7 validation.
  command('thread.ensureMain'), command('thread.branch'), command('thread.archive'), command('thread.resume'), command('task.create'), command('task.start'), command('task.retry'), command('task.submit'), command('task.accept'), command('task.review'), command('task.revise'), command('task.reopen'), command('task.assign'), command('task.cancel')]);
export type CommandInput = z.infer<typeof CommandInput>;
export const StreamRef = z.strictObject({ id: Id, throughSeq: z.int().nonnegative() });
export type StreamRef = z.infer<typeof StreamRef>;
// W16 followups: one host read captures the thread and the canonical stream cursor.
export const ThreadMessageSnapshot = z.strictObject({ thread: Thread, messageStream: StreamRef });
export type ThreadMessageSnapshot = z.infer<typeof ThreadMessageSnapshot>;
export { Frontier } from './retrieval.ts';
export const CommandReceipt = z.strictObject({ commandId: Id, acceptedAt: Timestamp, stream: StreamRef, frontier: Frontier });
export type CommandReceipt = z.infer<typeof CommandReceipt>;
export const OPERATION_OUTPUTS = {
  // W14 task client: registered without changing the service contracts.
  'thread.ensureMain': THREAD_APPLIED.ensureMain,
  'thread.branch': THREAD_APPLIED.branch,
  'thread.archive': THREAD_APPLIED.archive,
  'thread.resume': THREAD_APPLIED.resume,
  'task.create': TASK_APPLIED.create,
  'task.start': TASK_APPLIED.start,
  'task.retry': TASK_APPLIED.retry,
  'task.submit': TASK_APPLIED.submit,
  'task.accept': TASK_APPLIED.accept,
  'task.review': TASK_APPLIED.review,
  'task.revise': TASK_APPLIED.revise,
  'task.reopen': TASK_APPLIED.reopen,
  'task.assign': TASK_APPLIED.assign,
  'task.cancel': TASK_APPLIED.cancel,
  'thread.post': z.union([
    z.strictObject({ messageId: Id, admission: z.literal('queued'), queueItemId: Id }),
    z.strictObject({ messageId: Id, admission: z.literal('run_created'), runId: Id }),
  ]),
  'run.cancel': z.strictObject({ runId: Id, cancellation: z.enum(['requested', 'already_terminal']) }),
  'run.steer': z.strictObject({ runId: Id, steerId: Id, application: z.enum(['queued', 'applied']) }),
  'decision.resolve': z.strictObject({ resolutionId: Id, runId: Id, wait: WaitRef }),
  // W12 lifecycle: old hosts may return only their legacy tombstone time.
  'record.forget': z.strictObject({ id: Id, suppressedAt: Timestamp, receiptId: Id.optional() }),
  'app.action': z.strictObject({ runId: Id }),
} as const;
const state = <N extends OperationName>(operation: N) => {
  const base = { commandId: Id, operation: z.literal(operation), stream: StreamRef };
  return z.discriminatedUnion('status', [
    z.strictObject({ ...base, status: z.literal('pending'), acceptedAt: Timestamp }),
    z.strictObject({ ...base, status: z.literal('applied'), appliedAt: Timestamp, output: OPERATION_OUTPUTS[operation], frontier: Frontier }),
    z.strictObject({ ...base, status: z.literal('rejected'), error: ContractError }),
    z.strictObject({ ...base, status: z.literal('cancelled'), reason: Words(2000) }),
  ]);
};
export const CommandState = z.union([state('thread.post'), state('run.cancel'), state('run.steer'), state('decision.resolve'), state('record.forget'), state('app.action'),
  // W14 task client: applied output stays correlated with its operation.
  state('thread.ensureMain'), state('thread.branch'), state('thread.archive'), state('thread.resume'), state('task.create'), state('task.start'), state('task.retry'), state('task.submit'), state('task.accept'), state('task.review'), state('task.revise'), state('task.reopen'), state('task.assign'), state('task.cancel')]);
export type CommandState = z.infer<typeof CommandState>;

export const QUERY_PAYLOADS = {
  // W14 task client: authorized aggregate and history reads.
  'thread.get': THREAD_PAYLOADS.get,
  'task.get': TASK_PAYLOADS.get,
  'task.attempts': TASK_PAYLOADS.attempts,
  'task.acceptances': TASK_PAYLOADS.acceptances,
  'run.get': z.strictObject({ id: Id }),
  'thread.message': z.strictObject({ threadId: Id, messageId: Id }),
  'decision.get': z.strictObject({ id: Id }),
  'decision.list': z.strictObject({ runId: Id, cursor: z.string().min(1).max(500).optional(), limit: z.int().min(1).max(200) }),
  'record.get': z.strictObject({ id: Id, version: z.int().min(1).optional() }),
  'record.recall': RecallRequest,
  // W12 lifecycle: receipts remain readable after the source is suppressed.
  'forget.get': z.strictObject({ id: Id }),
  'context.manifest': z.strictObject({ runId: Id, step: Id }),
  'engine.describe': z.strictObject({ id: Id }),
} as const;
export type QueryName = keyof typeof QUERY_PAYLOADS;
const query = <N extends QueryName>(operation: N) => z.strictObject({ operation: z.literal(operation), payload: QUERY_PAYLOADS[operation] });
export const QueryInput = z.discriminatedUnion('operation', [query('run.get'), query('thread.message'), query('decision.get'), query('decision.list'), query('record.get'), query('record.recall'),
  // W12 lifecycle: the forget receipt is a public read.
  query('forget.get'), query('context.manifest'), query('engine.describe'),
  // W14 task client: every read is validated before dispatch.
  query('thread.get'), query('task.get'), query('task.attempts'), query('task.acceptances')]);
export type QueryInput = z.infer<typeof QueryInput>;
export const ClientDescription = z.strictObject({
  contract: z.literal(HARNESS_CONTRACT), operations: z.array(z.enum(Object.keys(OPERATION_PAYLOADS) as [OperationName, ...OperationName[]])),
  queries: z.array(z.enum(Object.keys(QUERY_PAYLOADS) as [QueryName, ...QueryName[]])),
  limits: z.strictObject({ maxEnvelopeBytes: z.int().positive(), maxIdentifierCharacters: z.int().positive(), maxEventBatch: z.int().positive(), commandHorizonMs: z.int().positive() }),
  engines: z.array(EngineDescriptor), eventDelivery: z.literal('bounded_poll'),
  host: HostDescriptor.optional(),
});
export type ClientDescription = z.infer<typeof ClientDescription>;
export const RunSnapshot = z.strictObject({ id: Id, threadId: Id, status: RunStatus, end: RunEnd.optional(), committed: z.boolean(), stream: StreamRef, frontier: Frontier });
export type RunSnapshot = z.infer<typeof RunSnapshot>;
export const MessageDisposition = z.union([
  z.strictObject({ messageId: Id, threadId: Id, stream: StreamRef, state: z.literal('queued'), queueItemId: Id }),
  z.strictObject({ messageId: Id, threadId: Id, stream: StreamRef, state: z.literal('admitted'), runId: Id }),
]);
const decisionBase = { ref: WaitRef, runId: Id, threadId: Id, stream: StreamRef, state: z.enum(['pending', 'resolved', 'expired', 'cancelled']), resolution: z.json().optional() };
export const DecisionSnapshot = z.discriminatedUnion('kind', [
  z.strictObject({ ...decisionBase, kind: z.literal('approval'), request: Approval, intentId: Id.optional(), argumentsSha256: Sha256.optional() }),
  z.strictObject({ ...decisionBase, kind: z.literal('question'), request: Question }),
  z.strictObject({ ...decisionBase, kind: z.literal('confirmation'), request: Confirmation }),
  z.strictObject({ ...decisionBase, kind: z.literal('handover'), request: Handover }),
]);
export type DecisionSnapshot = z.infer<typeof DecisionSnapshot>;
export const DecisionPage = z.strictObject({ items: z.array(DecisionSnapshot), snapshotId: Id, frontier: Frontier, nextCursor: z.string().min(1).max(500).optional() });
// W12 lifecycle: receipt queries use the canonical lifecycle schema.
import { ForgetReceipt } from './lifecycle.ts';
// W14 task client: the aggregate revision and stream cursor come from one read.
export const ThreadSnapshot = Thread.safeExtend({ stream: StreamRef,
  // W16 followups: captured with the thread in one host read.
  messageStream: StreamRef.optional() });
export type ThreadSnapshot = z.infer<typeof ThreadSnapshot>;
export const TaskSnapshot = Task.extend({ stream: StreamRef });
export type TaskSnapshot = z.infer<typeof TaskSnapshot>;
const historyPage = <S extends z.ZodType>(item: S) => z.strictObject({ items: z.array(item), snapshotId: Id, frontier: Frontier, nextCursor: z.string().min(1).max(1000).optional() });
export const TaskAttemptPage = historyPage(TaskAttempt);
export const TaskAcceptancePage = historyPage(TaskAcceptance);
export const QUERY_OUTPUTS = {
  // W12 lifecycle: the forget receipt.
  'forget.get': ForgetReceipt,
  // W14 task client: schema-derived public snapshots and history pages.
  'thread.get': ThreadSnapshot, 'task.get': TaskSnapshot, 'task.attempts': TaskAttemptPage, 'task.acceptances': TaskAcceptancePage, 'run.get': RunSnapshot, 'thread.message': MessageDisposition, 'decision.get': DecisionSnapshot, 'decision.list': DecisionPage, 'record.get': RecordEnvelope, 'record.recall': RecallResult, 'context.manifest': ContextManifest, 'engine.describe': EngineDescriptor } as const;
export type QueryResults = { [N in QueryName]: z.infer<(typeof QUERY_OUTPUTS)[N]> };
export const GetCommandInput = z.strictObject({ commandId: Id });
export const EventsInput = z.strictObject({ streamId: Id, afterSeq: z.int().nonnegative(), maxBatch: z.int().min(1).max(200) });
// W14 task client: lead round 1 uses retained aggregate revisions as stream sequences.
export const AggregateEvent = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('task.transitioned'), task: TaskRef, from: TaskState.nullable(), to: TaskState, reason: Words(2000), attemptId: Id.optional() }),
  z.strictObject({ type: z.literal('thread.transitioned'), thread: ThreadRef, from: Thread.shape.lifecycle.nullable(), to: Thread.shape.lifecycle, reason: Words(2000), taskId: Id.optional() }),
]);
export const PublicEvent = z.strictObject({ schema: z.literal('harness.events/0.1'), id: Id, streamId: Id, seq: z.int().min(1), occurredAt: Timestamp,
  correlationId: Id, causationId: Id.optional(), event: z.union([RunEvent, CommandState, AggregateEvent, ThreadMessageEvent]) });
export type PublicEvent = z.infer<typeof PublicEvent>;

/** Byte admission runs before variant parsing. JSON-only input prevents a serializer hiding invalid values. */
export function validateCommandInput(raw: unknown): Result<CommandInput> {
  const envelope = validateEnvelope(raw);
  if (!envelope.ok) return envelope;
  if (raw && typeof raw === 'object' && 'contract' in raw && raw.contract !== HARNESS_CONTRACT) return invalidBoundary('version_unsupported', 'This command contract is not supported.');
  const parsed = CommandInput.safeParse(raw);
  return parsed.success ? { ok: true, value: parsed.data } : invalidBoundary('validation_failed', 'The command does not match a supported operation.');
}
export function validateEnvelope(raw: unknown): Result<unknown> {
  try {
    if (!z.json().safeParse(raw).success || new TextEncoder().encode(JSON.stringify(raw)).byteLength > ADMISSION_LIMITS.maxEnvelopeBytes) return invalidBoundary('validation_failed', 'The request must be JSON within the 256 KiB envelope limit.');
    return { ok: true, value: raw };
  } catch { return invalidBoundary('validation_failed', 'The request must be a finite JSON envelope.'); }
}
const invalidBoundary = (code: ContractError['code'], message: string): Result<never> => ({ ok: false, error: { code, owner: 'product', message, correlationId: 'public-boundary', retry: 'after_change' } });

/** Trusted storage metadata never appears on the public client. Payload eviction retains a wordless spent key. */
export const CommandKey = z.strictObject({ tenantId: Id, principal: Principal, operation: z.enum(Object.keys(OPERATION_PAYLOADS) as [OperationName, ...OperationName[]]), requestId: Id });
export type CommandKey = z.infer<typeof CommandKey>;
export const StoredCommand = z.strictObject({
  // W10 release: absent means format 1.
  format: storedFormat('command').optional(), key: CommandKey, commandId: Id, payloadSha256: Sha256, acceptedAt: Timestamp, expiresAt: Timestamp,
  input: CommandInput.optional(), state: CommandState.optional(), spent: z.boolean(),
  claim: z.strictObject({ holder: Id, token: z.int().min(1), until: Timestamp }).optional(),
});
export type StoredCommand = z.infer<typeof StoredCommand>;
export const CommandAdmission = z.strictObject({ key: CommandKey, commandId: Id, payloadSha256: Sha256, input: CommandInput });
export type CommandAdmission = z.infer<typeof CommandAdmission>;
export const CommandAdmissionResult = z.strictObject({ created: z.boolean(), record: StoredCommand });
export type CommandAdmissionResult = z.infer<typeof CommandAdmissionResult>;
export const CommandClaim = z.strictObject({ key: CommandKey, commandId: Id, holder: Id, until: Timestamp });
export type CommandClaim = z.infer<typeof CommandClaim>;
export const CommandSettlement = z.strictObject({ key: CommandKey, commandId: Id, holder: Id, token: z.int().min(1), state: CommandState });
export type CommandSettlement = z.infer<typeof CommandSettlement>;
export const CommandLookup = z.strictObject({ tenantId: Id, principal: Principal, commandId: Id });
export type CommandLookup = z.infer<typeof CommandLookup>;
export interface CommandStore {
  admit(input: CommandAdmission): Promise<PortResult<CommandAdmissionResult>>;
  get(input: CommandLookup): Promise<PortResult<StoredCommand | undefined>>;
  claim(input: CommandClaim): Promise<PortResult<StoredCommand | undefined>>;
  settle(input: CommandSettlement): Promise<PortResult<StoredCommand>>;
}
export const commandAdmissionResult = portResult(CommandAdmissionResult);
export const storedCommandResult = portResult(StoredCommand.optional());

// W6 client: pure storage rules also run inside the Convex transaction without importing a runtime.
export interface CommandStorage {
  get(key: string): StoredCommand | undefined;
  put(key: string, record: StoredCommand): void;
  find(commandId: string, tenantId: string): StoredCommand | undefined;
  transaction<T>(work: () => T): T;
}
export const commandKey = (key: CommandKey): string => JSON.stringify([key.tenantId, key.principal.kind, key.principal.id, key.principal.accountId ?? null, key.operation, key.requestId]);
const sameCaller = (a: CommandKey, b: CommandLookup) => a.tenantId === b.tenantId && a.principal.kind === b.principal.kind && a.principal.id === b.principal.id && a.principal.accountId === b.principal.accountId;
const failure = (code: string, message: string): PortResult<never> => ({ ok: false, error: { owner: 'host', code, retry: 'no', message, traceId: 'public-command', spanId: 'store', correlationId: 'public-command' } satisfies HarnessError });
const expired = () => failure('host.idempotency_expired', 'This retry key has expired. Inspect the prior work before submitting a new request.');
const conflict = () => failure('host.idempotency_conflict', 'This retry key already names different command arguments.');
const invalid = () => failure('host.command_invalid', 'The command store input does not match its contract.');

/** Synchronous transactions keep the read, compare, tombstone and write together on memory and SQLite. */
export function createCommandStore(storage: CommandStorage, clock: { now(): number }, tenantId?: string): CommandStore {
  // W10 release: return owned errors without committing an expiry tombstone.
  const transaction = <T>(work: () => PortResult<T>): PortResult<T> => { try { return storage.transaction(work); } catch (error) { if (error instanceof StoredFormatError) return { ok: false, error: error.error }; throw error; } };
  const permitted = (key: { tenantId: string }) => !tenantId || tenantId === key.tenantId;
  function read(key: CommandKey): StoredCommand | undefined {
    const record = storage.get(commandKey(key));
    if (!record) return undefined;
    const saved = StoredCommand.parse(record);
    if (saved.expiresAt <= clock.now() && !saved.spent) {
      const { input: _input, state: _state, claim: _claim, ...spent } = saved;
      const tombstone = { ...spent, format: STORED_FORMATS.command, spent: true };
      storage.put(commandKey(key), tombstone);
      return tombstone;
    }
    return saved;
  }
  return {
    async admit(raw) {
      const parsed = CommandAdmission.safeParse(raw);
      if (!parsed.success) return invalid();
      const input = parsed.data;
      if (!permitted(input.key)) return failure('host.forbidden', 'This command tenant is unavailable on this host.');
      if (input.input.operation !== input.key.operation || input.input.requestId !== input.key.requestId) return invalid();
      return transaction<CommandAdmissionResult>(() => {
        const old = read(input.key);
        if (old?.spent) return expired();
        if (old) return old.payloadSha256 === input.payloadSha256 ? { ok: true, value: { created: false, record: structuredClone(old) } } : conflict();
        if (storage.find(input.commandId, input.key.tenantId)) return conflict();
        const acceptedAt = clock.now();
        const record: StoredCommand = { ...input, format: STORED_FORMATS.command, acceptedAt, expiresAt: acceptedAt + COMMAND_HORIZON_MS, spent: false,
          state: { commandId: input.commandId, operation: input.input.operation, status: 'pending', acceptedAt, stream: { id: input.commandId, throughSeq: 0 } } };
        storage.put(commandKey(input.key), record);
        return { ok: true, value: { created: true, record: structuredClone(record) } };
      });
    },
    async get(raw) {
      const parsed = CommandLookup.safeParse(raw);
      if (!parsed.success) return invalid();
      const input = parsed.data;
      if (!permitted(input)) return failure('host.forbidden', 'This command tenant is unavailable on this host.');
      return transaction<StoredCommand | undefined>(() => {
        const found = storage.find(input.commandId, input.tenantId);
        if (!found || !sameCaller(found.key, input)) return { ok: true, value: undefined };
        const saved = read(found.key)!;
        return saved.spent ? expired() : { ok: true, value: structuredClone(saved) };
      });
    },
    async claim(raw) {
      const parsed = CommandClaim.safeParse(raw);
      if (!parsed.success) return invalid();
      const input = parsed.data;
      if (!permitted(input.key)) return failure('host.forbidden', 'This command tenant is unavailable on this host.');
      return transaction<StoredCommand | undefined>(() => {
        const saved = read(input.key);
        if (saved?.spent) return expired();
        if (!saved || saved.commandId !== input.commandId || saved.state?.status !== 'pending' || input.until <= clock.now() || (saved.claim && saved.claim.until > clock.now())) return { ok: true, value: undefined };
        const record = { ...saved, format: STORED_FORMATS.command, claim: { holder: input.holder, until: input.until, token: (saved.claim?.token ?? 0) + 1 } };
        storage.put(commandKey(input.key), record);
        return { ok: true, value: structuredClone(record) };
      });
    },
    async settle(raw) {
      const parsed = CommandSettlement.safeParse(raw);
      if (!parsed.success || parsed.data.state.status === 'pending') return invalid();
      const input = parsed.data;
      if (!permitted(input.key)) return failure('host.forbidden', 'This command tenant is unavailable on this host.');
      return transaction<StoredCommand>(() => {
        const saved = read(input.key);
        if (saved?.spent) return expired();
        if (!saved || saved.commandId !== input.commandId || input.state.commandId !== saved.commandId || input.state.operation !== saved.key.operation || input.state.stream.id !== saved.commandId) return invalid();
        if (saved.state?.status !== 'pending' || saved.claim?.holder !== input.holder || saved.claim.token !== input.token || saved.claim.until <= clock.now()) return failure('host.command_conflict', 'The command changed or this worker no longer holds its application claim.');
        const record = { ...saved, format: STORED_FORMATS.command, state: input.state };
        storage.put(commandKey(input.key), record);
        return { ok: true, value: structuredClone(record) };
      });
    },
  };
}
