// W10 release: every effect entry point preserves structured format refusals.
import { storedResult } from './stored-format.ts';
// W10 release: refuse newer formats before decoding recovery fields.
import { storedFormat } from './stored-format.ts';
import { z } from 'zod';
import { Id, Sha256, Timestamp } from './common.ts';
import { Effect, Level } from './effects.ts';
import { Evidence } from './records.ts';
// W3 effects: reuse the shared port result that landed with W1.
import type { PortResult } from './authority.ts';
import { Receipt, ToolIdempotency, ToolResult } from './tools.ts';

/** One outward action keeps its identity while its dispatch attempts change. */
export const EffectIntentState = z.enum([
  'prepared', 'awaiting_approval', 'authorized', 'dispatching', 'succeeded', 'failed',
  'cancelled_before_dispatch', 'uncertain', 'reconciling',
]);
export type EffectIntentState = z.infer<typeof EffectIntentState>;

const moves: Record<EffectIntentState, readonly EffectIntentState[]> = {
  prepared: ['awaiting_approval', 'authorized', 'failed', 'cancelled_before_dispatch'],
  awaiting_approval: ['authorized', 'failed', 'cancelled_before_dispatch', 'awaiting_approval'],
  authorized: ['awaiting_approval', 'dispatching', 'cancelled_before_dispatch'],
  dispatching: ['succeeded', 'failed', 'uncertain'],
  succeeded: [], failed: [], cancelled_before_dispatch: [],
  uncertain: ['reconciling', 'dispatching'],
  reconciling: ['succeeded', 'failed', 'uncertain', 'prepared'],
};

/** The state graph. A journal also checks replay semantics and not_applied evidence. */
export function canMove(from: EffectIntentState, to: EffectIntentState): boolean {
  return moves[from].includes(to);
}

export const ReconcileStatus = z.enum(['succeeded', 'not_applied', 'pending', 'unknown']);
export type ReconcileStatus = z.infer<typeof ReconcileStatus>;

/** Only proof of the original action, or proof that it cannot still happen, settles uncertainty. */
export const ReconcileResult = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('succeeded'), receipt: Receipt.extend({ verified: z.literal('confirmed') }) }),
  z.strictObject({ status: z.literal('not_applied'), evidence: z.array(Evidence).min(1) }),
  z.strictObject({ status: z.literal('pending') }),
  z.strictObject({ status: z.literal('unknown') }),
]);
export type ReconcileResult = z.infer<typeof ReconcileResult>;

export const EffectIntent = z.strictObject({
  // W10 release: absent means format 1.
  format: storedFormat('effect').optional(),
  intentId: Id, runId: Id, callId: Id, path: z.array(z.string()).min(1).optional(),
  tool: z.strictObject({ name: z.string().min(1).max(64), provider: Id, specSha256: Sha256 }),
  effect: Effect,
  argsSha256: Sha256,
  idempotency: ToolIdempotency,
  decision: z.strictObject({ level: Level, approvalId: Id.optional(), policySha256: Sha256 }).optional(),
  state: EffectIntentState,
  attempts: z.array(z.strictObject({ n: z.number().int().positive(), startedAt: Timestamp, endedAt: Timestamp.optional(), result: ToolResult.optional() })),
  receipt: Receipt.optional(),
  reconciliation: z.strictObject({ status: ReconcileStatus, at: Timestamp, evidence: z.array(Evidence).optional() }).optional(),
  createdAt: Timestamp, updatedAt: Timestamp,
}).refine((intent) => intent.state !== 'succeeded' || intent.receipt?.verified === 'confirmed', {
  message: 'A succeeded effect carries a confirmed receipt', path: ['receipt'],
});
export type EffectIntent = z.infer<typeof EffectIntent>;

/** The worker supplies its own token; the host checks current ownership and expiry. */
export const EffectFence = z.strictObject({ runId: Id, holder: Id, token: z.number().int().positive() });
export type EffectFence = z.infer<typeof EffectFence>;
export const EffectIntentPatch = z.strictObject(EffectIntent.shape).omit({ intentId: true, runId: true, callId: true, path: true, effect: true, idempotency: true, state: true, createdAt: true }).partial();
export type EffectIntentPatch = z.infer<typeof EffectIntentPatch>;

