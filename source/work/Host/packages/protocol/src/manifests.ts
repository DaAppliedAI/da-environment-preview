import { DeliverySpec } from './deliveries.ts';
import { STARTER_SETTINGS } from './settings-catalog.ts';
import { ProductSettings, settingsProblems } from './settings.ts';
import { z } from 'zod';
import { AssetRef, Id, JsonSchema, Key, Namespace, SemVer, Sha256, Words } from './common.ts';
import { LAB_PUBLISHER, Maintainer } from './artifacts.ts';
import { Effect, Level } from './effects.ts';
import { ContextPackFormat, PlaceTypeSpec } from './context.ts';
import { ComponentSpec, ScreenSpec } from './components.ts';
import { Capability, ToolSpec } from './tools.ts';
import { ProductTheme } from './theme.ts';
import { PROMPT_BUDGET_BYTES, ProductPrompt, utf8Bytes } from './prompts.ts';

/** "Da" + a capital letter marks the lab's own flagship apps and products. Only the lab may use it. */
export const RESERVED_NAME = /^Da[A-Z]/;
const reservedNameOk = (m: { name: string; publisher: string }) => !RESERVED_NAME.test(m.name) || m.publisher === LAB_PUBLISHER;
const reservedNameIssue = { message: 'Names starting with "Da" are reserved for the lab', path: ['name'] };

const Base = {
  id: Namespace,
  name: Words(40),
  version: SemVer,
  publisher: Id,
  maintainers: z.array(Maintainer).min(1).max(20),
  /** One line. Longer text goes in `description` and is shown behind "more". */
  summary: Words(120),
  description: Words(4000).optional(),
  icon: AssetRef.optional(),
};

/**
 * What a declarative action does when it runs: an operation on one of the app's own collections, or a connector capability by id.
 * Coded apps run their own actions and have no bindings.
 */
export const ActionBinding = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('storage'), op: z.enum(['create', 'update', 'delete', 'list']), collection: Key }),
  z.strictObject({ kind: z.literal('capability'), capability: Namespace }),
]);
export type ActionBinding = z.infer<typeof ActionBinding>;

/** The effect each storage operation has. An action's declared effect must match, so the person's permission is the real one. */
export const STORAGE_EFFECT = { create: 'write', update: 'write', delete: 'write', list: 'read' } as const satisfies Record<'create' | 'update' | 'delete' | 'list', z.infer<typeof Effect>>;

/** An app's action. It is a tool: the agent can call it, and the person can trigger it from a screen. */
export const ActionSpec = z.strictObject({
  tool: ToolSpec,
  scopes: z.array(z.enum(['personal', 'place', 'shared', 'organization'])).min(1),
  binding: ActionBinding.optional(),
});
export type ActionSpec = z.infer<typeof ActionSpec>;

/** Every way an app's actions and jobs can be wired wrongly, as plain problems. Empty means the wiring is sound. */
export function actionProblems(m: {
  runtime: 'declarative' | 'coded';
  actions: ReadonlyArray<ActionSpec>;
  jobs: ReadonlyArray<{ action: string }>;
  storage?: { collections: ReadonlyArray<{ name: string }> } | undefined;
}): Array<{ path: string; problem: string }> {
  const problems: Array<{ path: string; problem: string }> = [];
  const names = new Set<string>();
  const collections = new Set(m.storage?.collections.map((c) => c.name) ?? []);
  m.actions.forEach((a, i) => {
    const name = a.tool.name;
    if (names.has(name)) problems.push({ path: `actions.${i}.tool.name`, problem: `Another action already uses the name ${name}` });
    names.add(name);
    if (m.runtime === 'coded') {
      if (a.binding) problems.push({ path: `actions.${i}.binding`, problem: 'A coded app runs its own actions; it has no bindings' });
      return;
    }
    if (!a.binding) return void problems.push({ path: `actions.${i}.binding`, problem: `${name} has no binding: say which collection or capability it uses` });
    if (a.binding.kind === 'storage') {
      if (!collections.has(a.binding.collection)) problems.push({ path: `actions.${i}.binding.collection`, problem: `The app declares no collection ${a.binding.collection}` });
      const effect = STORAGE_EFFECT[a.binding.op];
      if (a.tool.effect !== effect) problems.push({ path: `actions.${i}.tool.effect`, problem: `${name} ${a.binding.op === 'list' ? 'reads' : 'changes'} storage, so its effect is ${effect}` });
    }
  });
  m.jobs.forEach((j, i) => {
    if (!names.has(j.action)) problems.push({ path: `jobs.${i}.action`, problem: `The app has no action ${j.action}` });
  });
  return problems;
}

