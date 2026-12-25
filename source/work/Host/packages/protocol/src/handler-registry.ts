import { z } from 'zod';
import { AppManifestV1 } from './app-declaration.ts';
import { Id, Timestamp } from './common.ts';
import { Actor } from './identity.ts';
import { SettingAddress, SettingValue } from './settings.ts';
import type { SettingsStore } from './ports.ts';

/** Opening carries one authority and an exact revision; handlers acquire no ownership. */
export const HandlerArtifactRef = z.strictObject({
  authority: Id, documentId: Id, revision: z.union([Id, z.number().int().nonnegative()]),
});
export type HandlerArtifactRef = z.infer<typeof HandlerArtifactRef>;
const Preference = z.strictObject({ fileType: Id, handlerId: Id, candidates: z.array(Id) });
const Preferences = z.array(Preference).refine(rows => new Set(rows.map(r => r.fileType)).size === rows.length,
  'Keep one default per file type');
export const HANDLER_DEFAULTS_SETTING = 'installed.default_handlers';
const DefaultChoice = z.strictObject({ fileType: Id, handlerId: Id,
  by: Actor.extend({ kind: z.literal('person') }), at: Timestamp });
export const HandlerOpenRequest = z.strictObject({
  fileType: Id, artifact: HandlerArtifactRef, handlerId: Id.optional(),
  mode: z.enum(['open', 'import']).default('open'), userChoseImport: z.boolean().default(false),
});
export type HandlerOpenRequest = z.input<typeof HandlerOpenRequest>;
export type HandlerResolution = {
  fileType: string; status: 'ready' | 'choice-required' | 'no-handler';
  defaultHandler: string | null; candidates: string[];
};
export type HandlerOpenResult =
  | { kind: 'open'; handlerId: string; artifact: HandlerArtifactRef }
  | { kind: 'import-request'; handlerId: string; source: HandlerArtifactRef }
  | { kind: 'choice-required'; resolution: HandlerResolution }
  | { kind: 'no-handler'; artifact: HandlerArtifactRef; actions: ['get', 'open-outside'] }
  | { kind: 'refused'; reason: 'handler.import_requires_user_choice' | 'handler.not_candidate' };

/** Host-side rules. Admission precedes registration; this is not an installer or a document store. */
export class HandlerRegistry {
  private readonly apps = new Map<string, AppManifestV1>();
  private readonly scope: SettingAddress;
  private readonly settings: SettingsStore;
  constructor(settings: SettingsStore, scope: SettingAddress) {
    this.settings = settings;
    this.scope = SettingAddress.parse(scope);
    if (this.scope.kind !== 'account') throw Error('host.handler_scope: defaults belong to an account');
  }
  private async preferences() {
    const entry = await this.settings.getEntry(this.scope, HANDLER_DEFAULTS_SETTING);
    return { version: entry.version, choices: Preferences.parse(entry.value?.value ?? []) };
  }
  /** Call on install/update, after host-version, signature and permission admission. */
  async register(appId: string, input: AppManifestV1): Promise<HandlerResolution[]> {
    const id = Id.parse(appId);
    const manifest = AppManifestV1.parse(input);
    const types = new Set([...(this.apps.get(id)?.fileTypes ?? []), ...manifest.fileTypes]);
    this.apps.set(id, manifest);
    return Promise.all([...types].map(type => this.resolve(type)));
  }
  /** Removal changes availability only; saved user preferences and artifacts stay intact. */
  async unregister(appId: string): Promise<HandlerResolution[]> {
    const id = Id.parse(appId);
    const types = this.apps.get(id)?.fileTypes ?? [];
    this.apps.delete(id);
    return Promise.all([...new Set(types)].map(type => this.resolve(type)));
  }
  listCandidates(fileType: string): string[] {
    const type = Id.parse(fileType);
    return [...this.apps].filter(([, app]) => app.fileTypes.includes(type)).map(([id]) => id);
  }
  async resolve(fileType: string): Promise<HandlerResolution> {
    const candidates = this.listCandidates(fileType);
    const { choices } = await this.preferences();
    const choice = choices.find(r => r.fileType === fileType);
    const savedAvailable = choice && candidates.includes(choice.handlerId);
    const pending = candidates.length > 1 && (!savedAvailable || candidates.some(id => !choice.candidates.includes(id)));
    return { fileType, status: candidates.length === 0 ? 'no-handler' : pending ? 'choice-required' : 'ready',
      defaultHandler: savedAvailable ? choice.handlerId : candidates[0] ?? null, candidates };
  }
  /** Only the trusted host's user-choice path calls this. CAS prevents lost settings updates. */
  async setDefault(input: z.input<typeof DefaultChoice>): Promise<SettingValue> {
    const choice = DefaultChoice.parse(input);
    const candidates = this.listCandidates(choice.fileType);
    if (!candidates.includes(choice.handlerId)) throw Error('host.handler_not_candidate: choose an installed handler');
    const { version, choices } = await this.preferences();
    const value = [...choices.filter(r => r.fileType !== choice.fileType),
      { fileType: choice.fileType, handlerId: choice.handlerId, candidates }];
    return this.settings.set({ id: HANDLER_DEFAULTS_SETTING, value, scope: this.scope,
      by: choice.by, at: choice.at }, version);
  }
  /** A routing intent, not a file operation. There is no create/copy/import port here. */
  async openWith(input: HandlerOpenRequest): Promise<HandlerOpenResult> {
    const request = HandlerOpenRequest.parse(input);
    if (request.mode === 'import' && !request.userChoseImport)
      return { kind: 'refused', reason: 'handler.import_requires_user_choice' };
    const resolution = await this.resolve(request.fileType);
    if (request.handlerId && !resolution.candidates.includes(request.handlerId))
      return { kind: 'refused', reason: 'handler.not_candidate' };
    if (!resolution.defaultHandler)
      return { kind: 'no-handler', artifact: request.artifact, actions: ['get', 'open-outside'] };
    if (!request.handlerId && resolution.status === 'choice-required') return { kind: 'choice-required', resolution };
    const handlerId = request.handlerId ?? resolution.defaultHandler;
    return request.mode === 'import'
      ? { kind: 'import-request', handlerId, source: request.artifact }
      : { kind: 'open', handlerId, artifact: request.artifact };
  }
}
