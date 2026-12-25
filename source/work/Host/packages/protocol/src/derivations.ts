import { z } from 'zod';
import { Id, JsonSchema, Namespace, Timestamp, Words } from './common.ts';
import { JsonValue } from './settings.ts';
import { Actor } from './identity.ts';
import { ContextRecord, Link, RecordKindName, RecordKindSpec, RecordRef, Subject } from './records.ts';
import { RunEvent } from './events.ts';

const Version = z.string().min(1).max(40);
const fields = {
  id: Namespace, version: Version,
  from: z.array(z.strictObject({ kind: RecordKindName, scope: RecordKindSpec.shape.scope })).min(1).max(10),
  produce: RecordKindName,
  by: z.union([
    z.strictObject({ rule: Id }),
    z.strictObject({ model: z.strictObject({ profile: Id, instructions: Words(2000), output: JsonSchema }) }),
  ]),
  mode: z.enum(['live', 'shadow']),
  promoted: z.strictObject({ from: Version, by: Actor, at: Timestamp }).optional(),
  check: z.strictObject({ against: RecordKindName, within: z.number().int().positive().max(365 * 86400000), rule: Id, expect: Words(200) }).optional(),
  confidence: z.enum(['observed', 'inferred']).default('inferred'),
};
const shape = z.strictObject({ ...fields, on: z.union([
  z.strictObject({ recorded: RecordKindName }), z.strictObject({ changed: RecordKindName }),
  z.strictObject({ event: Words(120) }), z.strictObject({ manual: z.literal(true) }),
]) });
export type DerivationSpec = z.infer<typeof shape>;

/** A registry is checked when a definition is installed, after its declaration has parsed. */
export function derivationProblems(spec: Pick<DerivationSpec, 'by' | 'mode' | 'promoted' | 'confidence' | 'produce'>, kinds?: readonly RecordKindSpec[]): string[] {
  const problems: string[] = [];
  if (kinds) {
    const kind = kinds.find((k) => k.kind === spec.produce);
    if (!kind) problems.push('The output kind must be registered');
    else if (kind.origin !== 'derived') problems.push('The output kind must have derived origin');
  }
  if ('model' in spec.by) {
    if (spec.mode === 'live' && !spec.promoted) problems.push('A live model derivation needs promotion by a person');
    if (spec.confidence === 'observed') problems.push('A model derivation is always inferred');
  }
  if (spec.promoted && spec.promoted.by.kind !== 'person') problems.push('Only a person can promote a derivation');
  return problems;
}
export const DerivationSpec = shape.superRefine((spec, ctx) => {
  for (const message of derivationProblems(spec)) ctx.addIssue({ code: 'custom', message });
});
const observer = z.strictObject({ ...fields,
  on: z.strictObject({ run: z.array(z.enum(RunEvent.options.map((s) => s.shape.type.value))).min(1).max(20) }),
  lifetime: z.enum(['working', 'short']), withinMs: z.number().int().positive().max(14 * 86400000).optional(),
});
export type ObserverSpec = z.infer<typeof observer>;
export const ObserverSpec = observer.superRefine((spec, ctx) => {
  for (const message of derivationProblems(spec)) ctx.addIssue({ code: 'custom', message });
  if (spec.lifetime === 'short' && !spec.withinMs) ctx.addIssue({ code: 'custom', message: 'A short observer record needs an end time' });
});
export const DerivationOutput = z.strictObject({ about: z.array(Subject).max(20), key: z.string().min(1).max(200), value: JsonValue, links: z.array(Link).max(50).optional() });
export type DerivationOutput = z.infer<typeof DerivationOutput>;

/** A prepared entry is the recovery plan. It is stored before any output is written. */
export const DerivationEntry = z.strictObject({
  id: Id, derivationId: Namespace, version: Version, cursorKey: Id.optional(), cursor: z.number().int().nonnegative(), trigger: Words(200),
  mode: z.enum(['live', 'shadow']), state: z.enum(['prepared', 'complete']),
  inputs: z.array(RecordRef).max(59), outputs: z.array(ContextRecord).max(50), retire: z.array(RecordRef).max(50),
  omitted: z.array(z.strictObject({ ref: RecordRef, reason: Words(200) })).max(1000),
  startedAt: Timestamp, finishedAt: Timestamp.optional(), runId: Id.optional(),
  visibility: z.enum(['synced', 'device_only']),
});
export type DerivationEntry = z.infer<typeof DerivationEntry>;
export const DerivationCheck = z.strictObject({
  derivationId: Namespace, version: Version, output: RecordRef, outcome: z.enum(['confirmed', 'refuted', 'undecided']), corrected: z.boolean(), at: Timestamp,
});
export type DerivationCheck = z.infer<typeof DerivationCheck>;
export const DerivationScore = z.strictObject({
  outputs: z.number().int().nonnegative(), confirmed: z.number().int().nonnegative(), refuted: z.number().int().nonnegative(),
  undecided: z.number().int().nonnegative(), corrected: z.number().int().nonnegative(), precision: z.number().min(0).max(1).nullable(),
});
export type DerivationScore = z.infer<typeof DerivationScore>;

/** Cursors and completed entries advance together; preparing the same id returns the first plan unchanged. */
export interface DerivationLog {
  cursor(id: string, version: string): Promise<number>;
  advance(id: string, version: string, seq: number): Promise<void>;
  prepare(entry: DerivationEntry): Promise<DerivationEntry>;
  complete(id: string, at: number): Promise<void>;
  entries(id: string, version: string): Promise<DerivationEntry[]>;
  check(result: DerivationCheck): Promise<void>;
  checks(id: string, version: string): Promise<DerivationCheck[]>;
}
