import { z } from 'zod';
import { Id, Sha256, Timestamp } from './common.ts';
// W8 retrieval: manifests bind services, destinations and authorized promotions.
import { ImmutableRef, InstructionPromotion, ProcessingDestination, RetrievalSnapshot } from './retrieval.ts';

/** A byte partition of the harness request. Provider token counts remain measured separately. */
export const RequestAccount = z.strictObject({
  bytes: z.number().int().nonnegative(), estimatedTokens: z.number().int().nonnegative(),
  method: z.enum(['utf8/4@1', 'measured_delta@1']), headroom: z.literal('utf8_bytes_per_token_4'),
  reservedForOutput: z.number().int().nonnegative(),
  calibration: z.strictObject({ inputTokens: z.number().int().nonnegative(), bytes: z.number().int().nonnegative() }).optional(),
  parts: z.array(z.strictObject({
    part: z.enum(['prompt', 'tools', 'output_schema', 'messages', 'results', 'turn_notes', 'records', 'framing', 'media']),
    id: z.string().optional(), bytes: z.number().int().nonnegative(), estimatedTokens: z.number().int().nonnegative(),
  })),
}).superRefine((account, ctx) => {
  if (account.parts.reduce((n, p) => n + p.bytes, 0) !== account.bytes || account.parts.reduce((n, p) => n + p.estimatedTokens, 0) !== account.estimatedTokens) ctx.addIssue({ code: 'custom', message: 'Request parts must add up to the byte and token totals' });
});
export type RequestAccount = z.infer<typeof RequestAccount>;

export const ContextBinding = z.strictObject({
  instructions: z.array(z.strictObject({ id: Id, sha256: Sha256 })),
  records: z.array(z.strictObject({ id: Id, version: z.number().int().positive() })),
  frontier: z.strictObject({ threadId: Id, runId: Id, throughSeq: z.number().int().nonnegative() }),
  policy: z.strictObject({ sha256: Sha256 }), engine: z.strictObject({ name: z.string(), model: z.string().optional() }),
  budget: z.strictObject({ windowTokens: z.number().int().positive(), reservedForOutput: z.number().int().nonnegative(), compactsAt: z.number().int().positive(), keepLastTurns: z.number().int().nonnegative() }),
  // W8 retrieval: preserve the compatibility strategy field and retain every contributing snapshot.
  retrieval: z.strictObject({ strategy: Id, version: z.string().min(1) }),
  retrievals: z.array(z.strictObject({ strategy: ImmutableRef, snapshot: RetrievalSnapshot })),
  promotions: z.array(InstructionPromotion),
  processing: z.array(z.strictObject({ purpose: z.enum(['run_context', 'recall', 'derivation', 'compaction', 'verification']), destination: ProcessingDestination, decisionSha256: Sha256, policyRevision: Id })),
  requestSha256: Sha256,
});
export type ContextBinding = z.infer<typeof ContextBinding>;

export const CompactionCoverage = z.strictObject({
  digestVersion: z.literal('context-digest/1'),
  range: z.strictObject({ runId: Id, fromSeq: z.number().int().positive(), throughSeq: z.number().int().nonnegative() }),
  omitted: z.array(z.string()),
  retained: z.strictObject({ waits: z.array(Id), children: z.array(Id), offloads: z.array(Id), events: z.array(z.strictObject({ runId: Id, seq: z.number().int().positive() })) }),
});
export type CompactionCoverage = z.infer<typeof CompactionCoverage>;

export const ResultHandle = z.strictObject({
  handle: Id, bytes: z.number().int().nonnegative(),
  access: z.strictObject({ runId: Id, helpers: z.literal(true) }).optional(),
  provenance: z.strictObject({ callId: Id, tool: z.string(), createdAt: Timestamp }).optional(),
  mediaType: z.literal('application/json').optional(),
  expiresAt: Timestamp.nullable().optional(), deleted: z.literal(true).optional(),
});
export type ResultHandle = z.infer<typeof ResultHandle>;
export const ResultRetention = z.strictObject({ expiresAt: Timestamp.nullable() });
export type ResultRetention = z.infer<typeof ResultRetention>;
