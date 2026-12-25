import { z } from 'zod';
// W5 capabilities: discovery may point at an engine descriptor.
import { EngineDescriptorRef } from './engine-descriptor.ts';
import { Id, Timestamp, Words } from './common.ts';
import { HarnessError } from './errors.ts';

/** Discovery belongs to the host. These public descriptions contain no credentials or executable paths. */
export const EngineModel = z.strictObject({
  id: Id, label: Words(100), description: Words(400).optional(), hidden: z.boolean(), isDefault: z.boolean(),
  efforts: z.array(Id).max(32), defaultEffort: Id.optional(),
}).superRefine((model, ctx) => {
  if (new Set(model.efforts).size !== model.efforts.length) ctx.addIssue({ code: 'custom', message: 'Model efforts must be distinct.' });
  if (model.defaultEffort !== undefined && !model.efforts.includes(model.defaultEffort)) ctx.addIssue({ code: 'custom', message: 'The default effort must be supported by this model.' });
});
export type EngineModel = z.infer<typeof EngineModel>;
export const EngineUsage = z.discriminatedUnion('state', [
  z.strictObject({ state: z.literal('unknown'), reason: Words(400) }),
  z.strictObject({ state: z.literal('unavailable'), reason: Words(400) }),
  z.strictObject({ state: z.literal('available'), checkedAt: Timestamp, windows: z.array(z.strictObject({ id: Id, label: Words(100).optional(), usedPercent: z.number().min(0).max(100), resetsAt: Timestamp.optional() })).min(1).max(32) }),
]);
export type EngineUsage = z.infer<typeof EngineUsage>;
export const EngineProvider = z.strictObject({
  // W5 capabilities: omitted on older catalogs.
  descriptor: EngineDescriptorRef.optional(),
  id: Id, label: Words(100), glyphKey: Id, kind: z.enum(['account', 'api_key', 'hosted', 'local']),
  health: z.discriminatedUnion('state', [
    z.strictObject({ state: z.literal('ready'), checkedAt: Timestamp, reason: HarnessError.optional() }),
    z.strictObject({ state: z.enum(['unavailable', 'unknown']), checkedAt: Timestamp, reason: HarnessError }),
  ]),
  account: z.strictObject({ state: z.enum(['connected', 'disconnected', 'unknown']), label: Words(200).optional() }),
  models: z.strictObject({ state: z.enum(['available', 'unavailable']), source: z.enum(['provider', 'configured']), entries: z.array(EngineModel).max(1000) }),
  usage: EngineUsage,
}).superRefine((provider, ctx) => {
  if (new Set(provider.models.entries.map((model) => model.id)).size !== provider.models.entries.length) ctx.addIssue({ code: 'custom', message: 'Model ids must be distinct within a provider.' });
  if (provider.models.state === 'unavailable' && provider.models.entries.length) ctx.addIssue({ code: 'custom', message: 'An unavailable model catalogue cannot offer models.' });
});
export type EngineProvider = z.infer<typeof EngineProvider>;
export const EngineChoice = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('auto') }),
  z.strictObject({ kind: z.literal('model'), providerId: Id, modelId: Id, effort: Id.optional() }),
]);
export type EngineChoice = z.infer<typeof EngineChoice>;
export const ResolvedEngineChoice = z.strictObject({ providerId: Id, modelId: Id, effort: Id.optional() });
export type ResolvedEngineChoice = z.infer<typeof ResolvedEngineChoice>;
export const EngineAuto = z.discriminatedUnion('state', [
  z.strictObject({ state: z.literal('resolved'), providerId: Id, modelId: Id, effort: Id.optional(), reason: Words(400) }),
  z.strictObject({ state: z.literal('unavailable'), reason: HarnessError }),
]);
export type EngineAuto = z.infer<typeof EngineAuto>;
const CatalogShape = z.strictObject({ revision: Id, checkedAt: Timestamp, providers: z.array(EngineProvider).max(100), auto: EngineAuto });
type CatalogShape = z.infer<typeof CatalogShape>;

/** The caller must revalidate at run admission; a successful discovery is not an execution policy grant. */
export function engineChoiceProblem(catalog: CatalogShape, choice: EngineChoice): string | undefined {
  if (choice.kind === 'auto' && catalog.auto.state === 'unavailable') return 'No available default model is configured.';
  const resolved = choice.kind === 'model' ? choice : catalog.auto;
  if (!('providerId' in resolved)) return 'No available default model is configured.';
  const provider = catalog.providers.find((item) => item.id === resolved.providerId);
  if (!provider || provider.health.state !== 'ready') return 'This provider is not available.';
  if (provider.models.state !== 'available') return 'This provider cannot list its models.';
  const model = provider.models.entries.find((item) => item.id === resolved.modelId);
  if (!model) return 'This model is not offered by the provider.';
  if (resolved.effort !== undefined && !model.efforts.includes(resolved.effort)) return 'This model does not support that effort.';
  return undefined;
}
export const EngineCatalog = CatalogShape.superRefine((catalog, ctx) => {
  if (new Set(catalog.providers.map((provider) => provider.id)).size !== catalog.providers.length) ctx.addIssue({ code: 'custom', message: 'Provider ids must be distinct.' });
  if (catalog.auto.state === 'resolved') {
    const problem = engineChoiceProblem(catalog, { kind: 'auto' });
    if (problem) ctx.addIssue({ code: 'custom', message: problem, path: ['auto'] });
  }
});
export type EngineCatalog = z.infer<typeof EngineCatalog>;

/** Device identity comes from the host; a thread target must be authorized by the host. */
export const EngineSelectionTarget = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('device') }),
  z.strictObject({ kind: z.literal('thread'), threadId: Id }),
]);
export type EngineSelectionTarget = z.infer<typeof EngineSelectionTarget>;
export const EngineSelectionWrite = z.strictObject({ target: EngineSelectionTarget, choice: EngineChoice, expectedVersion: z.number().int().nonnegative() });
export type EngineSelectionWrite = z.infer<typeof EngineSelectionWrite>;
export const EngineSelection = z.strictObject({
  target: EngineSelectionTarget, version: z.number().int().nonnegative(), choice: EngineChoice,
  source: z.enum(['host', 'device', 'thread']), appliesTo: z.literal('next_run'), resolved: EngineAuto,
});
export type EngineSelection = z.infer<typeof EngineSelection>;
