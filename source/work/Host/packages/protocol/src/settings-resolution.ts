import { z } from 'zod';
import { HarnessError } from './errors.ts';
import { PermissionSettings, Preset, levelFor, type Effect, type Level } from './effects.ts';
import { settingsProblems, settingValueProblem, type SettingAddress, type SettingsCatalog, type SettingsProduct, type SettingSpec, type SettingValue } from './settings.ts';

/** A refused settings change carries the same owned error on every host, without the private value. */
export class SettingsError extends Error {
  readonly error: HarnessError;
  constructor(message: string, code = 'host.settings_refused') {
    super(message.slice(0, 2000));
    this.name = 'SettingsError';
    this.error = HarnessError.parse({ owner: 'host', code, retry: 'after_user', message: message.slice(0, 2000), userMessage: message.slice(0, 400), traceId: 'settings', spanId: 'settings' });
  }
}

/** A fresh catalog: product words, options, defaults and additions, with lab protections kept intact. */
export function applyProductSettings(catalog: SettingsCatalog, product?: SettingsProduct): SettingsCatalog {
  if (!product) return structuredClone(catalog);
  const problems = settingsProblems(product, catalog);
  if (problems.length > 0) throw new SettingsError(problems.map((p) => p.problem).join(' ').slice(0, 1800));
  const p = product.settings;
  const pages = structuredClone([...catalog.pages, ...p.add.pages]);
  const settings = structuredClone([...catalog.settings, ...p.add.settings]);
  for (const page of pages) {
    const words = p.rephrase.find((r) => r.id === page.id);
    if (words?.label) page.label = words.label;
  }
  for (const row of settings) {
    const words = p.rephrase.find((r) => r.id === row.id);
    const fallback = p.defaults.find((d) => d.id === row.id);
    const narrow = p.narrow.find((n) => n.id === row.id);
    if (words?.label) row.label = words.label;
    if (words?.hint) row.hint = words.hint;
    if (row.options) row.options = row.options.filter((o) => !narrow || narrow.options.includes(o.id)).map((o) => ({ ...o, label: words?.options && Object.hasOwn(words.options, o.id) ? words.options[o.id]! : o.label }));
    if (fallback) row.default = structuredClone(fallback.value);
  }
  return { pages, settings };
}

export const ResolvedSetting = z.strictObject({ value: z.json().optional(), from: z.enum(['lab', 'product', 'organization', 'person', 'device', 'chat', 'place', 'connection']), locked: z.boolean() });
export type ResolvedSetting = z.infer<typeof ResolvedSetting>;
export type ResolvedSettings = Record<string, ResolvedSetting>;
export interface SettingsAt { personId: string; deviceId?: string; threadId?: string; placeId?: string; connectionId?: string }

export function settingAllowsScope(setting: SettingSpec, scope: SettingAddress['kind']): boolean {
  return setting.scope === scope || (setting.overridableAt?.includes(scope) ?? false);
}
const addressKey = (at: SettingsAt, kind: SettingAddress['kind']) => ({ account: at.personId, device: at.deviceId, chat: at.threadId, place: at.placeId, connection: at.connectionId })[kind];
const origin = { account: 'person', device: 'device', chat: 'chat', place: 'place', connection: 'connection' } as const;

/** Narrower matching scopes win. A stale row outside the current catalog or product's options is never used. */
export function resolveSettings(input: { catalog: SettingsCatalog; product?: SettingsProduct; organization?: PermissionSettings; values: readonly SettingValue[]; at: SettingsAt }): ResolvedSettings {
  const catalog = applyProductSettings(input.catalog, input.product);
  const out: ResolvedSettings = {};
  for (const row of catalog.settings) {
    let resolved: ResolvedSetting = { value: structuredClone(row.default), from: input.product?.settings.defaults.some((d) => d.id === row.id) ? 'product' : 'lab', locked: !!row.lock };
    if (!row.lock && row.holds === 'value') for (const kind of ['account', 'place', 'connection', 'device', 'chat'] as const) {
      if (!settingAllowsScope(row, kind)) continue;
      const key = addressKey(input.at, kind);
      if (!key) continue;
      const matches = input.values.filter((v) => v.id === row.id && v.scope.kind === kind && v.scope.key === key && (!row.personOnly || v.by.kind === 'person') && !settingValueProblem(row, v.value));
      const value = matches.sort((a, b) => (b.version ?? 0) - (a.version ?? 0) || b.at - a.at)[0];
      if (value) resolved = { value: structuredClone(value.value), from: origin[kind], locked: false };
    }
    out[row.id] = resolved;
  }
  // The preset is a choice; the effect rows show its effective levels, including an organization's stricter floor.
  // PermissionSettings remains the authority for execution. This is its settings-page projection, not a second store.
  const preset = Preset.safeParse(String(out['permissions.default_access']?.value).replaceAll('-', '_'));
  if (preset.success) {
    const requested = PermissionSettings.parse({ preset: preset.data });
    const effects: Array<[string, Effect]> = [['permissions.changing', 'write'], ['permissions.running_code', 'execute'], ['permissions.sending', 'send'], ['permissions.paying', 'spend']];
    const ranks: Record<Level, number> = { off: 0, ask: 1, allow: 2 };
    for (const [id, effect] of effects) {
      const row = out[id];
      if (!row) continue;
      const explicit = input.values.some((v) => v.id === id && v.scope.key === addressKey(input.at, v.scope.kind));
      if (!explicit && !input.product?.settings.defaults.some((d) => d.id === id) && !row.locked) { row.value = levelFor(requested, effect); row.from = out['permissions.default_access']!.from; }
      if (input.organization) {
        const floor = levelFor(input.organization, effect);
        if (ranks[floor] < ranks[row.value as Level]) { row.value = floor; row.from = 'organization'; }
      }
    }
  }
  return out;
}

/** Pages without working rows stay out of the ordinary surface. Full design is for a gallery. */
export function visibleSettings(input: { catalog: SettingsCatalog; product?: SettingsProduct; hostCapabilities: readonly string[]; fullDesign?: boolean }): SettingsCatalog {
  const applied = applyProductSettings(input.catalog, input.product);
  const hidden = new Set(input.product?.settings.hide ?? []);
  const capabilities = new Set(input.hostCapabilities);
  const settings = applied.settings.filter((s) => !hidden.has(s.id) && !hidden.has(s.page) && (input.fullDesign || s.status === 'works' || s.status === 'built') && (s.requires ?? []).every((r) => capabilities.has(r)));
  const pages = applied.pages.filter((p) => !hidden.has(p.id) && (input.fullDesign || settings.some((s) => s.page === p.id)));
  return { pages, settings };
}
