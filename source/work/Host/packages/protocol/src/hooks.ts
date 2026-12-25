import { z } from 'zod';
import { Id, Words } from './common.ts';
import { HarnessError, Owner } from './errors.ts';
import { ContentPart } from './tools.ts';

/** A hook owns its failures. Its code receives data, never a host, a tool caller or an approval method. */
export const HookSpec = z.strictObject({
  id: Id,
  owner: Owner,
  timeoutMs: z.number().int().positive().default(2000),
});
export type HookSpec = z.infer<typeof HookSpec>;

export const HookPhase = z.enum(['beforeModel', 'afterModel', 'beforeTool', 'afterTool']);
export type HookPhase = z.infer<typeof HookPhase>;

const Continue = z.strictObject({ decision: z.literal('continue') });
const Note = z.strictObject({ decision: z.literal('note'), layerId: Id, text: z.string().min(1).refine((s) => s.trim().length > 0, 'A note has words') });
const Annotate = z.strictObject({ decision: z.literal('annotate'), annotation: Words(2000).refine((s) => s.trim().length > 0, 'An annotation has words') });
const Deny = z.strictObject({ decision: z.literal('deny'), reason: Words(2000).refine((s) => s.trim().length > 0, 'A denial says why') });
const Rewrite = z.strictObject({ decision: z.literal('rewrite'), arguments: z.json() });
/** Redaction changes contents only. All errors, receipts, coverage, paging and visibility stay under core control. */
const Redact = z.strictObject({ decision: z.literal('redact'), content: z.array(ContentPart).max(200), structured: z.json().optional() });

/** A note uses the remaining bytes of a layer already in the request; it never replaces a message. */
export const BeforeModelDecision = z.discriminatedUnion('decision', [Continue, Note]);
export type BeforeModelDecision = z.infer<typeof BeforeModelDecision>;
/** An annotation is kept on the record. It cannot replace the model's reply or calls. */
export const AfterModelDecision = z.discriminatedUnion('decision', [Continue, Annotate]);
export type AfterModelDecision = z.infer<typeof AfterModelDecision>;
/** Final arguments still pass the tool schema, the person's levels and the normal approval flow. */
export const BeforeToolDecision = z.discriminatedUnion('decision', [Continue, Deny, Rewrite]);
export type BeforeToolDecision = z.infer<typeof BeforeToolDecision>;
export const AfterToolDecision = z.discriminatedUnion('decision', [Continue, Redact, Annotate]);
export type AfterToolDecision = z.infer<typeof AfterToolDecision>;

/** Failures are decisions too: before calls fail closed; after calls keep their result and name a gap. */
export const HookFailureDecision = z.strictObject({ decision: z.literal('failed'), error: HarnessError });
export type HookFailureDecision = z.infer<typeof HookFailureDecision>;

/** Only non-continue decisions go on the record, with the payload needed to replay them without running the hook. */
export const HookRecordedDecision = z.discriminatedUnion('decision', [Note, Annotate, Deny, Rewrite, Redact, HookFailureDecision]);
export type HookRecordedDecision = z.infer<typeof HookRecordedDecision>;

/** A record never describes a decision that the named phase cannot make. */
export function hookDecisionFitsPhase(phase: HookPhase, decision: HookRecordedDecision): boolean {
  if (decision.decision === 'failed') return true;
  if (phase === 'beforeModel') return decision.decision === 'note';
  if (phase === 'afterModel') return decision.decision === 'annotate';
  if (phase === 'beforeTool') return decision.decision === 'deny' || decision.decision === 'rewrite';
  return decision.decision === 'redact' || decision.decision === 'annotate';
}
