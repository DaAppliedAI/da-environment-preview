// W10 release: refuse newer formats before decoding recovery fields.
import { storedFormat, STORED_FORMATS, readStoredFormat } from './stored-format.ts';
import { z } from 'zod';
import { Id, Timestamp, Words } from './common.ts';
import { HarnessError } from './errors.ts';
import { UserInput } from './interaction.ts';
// W4 context: checkpoints bind the event range and references they retain.
import { CompactionCoverage } from './context-account.ts';
import { Receipt, ToolResult } from './tools.ts'; // H1 compaction: checkpoints retain the exact conversation, including result previews.

export const RunState = z.enum(['queued', 'running', 'waiting', 'settling', 'ended']);
export type RunState = z.infer<typeof RunState>;

/** Waiting always says on what. `handover`: the person does a step themselves. `limit`: an allowance ran out; it pauses, never fails. */
export const WaitReason = z.enum(['approval', 'question', 'confirmation', 'dependency', 'schedule', 'resources', 'handover', 'limit']);
export type WaitReason = z.infer<typeof WaitReason>;

export const Outcome = z.enum(['done', 'partly_done', 'blocked', 'failed', 'cancelled']);
export type Outcome = z.infer<typeof Outcome>;

export const RunUsage = z.strictObject({
  durationMs: z.number().int().nonnegative(),
  tokens: z.number().int().nonnegative(),
  costUsd: z.number().nonnegative().optional(),
  allowanceShare: z.number().min(0).max(1).optional(),
});
export type RunUsage = z.infer<typeof RunUsage>;

/** How a run ended, decided by the harness and never by the model's last sentence. */
export const RunEnd = z
  .strictObject({
    outcome: Outcome,
    /** How the outcome was judged. */
    checked: z.enum(['rubric', 'tests', 'user', 'none']),
    delivered: z.array(z.strictObject({ kind: z.enum(['artifact', 'message', 'effect']), ref: Id, label: Words(200).optional(), receipt: Receipt.optional() })).max(100),
    /** What it didn't do, named. Never silent. */
    gaps: z.array(Words(300)).max(50),
    error: HarnessError.optional(),
    nextSteps: z.array(z.strictObject({ label: Words(80), input: UserInput })).max(4).optional(),
    usage: RunUsage.optional(),
  })
  .refine((e) => e.outcome !== 'done' || e.error === undefined, { message: 'A run that is done carries no error', path: ['error'] })
  .refine((e) => e.outcome !== 'partly_done' || e.gaps.length > 0, { message: 'Partly done names its gaps', path: ['gaps'] })
  .refine((e) => !['failed', 'blocked'].includes(e.outcome) || e.error !== undefined, { message: 'Failed and blocked runs carry the error and its owner', path: ['error'] });
export type RunEnd = z.infer<typeof RunEnd>;

/** What started a run: the person, or a schedule (a job). A scheduled run that delivers nothing new stays quiet. */
export const RunTrigger = z.enum(['person', 'schedule']);
export type RunTrigger = z.infer<typeof RunTrigger>;

/** The live line: what it is doing now, in words, with server-side times so every device shows the same timer. */
export const RunStatus = z.strictObject({
  state: RunState,
  waitReason: WaitReason.optional(),
  headline: Words(160),
  details: z.array(Words(160)).max(3).optional(),
  startedAt: Timestamp,
  activeSince: Timestamp,
  agent: z.strictObject({ profile: Id, label: Words(60) }).optional(),
  /** When a paused or limited run picks up again on its own. */
  resumesAt: Timestamp.optional(),
  /** What it waits on when that is another task or run: "starts after “Another task”". */
  waitingOn: z.strictObject({ kind: z.enum(['thread', 'run']), id: Id, label: Words(160) }).optional(),
  skill: z.strictObject({ name: Id, title: Words(80) }).optional(),
  background: z.strictObject({ helpers: z.number().int().nonnegative(), commands: z.number().int().nonnegative() }).optional(),
  stalled: z.strictObject({ since: Timestamp, cause: z.enum(['model_slow', 'tool_slow', 'host', 'unknown']) }).optional(),
}).refine((s) => s.state !== 'waiting' || s.waitReason !== undefined, { message: 'Waiting always says on what', path: ['waitReason'] });
export type RunStatus = z.infer<typeof RunStatus>;

