import { z } from 'zod';

/** A distribution catalog describes downloads; listing never executes them. */
const CatalogId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/);
const HttpsUrl = z.url().refine(value => new URL(value).protocol === 'https:', 'HTTPS required');
export const CatalogArtifact = z.object({
  url: HttpsUrl,
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  sizeBytes: z.number().int().positive(),
  format: z.enum(['skill-files-v1', 'app-payload-v1']),
}).strict();
export const CatalogItem = z.object({
  id: CatalogId,
  kind: z.enum(['app', 'skill', 'collection', 'research']),
  title: z.string().min(1).max(160),
  description: z.string().min(1).max(20000),
  capabilities: z.array(z.string().min(1).max(1000)).max(100),
  version: z.string().min(1).max(80),
  licence: z.string().min(1).max(160),
  source: HttpsUrl,
  poster: z.object({path: z.string().regex(/^posters\/[a-z0-9-]+\.(png|webp|jpg|svg)$/), sha256: z.string().regex(/^[a-f0-9]{64}$/), sizeBytes: z.number().int().positive()}).strict(),
  sizeBytes: z.number().int().nonnegative(),
  members: z.array(CatalogId).optional(),
  artifact: CatalogArtifact.optional(),
}).strict().superRefine((item, ctx) => {
  if (item.artifact && (item.kind !== 'app' && item.kind !== 'skill')) ctx.addIssue({code:'custom',message:'Only apps and skills can install artifacts'});
  if (item.artifact && item.sizeBytes !== item.artifact.sizeBytes) ctx.addIssue({code:'custom',message:'Size must match the artifact'});
  if (item.artifact && item.artifact.format !== (item.kind === 'skill' ? 'skill-files-v1' : 'app-payload-v1')) ctx.addIssue({code:'custom',message:'Artifact format must match item kind'});
});
export const DistributionCatalog = z.object({
  schemaVersion: z.literal(1),
  revision: z.string().min(1).max(160),
  items: z.array(CatalogItem).max(1000),
}).strict().superRefine((catalog, ctx) => {
  const ids = new Set<string>();
  for (const item of catalog.items) {
    if (ids.has(item.id)) ctx.addIssue({code:'custom',message:'Duplicate catalog id'});
    ids.add(item.id);
  }
  for (const item of catalog.items) for (const member of item.members ?? []) {
    if (!ids.has(member) || member === item.id) ctx.addIssue({code:'custom',message:'Invalid collection member'});
  }
});
export type DistributionCatalog = z.infer<typeof DistributionCatalog>;
export type CatalogItem = z.infer<typeof CatalogItem>;
export const CatalogRequest = z.discriminatedUnion('op', [
  z.object({op:z.literal('snapshot')}).strict(),
  z.object({op:z.literal('refresh')}).strict(),
  z.object({op:z.literal('get'),id:CatalogId}).strict(),
  z.object({op:z.literal('remove'),id:CatalogId}).strict(),
  z.object({op:z.literal('installed.read'),id:CatalogId}).strict(),
  z.object({op:z.literal('storage')}).strict(),
  z.object({op:z.literal('types')}).strict(),
  z.object({op:z.literal('type.set'),id:CatalogId,enabled:z.boolean()}).strict(),
  z.object({op:z.literal('job'),id:z.string().min(1).max(160)}).strict(),
]);
export type CatalogRequest = z.infer<typeof CatalogRequest>;

export const CatalogInstallReceipt = z.object({id: CatalogId, kind: z.enum(['app','skill']), version:z.string(), files:z.array(z.object({path:z.string(),sha256:z.string(),sizeBytes:z.number().int().nonnegative()})),sizeBytes:z.number().int().nonnegative()});
export const CatalogSnapshot = z.object({catalog:z.object({schemaVersion:z.literal(1),revision:z.string(),items:z.array(CatalogItem.safeExtend({posterUrl:z.string().optional(),installed:CatalogInstallReceipt.nullable()}))}),refreshing:z.boolean(),lastAttempt:z.number().int().nonnegative(),error:z.string().nullable(),remoteRequiresPublicRepository:z.boolean()});
export type CatalogSnapshot = z.infer<typeof CatalogSnapshot>;
export const CatalogStorage = z.object({measuredAt:z.number(),categories:z.array(z.object({id:z.string(),bytes:z.number().int().nonnegative()}))});
export const CatalogTypes = z.object({items:z.array(z.object({id:CatalogId,version:z.string(),package:z.string(),enabled:z.boolean(),bundled:z.boolean(),reclaimableBytes:z.number().int().nonnegative()}))});
export const CatalogInstalledFiles = z.object({id:CatalogId,kind:z.enum(['app','skill']),version:z.string(),files:z.array(z.object({path:z.string(),content:z.string()}))});
export const CatalogJob = z.object({id:z.string(),itemId:CatalogId,status:z.enum(['running','done','failed']),progress:z.number().min(0).max(1).optional(),result:z.unknown().optional(),error:z.string().optional()});
export const CatalogGetStarted = z.object({jobId:z.string().min(1)});
export const CatalogRemoveResult = z.object({removed:z.boolean(),reclaimedBytes:z.number().int().nonnegative().optional(),preservedBytes:z.number().int().nonnegative().optional(),unchanged:z.boolean().optional()});
export const CatalogRefreshStarted = z.object({pending:z.literal(true)});
export const CatalogTypeChanged = z.object({id:CatalogId,enabled:z.boolean(),reclaimedBytes:z.number().int().nonnegative()});
