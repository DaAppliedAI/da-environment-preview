import { z } from 'zod';

/** Any stable identifier. Never a display title. */
export const Id = z.string().min(1).max(200);

/** Milliseconds since the Unix epoch, from the host's clock. */
export const Timestamp = z.number().int().nonnegative();

/** Semantic version, e.g. `1.4.0` or `0.2.0-beta.1`. */
export const SemVer = z.string().regex(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/, 'Use a semantic version such as 1.0.0');

/** Lower-case key: `course`, `ask-before-changes`. */
export const Key = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/, 'Use lower-case letters, digits and hyphens');

/** Dotted namespace: `edu`, `law.matter`, `dawlad.docs`. */
export const Namespace = z.string().max(100, 'At most 100 characters').regex(/^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)*$/, 'Use a dotted lower-case namespace');

/** A JSON Schema document, kept as data so every platform can read it. */
export const JsonSchema = z.record(z.string(), z.unknown());

/** Hex colour, `#RRGGBB`. */
export const Hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Use #RRGGBB');

/** A colour with a light and a dark value. Every colour in the environment has both. */
export const ThemedColor = z.strictObject({ light: Hex, dark: Hex });

/** Plain words a person reads. Bounded so no field becomes a wall of text. */
export const Words = (max: number) => z.string().min(1, 'Write something here').max(max, `At most ${max} characters`);

/** A sha256 digest in lower-case hex. */
export const Sha256 = z.string().regex(/^[a-f0-9]{64}$/);

/** Reference to a file or image held by a host. */
export const AssetRef = z.strictObject({ ref: Id, mediaType: z.string().min(3).max(120), name: Words(200).optional() });
export type AssetRef = z.infer<typeof AssetRef>;
