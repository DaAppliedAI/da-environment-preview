import { DeliveryChannel } from './deliveries.ts';
import { RecordRef } from './records.ts';
import { z } from 'zod';
import { Id, Key, Namespace, Timestamp, Words } from './common.ts';
import { ArtifactRef, Health } from './artifacts.ts';
import { HarnessError, Owner } from './errors.ts';
import { Actor } from './identity.ts';
import { Executor } from './identity.ts';
import { Answer, Approval, ApprovalRecord, Confirmation, ConfirmationAnswer, Handover, Question, QueuedMessage, UserInput } from './interaction.ts';
import { MemoryItem } from './memory.ts';
import { UIPart } from './parts.ts';
import { HistoryCompaction, LimitStatus, PlanUpdated, RestorePoint, RunEnd, RunStatus, RunTrigger, SubagentSummary, Verification, WindowUsage } from './run.ts';
// W4 context: offload metadata stays compatible with old handles.
import { ResultHandle } from './context-account.ts';
import { Effect } from './effects.ts';
import { ToolDisplay, ToolResult } from './tools.ts';
// H2 hooks: one event carries a replayable non-continue decision.
import { HookPhase, HookRecordedDecision, hookDecisionFitsPhase } from './hooks.ts';

/**
 * Every run event carries this envelope. `seq` orders a run's events; surfaces replay from a seq after a reconnect.
 * `path` locates helpers: ['run'] for the main run, ['run', 'task:reader#2'] for a helper.
 */
const RunEnvelope = {
  // W2 dispatch: optional so earlier events still parse.
  eventId: Id.optional(), actor: Actor.optional(), causationId: Id.optional(), correlationId: Id.optional(),
  runId: Id,
  seq: z.number().int().nonnegative(),
  at: Timestamp,
  path: z.array(z.string().min(1).max(120)).min(1),
  stepId: Id.optional(),
};

const ev = <T extends string, S extends z.ZodRawShape>(type: T, shape: S) => z.strictObject({ ...RunEnvelope, type: z.literal(type), ...shape });

