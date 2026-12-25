import { z } from 'zod';
import { Id } from './common.ts';

const traceRefs = z.object({ runId: Id.optional(), taskId: Id.optional(), commandId: Id.optional(), effectId: Id.optional(), stepId: Id.optional(), callId: Id.optional() });
export const TelemetrySpan = z.strictObject({ id: Id, kind: z.enum(['run', 'step', 'tool_call', 'effect_intent', 'command', 'context_assembly']), tenantScope: Id, correlationId: Id, refs: traceRefs, engine: z.object({ id: Id, version: z.string().min(1).max(200) }).optional(), startedAt: z.number(), durationMs: z.number().nonnegative(), status: z.enum(['ok', 'failed', 'unknown']), usage: z.object({ inputTokens: z.number().nonnegative().optional(), outputTokens: z.number().nonnegative().optional(), costUsd: z.number().nonnegative().optional() }).optional(), payload: z.unknown().optional() });
export type TelemetrySpan = z.infer<typeof TelemetrySpan>;
