import { z } from 'zod';
import { Id, Sha256 } from './common.ts';
import { Scope } from './identity.ts';
import { HandoffResult, LimitBudget, TaskCriteria, TaskDraft, TaskActorRef, TaskAttempt, TaskEvidenceRef, TaskRef, TaskWords } from './tasks.ts';
import { ThreadBrief, ThreadRef } from './threads.ts';

/** Public task and thread payloads. Host authority is passed separately as CallContext. */
const reason = TaskWords(16384);
const named = { task: TaskRef };
export const TASK_PAYLOADS = {
  create: z.strictObject({ parent: z.union([ThreadRef, TaskRef]).optional(), task: TaskDraft }),
  start: z.strictObject({ ...named, thread: ThreadRef, budget: LimitBudget }),
  retry: z.strictObject({ ...named, thread: ThreadRef, previousAttemptId: Id, budget: LimitBudget, reason }),
  submit: z.strictObject({ ...named, criteriaRevision: z.int().min(1), result: HandoffResult }),
  accept: z.strictObject({ ...named, submissionSha256: z.string().regex(/^[a-f0-9]{64}$/), criteriaRevision: z.int().min(1), evidence: z.array(TaskEvidenceRef).min(1).max(100), assessment: reason }),
  review: z.strictObject({ ...named, submissionSha256: z.string().regex(/^[a-f0-9]{64}$/), verdict: z.enum(['changes_requested', 'blocked']), assessment: reason, evidence: z.array(TaskEvidenceRef).max(100) }),
  revise: z.strictObject({ ...named, goal: TaskWords(16384).optional(), criteria: TaskCriteria.optional(), constraints: z.array(TaskWords(2048)).max(50).optional(), reason }),
  reopen: z.strictObject({ ...named, reason }),
  assign: z.strictObject({ ...named, owner: TaskActorRef, reviewer: TaskActorRef.optional(), reason }),
  cancel: z.strictObject({ ...named, reason }),
  get: z.strictObject({ id: Id, revision: z.int().min(1).optional() }),
  attempts: z.strictObject({ taskId: Id, cursor: z.string().max(1000).optional(), limit: z.int().min(1).max(100) }),
  acceptances: z.strictObject({ taskId: Id, cursor: z.string().max(1000).optional(), limit: z.int().min(1).max(100) }),
};

const audience = z.strictObject({ kind: z.literal('audience'), id: Id, revision: z.int().min(1) });
export const THREAD_PAYLOADS = {
  ensureMain: z.strictObject({ personId: Id.optional(), identityId: Id.optional() }),
  branch: z.discriminatedUnion('kind', [
    z.strictObject({ parent: ThreadRef, kind: z.literal('side_chat'), identityId: Id.optional(), scopes: z.array(Scope).max(20), audience: audience.optional(), brief: ThreadBrief }),
    z.strictObject({ parent: ThreadRef, kind: z.literal('side_work'), identityId: Id.optional(), audience: audience.optional(), task: z.discriminatedUnion('kind', [z.strictObject({ kind: z.literal('new'), definition: TaskDraft }), z.strictObject({ kind: z.literal('existing'), ref: TaskRef })]) }),
  ]),
  archive: z.strictObject({ thread: ThreadRef, reason: TaskWords(16384) }),
  resume: z.strictObject({ thread: ThreadRef }),
  get: z.strictObject({ id: Id }),
};

/** Applied values only. W6 owns command envelopes, receipts and errors. */
const taskStarted = z.strictObject({ task: TaskRef, attempt: TaskAttempt.shape.ref, runId: Id });
export const TASK_APPLIED = {
  create: z.strictObject({ task: TaskRef }), start: taskStarted, retry: taskStarted,
  revise: z.strictObject({ task: TaskRef, criteriaRevision: z.int().min(1) }),
  review: z.strictObject({ task: TaskRef, reviewId: Id }), reopen: z.strictObject({ task: TaskRef }), assign: z.strictObject({ task: TaskRef }),
  submit: z.strictObject({ task: TaskRef, submissionSha256: Sha256 }), accept: z.strictObject({ task: TaskRef, acceptanceId: Id }),
  cancel: z.strictObject({ task: TaskRef, childControlIds: z.array(Id).max(100) }),
};
export const THREAD_APPLIED = {
  ensureMain: z.strictObject({ thread: ThreadRef, created: z.boolean() }),
  branch: z.union([z.strictObject({ thread: ThreadRef, task: TaskRef }), z.strictObject({ thread: ThreadRef })]),
  archive: z.strictObject({ thread: ThreadRef }), resume: z.strictObject({ thread: ThreadRef }),
};
export type TaskPayloads = { [K in keyof typeof TASK_PAYLOADS]: z.infer<(typeof TASK_PAYLOADS)[K]> };
export type TaskApplied = { [K in keyof typeof TASK_APPLIED]: z.infer<(typeof TASK_APPLIED)[K]> };
export type ThreadPayloads = { [K in keyof typeof THREAD_PAYLOADS]: z.infer<(typeof THREAD_PAYLOADS)[K]> };
export type ThreadApplied = { [K in keyof typeof THREAD_APPLIED]: z.infer<(typeof THREAD_APPLIED)[K]> };
