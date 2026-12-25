import { z } from 'zod';
import { Id, SemVer, Words } from './common.ts';
import { AppRecords } from './record-declaration.ts';
/** Inclusive minimum and optional exclusive maximum. No implicit host compatibility. */
export const AppHostRange = z.strictObject({ min: SemVer, maxExclusive: SemVer.optional() });
export const AppPlace=z.union([Id,z.strictObject({id:Id,label:Words(80),icon:Id})]);
export type AppPlace=z.infer<typeof AppPlace>;
const places=z.array(AppPlace).max(6).refine(values=>new Set(values.map(v=>typeof v==='string'?v:v.id)).size===values.length,'Duplicate place');
const entries = z.array(Id);
const contributions = {
  sidebarLists: entries,
  fileTypes: entries,
  belongsTogether: z.array(z.tuple([Id, Id])),
  ownTabs: z.boolean(),
  settingsPages: entries,
  // Editor tools are separate from host navigation places.
  tools: entries,
  skills: entries,
  // An empty permissions array explicitly requests no access. Omission is invalid.
  services: z.array(z.strictObject({ name: Id, permissions: entries })),
};
export const shapes = [
  z.strictObject({ kind: z.literal('main'), name: Words(80), icon: Id, places, ...contributions }),
  z.strictObject({ kind: z.enum(['handler', 'add-on']), name: Words(80).optional(), icon: Id.optional(), ...contributions }),
] as const;
/** Canonical promoted app declaration. Parsing requests access; it never grants it. */
export const AppManifestV1 = z.discriminatedUnion('kind', [
  shapes[0].extend({ schemaVersion: z.literal(1), host: AppHostRange, records: AppRecords.optional(),
    storage: z.strictObject({ hostCopy: z.literal('cache, never the saved copy') }) }),
  shapes[1].extend({ schemaVersion: z.literal(1), host: AppHostRange, records: AppRecords.optional(),
    storage: z.strictObject({ hostCopy: z.literal('cache, never the saved copy') }) }),
]);
export type AppManifestV1 = z.infer<typeof AppManifestV1>;

