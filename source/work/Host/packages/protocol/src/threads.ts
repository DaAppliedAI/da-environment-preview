import { z } from 'zod';
// W16 followups: the resolved audience can only narrow record disclosure.
import { AudienceRef } from './retrieval.ts';
import { Id, Timestamp } from './common.ts';
import { Principal } from './authority.ts';
import { RunEnd, RunStatus, RunTrigger } from './run.ts';
import { Scope } from './identity.ts';
import { TaskEvidenceRef, TaskWords } from './tasks.ts';

export const ThreadRef = z.strictObject({ kind: z.literal('thread').default('thread'), id: Id, revision: z.int().min(1) });
export type ThreadRef = z.infer<typeof ThreadRef>;
export const ThreadBrief = z.strictObject({ goal: TaskWords(16384), constraints: z.array(TaskWords(2048)).max(50), pointers: z.array(TaskEvidenceRef).max(100) });
export type ThreadBrief = z.infer<typeof ThreadBrief>;
export const Thread = z.strictObject({ id: Id, tenantId: Id, revision: z.int().min(1), kind: z.enum(['main', 'side_chat', 'side_work']), personId: Id, identityId: Id.optional(), parentId: Id.optional(), taskId: Id.optional(), scopes: z.array(Scope).max(20),
  // W16 followups: legacy threads remain private to their person.
  audience: AudienceRef.optional(), participants: z.array(Id).min(1).optional(), lifecycle: z.enum(['open', 'archived']), createdAt: Timestamp, updatedAt: Timestamp }).refine(thread => (thread.kind === 'side_work') === (thread.taskId !== undefined), 'A side-work thread has exactly one task');
export type Thread = z.infer<typeof Thread>;
export const ThreadBranchProvenance = z.strictObject({ threadId: Id, parent: ThreadRef, eventId: Id, at: Timestamp, principal: Principal.optional(), requestId: Id.optional(), delegationId: Id.optional(), brief: ThreadBrief.optional() });
export type ThreadBranchProvenance = z.infer<typeof ThreadBranchProvenance>;

/** Host-owned attention checkpoints retain the source cursors used for deduplication. */
export const ThreadWatchState = z.strictObject({
  revision: z.int().min(1),
  track: z.strictObject({ threadId: Id, runId: Id.optional(), startedAt: Timestamp.optional(), trigger: RunTrigger.optional(), status: RunStatus.optional(), end: z.strictObject({ end: RunEnd, at: Timestamp }).optional(), open: z.array(z.strictObject({ id: Id, kind: z.enum(['approval', 'question', 'confirmation', 'handover']), at: Timestamp, expiresAt: Timestamp.optional(), tool: z.string().max(200).optional(), verb: z.string().max(200).optional() })), helpers: z.record(Id, z.boolean()), limit: z.strictObject({ reached: z.boolean(), resumeAt: Timestamp.optional() }).optional(), lastAt: Timestamp }),
  shown: z.string().max(2000).optional(), sentAt: Timestamp, seenAt: Timestamp.optional(), trigger: RunTrigger.optional(), cursors: z.record(Id, z.int().nonnegative()),
});
export type ThreadWatchState = z.infer<typeof ThreadWatchState>;

// W16 followups: message occurrences have their own contiguous per-thread stream.
export const ThreadMessageEvent = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('message.queued'), threadId: Id, messageId: Id, queueItemId: Id }),
  z.strictObject({ type: z.literal('message.admitted'), threadId: Id, messageId: Id, runId: Id }),
]);
export type ThreadMessageEvent = z.infer<typeof ThreadMessageEvent>;
export const ThreadMessageEntry = z.strictObject({ id: Id, seq: z.int().positive(), occurredAt: Timestamp, event: ThreadMessageEvent });
export type ThreadMessageEntry = z.infer<typeof ThreadMessageEntry>;
export const ThreadMessagePage = z.strictObject({ throughSeq: z.int().nonnegative(), entries: z.array(ThreadMessageEntry) });
export type ThreadMessagePage = z.infer<typeof ThreadMessagePage>;
