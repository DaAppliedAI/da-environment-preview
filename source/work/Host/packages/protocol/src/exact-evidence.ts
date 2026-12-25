import { z } from 'zod';
import { Id, Sha256, Timestamp } from './common.ts';
import { SourceRef } from './context.ts';
import { ContextRecord } from './records.ts';

/** Spans are opaque source locators, kept exactly as the writer supplied them. */
const span = z.string().min(1).max(2000).optional();
export const ExactEvidence = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('event'), runId: Id, seq: z.number().int().positive(), span }),
  z.strictObject({ kind: z.literal('artifact'), id: Id, version: z.string().min(1).max(200), span }),
  z.strictObject({ kind: z.literal('receipt'), id: Id, sha256: Sha256 }),
  z.strictObject({ kind: z.literal('source'), source: SourceRef, sha256: Sha256.optional() }),
]);
export type ExactEvidence = z.infer<typeof ExactEvidence>;
// W8 retrieval: ownership travels with exact evidence, outside the record value.
const metadata = { exactEvidence: z.array(ExactEvidence), recordedAt: z.union([Timestamp, z.literal('legacy_unknown')]), gaps: z.array(z.literal('legacy_incomplete')), ownerPersonId: Id.optional() };
export const RecordEnvelope = z.strictObject({ record: ContextRecord, ...metadata }).superRefine((e, ctx) => {
  if (!e.exactEvidence.length && !e.gaps.includes('legacy_incomplete')) ctx.addIssue({ code: 'custom', message: 'A record without exact evidence must show its legacy gap' });
});
export type RecordEnvelope = z.infer<typeof RecordEnvelope>;
/** Persistence keeps metadata beside the canonical value, never in a product's value fields. */
export const RecordEvidence = z.strictObject({ id: Id, version: z.number().int().positive(), ...metadata });
export type RecordEvidence = z.infer<typeof RecordEvidence>;
