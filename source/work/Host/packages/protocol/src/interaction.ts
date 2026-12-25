import { z } from 'zod';
import { AssetRef, Id, JsonSchema, Timestamp, Words } from './common.ts';
import { Effect } from './effects.ts';
import { Executor, Scope } from './identity.ts';
import { KnownValue, SourceRef } from './context.ts';
// W1 identity: a queued message retains its admitted sender.
import { RunIdentity } from './authority.ts';
// W3 effects: approval bindings use the shared digest contract.
import { Sha256 } from './common.ts';

/** Something the person pointed at, resolved to an exact id and version before the model runs. References focus a run; they never widen its access. */
export const Reference = z.strictObject({
  n: z.number().int().min(1).max(99),
  kind: z.string().min(1).max(60),
  id: Id,
  version: z.string().max(120).optional(),
  label: Words(24),
  available: z.boolean().default(true),
});
export type Reference = z.infer<typeof Reference>;

/** What a person sends. `text` is exactly as typed; references appear in it as [1], [2]. */
export const UserInput = z.strictObject({
  text: z.string().max(120_000),
  refs: z.array(Reference).max(20).default([]),
  frame: z
    .strictObject({
      goal: z.strictObject({ id: Id, text: Words(300) }).optional(),
      mode: z.enum(['plan_first', 'research', 'quick', 'check_with_me']).optional(),
      setup: z.strictObject({ app: Id, answers: z.record(z.string(), z.unknown()) }).optional(),
    })
    .optional(),
  scope: Scope.optional(),
  place: Executor.optional(),
  attachments: z.array(AssetRef).max(100).default([]),
});
export type UserInput = z.infer<typeof UserInput>;

const QuestionOption = z.strictObject({
  id: Id,
  label: Words(100),
  detail: Words(300).optional(),
  preview: Words(600).optional(),
  recommended: z.boolean().optional(),
  source: SourceRef.optional(),
});

/** A question the agent or a tool asks. The run waits with reason `question`. Never times out silently. */
export const Question = z
  .strictObject({
    id: Id,
    title: Words(200),
    why: Words(300).optional(),
    kind: z.enum(['choice', 'multi', 'fields']),
    options: z.array(QuestionOption).max(12).optional(),
    fields: z
      .array(
        z.strictObject({
          id: Id,
          label: Words(100),
          schema: JsonSchema,
          /** What the agent found: a value with its sources, or unknown with why ("Not in any document yet"). */
          prefill: KnownValue.optional(),
          /** Shown in an empty field: "Type it, or leave it". */
          placeholder: Words(100).optional(),
          /** One line under the field: "Found in a document. Change it if it’s wrong." */
          hint: Words(200).optional(),
          /** Whether "Not sure" is offered as an answer, on any kind of field. It is saved as not sure, never as a guess. */
          notSure: z.boolean().default(false),
        }),
      )
      .max(12)
      .optional(),
    /** A fields question may be sent unfinished ("Finish later"): the agent gets what is filled in, and may ask again. */
    allowLater: z.boolean().default(false),
    allowAgentChoice: z.boolean().default(false),
    optional: z.strictObject({ defaultIfSkipped: Words(200) }).optional(),
    allowFreeText: z.boolean().default(true),
    progress: z.strictObject({ step: z.number().int().min(1), total: z.number().int().min(1) }).optional(),
    expiresAt: Timestamp.optional(),
    onExpire: z.enum(['keep_open', 'agent_decides', 'skip']).default('keep_open'),
  })
  .refine((q) => q.kind === 'fields' || (q.options?.length ?? 0) >= 2, { message: 'Choice questions need at least two options', path: ['options'] })
  .refine((q) => q.kind !== 'fields' || (q.fields?.length ?? 0) >= 1, { message: 'Field questions need fields', path: ['fields'] })
  .refine((q) => q.onExpire === 'keep_open' || q.expiresAt !== undefined, { message: 'Only a question with a visible expiry may resolve itself', path: ['onExpire'] });
export type Question = z.infer<typeof Question>;

export const Answer = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('choice'), chosen: z.array(Id).length(1) }),
  z.strictObject({ kind: z.literal('multi'), chosen: z.array(Id).min(1) }),
  z.strictObject({
    kind: z.literal('fields'),
    values: z.record(z.string(), z.unknown()),
    /** Fields the person answered "Not sure". Saved as not sure, never as a guess. */
    notSure: z.array(Id).max(12).default([]),
    /** False when sent with "Finish later": the rest is still to come. */
    complete: z.boolean().default(true),
  }),
  z.strictObject({ kind: z.literal('delegated') }),
  z.strictObject({ kind: z.literal('skipped') }),
  z.strictObject({ kind: z.literal('declined'), message: Words(1000).optional() }),
  z.strictObject({ kind: z.literal('free_text'), text: z.string().min(1).max(4000), spoken: z.boolean().optional() }),
]);
export type Answer = z.infer<typeof Answer>;

/** "Here's what we captured": extracted facts proposed for the person to confirm. Nothing is saved without a yes. */
export const Confirmation = z.strictObject({
  id: Id,
  title: Words(200),
  /** Where the details go: "Nothing is saved until you confirm." */
  why: Words(300).optional(),
  items: z
    .array(
      z.strictObject({
        field: Id,
        label: Words(100),
        /** What was captured: a value with its sources, or every value where sources disagree. Never unknown: that is a question. */
        value: KnownValue,
        editable: z.boolean(),
        /** The value's shape, so an edit keeps its type (a number stays a number). */
        schema: JsonSchema.optional(),
      }),
    )
    .min(1)
    .max(30)
    .refine((items) => items.every((i) => i.value.state !== 'unknown'), { message: 'A confirmation proposes values; ask a question for what is unknown' }),
  writesTo: z.strictObject({ entityType: z.string().max(120), id: Id }),
});
export type Confirmation = z.infer<typeof Confirmation>;

