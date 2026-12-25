import {z} from 'zod';
export const ConverterId=z.enum(['export-docx','export-pptx','export-xlsx']);
export const ConverterModule=z.object({id:ConverterId,format:z.enum(['docx','pptx','xlsx']),version:z.string().min(1),url:z.url().refine(s=>new URL(s).protocol==='https:'),encoding:z.enum(['gzip','identity']),sha256:z.string().regex(/^[a-f0-9]{64}$/),sizeBytes:z.number().int().positive(),licence:z.string().min(1),licenceText:z.string().min(1),source:z.url()}).strict().refine(v=>v.id===`export-${v.format}`,'Module id must match format');
export const ConverterRegistry=z.object({schemaVersion:z.literal(1),modules:z.array(ConverterModule)}).strict();
export const ConverterCommand=z.discriminatedUnion('op',[z.object({op:z.literal('get'),id:ConverterId,allowLarge:z.boolean().optional()}).strict(),z.object({op:z.literal('status'),id:ConverterId}).strict(),z.object({op:z.literal('evict')}).strict()]);
export const ConverterProgress=z.object({id:ConverterId,status:z.enum(['idle','downloading','ready','failed']),received:z.number().int().nonnegative().optional(),total:z.number().int().nonnegative().nullable().optional(),error:z.string().optional()});
export type ConverterModule=z.infer<typeof ConverterModule>;
export type ConverterCommand=z.infer<typeof ConverterCommand>;
export type ConverterProgress=z.infer<typeof ConverterProgress>;
