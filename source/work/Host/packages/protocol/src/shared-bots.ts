import {z} from 'zod';
const id=z.string().min(1).max(200);
export const DEFAULT_SHARED_BOTS=[{id:'tally',name:'Tally',rules:'Check the figures. Show your calculation in plain text and identify any unsupported claim.'}];
/** Memory remains context, never an execution identity or a permission. */
// This contract crosses a JSON transport. Preserve prior owner metadata without
// converting it into authority or silently dropping fields on a memory edit.
export const SharedBotFact=z.object({id,text:z.string().min(1).max(200000)}).catchall(z.unknown());
export const SharedBot=z.strictObject({id,name:z.string().min(1).max(200),rules:z.string().max(200000),color:z.string().max(200).optional(),history:z.boolean().optional(),facts:z.array(SharedBotFact).optional()});
export const SharedBotState=z.strictObject({version:z.literal('shared-bots/1'),revision:z.number().int().nonnegative(),bots:z.array(SharedBot)});
export const SharedBotsGate=z.strictObject({method:z.literal('agents.bots'),request:z.discriminatedUnion('operation',[
 z.strictObject({operation:z.literal('read')}),
 z.strictObject({operation:z.literal('version')}),
 z.strictObject({operation:z.literal('replace'),requestId:z.string().uuid(),expectedRevision:z.number().int().nonnegative(),bots:z.array(SharedBot)}),
 z.strictObject({operation:z.literal('receipt'),requestId:z.string().uuid()}),
])});
