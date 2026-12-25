import { z } from 'zod';
import { Id, JsonSchema } from './common.ts';
const ids = (max: number) => z.array(Id).max(max).refine(v => new Set(v).size === v.length, 'Duplicate identifier');
/** Root counts as depth 1; every JSON value is a node (object keys are not nodes).
 * Byte budget is compact UTF-8 JSON, with JavaScript number serialization. */
function schemaBudget(schema: unknown): boolean {
  const pending: Array<[unknown, number]> = [[schema, 1]];
  let nodes = 0;
  while (pending.length) {
    const [value, depth] = pending.pop()!;
    if (++nodes > 4096 || depth > 32) return false;
    if (value !== null && typeof value === 'object') {
      for (const child of Object.values(value)) pending.push([child, depth + 1]);
    }
  }
  return new TextEncoder().encode(JSON.stringify(schema)).length <= 65536;
}
/** Data declaration only. Host admission compiles the schema and grants capabilities. */
export const AppRecordKind = z.strictObject({
  kind: Id,
  schema: JsonSchema.refine(schemaBudget, 'Schema exceeds 64 KiB, depth 32 or 4096 nodes')
    .refine(s => s.type === 'object' && (s.$schema === undefined || s.$schema === 'https://json-schema.org/draft/2020-12/schema'), 'Use an object-root JSON Schema draft 2020-12'),
  schemaVersion: z.number().int().min(1), migrations: ids(256),
  views: z.array(z.strictObject({ id: Id, type: z.enum(['list', 'form']), fields: ids(128), sort: Id.optional() })).max(16)
    .refine(v => new Set(v.map(x => x.id)).size === v.length, 'Duplicate view'),
  index: ids(32), access: z.enum(['app', 'shared-read', 'shared-write']).default('app'),
  sync: z.enum(['local', 'adapter']), retention: z.strictObject({ tombstoneDays: z.number().nonnegative() }),
}).superRefine((k, ctx) => {
  const properties = k.schema.properties;
  const declared = (f: string) => properties !== null && typeof properties === 'object' && !Array.isArray(properties) && Object.hasOwn(properties, f);
  if (!k.index.every(declared) || !k.views.every(v => v.fields.every(declared) && (v.sort === undefined || declared(v.sort)))) {
    ctx.addIssue({ code: 'custom', message: 'Views and indexes must name declared top-level properties' });
  }
});
export const AppRecords = z.array(AppRecordKind).max(64).refine(v => new Set(v.map(x => x.kind)).size === v.length, 'Duplicate record kind');
export type AppRecordKind = z.infer<typeof AppRecordKind>;
