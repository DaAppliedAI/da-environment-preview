import { z } from 'zod';
import { Id, JsonSchema, Key, Sha256, Timestamp, Words } from './common.ts';
import { SourceRef } from './context.ts';
import { Actor, Scope } from './identity.ts';

export const Origin = z.enum(['sourced', 'stated', 'observed', 'derived', 'authored', 'working']);
export type Origin = z.infer<typeof Origin>;
export const Lifetime = z.enum(['working', 'short', 'term', 'lasting']);
export type Lifetime = z.infer<typeof Lifetime>;
export const Sensitivity = z.enum(['ordinary', 'personal', 'special']);
export type Sensitivity = z.infer<typeof Sensitivity>;
export const RecordStatus = z.enum(['active', 'superseded', 'stale', 'expired', 'forgotten']);
export type RecordStatus = z.infer<typeof RecordStatus>;
export const RecordKindName = z.string().max(300).regex(/^(?:[a-z][a-z0-9_-]*(?:\.[a-z][a-z0-9_-]*)+|app:[A-Za-z0-9_.-]+\/[a-z][a-z0-9_-]*)$/, 'Use a lab kind, a vocabulary term, or app:<id>/<collection>');
export type RecordKindName = z.infer<typeof RecordKindName>;
export const RecordRef = z.strictObject({ id: Id, version: z.number().int().min(1).optional() });
export type RecordRef = z.infer<typeof RecordRef>;
export const Subject = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('person'), id: Id }),
  z.strictObject({ type: z.literal('record'), ref: RecordRef }),
  z.strictObject({ type: z.literal('place'), placeType: Key, id: Id }),
]);
export type Subject = z.infer<typeof Subject>;
export const Evidence = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('source'), source: SourceRef }),
  z.strictObject({ kind: z.literal('record'), ref: RecordRef }),
  z.strictObject({ kind: z.literal('run'), runId: Id.optional(), threadId: Id.optional() })
    .refine((e) => e.runId !== undefined || e.threadId !== undefined, 'Run evidence needs a run or a thread'),
]);
export type Evidence = z.infer<typeof Evidence>;
export const Link = z.strictObject({ rel: Key, to: RecordRef, evidence: z.array(Evidence).max(20) });
export type Link = z.infer<typeof Link>;

const RecordShape = z.strictObject({
  id: Id, kind: RecordKindName, origin: Origin, about: z.array(Subject).max(20), key: z.string().max(200).optional(),
  scope: Scope, value: z.unknown().optional(), links: z.array(Link).max(50), evidence: z.array(Evidence).max(60),
  observedAt: Timestamp, validFrom: Timestamp.optional(), validUntil: Timestamp.optional(),
  version: z.number().int().min(1), supersedes: Id.optional(), status: RecordStatus,
  confidence: z.enum(['stated', 'confirmed', 'observed', 'inferred']), lifetime: Lifetime, sensitivity: Sensitivity,
  visibility: z.enum(['synced', 'device_only']), withheld: z.literal(true).optional(), by: Actor,
});
export type ContextRecord = z.infer<typeof RecordShape>;

/** Plain reasons a record cannot be kept. Origins say how much authority it has. */
export function recordProblems(r: ContextRecord): string[] {
  const problems: string[] = [];
  if (r.origin === 'sourced' && !r.evidence.some((e) => e.kind === 'source')) problems.push('A sourced record needs source evidence');
  if (r.origin === 'derived') {
    if (r.by.kind !== 'derivation') problems.push('A derived record is written by a derivation');
    const legacy = r.by.kind === 'derivation' && r.by.id === 'legacy' && r.evidence.length === 0;
    if (!legacy && !r.evidence.some((e) => e.kind === 'record' || e.kind === 'run')) problems.push('A derived record needs record or run evidence');
    if (r.confidence === 'stated' || r.confidence === 'confirmed') problems.push('A derivation cannot state or confirm a fact');
  }
  if (r.confidence === 'inferred' && r.origin !== 'derived') problems.push('Only a derived record can be inferred');
  if ((r.status === 'forgotten' || r.withheld === true) !== (r.value === undefined)) problems.push('A forgotten or withheld record keeps no value; every other record has one');
  if (r.withheld && r.visibility !== 'device_only') problems.push('Only a device-only record is withheld');
  if (r.lifetime === 'short' && r.validUntil === undefined) problems.push('A short record needs an end time');
  if (r.sensitivity === 'special' && r.scope.kind !== 'personal') problems.push('Special records belong in personal scope');
  return problems;
}
export const ContextRecord = RecordShape.superRefine((r, ctx) => {
  for (const message of recordProblems(r)) ctx.addIssue({ code: 'custom', message });
});

export const RecordKindSpec = z.strictObject({
  kind: RecordKindName, origin: Origin, schema: JsonSchema, scope: z.enum(['personal', 'place', 'shared', 'organization']),
  lifetime: Lifetime, sensitivity: Sensitivity, show: z.enum(['remembers', 'knows', 'noticed', 'hidden']), title: Words(120).optional(),
});
export type RecordKindSpec = z.infer<typeof RecordKindSpec>;
export const Tombstone = z.strictObject({ id: Id, kind: RecordKindName, hash: Sha256, at: Timestamp });
export type Tombstone = z.infer<typeof Tombstone>;
export const RecordChange = z.strictObject({
  seq: z.number().int().min(1), id: Id, version: z.number().int().min(1),
  change: z.enum(['put', 'superseded', 'stale', 'expired', 'forgotten']), at: Timestamp,
});
export type RecordChange = z.infer<typeof RecordChange>;
export const RecordQuery = z.strictObject({
  kinds: z.array(RecordKindName).optional(), about: Subject.optional(), scopes: z.array(Scope).optional(),
  status: z.array(RecordStatus).optional(), key: z.string().max(200).optional(), text: z.string().optional(),
  linkedTo: RecordRef.optional(), rel: z.string().optional(), origins: z.array(Origin).optional(), since: Timestamp.optional(),
  limit: z.number().int().min(1).optional(), cursor: z.string().optional(),
});
export type RecordQuery = z.infer<typeof RecordQuery>;

const precedence: Record<Origin, number> = { stated: 0, sourced: 1, authored: 2, observed: 3, derived: 4, working: 5 };
/** The caller supplies one topic (kind, subjects, key and scope). Working state has the least authority. */
export function currentFor(records: readonly ContextRecord[]): ContextRecord | undefined {
  return records.filter((r) => r.status === 'active').sort((a, b) =>
    precedence[a.origin] - precedence[b.origin] || b.observedAt - a.observedAt || b.version - a.version || a.id.localeCompare(b.id),
  )[0];
}