/** Everything a run emits. The same events stream live to surfaces and are stored as the run's record. */
export const RunEvent = z.discriminatedUnion('type', [
  // H2 hooks: payloads belong only to their phase; continue is never recorded.
  ev('hook.decided', { hookId: Id, owner: Owner, phase: HookPhase, decision: HookRecordedDecision, callId: Id.optional(), reason: Words(2000).optional(), durationMs: z.number().int().nonnegative() })
    .refine((e) => hookDecisionFitsPhase(e.phase, e.decision), { message: 'The decision must belong to its hook phase', path: ['decision'] }),
  ev('run.started', {
    threadId: Id,
    agent: z.strictObject({ name: Id, version: z.string().max(40) }),
    engine: z.string().max(60),
    input: UserInput,
    /** Absent means the person started it. */
    trigger: RunTrigger.optional(),
    /** The product's agent profile the run works as. */
    profile: z.strictObject({ id: Key, label: Words(60) }).optional(),
  }),
  ev('run.updated', { status: RunStatus }),
  ev('run.ended', { end: RunEnd }),
  ev('step.started', { kind: z.enum(['model', 'tools']), attempt: z.number().int().min(1) }),
  ev('step.ended', { status: z.enum(['ok', 'failed', 'retried', 'cancelled']), error: HarnessError.optional() }),
  ev('message.started', { messageId: Id, role: z.literal('assistant') }),
  ev('message.delta', { messageId: Id, text: z.string() }),
  /** `withheld`: the reply came after the run read something kept only on the device, and this record leaves the device, so its words stayed there. */
  ev('message.ended', { messageId: Id, text: z.string(), parts: z.array(UIPart), memoryUsed: z.array(Id).optional(), withheld: z.literal(true).optional() }),
  ev('reasoning.delta', { messageId: Id, text: z.string(), kind: z.enum(['summary', 'raw']) }),
  /**
   * `display` and `effect` come from the tool's spec, so a surface can draw the step without knowing the tool. `input` is the call's
   * checked arguments, for words like "Sending a message to {to}"; `inputWithheld` replaces it where a synced record must not hold it.
   */
  ev('tool.started', {
    callId: Id,
    name: z.string().max(64),
    toolkit: z.string().max(80).optional(),
    executor: Executor,
    display: ToolDisplay.optional(),
    effect: Effect.optional(),
    input: z.unknown().optional(),
    inputWithheld: z.literal(true).optional(),
  }),
  ev('tool.args.delta', { callId: Id, delta: z.string() }),
  /** `inputWithheld`: the call's input may repeat something kept only on the device, so a record that leaves the device keeps `null`. */
  // H1 compaction: the full result stays here; the handle and size rebuild its preview without keeping another copy.
  // W4 context: the existing handle and byte fields gain optional custody terms.
  ev('tool.ended', { callId: Id, name: z.string().max(64), input: z.unknown(), result: ToolResult, durationMs: z.number().int().nonnegative(), inputWithheld: z.literal(true).optional(), offload: ResultHandle.optional() }),
  // W4 context: retirement is wordless and durable.
  ev('context.result_retired', { handle: Id }),
  ev('plan.updated', { plan: PlanUpdated }),
  ev('approval.requested', { approval: Approval }),
  ev('approval.resolved', { record: ApprovalRecord }),
  ev('question.asked', { question: Question, askedBy: z.strictObject({ kind: z.enum(['agent', 'tool']), callId: Id.optional() }) }),
  ev('question.answered', { questionId: Id, answer: Answer.optional(), outcome: z.enum(['answered', 'expired', 'cancelled']), answeredBy: z.strictObject({ personId: Id.optional(), device: z.string().max(80).optional() }) }),
  ev('confirmation.requested', { confirmation: Confirmation, askedBy: z.strictObject({ callId: Id }) }),
  ev('confirmation.resolved', {
    confirmationId: Id,
    outcome: z.enum(['confirmed', 'cancelled']),
    answer: ConfirmationAnswer.optional(),
    confirmedBy: z.strictObject({ personId: Id.optional(), device: z.string().max(80).optional() }).optional(),
  }),
  /** Checking its work: sent when checking starts, as verdicts arrive, and when it goes back to fix. */
  ev('verification.updated', { verification: Verification }),
  ev('handover.requested', { handover: Handover }),
  ev('handover.resolved', { handoverId: Id, result: z.enum(['done', 'skipped', 'cancelled']), by: Id.optional() }),
  ev('steer.received', { steerId: Id, clientMessageId: Id, text: z.string().max(120_000), delivery: z.enum(['pending', 'applied', 'unknown']) }),
  ev('steer.applied', { steerId: Id, clientMessageId: Id, appliedAtStep: Id }),
  ev('steer.rejected', { steerId: Id, clientMessageId: Id, reason: z.enum(['no_active_run', 'run_mismatch', 'run_settling']) }),
  ev('ui.part', { messageId: Id, part: UIPart }),
  // H1 compaction: request bytes anchor later estimates and survive restart; summary usage has no anchor.
  ev('usage.recorded', { model: z.string().max(120), inputTokens: z.number().int().nonnegative(), outputTokens: z.number().int().nonnegative(), cachedInputTokens: z.number().int().nonnegative().optional(), costUsd: z.number().nonnegative().optional(), requestBytes: z.number().int().nonnegative().optional() }),
  ev('window.updated', { usage: WindowUsage }),
  ev('history.compacted', { compaction: HistoryCompaction }),
  ev('subagent.updated', { subagent: SubagentSummary }),
  ev('retry.scheduled', { attempt: z.number().int().min(1), max: z.number().int().min(1), retryAt: Timestamp, category: z.enum(['rate_limited', 'overloaded', 'network', 'server', 'timeout']), owner: Owner, subject: z.strictObject({ kind: z.enum(['model', 'tool']), name: z.string().max(120) }) }),
  ev('retry.ended', { result: z.enum(['recovered', 'gave_up', 'stopped']), attempts: z.number().int().min(1), error: HarnessError.optional() }),
  ev('limit.updated', { limit: LimitStatus }),
  z.strictObject({ ...RunEnvelope, type: z.literal('context.delivered'), stepId: Id, records: z.array(RecordRef), reason: z.enum(['standing', 'triggered', 'pulled']), ruleId: Namespace.optional(), ruleVersion: z.string().min(1).max(40).optional(), channel: DeliveryChannel.optional() }),
  ev('memory.changed', { item: MemoryItem, change: z.enum(['added', 'updated', 'forgotten']), undoable: z.boolean() }),
  ev('connection.updated', { connectionId: Id, connector: Namespace, state: z.enum(['connected', 'connecting', 'needs_sign_in', 'expired', 'degraded', 'error', 'disabled']), account: Words(200).optional(), checkedAt: Timestamp, userMessage: Words(300).optional() }),
  ev('context.changed', { changeId: Id, entityId: Id, entityType: Namespace, summary: Words(300) }),
  ev('restore_point.created', { point: RestorePoint }),
  ev('context.derived', { derivationId: Namespace, version: z.string().min(1).max(40), mode: z.enum(['live', 'shadow']), inputs: z.array(RecordRef), outputs: z.array(RecordRef) }),
  ev('context.stale', { records: z.array(RecordRef), because: RecordRef }),
  ev('artifact.health', { artifact: ArtifactRef, health: Health }),
  ev('builder.draft_changed', { draftId: Id, revision: z.number().int().min(1), summary: Words(300) }),
  ev('builder.checked', { draftId: Id, revision: z.number().int().min(1), passed: z.boolean(), problems: z.number().int().nonnegative() }),
  ev('builder.install_requested', { draftId: Id, revision: z.number().int().min(1) }),
]);
export type RunEvent = z.infer<typeof RunEvent>;
export type RunEventType = RunEvent['type'];