/** Background work an app or product runs on a schedule or a trigger, with its own limited access. */
export const JobSpec = z.strictObject({
  id: Key,
  label: Words(80),
  trigger: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('interval'), everyMinutes: z.number().int().min(5) }),
    z.strictObject({ kind: z.literal('daily'), at: z.string().regex(/^\d{2}:\d{2}$/) }),
    z.strictObject({ kind: z.literal('event'), on: z.string().min(1).max(120) }),
  ]),
  action: Id,
  agentProfile: Key.optional(),
});
export type JobSpec = z.infer<typeof JobSpec>;

/** Generic preview types. An app picks one; the shell draws it from data. No preview type names a particular app. */
export const PreviewKind = z.enum(['table', 'pages', 'slides', 'cards', 'questions', 'list']);

export const AppManifest = z
  .strictObject({
    kind: z.literal('app'),
    deliveries: z.array(DeliverySpec).max(50).optional(),
    ...Base,
    runtime: z.enum(['declarative', 'coded']),
    screens: z.array(ScreenSpec).max(50).optional(),
    /** For coded apps: the entry the App Kit loads in isolation. */
    entry: z.string().min(1).max(300).optional(),
    actions: z.array(ActionSpec).max(64).default([]),
    jobs: z.array(JobSpec).max(16).default([]),
    storage: z.strictObject({ collections: z.array(z.strictObject({ name: Key, schema: JsonSchema })).max(32) }).optional(),
    /** The effects this app needs. Its actions may not exceed them. */
    effects: z.array(Effect).min(1),
    preview: PreviewKind.optional(),
  })
  .refine((m) => m.runtime !== 'declarative' || (m.screens?.length ?? 0) > 0, { message: 'A declarative app has screens', path: ['screens'] })
  .refine((m) => m.runtime !== 'coded' || m.entry !== undefined, { message: 'A coded app has an entry', path: ['entry'] })
  .refine((m) => m.actions.every((a) => m.effects.includes(a.tool.effect)), { message: 'An action uses an effect the app did not declare', path: ['actions'] })
  .superRefine((m, ctx) => {
    for (const [i, rule] of (m.deliveries ?? []).entries()) if (rule.owner.kind !== 'app' || rule.owner.id !== m.id) ctx.addIssue({ code: 'custom', message: 'An app delivery names that app as its owner', path: ['deliveries', i, 'owner'] });
    for (const p of actionProblems(m)) ctx.addIssue({ code: 'custom', message: p.problem, path: p.path.split('.').map((k) => (/^\d+$/.test(k) ? Number(k) : k)) });
  })
  .refine(reservedNameOk, reservedNameIssue);
export type AppManifest = z.infer<typeof AppManifest>;

/** Access to one outside source. Sign-in happens on the source's own page; the credential stays on the device unless the person opts into cloud execution. */
export const ConnectorManifest = z
  .strictObject({
    kind: z.literal('connector'),
    ...Base,
    source: z.strictObject({ name: Words(80), vendor: Words(80).optional(), website: z.string().url().optional() }),
    auth: z.strictObject({
      method: z.enum(['oauth', 'mcp_oauth', 'api_key', 'session', 'device_keychain', 'none']),
      /** OAuth always opens the system browser, never an embedded window. */
      signInSurface: z.literal('system_browser').optional(),
      custody: z.enum(['device', 'cloud_opt_in']).default('device'),
    }),
    capabilities: z.array(Capability).min(1).max(128),
    /** Set when this connector is for one institution's instance of a platform (a university's learning system). */
    institution: z.strictObject({ id: Id, name: Words(120), origin: z.string().url() }).optional(),
  })
  .superRefine((m, ctx) => {
    const seen = new Set<string>();
    m.capabilities.forEach((c, i) => {
      if (!c.id.startsWith(`${m.id}.`)) ctx.addIssue({ code: 'custom', message: `Capability ids sit inside their connector id, e.g. ${m.id}.list`, path: ['capabilities', i, 'id'] });
      if (seen.has(c.id)) ctx.addIssue({ code: 'custom', message: 'Capability ids are unique within a connector', path: ['capabilities', i, 'id'] });
      seen.add(c.id);
    });
  })
  .refine((m) => !['oauth', 'mcp_oauth'].includes(m.auth.method) || m.auth.signInSurface === 'system_browser', {
    message: 'OAuth sign-in opens the system browser',
    path: ['auth', 'signInSurface'],
  })
  .refine(reservedNameOk, reservedNameIssue);
