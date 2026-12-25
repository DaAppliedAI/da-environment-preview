import { z } from 'zod';

const reference = z.string().min(1).max(240);
const version = { version: z.literal('agent-workspace/1') };
const run = { ...version, runId: reference };
const lease = { ...run, lease: z.string().uuid() };
const request = z.discriminatedUnion('operation', [
  z.strictObject({ ...version, operation: z.literal('connections.list') }),
  z.strictObject({ ...run, operation: z.literal('tools.prepareRead'), account: z.strictObject({ id: reference, revision: reference }), query:z.string().min(1).max(1000).optional() }),
  z.strictObject({ ...run, operation: z.literal('tools.prepareAction'), account: z.strictObject({ id: reference, revision: reference }), query:z.string().min(1).max(1000).optional() }),
  z.strictObject({ ...lease, operation: z.literal('tools.authorizeReadLease') }),
  z.strictObject({ ...lease, operation: z.literal('tools.authorizeActionLease') }),
  z.strictObject({ ...lease, operation: z.literal('tools.executeRead'), requestId: reference, name: z.string().regex(/^[A-Z][A-Z0-9_]{0,99}$/), arguments: z.record(z.string(), z.unknown()) }),
  z.strictObject({ ...lease, operation: z.literal('tools.executeAction'), account: z.strictObject({id:reference,revision:reference}), requestId: reference, name: z.string().regex(/^[A-Z][A-Z0-9_]{0,99}$/), arguments: z.record(z.string(), z.unknown()) }),
  z.strictObject({ ...run, operation:z.literal('tools.actionReceipt'), account:z.strictObject({id:reference,revision:reference}), requestId:reference }),
  z.strictObject({ ...lease, operation: z.literal('tools.authorizeReadResult'), requestId: reference, receipt: z.string().uuid() }),
]);
/** Native Settings owns accounts and credentials. Connected changes additionally
 * require the signed connections.write permission and original native approval. */
export const ConnectionWorkspaceGate = z.strictObject({ method: z.literal('connections.workspace'), request });
