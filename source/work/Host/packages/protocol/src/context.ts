import { z } from 'zod';
import { Id, JsonSchema, Key, Namespace, SemVer, Timestamp, Words } from './common.ts';
import { Actor, Scope } from './identity.ts';

/** Where a fact came from: a system, a locator inside it, the version seen and when. `system: 'person'` means the person said or confirmed it. */
export const SourceRef = z.strictObject({
  system: z.string().min(1).max(80),
  locator: z.string().min(1).max(500),
  version: z.string().max(120),
  capturedAt: Timestamp,
  label: Words(160).optional(),
});
export type SourceRef = z.infer<typeof SourceRef>;

export const Freshness = z.strictObject({
  checkedAt: Timestamp,
  changeToken: z.string().max(200).optional(),
  watch: z.enum(['push', 'poll', 'none']).optional(),
});
export type Freshness = z.infer<typeof Freshness>;

/** A value that is known (with sources), unknown (with a reason) or in conflict (every value with its sources). Never guessed. */
export function known<T extends z.ZodType>(value: T) {
  return z.discriminatedUnion('state', [
    z.strictObject({ state: z.literal('known'), value, sources: z.array(SourceRef).min(1) }),
    z.strictObject({ state: z.literal('unknown'), reason: Words(300) }),
    z.strictObject({ state: z.literal('conflict'), values: z.array(z.strictObject({ value, sources: z.array(SourceRef).min(1) })).min(2) }),
  ]);
}
export const KnownValue = known(z.unknown());
export type KnownValue = z.infer<typeof KnownValue>;

/** The core shapes every vocabulary term extends. A surface that doesn't know a term renders its core shape. */
export const CoreType = z.enum(['entity', 'document', 'event', 'task', 'person', 'organization', 'place', 'amount']);
export type CoreType = z.infer<typeof CoreType>;

/** One term in a vocabulary, e.g. `edu.assessment` or `law.matter`. */
export const EntityTypeSpec = z.strictObject({
  type: Namespace,
  version: SemVer,
  extends: CoreType,
  label: z.strictObject({ singular: Words(60), plural: Words(60) }),
  fields: JsonSchema,
  /** How to show it where the term isn't understood: a title field and a one-line summary template using {field} placeholders. */
  fallback: z.strictObject({ titleField: z.string().min(1).max(80), summary: Words(200) }),
});
export type EntityTypeSpec = z.infer<typeof EntityTypeSpec>;

/** A namespaced, versioned set of types for one field, owned by a community. */
export const Vocabulary = z
  .strictObject({
    namespace: Namespace,
    version: SemVer,
    owner: Id,
    description: Words(400),
    types: z.array(EntityTypeSpec).min(1).max(200),
  })
  .refine((v) => v.types.every((t) => t.type.startsWith(`${v.namespace}.`)), {
    message: 'Every type must sit inside the vocabulary namespace',
    path: ['types'],
  });
export type Vocabulary = z.infer<typeof Vocabulary>;

/** One item in shared context. Agent-visible facts live here, and nowhere hidden. */
export const Entity = z.strictObject({
  id: Id,
  type: Namespace,
  scope: Scope,
  title: Words(300),
  fields: z.record(z.string(), KnownValue),
  sources: z.array(SourceRef).max(50),
  freshness: Freshness.optional(),
  visibility: z.enum(['synced', 'device_only']).default('synced'),
  updatedBy: Actor,
  updatedAt: Timestamp,
  version: z.number().int().nonnegative(),
});
export type Entity = z.infer<typeof Entity>;

/** A page a product shows for its place type: declarative screens or a product module's own page. */
export const PlacePage = z.strictObject({
  id: Key,
  label: Words(40),
  icon: z.string().max(80),
  kind: z.enum(['declarative', 'module']),
  /** For declarative pages: the screen id in the product's manifest. For module pages: the module's page id. */
  screen: Id,
});
export type PlacePage = z.infer<typeof PlacePage>;

/** What a product organises around: a course, a matter, a household. Registered by the product; the shell draws it. */
export const PlaceTypeSpec = z.strictObject({
  id: Key,
  label: z.strictObject({ singular: Words(40), plural: Words(40) }),
  icon: z.string().max(80),
  entityType: Namespace,
  pages: z.array(PlacePage).min(1).max(12),
  /** Extra sidebar sections the product adds under each place, besides its pages. */
  sidebarSections: z.array(z.strictObject({ id: Key, label: Words(40) })).max(6).default([]),
});
export type PlaceTypeSpec = z.infer<typeof PlaceTypeSpec>;

/** The schema maintainers fill in for a context pack (for example a course's anatomy). Declared by a product. */
export const ContextPackFormat = z.strictObject({
  id: Namespace,
  version: SemVer,
  vocabulary: Namespace,
  schema: JsonSchema,
  editions: z.boolean().default(true),
});
export type ContextPackFormat = z.infer<typeof ContextPackFormat>;