export const PlanItem = z.strictObject({
  id: Id,
  text: Words(200),
  state: z.enum(['pending', 'in_progress', 'done', 'skipped']),
  /** One line under the item: what was found, or why it was skipped. */
  note: Words(200).optional(),
});

/** A plan: a to-do list, a proposal to approve before costly work, or a task outline with derived section states. */
export const PlanUpdated = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('todo'), title: Words(160).optional(), items: z.array(PlanItem).max(30), explanation: Words(300).optional() }),
  z.strictObject({
    kind: z.literal('proposal'),
    proposal: z.strictObject({
      id: Id,
      title: Words(160),
      steps: z.array(PlanItem).min(1).max(30),
      estimate: z
        .strictObject({
          minutes: z.tuple([z.number().nonnegative(), z.number().nonnegative()]).optional(),
          allowanceShare: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]).optional(),
        })
        .optional(),
      sharesDataWith: z.array(z.strictObject({ party: Words(120), what: Words(200) })).max(20).optional(),
    }),
  }),
  z.strictObject({
    kind: z.literal('outline'),
    taskId: Id,
    title: Words(160).optional(),
    sections: z.array(z.strictObject({ id: Id, title: Words(120), state: z.enum(['not_started', 'in_progress', 'needs_input', 'ready_for_review', 'done', 'blocked']) })).max(30),
  }),
]);
export type PlanUpdated = z.infer<typeof PlanUpdated>;

export const WindowUsage = z.strictObject({
  usedTokens: z.number().int().nonnegative(),
  windowTokens: z.number().int().positive(),
  reservedForOutput: z.number().int().nonnegative(),
  byKind: z.partialRecord(z.enum(['instructions', 'tools', 'skills', 'memory', 'context', 'history', 'attachments', 'results']), z.number().int().nonnegative()),
  compactsAt: z.number().int().positive(),
});
export type WindowUsage = z.infer<typeof WindowUsage>;

/** The conversation was shortened. It always says what it kept and where the full record is. */
export const HistoryCompaction = z.strictObject({
  // W4 context: optional for checkpoints written before this contract.
  coverage: CompactionCoverage.optional(),
  id: Id,
  status: z.enum(['started', 'done', 'failed', 'cancelled']),
  trigger: z.enum(['auto', 'agent', 'person', 'engine_switch', 'idle']),
  before: z.number().int().nonnegative().optional(),
  after: z.number().int().nonnegative().optional(),
  kept: z.array(Words(120)).max(20),
  reloaded: z.array(Words(120)).max(20).optional(),
  fullRecord: z.string().min(1).max(500),
  summaryRef: Id.optional(),
  error: HarnessError.optional(),
  // H1 compaction: the next conversation is durable; a synced private checkpoint keeps only its method and visibility.
  checkpoint: z.strictObject({
  // W10 release: absent means format 1.
  format: storedFormat('checkpoint').optional(),
    // W4 context: recovery uses these references, never approval or effect prose.
    coverage: CompactionCoverage.optional(),
    method: z.enum(['model', 'extractive']),
    visibility: z.enum(['synced', 'device_only']),
    withheld: z.literal(true).optional(),
    // H1 compaction: gaps from tool availability also survive restart.
    gaps: z.array(Words(300)).optional(),
    messages: z.array(z.discriminatedUnion('role', [
      z.strictObject({ role: z.literal('user'), text: z.string(), steer: z.boolean().optional() }),
      z.strictObject({ role: z.literal('assistant'), text: z.string(), toolCalls: z.array(z.strictObject({ callId: Id, name: z.string(), arguments: z.string() })) }),
      z.strictObject({ role: z.literal('tool'), callId: Id, name: z.string(), result: ToolResult }),
    ])),
  }).refine((c) => !c.withheld || (c.visibility === 'device_only' && c.messages.length === 0 && !c.gaps?.length), { message: 'A withheld checkpoint keeps no conversation or gap words' }).optional(),
});
export type HistoryCompaction = z.infer<typeof HistoryCompaction>;

