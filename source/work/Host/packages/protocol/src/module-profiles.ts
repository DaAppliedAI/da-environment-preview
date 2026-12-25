import { z } from 'zod';
import { Id, Words } from './common.ts';
import { ImmutableRef, RecordVersion } from './retrieval.ts';

/** A profile binds one module to its engine and runtime evidence. */
export const ModuleProfile = z.strictObject({
  module: z.enum(['structured_output', 'rubric', 'realtime', 'interpreter', 'cache', 'protocol']), version: ImmutableRef,
  engine: z.strictObject({ id: Id, version: Id, language: Id, runtime: Id }),
  behavior: Words(4000), acceptanceCases: z.array(Id).min(1),
  limits: z.strictObject({ maxAttempts: z.number().int().min(1).max(5), maxCostUsd: z.number().finite().nonnegative().nullable(), maxCallCostUsd: z.number().finite().nonnegative().nullable() }),
  validity: z.literal('schema_only'), correctness: z.literal('separate_verdict'), schemaDialects: z.array(Id),
});
export type ModuleProfile = z.infer<typeof ModuleProfile>;
export const HookExecutionProfile = z.strictObject({
  version: z.string().min(1).max(40), purpose: z.enum(['security', 'context']), failure: z.enum(['closed', 'empty']),
  maxDepth: z.literal(1),
}).refine((p) => p.purpose !== 'security' || p.failure === 'closed', 'Security hooks fail closed');
export type HookExecutionProfile = z.infer<typeof HookExecutionProfile>;
export const ContextPointer = z.strictObject({
  record: RecordVersion, sources: z.array(Id).min(1).max(100), uncertainty: z.enum(['supported', 'unconfirmed', 'conflicting', 'stale']), critical: z.boolean(),
  recall: z.strictObject({ operation: z.literal('read_record'), id: Id, version: z.number().int().positive() }),
}).refine((p) => p.record.id === p.recall.id && p.record.version === p.recall.version, 'A pointer opens exactly the named revision');
export type ContextPointer = z.infer<typeof ContextPointer>;
export const PointerBudget = z.strictObject({ maxItems: z.number().int().min(0).max(100), maxBytes: z.number().int().nonnegative(), maxTokens: z.number().int().nonnegative() });
export type PointerBudget = z.infer<typeof PointerBudget>;
export const PointerMeasurement = z.strictObject({ offered: z.boolean(), opened: z.boolean(), used: z.boolean(), useful: z.boolean().nullable() });
export type PointerMeasurement = z.infer<typeof PointerMeasurement>;
