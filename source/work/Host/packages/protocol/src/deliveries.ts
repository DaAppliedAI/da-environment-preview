import { z } from 'zod';
import { Id, Key, Namespace, Timestamp, Words } from './common.ts';
import { JsonValue } from './settings.ts';
import { RecordKindName, RecordQuery, RecordRef, type RecordKindSpec } from './records.ts';
// W4 context: optional bindings keep old manifests readable.
import { ContextBinding, RequestAccount } from './context-account.ts';

export const DeliveryChannel = z.enum(['data', 'instruction', 'speak']);
export type DeliveryChannel = z.infer<typeof DeliveryChannel>;
const shape = z.strictObject({
  id: Namespace, version: z.string().min(1).max(40),
  owner: z.strictObject({ kind: z.enum(['lab', 'product', 'skill', 'app']), id: Id }),
  when: z.union([
    z.strictObject({ state: z.strictObject({ kind: RecordKindName, match: z.record(z.string(), JsonValue).optional() }) }),
    z.strictObject({ recorded: RecordKindName }), z.strictObject({ event: Words(120) }),
    z.strictObject({ utterance: z.strictObject({ intent: Key }) }), z.strictObject({ always: z.literal(true) }),
  ]),
  give: z.union([
    z.strictObject({ query: RecordQuery }),
    z.strictObject({ recall: z.strictObject({ kinds: z.array(RecordKindName).min(1).max(20), since: Timestamp.optional(), rank: z.enum(['recency', 'oldest']).optional(), limit: z.number().int().min(1).max(100) }) }),
  ]),
  as: DeliveryChannel, timing: z.enum(['now', 'next_pause', 'next_turn']),
  budget: z.strictObject({ bytes: z.number().int().min(1).max(4000) }),
  maxWaitMs: z.number().int().min(1).max(300000).default(8000),
});
export type DeliverySpec = z.infer<typeof shape>;
export function deliveryProblems(spec: DeliverySpec, kinds: readonly RecordKindSpec[] = []): string[] {
  const trusted = spec.owner.kind === 'lab' || spec.owner.kind === 'product';
  const problems: string[] = [];
  if (spec.as === 'instruction' && !trusted) problems.push('Only the lab or a product can deliver instructions');
  const names = 'query' in spec.give ? spec.give.query.kinds ?? [] : spec.give.recall.kinds;
  if (!trusted && kinds.some((k) => k.sensitivity === 'special' && names.includes(k.kind))) problems.push('Only the lab or a product can deliver a special kind');
  return problems;
}
export const DeliverySpec = shape.superRefine((spec, ctx) => { for (const message of deliveryProblems(spec)) ctx.addIssue({ code: 'custom', message }); });
export const ContextDelivery = z.strictObject({
  ruleId: Namespace.optional(), ruleVersion: z.string().min(1).max(40).optional(), records: z.array(RecordRef), channel: DeliveryChannel,
  reason: z.enum(['standing', 'triggered', 'pulled']), why: Words(200), triggeredAt: Timestamp, deliveredAt: Timestamp,
});
export type ContextDelivery = z.infer<typeof ContextDelivery>;
export const ContextManifest = z.strictObject({
  // W4 context: the final request binds its inputs and finite budget.
  ...ContextBinding.partial().shape, request: RequestAccount.optional(),
  runId: Id, stepId: Id, at: Timestamp,
  parts: z.array(z.strictObject({ part: z.enum(['tools', 'instructions', 'builtin_guidance', 'skills_catalog', 'profile', 'thread', 'turn', 'turn_note', 'delivered']), bytes: z.number().int().nonnegative(), cachedBytes: z.number().int().nonnegative().default(0), refs: z.array(RecordRef) })),
  deliveries: z.array(ContextDelivery), omitted: z.array(z.strictObject({ ref: Id, reason: Words(200) })),
  visibility: z.enum(['synced', 'device_only']), withheld: z.literal(true).optional(),
}).superRefine((m, ctx) => {
  // W4 context: withholding includes the new request and attribution fields.
  if (m.withheld && (m.request || Object.keys(ContextBinding.shape).some((key) => m[key as keyof typeof m] !== undefined))) ctx.addIssue({ code: 'custom', message: 'A withheld manifest keeps no request or attribution fields' });
  if (m.withheld && (m.visibility !== 'device_only' || m.parts.length || m.deliveries.length || m.omitted.length)) ctx.addIssue({ code: 'custom', message: 'A withheld manifest keeps only the run, step and time' });
});
export type ContextManifest = z.infer<typeof ContextManifest>;
export interface ContextManifests {
  put(manifest: ContextManifest): Promise<void>;
  get(runId: string, step: string | 'last'): Promise<ContextManifest | undefined>;
}
export const DeliveryReceipt = z.strictObject({
  id: Id, runId: Id, stepId: Id.optional(), ruleId: Namespace, ruleVersion: z.string().min(1).max(40),
  record: RecordRef, key: z.string().max(200).optional(), channel: DeliveryChannel, triggeredAt: Timestamp, at: Timestamp,
  status: z.enum(['delivered', 'dropped']), reason: Words(200), used: z.boolean(), stale: z.boolean(), visibility: z.enum(['synced', 'device_only']),
});
export type DeliveryReceipt = z.infer<typeof DeliveryReceipt>;
export interface DeliveryLog {
  put(receipt: DeliveryReceipt): Promise<void>;
  list(ruleId: string, version: string): Promise<DeliveryReceipt[]>;
}
export interface DeliveryPacket { runId: string; channel: DeliveryChannel; text: string; records: RecordRef[] }
export interface DeliveryTransport {
  readonly mode: 'text' | 'voice';
  readonly locality: 'on_device' | 'provider';
  state(): { personQuiet: boolean; agentQuiet: boolean; turnEnded: boolean; readingAloud: boolean; turn: number };
  send(packet: DeliveryPacket): Promise<void>;
  /** Voice engines report changes without waiting for another model step. */
  subscribe?(changed: () => void): () => void;
}
// W11 observability: usage reporting and source metadata are optional for existing classifiers.
import type { ClassifierUsage, ClassifierAccounting } from './usage.ts';
export interface IntentDetector { accounting?: ClassifierAccounting; detect(text: string, intents: readonly string[], reportUsage?: (usage: ClassifierUsage) => void): Promise<string[]> }
export interface UptakeJudge { accounting?: ClassifierAccounting; used(input: { runId: string; record: RecordRef; reply: string; arguments: string[] }, reportUsage?: (usage: ClassifierUsage) => void): Promise<boolean> }
export interface DeliveryStats { delivered: number; used: number; uptake: number | null; dropped: number; staleExposure: number; medianLatencyMs: number | null; p90LatencyMs: number | null }
