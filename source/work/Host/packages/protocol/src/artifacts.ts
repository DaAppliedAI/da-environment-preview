import { z } from 'zod';
import { Id, Namespace, SemVer, Timestamp, Words } from './common.ts';

/** Anything installable. Every artifact has a version, a publisher, maintainers and a health record. */
export const ArtifactKind = z.enum(['connector', 'skill', 'app', 'context_pack', 'engine', 'product']);
export type ArtifactKind = z.infer<typeof ArtifactKind>;

/** The publisher id the lab uses for its own work. Only it may use the reserved "Da" prefix. */
export const LAB_PUBLISHER = 'dawlad';

export const Maintainer = z.strictObject({ id: Id, name: Words(120) });
export type Maintainer = z.infer<typeof Maintainer>;

export const ArtifactRef = z.strictObject({
  kind: ArtifactKind,
  id: Namespace,
  version: SemVer,
  publisher: Id,
  maintainers: z.array(Maintainer).max(20).default([]),
});
export type ArtifactRef = z.infer<typeof ArtifactRef>;

/**
 * An artifact's live record. Shown on its catalog page and named in its errors.
 * `quarantined` means paused for everyone until its maintainer fixes it.
 */
export const Health = z.strictObject({
  state: z.enum(['working', 'degraded', 'broken', 'quarantined', 'unknown']),
  checkedAt: Timestamp.optional(),
  successRate: z.number().min(0).max(1).optional(),
  note: Words(300).optional(),
  /** When degraded: the slower backend now in use. */
  fallbackBackend: z.string().max(40).optional(),
});
export type Health = z.infer<typeof Health>;

/** Review and release state of one artifact version in the catalog. */
export const ReleaseState = z.enum(['draft', 'in_review', 'released', 'paused', 'withdrawn']);
export type ReleaseState = z.infer<typeof ReleaseState>;