export type ConnectorManifest = z.infer<typeof ConnectorManifest>;

/** Words that teach the agent. A skill is words, not access: it grants no tools and reaches nothing by itself. */
export const SkillManifest = z
  .strictObject({
    kind: z.literal('skill'),
    ...Base,
    load: z.enum(['always', 'on_demand']).default('always'),
    instructions: z.string().min(1).max(24_000),
    notes: z.array(z.strictObject({ name: z.string().min(1).max(120), sha256: Sha256 })).max(16).default([]),
    /** Connectors or apps it works best with. Listing them grants nothing. */
    uses: z.array(Namespace).max(10).default([]),
    done: z.array(Words(300)).max(20).optional(),
  })
  .refine((m) => utf8Bytes(m.instructions) <= PROMPT_BUDGET_BYTES.skill, { message: `A skill's instructions are at most ${PROMPT_BUDGET_BYTES.skill} bytes`, path: ['instructions'] })
  .refine(reservedNameOk, reservedNameIssue);
export type SkillManifest = z.infer<typeof SkillManifest>;

/** Shared material someone keeps current for others, in a format a product declares. */
export const ContextPackManifest = z
  .strictObject({
    kind: z.literal('context_pack'),
    ...Base,
    format: z.strictObject({ id: Namespace, version: SemVer }),
    edition: Words(60),
    data: AssetRef,
  })
  .refine(reservedNameOk, reservedNameIssue);
export type ContextPackManifest = z.infer<typeof ContextPackManifest>;

/** A role the agent works in, with its own access ("Preparing your files" can't see your chats or send anything). */
export const AgentProfile = z.strictObject({
  id: Key,
  label: Words(60),
  /** What it can see, item by item: "The files in this project". */
  canSee: z.array(Words(120)).min(1).max(8),
  /** What it can't do, item by item: "Send anything". */
  cannot: z.array(Words(120)).max(8),
  effects: z.partialRecord(Effect, Level),
  /** The id of an agent-layer prompt in the same product. */
  instructions: Key,
});
export type AgentProfile = z.infer<typeof AgentProfile>;

/** Every way a product's declarations can point at nothing or clash, as plain problems. Empty means the wiring is sound. */
export function productProblems(p: {
  id: string;
  components: ReadonlyArray<{ name: string; owner: string }>;
  screens: ReadonlyArray<{ id: string }>;
  modulePages: ReadonlyArray<{ id: string }>;
  placeTypes: ReadonlyArray<{ id: string; pages: ReadonlyArray<{ id: string; kind: 'declarative' | 'module'; screen: string }> }>;
  prompts: ReadonlyArray<{ id: string; layer: 'product' | 'agent' | 'kind'; placeType?: string | undefined }>;
  agentProfiles: ReadonlyArray<{ id: string; instructions: string }>;
}): Array<{ path: string; problem: string }> {
  const problems: Array<{ path: string; problem: string }> = [];
  const unique = (items: ReadonlyArray<{ id: string }>, path: string, what: string) => {
    const seen = new Set<string>();
    items.forEach((item, i) => {
      if (seen.has(item.id)) problems.push({ path: `${path}.${i}.id`, problem: `Another ${what} already uses the id ${item.id}` });
      seen.add(item.id);
    });
  };
  unique(p.screens, 'screens', 'screen');
  unique(p.modulePages, 'modulePages', 'module page');
  unique(p.placeTypes, 'placeTypes', 'place type');
  unique(p.prompts, 'prompts', 'prompt');
  unique(p.agentProfiles, 'agentProfiles', 'agent profile');
  const names = new Set<string>();
  p.components.forEach((c, i) => {
    if (c.owner !== `product:${p.id}`) problems.push({ path: `components.${i}.owner`, problem: `A product adds only components it owns: the owner is product:${p.id}` });
    if (names.has(c.name)) problems.push({ path: `components.${i}.name`, problem: `Another component already uses the name ${c.name}` });
    names.add(c.name);
  });
  const screens = new Set(p.screens.map((s) => s.id));
  const modulePages = new Set(p.modulePages.map((m) => m.id));
  const placeTypes = new Set(p.placeTypes.map((t) => t.id));
  p.placeTypes.forEach((t, i) =>
    t.pages.forEach((page, j) => {
      const known = page.kind === 'declarative' ? screens : modulePages;
      if (!known.has(page.screen)) {
        problems.push({ path: `placeTypes.${i}.pages.${j}.screen`, problem: `The page ${page.id} shows ${page.screen}, which the product doesn't declare as a ${page.kind === 'declarative' ? 'screen' : 'module page'}` });
      }
    }),
  );
  const kinds = new Set<string>();
  p.prompts.forEach((prompt, i) => {
    if (prompt.layer === 'product' && p.prompts.findIndex((q) => q.layer === 'product') !== i) problems.push({ path: `prompts.${i}.layer`, problem: 'A product has one product layer' });
    if (prompt.layer !== 'kind' || !prompt.placeType) return;
    if (!placeTypes.has(prompt.placeType)) problems.push({ path: `prompts.${i}.placeType`, problem: `The product declares no place type ${prompt.placeType}` });
    if (kinds.has(prompt.placeType)) problems.push({ path: `prompts.${i}.placeType`, problem: `The place type ${prompt.placeType} already has a kind layer` });
    kinds.add(prompt.placeType);
  });
  p.agentProfiles.forEach((profile, i) => {
    const prompt = p.prompts.find((q) => q.id === profile.instructions);
    if (!prompt) problems.push({ path: `agentProfiles.${i}.instructions`, problem: `The product declares no prompt ${profile.instructions}` });
    else if (prompt.layer !== 'agent') problems.push({ path: `agentProfiles.${i}.instructions`, problem: `${profile.instructions} is a ${prompt.layer} layer; a profile's instructions are an agent layer` });
  });
  return problems;
}

