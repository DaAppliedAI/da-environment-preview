import { z } from 'zod';
import { Id, Words } from './common.ts';
import { PERSON_LAYER_PARTS, personRulesText, utf8Bytes } from './prompts.ts';

/**
 * What an action does to the world. Permissions are set per effect.
 * (The harness docs called these "capabilities"; "capability" now means one operation a connector offers.)
 */
export const Effect = z.enum(['read', 'write', 'send', 'spend', 'execute']);
export type Effect = z.infer<typeof Effect>;

/** How the person wants each effect handled. The person decides; products only ship defaults. */
export const Level = z.enum(['off', 'ask', 'allow']);
export type Level = z.infer<typeof Level>;

export const Preset = z.enum(['read_only', 'ask_before_changes', 'trusted']);
export type Preset = z.infer<typeof Preset>;

/** The three presets. `ask_before_changes` is the default for every new person and thread. */
export const PRESETS: Record<Preset, Record<Effect, Level>> = {
  read_only: { read: 'allow', write: 'off', send: 'off', spend: 'off', execute: 'off' },
  ask_before_changes: { read: 'allow', write: 'ask', send: 'ask', spend: 'ask', execute: 'off' },
  trusted: { read: 'allow', write: 'allow', send: 'ask', spend: 'ask', execute: 'allow' },
};
export const DEFAULT_PRESET: Preset = 'ask_before_changes';

/** Effects that can't be undone once done. They are never approved from a notification. */
export const IRREVERSIBLE_EFFECTS: readonly Effect[] = ['send', 'spend'];

/** Where settings would let an irreversible effect happen without asking. Empty when they never do. */
export function irreversibleAllowed(s: { effects: Partial<Record<Effect, Level>>; connectors: Record<string, Partial<Record<Effect, Level>>> }): string[] {
  const out: string[] = [];
  for (const e of IRREVERSIBLE_EFFECTS) {
    if (s.effects[e] === 'allow') out.push(`effects.${e}`);
    for (const [id, levels] of Object.entries(s.connectors)) if (levels[e] === 'allow') out.push(`connectors.${id}.${e}`);
  }
  return out;
}

export const PermissionSettings = z
  .strictObject({
    preset: Preset.default(DEFAULT_PRESET),
    /** Per-effect overrides of the preset. */
    effects: z.partialRecord(Effect, Level).default({}),
    /** Per-connector overrides, keyed by connector id. */
    connectors: z.record(Id, z.partialRecord(Effect, Level)).default({}),
    /**
     * Rules in the person's own words ("Draft replies. Never send them."). Every run gets them as its last prompt layer (the
     * person layer). They narrow what the agent does; they never grant access or change what needs approval.
     */
    rules: z.array(Words(300)).max(50).default([]),
  })
  // Sending and paying can't be undone, so they always ask (or are off). No preset allows them, and no override may.
  .superRefine((s, ctx) => {
    for (const path of irreversibleAllowed(s)) ctx.addIssue({ code: 'custom', message: 'Sending and paying can’t be undone, so they always ask first (or are off)', path: path.split('.') });
    // The rules reach the model whole or not at all: over the person layer's budget is refused here, never cut later.
    const bytes = s.rules.length > 0 ? utf8Bytes(personRulesText(s.rules)) : 0;
    if (bytes > PERSON_LAYER_PARTS.rules) ctx.addIssue({ code: 'custom', message: `Your rules come to ${bytes} bytes together; they fit in ${PERSON_LAYER_PARTS.rules}. Shorten or remove one.`, path: ['rules'] });
  });
export type PermissionSettings = z.infer<typeof PermissionSettings>;

/** The level that applies to one effect, after the preset, effect overrides and connector overrides. */
export function levelFor(settings: PermissionSettings, effect: Effect, connectorId?: string): Level {
  const fromConnector = connectorId ? settings.connectors[connectorId]?.[effect] : undefined;
  return fromConnector ?? settings.effects[effect] ?? PRESETS[settings.preset][effect];
}
