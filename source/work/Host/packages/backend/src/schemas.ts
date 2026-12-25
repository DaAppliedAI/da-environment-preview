import {z} from 'zod';
const id=z.string().min(1).max(200);
export const ResourceRefSchema=z.strictObject({workspaceId:id,owningApp:id,object:id,id,revision:z.number().int().positive().max(Number.MAX_SAFE_INTEGER)});
export const BackendRecordSchema=z.strictObject({resource:ResourceRefSchema,values:z.record(z.string(),z.unknown())});
export const ActionReceiptSchema=z.strictObject({receiptId:id,requestId:id,state:z.literal('committed'),resource:ResourceRefSchema,record:BackendRecordSchema,replayed:z.boolean()}).superRefine((r,c)=>{
  if(JSON.stringify(r.resource)!==JSON.stringify(r.record.resource))c.addIssue({code:'custom',message:'Receipt target and readback differ.'});
});
export const QueryResultSchema=z.strictObject({records:z.array(BackendRecordSchema).max(1000),total:z.number().int().nonnegative().optional(),hasMore:z.boolean()});
export const AvailabilitySchema=z.enum(['available','unavailable','not-installed','disconnected','denied','conflict','uncertain','stopped']);
