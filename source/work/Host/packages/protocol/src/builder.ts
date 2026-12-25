import { z } from 'zod';
import { Id, Key, Namespace, SemVer, Sha256, Timestamp, Words } from './common.ts';
import { Actor, Scope } from './identity.ts';
import { Effect } from './effects.ts';
import { HarnessError } from './errors.ts';
import { Binding } from './components.ts';

export const DRAFT_SAMPLE_BYTES = 100_000;
export const DRAFT_MANIFEST_BYTES = 256_000;
const jsonBytes = (value: unknown): number => {
  try { const text = JSON.stringify(value); return text === undefined ? Infinity : new TextEncoder().encode(text).length; }
  catch { return Infinity; }
};
export const DraftSample = z.record(Key, z.array(z.unknown()).max(50))
  .refine((s) => Object.keys(s).length <= 32, 'Sample data has at most 32 collections')
  .refine((s) => jsonBytes(s) <= DRAFT_SAMPLE_BYTES, 'Sample data is at most 100 KB in all');
export type DraftSample = z.infer<typeof DraftSample>;
const Manifest = z.unknown().refine((m) => jsonBytes(m) <= DRAFT_MANIFEST_BYTES, 'A draft manifest must be JSON data of at most 256 KB');
export const DraftBase = z.strictObject({ appId: Namespace, version: SemVer });
export const DraftCreate = z.strictObject({ appId: Namespace, manifest: Manifest, sample: DraftSample.default({}), personId: Id, threadId: Id, basedOn: DraftBase.optional() });
export type DraftCreate = z.infer<typeof DraftCreate>;
export const AppDraft = DraftCreate.extend({ draftId: Id, revision: z.number().int().min(1), status: z.enum(['drafting', 'installed', 'discarded']), createdAt: Timestamp, updatedAt: Timestamp });
export type AppDraft = z.infer<typeof AppDraft>;
export const DraftChange = z.strictObject({ manifest: Manifest.optional(), sample: DraftSample.optional(), status: z.enum(['drafting', 'installed', 'discarded']).optional() })
  .refine((c) => Object.keys(c).length > 0, 'Say what changes in this revision');
export type DraftChange = z.infer<typeof DraftChange>;
export const DraftProblem = z.strictObject({ path: z.string().min(1).max(500), problem: Words(300) });
export const DraftActionResult = z.strictObject({ name: Id, state: z.enum(['pass', 'problem']), tried: z.boolean(), summary: Words(300), problems: z.array(DraftProblem).max(100) });
export const DraftCheck = z.strictObject({
  draftId: Id, revision: z.number().int().min(1), at: Timestamp,
  items: z.array(z.strictObject({ id: z.enum(['manifest', 'screens', 'actions', 'permissions']), state: z.enum(['pass', 'problem']), problems: z.array(DraftProblem).max(1000) })).length(4),
  actions: z.array(DraftActionResult).max(64), passed: z.boolean(),
}).refine((c) => new Set(c.items.map((i) => i.id)).size === 4, 'Each of the four checks appears once')
  .refine((c) => c.items.every((i) => (i.state === 'pass') === (i.problems.length === 0)), 'A passing check has no problems')
  .refine((c) => c.passed === (c.items.every((i) => i.state === 'pass') && c.actions.every((a) => a.state === 'pass')), 'The result agrees with all four checks');
export type DraftCheck = z.infer<typeof DraftCheck>;
export const AccessSummary = z.strictObject({
  reads: z.number().int().nonnegative(), changes: z.number().int().nonnegative(), sends: z.number().int().nonnegative(), spends: z.number().int().nonnegative(), runs: z.number().int().nonnegative(),
  lines: z.array(z.strictObject({ effect: Effect, what: Words(200) })).max(1000), never: z.array(Words(200)).max(10), hash: Sha256,
});
export type AccessSummary = z.infer<typeof AccessSummary>;
export const InstallRequest = z.strictObject({ draftId: Id, revision: z.number().int().min(1), accessHash: Sha256, where: Scope });
export type InstallRequest = z.infer<typeof InstallRequest>;
export const InstallConsent = InstallRequest.extend({ by: Actor.refine((a) => a.kind === 'person', 'Only the person can agree to install'), at: Timestamp });
export type InstallConsent = z.infer<typeof InstallConsent>;
export const DraftMode = z.enum(['sample', 'yours']);
export const DraftDataRequest = z.strictObject({ binding: Binding, mode: DraftMode });
export const DraftActionRequest = z.strictObject({ input: z.unknown(), mode: DraftMode.default('sample') });
export const DraftInstallRequest = InstallRequest.omit({ draftId: true }).extend({ confirmed: z.literal(true) });
export const DraftDataResult = z.union([
  z.strictObject({ items: z.array(z.record(z.string(), z.unknown())), total: z.number().int().nonnegative(), next: z.union([z.strictObject({ cursor: z.string() }), z.strictObject({ done: z.literal(true) })]) }),
  z.strictObject({ described: Words(300), tried: z.literal(false) }),
  z.strictObject({ error: HarnessError }),
]);
export type DraftDataResult = z.infer<typeof DraftDataResult>;
export const DraftDryRun = z.strictObject({ effect: Effect, what: Words(300), tried: z.literal(false) });
export const JsonPatch = z.array(z.discriminatedUnion('op', [
  z.strictObject({ op: z.enum(['add', 'replace', 'test']), path: z.string().max(1000), value: z.unknown() }),
  z.strictObject({ op: z.literal('remove'), path: z.string().max(1000) }),
  z.strictObject({ op: z.enum(['move', 'copy']), path: z.string().max(1000), from: z.string().max(1000) }),
])).min(1).max(100);
export type JsonPatch = z.infer<typeof JsonPatch>;

/** The same owned refusal crosses memory, durable storage, tools and server routes. */
export class BuilderError extends Error {
  readonly error: HarnessError;
  constructor(message: string, code = 'host.invalid_draft', fields?: Array<{ path: string; problem: string }>) {
    super(message);
    this.error = HarnessError.parse({ owner: code.split('.')[0], code, message: message.slice(0, 2000), retry: 'after_fix', traceId: 'builder', spanId: 'draft', ...(fields ? { fields: fields.slice(0, 50).map((f) => ({ path: f.path.slice(0, 200), problem: f.problem.slice(0, 300) })) } : {}) });
  }
}

export function ownedDraft(draft: AppDraft | undefined, personId: string): AppDraft {
  if (!draft || !personId || draft.personId !== personId) throw new BuilderError('This draft is not available to this person.', 'user.draft_access');
  return AppDraft.parse(structuredClone(draft));
}
export function changedDraft(current: AppDraft, change: DraftChange, expectedRevision: number, now: number): AppDraft {
  if (current.revision !== expectedRevision) throw new BuilderError('The draft changed. Read its latest revision before changing it.', 'user.draft_revision');
  if (current.status === 'discarded') throw new BuilderError('This draft was discarded. Start a new draft.');
  const parsed = parseBuilder(DraftChange, change);
  return parseBuilder(AppDraft, { ...current, ...parsed, revision: current.revision + 1, status: parsed.status ?? 'drafting', updatedAt: now });
}

export function parseBuilder<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new BuilderError('The draft request does not match the builder contract.', 'host.invalid_draft', parsed.error.issues.map((i) => ({ path: i.path.join('.') || 'draft', problem: i.message })));
  return parsed.data;
}
