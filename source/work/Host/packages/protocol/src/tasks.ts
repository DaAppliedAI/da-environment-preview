// W10 release: refuse newer formats before decoding recovery fields.
import { storedFormat } from './stored-format.ts';
import { z } from 'zod';
import { Id, Sha256, Timestamp, Words } from './common.ts';
import { Scope } from './identity.ts';
import { Principal } from './authority.ts';
import { RunEnd } from './run.ts';

/** Admission limits count UTF-8 bytes, including non-ASCII text. */
export const TaskWords = (bytes: number) => Words(bytes).refine(value => new TextEncoder().encode(value).length <= bytes, `At most ${bytes} UTF-8 bytes`);
export const TaskRevision = z.int().min(1);
export const TaskRef = z.strictObject({ kind: z.literal('task').default('task'), id: Id, revision: TaskRevision });
export type TaskRef = z.infer<typeof TaskRef>;
export const TaskActorRef = z.strictObject({ kind: z.enum(['person', 'identity']), id: Id });
export type TaskActorRef = z.infer<typeof TaskActorRef>;
export const TaskImmutableRef = z.strictObject({ id: Id, version: Words(200), sha256: Sha256 });
export type TaskImmutableRef = z.infer<typeof TaskImmutableRef>;
export const TaskEvidenceRef = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('record'), record: z.strictObject({ kind: z.literal('record'), id: Id, revision: TaskRevision }), locator: TaskWords(2048).optional() }),
  z.strictObject({ kind: z.literal('event'), streamId: Id, seq: z.int().min(1), eventId: Id, locator: TaskWords(2048).optional() }),
  z.strictObject({ kind: z.literal('artifact'), artifact: TaskImmutableRef, locator: TaskWords(2048).optional() }),
  z.strictObject({ kind: z.literal('receipt'), receiptId: Id, sha256: Sha256 }),
]);
export type TaskEvidenceRef = z.infer<typeof TaskEvidenceRef>;
export const LimitBudget = z.strictObject({ maxModelCalls: z.int().nonnegative(), maxInputTokens: z.int().nonnegative(), maxOutputTokens: z.int().nonnegative(), maxCostUsd: z.number().nonnegative(), deadlineAt: Timestamp });
export type LimitBudget = z.infer<typeof LimitBudget>;
export const TaskCriteria = z.array(z.strictObject({ id: Id, text: TaskWords(2048) })).min(1).max(50).refine(items => new Set(items.map(item => item.id)).size === items.length, 'Criteria ids are unique');
export const TaskDraft = z.strictObject({ title: Words(200), goal: TaskWords(16384), owner: TaskActorRef, reviewer: TaskActorRef.optional(), reviewPolicy: TaskImmutableRef, scopes: z.array(Scope).max(20), criteria: TaskCriteria, constraints: z.array(TaskWords(2048)).max(50), evidencePointers: z.array(TaskEvidenceRef).max(100), profile: TaskImmutableRef.optional(), budget: LimitBudget, dueAt: Timestamp.optional() });
export type TaskDraft = z.infer<typeof TaskDraft>;
export const HandoffResult = z.strictObject({ summary: TaskWords(16384), evidence: z.array(TaskEvidenceRef).max(100), gaps: z.array(TaskWords(2048)).max(50), proposedRecordIds: z.array(Id).max(100) });
export type HandoffResult = z.infer<typeof HandoffResult>;
export const DelegationPacket = z.strictObject({ goal: TaskWords(16384), constraints: z.array(TaskWords(2048)).max(50), criteriaRevision: TaskRevision, sources: z.array(TaskEvidenceRef).max(100), scopes: z.array(Scope).max(20), profiles: z.array(TaskImmutableRef).max(20), budget: LimitBudget });
export type DelegationPacket = z.infer<typeof DelegationPacket>;
export const TaskState = z.enum(['open', 'in_progress', 'needs_review', 'done', 'blocked', 'cancelled']);
export type TaskState = z.infer<typeof TaskState>;
export const TaskAttempt = z.strictObject({ ref: z.strictObject({ kind: z.literal('task_attempt'), id: Id, revision: TaskRevision }), taskId: Id, threadId: Id, runId: Id, criteriaRevision: TaskRevision, state: z.enum(['queued', 'running', 'waiting', 'ended']), startedAt: Timestamp, end: RunEnd.optional() }).refine(attempt => (attempt.state === 'ended') === (attempt.end !== undefined), 'An ended attempt keeps its outcome');
export type TaskAttempt = z.infer<typeof TaskAttempt>;
export const TaskAcceptance = z.strictObject({ id: Id, actor: TaskActorRef, principal: Principal, at: Timestamp, submissionSha256: Sha256, criteriaRevision: TaskRevision, policy: TaskImmutableRef, evidence: z.array(TaskEvidenceRef).min(1).max(100), assessment: TaskWords(16384), review: z.enum(['self', 'independent']), invalidatedByRevision: TaskRevision.optional() });
export type TaskAcceptance = z.infer<typeof TaskAcceptance>;
export const Task = z.strictObject({
  // W10 release: absent means format 1.
  format: storedFormat('task').optional(), id: Id, tenantId: Id, revision: TaskRevision, criteriaRevision: TaskRevision, definition: TaskDraft, state: TaskState, executionThreadIds: z.array(Id).max(100), currentAttemptId: Id.optional(), attemptCount: z.int().nonnegative(), submission: HandoffResult.extend({ sha256: Sha256 }).optional(), currentAcceptanceId: Id.optional(), acceptanceCount: z.int().nonnegative(), createdAt: Timestamp, updatedAt: Timestamp });
export type Task = z.infer<typeof Task>;

/** Policies and evidence authors are supplied by trusted host code, never task command fields. */
export const TaskReviewPolicy = z.strictObject({ ref: TaskImmutableRef, independent: z.boolean() });
export type TaskReviewPolicy = z.infer<typeof TaskReviewPolicy>;
export const TaskEvidenceAuthority = z.strictObject({ ref: TaskEvidenceRef, authors: z.array(Principal).min(1).max(100), available: z.boolean() });
export type TaskEvidenceAuthority = z.infer<typeof TaskEvidenceAuthority>;
export const TaskActorAuthority = z.strictObject({ actor: TaskActorRef, principal: Principal, personId: Id });
export type TaskActorAuthority = z.infer<typeof TaskActorAuthority>;
export const LAB_TASK_REVIEW_POLICY: TaskReviewPolicy = { ref: { id: 'lab.review.self', version: '1', sha256: '5376d4c6c47a4fc7d86b29f82cdd045385bbc69413e2bafb89f90fea6704054d' }, independent: false };
