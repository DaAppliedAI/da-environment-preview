import { z } from 'zod';
import { Id, Timestamp } from './common.ts';

/** The authority a worker carries to a host write. The host checks its own current lease and time. */
export const Fence = z.strictObject({ runId: Id, holder: Id, token: z.number().int().positive(), until: Timestamp });
export type Fence = z.infer<typeof Fence>;

/** Storage promises made by the backend. A zero byte limit means the backend imposes no fixed item limit. */
export const HostDescriptor = z.strictObject({
  transactions: z.enum(['single_process', 'database_transaction', 'mutation']),
  consistency: z.string().min(1),
  retention: z.strictObject({ events: z.string().min(1), runs: z.string().min(1) }),
  recoveryPaging: z.literal(true),
  maxItemBytes: z.number().int().nonnegative(),
  locality: z.enum(['on_device', 'cloud']),
  backup: z.enum(['none', 'host_managed', 'unknown']),
});
export type HostDescriptor = z.infer<typeof HostDescriptor>;
