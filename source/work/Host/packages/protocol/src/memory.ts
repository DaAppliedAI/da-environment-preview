import { z } from 'zod';
import { Id, Timestamp, Words } from './common.ts';
import { Scope } from './identity.ts';

/** One thing the agent remembers. Never hidden: every addition is announced and can be undone or forgotten. A forgotten item keeps no words. */
export const MemoryItem = z.strictObject({
  id: Id,
  layer: z.enum(['profile', 'fact', 'episode', 'commitment']),
  text: Words(1000).optional(),
  scope: Scope,
  source: z.strictObject({ runId: Id.optional(), threadId: Id.optional(), system: z.string().max(80).optional() }),
  observedAt: Timestamp,
  confidence: z.enum(['stated', 'confirmed', 'observed', 'inferred']),
  status: z.enum(['active', 'superseded', 'forgotten']),
  visibility: z.enum(['synced', 'device_only']),
  /** Set where a device-only item is recorded somewhere that leaves the device: its words stayed on the device. */
  withheld: z.literal(true).optional(),
}).refine((m) => (m.status === 'forgotten' || m.withheld === true) === (m.text === undefined), { message: 'A forgotten or withheld item keeps no words; every other item has them', path: ['text'] })
  .refine((m) => !m.withheld || m.visibility === 'device_only', { message: 'Only a device-only item is withheld', path: ['withheld'] });
export type MemoryItem = z.infer<typeof MemoryItem>;