/** A thread's attention state, derived by the environment. Drives the sidebar, Activity and notifications. */
export const ThreadAttention = z.strictObject({
  threadId: Id,
  state: z.enum(['needs_you', 'working', 'done_unread', 'failed', 'limited', 'paused', 'idle']),
  reason: z.enum(['approval', 'question', 'confirmation', 'handover', 'sign_in', 'limit']).optional(),
  summary: Words(200),
  since: Timestamp,
  staleAfter: Timestamp,
  counts: z.strictObject({ approvals: z.number().int().nonnegative(), questions: z.number().int().nonnegative(), helpersRunning: z.number().int().nonnegative() }).optional(),
});
export type ThreadAttention = z.infer<typeof ThreadAttention>;

/** A request to tell the person something away from the thread. The host's channel delivers it. */
export const NotificationIntent = z
  .strictObject({
    kind: z.enum(['needs_you', 'done', 'failed', 'limit']),
    threadId: Id,
    runId: Id.optional(),
    title: Words(80),
    body: Words(240),
    deepLink: z.string().min(1).max(500),
    actions: z.array(z.strictObject({ id: Id, label: Words(30), approvalId: Id.optional(), optionId: Id.optional() })).max(4).default([]),
    suppressIfPresent: z.boolean().default(true),
  });
export type NotificationIntent = z.infer<typeof NotificationIntent>;

/** Thread-level events: not part of one run. */
// W2 dispatch: thread appends also receive a host event id.
export const ThreadEvent = z.discriminatedUnion('type', [
  z.strictObject({ eventId: Id.optional(), type: z.literal('thread.updated'), threadId: Id, at: Timestamp, attention: ThreadAttention }),
  z.strictObject({ eventId: Id.optional(), type: z.literal('queue.updated'), threadId: Id, at: Timestamp, items: z.array(QueuedMessage), held: z.boolean() }),
  z.strictObject({ eventId: Id.optional(), type: z.literal('notification.requested'), threadId: Id, at: Timestamp, intent: NotificationIntent }),
]);
export type ThreadEvent = z.infer<typeof ThreadEvent>;

/** Checks that a run's events arrive in order, with no gaps, as surfaces expect when they replay. */
export function checkSequence(events: ReadonlyArray<Pick<RunEvent, 'seq' | 'runId'>>): { ok: true } | { ok: false; problem: string } {
  for (let i = 1; i < events.length; i++) {
    const prev = events[i - 1]!;
    const cur = events[i]!;
    if (cur.runId !== prev.runId) return { ok: false, problem: `Event ${i} belongs to another run` };
    if (cur.seq !== prev.seq + 1) return { ok: false, problem: `Gap or repeat at event ${i}: seq ${prev.seq} then ${cur.seq}` };
  }
  return { ok: true };
}

/** Approval actions in a notification are only allowed for reversible approvals. */
export function notificationActionsAllowed(intent: NotificationIntent, approvals: ReadonlyArray<Pick<Approval, 'id' | 'reversible'>>): boolean {
  return intent.actions.every((a) => !a.approvalId || approvals.find((x) => x.id === a.approvalId)?.reversible === true);
}