/** A helper's summary, sent on the parent's path so a card never needs the child's full stream. */
export const SubagentSummary = z.strictObject({
  childRunId: Id,
  path: z.array(z.string()).min(1),
  parentCallId: Id,
  title: Words(160),
  agent: Id,
  /** The helper's name as people read it: "Reader". */
  label: Words(60).optional(),
  /** How many steps it has taken. */
  steps: z.number().int().nonnegative().optional(),
  state: RunState,
  outcome: Outcome.optional(),
  activity: Words(160).optional(),
  startedAt: Timestamp,
  endedAt: Timestamp.optional(),
  usage: z.strictObject({ tokens: z.number().int().nonnegative(), costUsd: z.number().nonnegative().optional(), allowanceShare: z.number().min(0).max(1).optional() }),
  waitingFor: z.array(z.strictObject({ kind: z.enum(['approval', 'question']), id: Id })).max(10).optional(),
  resultSummary: Words(600).optional(),
  gaps: z.array(Words(300)).max(20).optional(),
  background: z.boolean(),
});
export type SubagentSummary = z.infer<typeof SubagentSummary>;

export const LimitStatus = z.strictObject({
  window: z.enum(['run', 'day', 'week', 'month', 'budget']),
  usedShare: z.number().min(0).max(1),
  resetsAt: Timestamp.optional(),
  state: z.enum(['ok', 'warning', 'reached']),
  crossed: z.union([z.literal(0.5), z.literal(0.75), z.literal(0.9), z.literal(0.95)]).optional(),
  autoResumeAt: Timestamp.optional(),
});
export type LimitStatus = z.infer<typeof LimitStatus>;

/** A point the person can go back to. It lists what can't be undone before they confirm. */
export const RestorePoint = z.strictObject({
  id: Id,
  afterMessageId: Id,
  at: Timestamp,
  label: Words(160),
  restores: z.strictObject({ conversation: z.literal(true), files: z.boolean(), records: z.boolean() }),
  cannotRestore: z.array(Receipt).max(100),
});
export type RestorePoint = z.infer<typeof RestorePoint>;

/**
 * One check a run's work must pass before it says done: from the person's request, a skill's done list, or the product.
 * `fixing`: it failed, and the agent is going back to fix it. `failed`: it still fails after the last pass.
 */
export const Criterion = z.strictObject({
  id: Id,
  text: Words(200),
  from: z.enum(['request', 'skill', 'product']),
  /** The skill's name, for a check from a skill's done list. */
  skill: Words(80).optional(),
  required: z.boolean().default(true),
  verdict: z.enum(['checking', 'passed', 'fixing', 'failed']),
  /** Why it didn't pass, and what happens next: "One source changed after it was read · fixing it in pass 2". */
  note: Words(300).optional(),
});
export type Criterion = z.infer<typeof Criterion>;

/** Checking its work: every criterion with its verdict, on which pass of how many. Done only when every required one passes. */
export const Verification = z
  .strictObject({
    pass: z.number().int().min(1),
    maxPasses: z.number().int().min(1).max(5),
    criteria: z.array(Criterion).min(1).max(20),
  })
  .refine((v) => v.pass <= v.maxPasses, { message: 'A pass beyond the last one', path: ['pass'] });
export type Verification = z.infer<typeof Verification>;

// W10 release: check before any reader filters or rebuilds event history.
export function readCheckpointFormat<T extends { type: string }>(event: T): T {
  if (event.type === 'history.compacted' && 'compaction' in event) readStoredFormat((event.compaction as HistoryCompaction).checkpoint, 'checkpoint');
  return event;
}
// W10 release: host event writers also stamp checkpoints supplied outside the core.
export function stampCheckpointFormat<T extends { type: string }>(event: T): T {
  readCheckpointFormat(event);
  if (event.type !== 'history.compacted' || !('compaction' in event)) return event;
  const compaction = event.compaction as HistoryCompaction;
  return compaction.checkpoint ? { ...event, compaction: { ...compaction, checkpoint: { ...compaction.checkpoint, format: STORED_FORMATS.checkpoint } } } : event;
}
