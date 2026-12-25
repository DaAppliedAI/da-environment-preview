import { z } from 'zod';
import { Id, Key } from './common.ts';

/**
 * Where something belongs. A product declares its place types (a course, a matter, a household);
 * the environment never assumes one.
 */
export const Scope = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('personal') }),
  z.strictObject({ kind: z.literal('place'), placeType: Key, id: Id }),
  z.strictObject({ kind: z.literal('shared'), group: Id }),
  z.strictObject({ kind: z.literal('organization'), organizationId: Id }),
]);
export type Scope = z.infer<typeof Scope>;

/** Where work runs: the cloud host, one of the person's devices, a worker or a sandbox. */
export const Executor = z.string().regex(/^(cloud|(device|worker|sandbox):[A-Za-z0-9_.-]{1,80})$/, 'Use cloud, device:<id>, worker:<id> or sandbox:<id>');
export type Executor = z.infer<typeof Executor>;

/** Who made a change. Every write to shared context and files records one. */
export const Actor = z.strictObject({
  kind: z.enum(['person', 'agent', 'app', 'system', 'watch', 'derivation']),
  id: Id,
  runId: Id.optional(),
});
export type Actor = z.infer<typeof Actor>;
