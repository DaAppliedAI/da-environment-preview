import { personSettingsProblem } from './settings-person.ts';
import { z } from 'zod';
import { Id, Key, Timestamp, Words } from './common.ts';
import { ProductOwner } from './components.ts';
import { Actor } from './identity.ts';

export const JsonValue = z.json();
export type JsonValue = z.infer<typeof JsonValue>;
export const LAB_SETTINGS_PAGES = ['account', 'personal', 'memory', 'knowledge', 'import', 'permissions', 'models', 'voice', 'where_it_runs', 'connections', 'computer', 'browser', 'installed', 'background', 'general', 'appearance', 'notifications', 'chats', 'shortcuts', 'storage', 'privacy', 'usage', 'places', 'organisation', 'make', 'about'] as const;
const productId = '[a-z][a-z0-9-]*(?:\\.[a-z][a-z0-9-]*)*';
export const SettingsPageId = z.union([z.enum(LAB_SETTINGS_PAGES), z.string().regex(new RegExp(`^${productId}:[a-z][a-z0-9_]*$`))]);
export type SettingsPageId = z.infer<typeof SettingsPageId>;
export const SettingId = z.string().regex(new RegExp(`^(?:${productId}:)?[a-z][a-z0-9_]*\\.[a-z][a-z0-9_]*$`), 'Use page.setting, with the product id and a colon for a product setting');
export const SettingScope = z.enum(['account', 'device', 'chat', 'place', 'connection']);
export type SettingScope = z.infer<typeof SettingScope>;
export const SettingAddress = z.strictObject({ kind: SettingScope, key: Id });
export type SettingAddress = z.infer<typeof SettingAddress>;
export const SettingControl = z.enum(['switch', 'choice', 'select', 'value', 'text', 'secret', 'key', 'list', 'table', 'action', 'destructive', 'meter', 'info']);
export type SettingControl = z.infer<typeof SettingControl>;
const SettingOwner = z.union([z.literal('lab'), ProductOwner]);
const protection = z.strictObject({ reason: Words(160) });
export const SettingsPageSpec = z.strictObject({ id: SettingsPageId, owner: SettingOwner, group: z.enum(['you', 'agent', 'app', 'applies']), label: Words(40), icon: z.string().min(1), required: z.boolean().optional(), desktopOnly: z.boolean().optional() });
export type SettingsPageSpec = z.infer<typeof SettingsPageSpec>;
const SettingShape = z.strictObject({
  id: SettingId, page: SettingsPageId, owner: SettingOwner, label: Words(80), hint: Words(160).optional(), control: SettingControl,
  holds: z.enum(['value', 'nothing']), scope: z.enum(['account', 'device', 'place', 'connection']), overridableAt: z.array(SettingScope).optional(),
  options: z.array(z.strictObject({ id: Key, label: Words(40), hint: Words(120).optional() })).optional(), default: JsonValue.optional(),
  lock: protection.optional(), personOnly: protection.optional(), rule: z.strictObject({ text: Words(160) }).optional(),
  required: z.boolean().optional(), requires: z.array(z.string().min(1)).optional(), status: z.enum(['works', 'built', 'drawn', 'new', 'later']),
  personLayer: z.enum(['style', 'detail', 'thinking', 'language', 'name', 'how', 'about']).optional(),
});
type SettingShape = z.infer<typeof SettingShape>;

