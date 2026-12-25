import { personSettingsProblem } from './settings-person.ts';
import { SettingValue, type SettingAddress, type SettingsCatalog, type SettingsProduct } from './settings.ts';
import { SettingsError, applyProductSettings, settingAllowsScope } from './settings-resolution.ts';
import { settingValueProblem } from './settings.ts';

/** The row's home is checked for clearing too: restoring defaults cannot reach another store. */
export function writableSetting(catalog: SettingsCatalog, id: string, scope: SettingAddress, product?: SettingsProduct) {
  const row = applyProductSettings(catalog, product).settings.find((s) => s.id === id);
  if (!row) throw new SettingsError(`${id}: this setting does not exist.`);
  if (row.lock) throw new SettingsError(`${id}: ${row.lock.reason}`);
  if (row.holds === 'nothing') throw new SettingsError(`${id}: this row shows things kept elsewhere and keeps no value in Settings.`);
  if (row.page === 'permissions') throw new SettingsError(`${id}: permissions stay in PermissionSettings; change them there.`);
  if (!settingAllowsScope(row, scope.kind)) throw new SettingsError(`${id}: this setting cannot be saved at the ${scope.kind} scope.`);
  return row;
}

export function checkSettingWrite(catalog: SettingsCatalog, input: SettingValue, product?: SettingsProduct): SettingValue {
  const parsed = SettingValue.safeParse(input);
  if (!parsed.success) throw new SettingsError('The setting value does not match the settings contract. Check its id, scope, author and value.');
  const value = parsed.data;
  const row = writableSetting(catalog, value.id, value.scope, product);
  if (row.personOnly && value.by.kind !== 'person') throw new SettingsError(`${row.id}: ${row.personOnly.reason}`);
  const problem = settingValueProblem(row, value.value);
  if (problem) throw new SettingsError(problem);
  return value;
}

export function checkSettingVersion(id: string, current: number, expected?: number): void {
  if (expected !== undefined && (!Number.isSafeInteger(expected) || expected < 0 || expected !== current)) throw new SettingsError(`${id}: this setting changed. Read it again before saving.`, 'host.settings_conflict');
}

/** The settings part needs no thread or rules. The store supplies the other values at this home. */
export function checkPersonSettingsWrite(catalog: SettingsCatalog, values: SettingValue[], incoming: SettingValue, product?: SettingsProduct): void {
  const applied = applyProductSettings(catalog, product);
  if (!applied.settings.find((s) => s.id === incoming.id)?.personLayer) return;
  const personal = Object.fromEntries([...values.filter((v) => v.id !== incoming.id), incoming].map((v) => [v.id, v.value]));
  const problem = personSettingsProblem(applied, personal);
  if (problem) throw new SettingsError(`${incoming.id}: ${problem}`);
}
