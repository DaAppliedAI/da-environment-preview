import { z } from 'zod';
import { Id, Sha256, Timestamp } from './common.ts';
import type { PortResult } from './authority.ts';
import { Executor, Scope } from './identity.ts';
import { RecordRef } from './records.ts';
import { ExactEvidence, type RecordEnvelope } from './exact-evidence.ts';

export const ImmutableRef = z.strictObject({ id: Id, version: z.string().min(1), sha256: Sha256 });
export type ImmutableRef = z.infer<typeof ImmutableRef>;
export const Frontier = z.array(z.strictObject({ streamId: Id, throughSeq: z.number().int().nonnegative() }));
export type Frontier = z.infer<typeof Frontier>;
export const AudienceRef = z.strictObject({ kind: z.literal('audience'), id: Id, revision: z.number().int().positive() });
export type AudienceRef = z.infer<typeof AudienceRef>;
export const RecordVersion = RecordRef.required({ version: true });
export type RecordVersion = z.infer<typeof RecordVersion>;

export const ProcessingDestination = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('local'), executor: Executor }),
  z.strictObject({ kind: z.literal('remote'), destination: z.strictObject({ id: Id, version: z.string().min(1) }) }),
]);
export type ProcessingDestination = z.infer<typeof ProcessingDestination>;
/** Only the host binds this from RunIdentity and CallContext. Parsing a value does not grant authority. */
export const BoundAuthority = z.strictObject({
  tenantId: Id, principalId: Id, beneficiaryId: Id, actingIdentityId: Id.optional(), delegationIds: z.array(Id),
  policyRevision: Id, audience: AudienceRef, purpose: z.enum(['run_context', 'recall', 'derivation', 'compaction', 'verification']), expiresAt: Timestamp, processing: ProcessingDestination,
  scopes: z.array(Scope),
});
export type BoundAuthority = z.infer<typeof BoundAuthority>;

export const RecallRequest = z.strictObject({
  cue: z.string(), scopes: z.array(Scope), audience: AudienceRef,
  temporal: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('current') }),
    z.strictObject({ kind: z.literal('historical'), validAt: Timestamp, knownAt: Timestamp }),
  ]),
  budget: z.strictObject({
    maxItems: z.number().int().nonnegative(), maxBytes: z.number().int().nonnegative(),
    maxTokens: z.number().int().nonnegative(), deadlineAt: Timestamp,
  }),
  consistency: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('eventual') }),
    z.strictObject({ kind: z.literal('at_least'), frontier: Frontier }),
  ]),
  cursor: z.string().min(1).optional(),
});
export type RecallRequest = z.infer<typeof RecallRequest>;

export const ProjectionGeneration = z.strictObject({
  indexId: Id, generation: z.string().min(1), kind: z.enum(['lexical', 'vector', 'graph', 'other']),
  projector: ImmutableRef, configuration: ImmutableRef, artifact: ImmutableRef, frontier: Frontier,
});
export type ProjectionGeneration = z.infer<typeof ProjectionGeneration>;
const snapshotRef = { ref: ImmutableRef, accessViewRevision: Id };
export const RetrievalSnapshot = z.discriminatedUnion('kind', [
  z.strictObject({ ...snapshotRef, kind: z.literal('canonical'), storeSnapshotId: Id, frontier: Frontier }),
  z.strictObject({ ...snapshotRef, kind: z.literal('indexed'), projections: z.array(ProjectionGeneration).min(1), canonicalFrontier: Frontier }),
]);
export type RetrievalSnapshot = z.infer<typeof RetrievalSnapshot>;

export const RecallItem = z.strictObject({
  record: RecordVersion, preview: z.string(), evidence: z.array(ExactEvidence),
  evidenceStatus: z.enum(['complete', 'legacy_incomplete']), recordedAt: z.union([Timestamp, z.literal('legacy_unknown')]),
  relevance: z.number().finite(), conflictSetId: Id.optional(), freshness: z.enum(['current', 'historical', 'pending']),
}).superRefine((item, ctx) => {
  if (!item.evidence.length && item.evidenceStatus === 'complete') ctx.addIssue({ code: 'custom', message: 'A record without exact evidence must show its legacy gap' });
});
export type RecallItem = z.infer<typeof RecallItem>;
export const RecallResult = z.strictObject({
  items: z.array(RecallItem), frontier: Frontier, complete: z.boolean(), omissions: z.array(z.string().min(1)), nextCursor: z.string().min(1).optional(),
  strategy: ImmutableRef, snapshot: RetrievalSnapshot,
  conflicts: z.array(z.strictObject({ id: Id, included: z.array(RecordVersion), coverage: z.enum(['complete', 'partial']), continuation: z.string().min(1).optional() })),
}).superRefine((result, ctx) => {
  if (!result.complete && !result.omissions.length) ctx.addIssue({ code: 'custom', message: 'An incomplete recall must say what it could not read' });
  if (result.complete && (result.omissions.length || result.nextCursor || result.items.some((item) => item.freshness === 'pending') || result.conflicts.some((conflict) => conflict.coverage === 'partial'))) ctx.addIssue({ code: 'custom', message: 'A recall with omissions, pending records or partial coverage is incomplete' });
});
export type RecallResult = z.infer<typeof RecallResult>;

/** Trusted live ports follow ports.ts. A public payload cannot supply a view or bind its authority. */
export interface AuthorizedReadView {
  readonly authority: BoundAuthority;
  readonly snapshot: RetrievalSnapshot;
  readonly frontier: Frontier;
  readonly complete: boolean;
  readonly omissions: readonly string[];
  get(ref: RecordVersion, signal: AbortSignal): Promise<PortResult<RecordEnvelope>>;
  candidates(request: RecallRequest, signal: AbortSignal): AsyncIterable<PortResult<RecordEnvelope>>;
}

export const InstructionPromotion = z.strictObject({
  issuer: z.strictObject({ kind: z.enum(['lab', 'product']), id: Id }), ruleId: Id, version: z.string().min(1),
  record: RecordVersion, revocation: z.literal('rule_removed_or_disabled'),
});
export type InstructionPromotion = z.infer<typeof InstructionPromotion>;
export interface Retriever {
  readonly version: ImmutableRef;
  recall(request: RecallRequest, view: AuthorizedReadView, signal: AbortSignal): Promise<PortResult<RecallResult>>;
}