/** A product: a branded distribution of the environment. It declares; it never edits the core. */
export const ProductManifest = z
  .strictObject({
    kind: z.literal('product'),
    deliveries: z.array(DeliverySpec).max(50).optional(),
    ...Base,
    settings: ProductSettings.default(() => ProductSettings.parse({})),
    theme: ProductTheme,
    mark: AssetRef,
    words: z.strictObject({ agentName: Words(40), composerPlaceholder: Words(80), homeGreeting: Words(80) }),
    placeTypes: z.array(PlaceTypeSpec).max(4).default([]),
    /** Declarative screens its place pages show. */
    screens: z.array(ScreenSpec).max(50).default([]),
    /** Pages a product module draws with its own code (privilege layer 5). Declared so a place page can't point at nothing. */
    modulePages: z.array(z.strictObject({ id: Key, label: Words(40) })).max(20).default([]),
    /** Its prompt layers: at most one product layer, agent layers for its profiles, one kind layer per place type. */
    prompts: z.array(ProductPrompt).max(20).default([]),
    vocabularies: z.array(z.strictObject({ namespace: Namespace, version: SemVer })).max(10).default([]),
    contextPackFormats: z.array(ContextPackFormat).max(10).default([]),
    /** Components a product module adds to the catalog, owned by the product. */
    components: z.array(ComponentSpec).max(100).default([]),
    agentProfiles: z.array(AgentProfile).max(10).default([]),
    /** Curated catalog sections ("Picked for…"). */
    curation: z.array(z.strictObject({ id: Key, title: Words(80), artifacts: z.array(Namespace).max(30) })).max(20).default([]),
  })
  .superRefine((p, ctx) => {
    for (const [i, rule] of (p.deliveries ?? []).entries()) if (rule.owner.kind !== 'product' || rule.owner.id !== p.id) ctx.addIssue({ code: 'custom', message: 'A product delivery names that product as its owner', path: ['deliveries', i, 'owner'] });
    for (const problem of settingsProblems(p, STARTER_SETTINGS)) ctx.addIssue({ code: 'custom', message: problem.problem, path: problem.path.split('.').map((k) => (/^\d+$/.test(k) ? Number(k) : k)) });
    for (const problem of productProblems(p)) ctx.addIssue({ code: 'custom', message: problem.problem, path: problem.path.split('.').map((k) => (/^\d+$/.test(k) ? Number(k) : k)) });
  })
  .refine(reservedNameOk, reservedNameIssue);
export type ProductManifest = z.infer<typeof ProductManifest>;

export const Manifest = z.union([AppManifest, ConnectorManifest, SkillManifest, ContextPackManifest, ProductManifest]);
export type Manifest = z.infer<typeof Manifest>;
