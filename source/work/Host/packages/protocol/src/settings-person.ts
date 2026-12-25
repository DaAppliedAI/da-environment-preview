import { PERSON_LAYER_PARTS, utf8Bytes } from './prompts.ts';
import type { JsonValue, SettingsCatalog, SettingSpec } from './settings.ts';

const order = ['name', 'style', 'detail', 'thinking', 'language', 'how', 'about'] as const;
const labels = { name: 'What to call you', style: 'Style', detail: 'Detail', thinking: 'Show its thinking', language: 'Answer language', how: 'How to work with you', about: 'More about you' };

/** The settings part includes the gap before rules, so the two fixed parts always fit together. */
export function personSettingsText(catalog: Pick<SettingsCatalog, 'settings'>, values: Record<string, JsonValue | undefined> = {}): string {
  const rows = catalog.settings.filter((s): s is SettingSpec & { personLayer: NonNullable<SettingSpec['personLayer']> } => !!s.personLayer)
    .sort((a, b) => order.indexOf(a.personLayer) - order.indexOf(b.personLayer) || a.id.localeCompare(b.id));
  const lines = rows.flatMap((s) => {
    const value = Object.hasOwn(values, s.id) ? values[s.id] : s.default;
    if (value === undefined || value === null || value === '') return [];
    let words = s.options?.find((o) => o.id === value)?.label ?? (typeof value === 'string' ? value : JSON.stringify(value));
    if (s.personLayer === 'language' && value === 'same') words = 'The same as the person’s language';
    return [`${labels[s.personLayer]}: ${words}`];
  });
  return lines.length ? `${lines.join('\n')}\n\n` : '';
}
export function personSettingsProblem(catalog: Pick<SettingsCatalog, 'settings'>, values: Record<string, JsonValue | undefined> = {}): string | undefined {
  const bytes = utf8Bytes(personSettingsText(catalog, values));
  return bytes > PERSON_LAYER_PARTS.settings ? `Your personal settings come to ${bytes} bytes; they fit in ${PERSON_LAYER_PARTS.settings}. Shorten one before saving.` : undefined;
}
