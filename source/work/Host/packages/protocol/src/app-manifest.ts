import { z } from 'zod';
import { SemVer } from './common.ts';
import { AppManifestV2 } from './desktop-bundles.ts';

import { AppManifestV1, shapes } from './app-declaration.ts';
export { AppManifestV1, AppHostRange, AppPlace } from './app-declaration.ts';
/** Migration boundary only; consumers should use AppManifestV1 instead. */
const StudioManifest = z.discriminatedUnion('kind', [
  shapes[0].extend({ minHostVersion: SemVer }),
  shapes[1].extend({ minHostVersion: SemVer }),
]);
const storage = { hostCopy: 'cache, never the saved copy' as const };
export type ManifestTranslation =
  | { ok: true; manifest: AppManifestV1; sourceDeclaration: unknown; fieldsWithoutV1Home: readonly string[] }
  | { ok: false; reason: 'manifest.studio_invalid' | 'manifest.bundle_invalid' | 'manifest.bundle_metadata_required' | 'manifest.v1_invalid'; details: string };

export function translateStudioManifest(input: unknown): ManifestTranslation {
  const source = StudioManifest.safeParse(input);
  if (!source.success) return { ok: false, reason: 'manifest.studio_invalid', details: source.error.message };
  const { minHostVersion, ...rest } = source.data;
  const result = AppManifestV1.safeParse({ ...rest, schemaVersion: 1, host: { min: minHostVersion }, storage });
  if (!result.success) return { ok: false, reason: 'manifest.v1_invalid', details: result.error.message };
  return { ok: true, manifest: result.data, sourceDeclaration: source.data, fieldsWithoutV1Home: [] };
}

/** Retain these signed installer fields with the original declaration; v1 is not an archive format. */
export const BUNDLE_FIELDS_WITHOUT_V1_HOME = [
  'manifestVersion', 'spec', 'id', 'version', 'publisher', 'description', 'cover',
  'settings', 'sidebar', 'dependencies',
] as const;
// No guessing kind, file handlers, tabs or navigation from the old sidebar boolean.
const BundleMetadata = z.discriminatedUnion('kind', [shapes[0].omit({ name: true, icon: true, services: true }),
  shapes[1].omit({ name: true, icon: true, services: true })]);
export type BundleManifestMetadata = z.infer<typeof BundleMetadata>;

export function translateDesktopBundleManifest(input: unknown, metadata?: unknown): ManifestTranslation {
  const source = AppManifestV2.safeParse(input);
  if (!source.success) return { ok: false, reason: 'manifest.bundle_invalid', details: source.error.message };
  const shape = BundleMetadata.safeParse(metadata);
  if (!shape.success) return { ok: false, reason: 'manifest.bundle_metadata_required', details: shape.error.message };
  const bundle = source.data;
  const services = new Map<string, string[]>();
  for (const permission of bundle.permissions) {
    const name = permission.split('.')[0]!;
    services.set(name, [...(services.get(name) ?? []), permission]);
  }
  const result = AppManifestV1.safeParse({ ...shape.data, schemaVersion: 1, name: bundle.name, icon: bundle.icon,
    host: { min: bundle.minHost }, storage, services: [...services].map(([name, permissions]) => ({ name, permissions })) });
  if (!result.success) return { ok: false, reason: 'manifest.v1_invalid', details: result.error.message };
  return { ok: true, manifest: result.data, sourceDeclaration: bundle, fieldsWithoutV1Home: BUNDLE_FIELDS_WITHOUT_V1_HOME };
}
