import { z } from 'zod';
import { Id, SemVer, Timestamp, Words } from './common.ts';

export const SupportLevel = z.enum(['native', 'adapted', 'host_provided', 'unsupported', 'unverified']);
export type SupportLevel = z.infer<typeof SupportLevel>;

/** Missing keys are unverified. These keys describe the exposed engine, not the upstream product. */
export const CapabilityKey = z.enum([
  'tools.function', 'tools.builtin_mediated', 'tools.mcp', 'tools.hosted', 'tools.discovery',
  'output.structured',
  // W11 observability: adapters declare whether a requested output bound is enforced.
  'control.output_cap',
  'state.native_resume', 'state.checkpoint_portable', 'state.workspace_persistence', 'state.thread_fork',
  'control.approval_pause', 'control.argument_edit', 'control.steer', 'control.cancel_ack', 'control.nested',
  'context.custom_assembly', 'context.internal_compaction_visible', 'context.tool_result_accounting', 'context.offload_handles',
  'hooks.per_step', 'hooks.tool_boundary',
  'delegation.helpers', 'delegation.background', 'delegation.result_attribution',
  'media.text_in', 'media.images_in', 'media.realtime_audio',
  'governance.network_isolation', 'governance.filesystem_isolation', 'governance.effect_reconciliation',
  'observability.usage', 'observability.trace_correlation', 'observability.streaming', 'observability.replay',
]);
export type CapabilityKey = z.infer<typeof CapabilityKey>;

export const EngineDescriptorRef = z.strictObject({ id: Id, version: SemVer });
export type EngineDescriptorRef = z.infer<typeof EngineDescriptorRef>;

export const EngineDescriptor = z.strictObject({
  id: Id,
  version: SemVer,
  language: z.enum(['typescript', 'python', 'other']),
  runtime: z.strictObject({ sdk: Words(200).optional(), sdkVersion: Words(100).optional(), executableVersion: Words(100).optional(), model: Id.optional() }),
  loop: z.enum(['harness', 'engine']),
  capabilities: z.partialRecord(CapabilityKey, SupportLevel),
  limits: z.strictObject({
    // W11 observability: a price is versioned separately from the engine.
    price: z.strictObject({ version: Words(200), inputUsdPerToken: z.number().finite().nonnegative(), outputUsdPerToken: z.number().finite().nonnegative() }).optional(),
    maxInputTokens: z.number().int().positive().optional(),
    maxOutputTokens: z.number().int().positive().optional(),
    maxToolCallsPerStep: z.number().int().positive().optional(),
    protocolBytes: z.number().int().positive().optional(),
    requestTimeoutMs: z.number().int().positive().optional(),
    schemaDialect: Words(200).optional(),
    notes: z.array(Words(1000)).max(20).optional(),
  }),
  conformance: z.strictObject({ suite: Id, version: SemVer, passedAt: Timestamp, executableVersion: Words(100).optional() }).optional(),
}).superRefine((descriptor, ctx) => {
  if (descriptor.conformance && descriptor.runtime.executableVersion !== descriptor.conformance.executableVersion) {
    ctx.addIssue({ code: 'custom', path: ['conformance', 'executableVersion'], message: 'Conformance evidence must name the selected executable version.' });
  }
});
export type EngineDescriptor = z.infer<typeof EngineDescriptor>;