export function effectJournalError(runId: string, code: string, message: string): PortResult<never> {
  return { ok: false, error: { owner: 'host', code, message, retry: 'after_fix', traceId: runId, spanId: 'effects' } };
}
export function checkEffectFence(fence: EffectFence, runId: string, held: { holder: string; token: number; until: number } | undefined, now: number): PortResult<true> {
  if (!EffectFence.safeParse(fence).success || fence.runId !== runId || !held || held.token !== fence.token || held.holder !== fence.holder || held.until <= now)
    return effectJournalError(runId, 'host.lease_lost', 'This worker no longer holds the run. The effect journal was not changed.');
  return { ok: true, value: true };
}
/** Pure rules shared by all journal implementations. Storage supplies atomic ownership checks. */
export function prepareEffect(raw: EffectIntent, old?: EffectIntent): PortResult<EffectIntent> {
  const parsed = EffectIntent.safeParse(raw);
  if (!parsed.success || parsed.data.state !== 'prepared' || parsed.data.attempts.length !== 0)
    return effectJournalError(raw?.runId ?? 'effects', 'host.effect_invalid', 'A new effect must be prepared without dispatch attempts.');
  const next = parsed.data;
  if (old && (old.runId !== next.runId || old.callId !== next.callId || old.argsSha256 !== next.argsSha256 || old.tool.name !== next.tool.name || old.tool.provider !== next.tool.provider || old.tool.specSha256 !== next.tool.specSha256 || old.effect !== next.effect || old.idempotency !== next.idempotency))
    return effectJournalError(next.runId, 'host.effect_conflict', 'This intent already names a different call.');
  return { ok: true, value: old ?? next };
}
export function moveEffect(old: EffectIntent | undefined, from: EffectIntentState, to: EffectIntentState, raw: EffectIntentPatch, now: number): PortResult<EffectIntent> {
  if (!old || old.state !== from || !canMove(from, to))
    return effectJournalError(old?.runId ?? 'effects', 'host.effect_conflict', 'The effect state changed or this move is not allowed.');
  const patch = EffectIntentPatch.safeParse(raw);
  if (!patch.success) return effectJournalError(old.runId, 'host.effect_invalid', 'The effect update does not match its contract.');
  const next = EffectIntent.safeParse({ ...old, ...patch.data, state: to, updatedAt: now });
  if (!next.success) return effectJournalError(old.runId, 'host.effect_invalid', 'The effect outcome is missing valid evidence.');
  const value = next.data;
  const bad = (message: string) => effectJournalError(old.runId, 'host.effect_invalid', message);
  if (value.tool.name !== old.tool.name || value.tool.provider !== old.tool.provider) return bad('An intent cannot change the tool or provider it names.');
  if (old.attempts.length && (value.argsSha256 !== old.argsSha256 || value.tool.specSha256 !== old.tool.specSha256)) return bad('A dispatched intent keeps its original arguments and definition.');
  if (from === 'uncertain' && to === 'dispatching' && old.idempotency === 'none') return bad('A non-idempotent action needs reconciliation before another attempt.');
  if (from === 'reconciling' && to === 'prepared' && (value.reconciliation?.status !== 'not_applied' || !value.reconciliation.evidence?.length)) return bad('A fresh attempt needs evidence that the original cannot still happen.');
  if (to === 'dispatching') {
    if (value.attempts.length !== old.attempts.length + 1 || value.attempts.at(-1)?.n !== value.attempts.length || value.attempts.at(-1)?.endedAt !== undefined)
      return bad('Every dispatch adds exactly one new attempt.');
    if (JSON.stringify(value.attempts.slice(0, -1)) !== JSON.stringify(old.attempts)) return bad('Earlier dispatch attempts cannot be rewritten.');
  } else {
    if (value.attempts.length !== old.attempts.length || JSON.stringify(value.attempts.slice(0, -1)) !== JSON.stringify(old.attempts.slice(0, -1))) return bad('Earlier dispatch attempts cannot be rewritten.');
    const before = old.attempts.at(-1), after = value.attempts.at(-1);
    if (before && after && (before.n !== after.n || before.startedAt !== after.startedAt || (before.endedAt !== undefined && JSON.stringify(before) !== JSON.stringify(after)))) return bad('A completed dispatch attempt cannot be rewritten.');
  }
  return { ok: true, value };
}

// W10 release: format 1 remains absent in legacy port values; stored writers stamp it.
export function readEffectIntent(raw: unknown): EffectIntent | undefined {
  if (raw === undefined) return undefined;
  const { format: _format, ...value } = EffectIntent.parse(raw);
  return value;
}
export function effectResult<T>(work: () => PortResult<T>): PortResult<T> {
  const result = storedResult(work); return result.ok ? result.value : result;
}