/** The person's check of a confirmation: each item's settled value (as captured, edited, or picked where sources disagreed). */
export const ConfirmationAnswer = z.strictObject({
  values: z.record(Id, z.unknown()),
  /** A correction in the person's own words, for the agent to act on. */
  note: Words(2000).optional(),
});
export type ConfirmationAnswer = z.infer<typeof ConfirmationAnswer>;

export const ApprovalOption = z.strictObject({
  id: Id,
  label: Words(80),
  effect: z.enum(['approve', 'reject', 'edit', 'respond']),
  scope: z.enum(['once', 'run', 'thread', 'connector', 'always']),
  /** The exact rule a standing grant would store, shown before the person commits. */
  saves: Words(300).optional(),
  default: z.boolean().optional(),
});
export type ApprovalOption = z.infer<typeof ApprovalOption>;

/** A request to do something the person's level says to ask about. The shell draws it; an app can never draw one. */
export const Approval = z
  .strictObject({
    id: Id,
    runId: Id,
    callId: Id,
    path: z.array(z.string()).min(1),
    tool: z.string().max(64),
    effect: Effect,
    connector: Id.optional(),
    executor: Executor,
    verb: Words(40),
    summary: Words(300),
    /** Why the agent wants to do this, in its own words: what it said just before the call. */
    purpose: Words(300).optional(),
    /** Which setting made it ask, in plain words. */
    reason: Words(300),
    preview: z.unknown().optional(),
    targets: z.array(z.strictObject({ kind: z.enum(['person', 'account', 'file', 'site', 'amount']), label: Words(160) })).max(20).default([]),
    reversible: z.boolean(),
    risk: z.strictObject({ level: z.enum(['low', 'medium', 'high']), why: Words(300), assessedBy: z.enum(['tool', 'reviewer']) }).optional(),
    options: z.array(ApprovalOption).min(2).max(8),
    position: z.strictObject({ index: z.number().int().min(1), total: z.number().int().min(1) }).optional(),
    inputHash: z.string().max(128),
    // W3 effects: optional bindings let saved approvals keep their existing shape.
    intentId: Id.optional(),
    argsSha256: Sha256.optional(),
    specSha256: Sha256.optional(),
    policySha256: Sha256.optional(),
    requestedAt: Timestamp,
    expiresAt: Timestamp,
    onExpire: z.enum(['reject', 'keep_open']).default('keep_open'),
  })
  .refine((a) => a.options.some((o) => o.effect === 'approve') && a.options.some((o) => o.effect === 'reject'), {
    message: 'An approval offers a way to approve and a way to say no',
    path: ['options'],
  })
  .refine((a) => !a.options.some((o) => o.default && o.scope !== 'once'), { message: 'The default option is never a standing grant', path: ['options'] })
  .refine((a) => a.reversible || !a.options.some((o) => o.effect === 'approve' && o.scope === 'always'), {
    message: 'An irreversible action is never approved for always',
    path: ['options'],
  });
export type Approval = z.infer<typeof Approval>;

export const ApprovalDecision = z.discriminatedUnion('decision', [
  z.strictObject({ decision: z.literal('approve'), optionId: Id }),
  z.strictObject({ decision: z.literal('edit'), optionId: Id, input: z.unknown() }),
  z.strictObject({ decision: z.literal('reject'), optionId: Id, message: Words(1000).optional() }),
  z.strictObject({ decision: z.literal('respond'), optionId: Id, message: Words(1000) }),
]);
export type ApprovalDecision = z.infer<typeof ApprovalDecision>;

export const ApprovalRecord = z.strictObject({
  approvalId: Id,
  state: z.enum(['approved', 'edited', 'rejected', 'responded', 'expired', 'stale', 'cancelled']),
  decision: ApprovalDecision.optional(),
  decidedBy: z.strictObject({ personId: Id, surface: z.string().max(60), device: z.string().max(80).optional() }).optional(),
  automatic: z.strictObject({ by: z.enum(['rule', 'reviewer', 'policy']), ruleId: Id.optional(), rationale: Words(300).optional() }).optional(),
  decidedAt: Timestamp,
});
export type ApprovalRecord = z.infer<typeof ApprovalRecord>;

/** A step the person always does themselves (pay, sign, file, create an account). The agent prepares; the person acts. */
export const Handover = z.strictObject({
  id: Id,
  title: Words(160),
  why: Words(300),
  where: z.strictObject({ label: Words(160), url: z.string().url().optional() }).optional(),
  prepared: z.unknown().optional(),
  done: z.enum(['person_confirms', 'detected']),
});
export type Handover = z.infer<typeof Handover>;

export const QueuedMessage = z.strictObject({
  // W1 identity: optional for messages written before identity admission.
  identity: RunIdentity.optional(),
  personId: Id.optional(),
  // W2 dispatch: retry identity follows the message into its run.
  clientMessageId: Id.optional(),
  id: Id,
  threadId: Id,
  input: UserInput,
  state: z.enum(['queued', 'held']),
  createdAt: Timestamp,
});
export type QueuedMessage = z.infer<typeof QueuedMessage>;