/** A value is checked without echoing it: it may be private words or a credential reference. */
export function settingValueProblem(setting: SettingShape, value: JsonValue): string | undefined {
  const bad = (why: string) => `${setting.id}: ${why}`;
  if (setting.id === 'memory.never_keep' && (!Array.isArray(value) || !value.includes('credentials'))) return bad('credentials always stay on the Never keep list.');
  if (setting.options && !setting.options.some((o) => o.id === value)) return bad('choose one of its options.');
  switch (setting.control) {
    case 'switch': if (typeof value !== 'boolean') return bad('choose on or off.'); break;
    case 'text': case 'secret': case 'key': if (typeof value !== 'string') return bad('write text here.'); break;
    case 'choice': case 'select': if (typeof value !== 'string') return bad('choose an option.'); break;
    case 'list': if (!Array.isArray(value)) return bad('use a list of items.'); break;
    case 'table': if (!Array.isArray(value) && !(value && typeof value === 'object' && 'rows' in value && Array.isArray(value.rows) && 'default' in value)) return bad('use rows and their default, or a list of rows.'); break;
    case 'action': case 'destructive': case 'meter': case 'info': if (setting.holds === 'value') return bad('this row keeps nothing in Settings.');
  }
  return undefined;
}
const rank: Record<SettingScope, number> = { account: 0, place: 1, connection: 1, device: 2, chat: 3 };
export function settingScopeProblems(setting: SettingShape): string[] {
  const scopes = [setting.scope, ...(setting.overridableAt ?? [])];
  const problems: string[] = [];
  if (scopes.includes('place') && scopes.includes('connection')) problems.push(`${setting.id}: use either a place or a connection, never both.`);
  if (setting.holds === 'nothing' && (setting.scope !== 'account' || (setting.overridableAt?.length ?? 0) > 0)) problems.push(`${setting.id}: a row kept elsewhere has an account home and no overrides.`);
  if (new Set(scopes).size !== scopes.length || setting.overridableAt?.some((s) => rank[s] <= rank[setting.scope])) problems.push(`${setting.id}: overrides must be distinct, narrower scopes.`);
  return problems;
}
export const SettingSpec = SettingShape.superRefine((s, ctx) => {
  for (const message of settingScopeProblems(s)) ctx.addIssue({ code: 'custom', message });
  if (s.options && (s.options.length === 0 || new Set(s.options.map((o) => o.id)).size !== s.options.length)) ctx.addIssue({ code: 'custom', message: `${s.id}: options have distinct ids and are not empty.` });
  if (s.default !== undefined && s.holds === 'value') {
    const message = settingValueProblem(s, s.default);
    if (message) ctx.addIssue({ code: 'custom', message, path: ['default'] });
  }
});
export type SettingSpec = z.infer<typeof SettingSpec>;
export const SettingsCatalog = z.strictObject({ pages: z.array(SettingsPageSpec), settings: z.array(SettingSpec) });
export type SettingsCatalog = z.infer<typeof SettingsCatalog>;
export const ProductSettings = z.strictObject({
  rephrase: z.array(z.strictObject({ id: z.string(), label: Words(80).optional(), hint: Words(160).optional(), options: z.record(Key, Words(40)).optional() })).default([]),
  defaults: z.array(z.strictObject({ id: SettingId, value: JsonValue })).default([]),
  narrow: z.array(z.strictObject({ id: SettingId, options: z.array(Key) })).default([]),
  hide: z.array(z.string()).default([]),
  add: z.strictObject({ pages: z.array(SettingsPageSpec).default([]), settings: z.array(SettingSpec).default([]) }).default({ pages: [], settings: [] }),
});
export type ProductSettings = z.infer<typeof ProductSettings>;
export type SettingsProduct = { id: string; settings: ProductSettings };
export type SettingsProblem = { path: string; problem: string };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A product declares changes. None of them can remove a lab protection or take another owner's id. */
export function settingsProblems(product: SettingsProduct, catalog: SettingsCatalog): SettingsProblem[] {
  const out: SettingsProblem[] = [];
  const issue = (path: string, problem: string) => out.push({ path: `settings.${path}`, problem });
  const p = product.settings;
  const pages = [...catalog.pages, ...p.add.pages];
  const settings = [...catalog.settings, ...p.add.settings];
  const known = new Map([...pages, ...settings].map((s) => [s.id, s]));
  const rows = new Map(settings.map((s) => [s.id, s]));
  const added = new Set([...catalog.pages, ...catalog.settings].map((s) => s.id));
  for (const kind of ['pages', 'settings'] as const) p.add[kind].forEach((s, i) => {
    if (s.owner !== `product:${product.id}`) issue(`add.${kind}.${i}.owner`, `${s.id}: its owner must be product:${product.id}.`);
    if (!s.id.startsWith(`${product.id}:`)) issue(`add.${kind}.${i}.id`, `${s.id}: a product id starts with ${product.id}: and cannot reuse a lab id.`);
    if (added.has(s.id)) issue(`add.${kind}.${i}.id`, `${s.id}: this id is already in use.`);
    added.add(s.id);
  });
  settings.forEach((s, i) => {
    for (const problem of settingScopeProblems(s)) issue(`catalog.${i}`, problem);
    if (!pages.some((page) => page.id === s.page)) issue(`catalog.${i}.page`, `${s.id}: page ${s.page} does not exist.`);
  });
  p.hide.forEach((id, i) => {
    const row = known.get(id);
    if (!row) issue(`hide.${i}`, `${id}: this page or setting does not exist.`);
    else if (row.required || settings.some((s) => s.page === id && s.required)) issue(`hide.${i}`, `${id}: a required page or setting cannot be hidden.`);
  });
  p.rephrase.forEach((r, i) => {
    const row = known.get(r.id);
    if (!row) issue(`rephrase.${i}`, `${r.id}: this page or setting does not exist.`);
    if (r.label && !rows.has(r.id) && r.label.length > 40) issue(`rephrase.${i}.label`, `${r.id}: a page label is at most 40 characters.`);
    for (const id of Object.keys(r.options ?? {})) if (!rows.get(r.id)?.options?.some((o) => o.id === id)) issue(`rephrase.${i}.options`, `${r.id}: option ${id} does not exist.`);
    if (r.hint && !rows.has(r.id)) issue(`rephrase.${i}.hint`, `${r.id}: a page has no hint.`);
  });
  for (const kind of ['defaults', 'narrow', 'rephrase'] as const) {
    const seen = new Set<string>();
    p[kind].forEach((r, i) => { if (seen.has(r.id)) issue(`${kind}.${i}`, `${r.id}: declare this change only once.`); seen.add(r.id); });
  }
  p.defaults.forEach((d, i) => {
    const s = rows.get(d.id);
    if (!s) return issue(`defaults.${i}`, `${d.id}: this setting does not exist.`);
    if (s.holds === 'nothing') issue(`defaults.${i}`, `${d.id}: this row keeps nothing in Settings.`);
    if (s.lock || (s.personOnly && !same(s.default, d.value))) issue(`defaults.${i}`, `${d.id}: ${s.lock?.reason ?? s.personOnly?.reason}`);
    const problem = settingValueProblem(s, d.value);
    if (problem) issue(`defaults.${i}`, problem);
  });
  p.narrow.forEach((n, i) => {
    const s = rows.get(n.id);
    if (!s) return issue(`narrow.${i}`, `${n.id}: this setting does not exist.`);
    if (!s.options || n.options.length === 0 || new Set(n.options).size !== n.options.length || n.options.some((id) => !s.options!.some((o) => o.id === id))) issue(`narrow.${i}`, `${n.id}: keep at least one distinct option this setting has.`);
    const value = p.defaults.find((d) => d.id === n.id)?.value ?? s.default;
    if (value !== undefined && !n.options.includes(String(value))) issue(`narrow.${i}`, `${n.id}: its default must remain among its options.`);
  });
  const personal = settings.map((s) => {
    const words = p.rephrase.find((r) => r.id === s.id);
    return { ...s, options: s.options?.map((o) => ({ ...o, label: words?.options && Object.hasOwn(words.options, o.id) ? words.options[o.id]! : o.label })) };
  });
  const budget = personSettingsProblem({ settings: personal }, Object.fromEntries(p.defaults.map((d) => [d.id, d.value])));
  if (budget) issue('defaults', `${personal.filter((s) => s.personLayer).map((s) => s.id).join(', ')}: ${budget}`);
  return out;
}

export const SettingValue = z.strictObject({ id: SettingId, value: JsonValue, scope: SettingAddress, by: Actor, at: Timestamp, version: z.number().int().positive().optional() });
export type SettingValue = z.infer<typeof SettingValue>;
