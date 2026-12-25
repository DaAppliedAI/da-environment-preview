import { z } from 'zod';
import { AssetRef, Id, Words } from './common.ts';
import { SourceRef } from './context.ts';
import { Confirmation, Question } from './interaction.ts';
import { PlanUpdated } from './run.ts';
import { Receipt } from './tools.ts';

/**
 * What a reply is made of. Data only: the harness never draws anything.
 * The App Kit's surfaces render each part natively; one invalid part degrades to its text, never withholds the reply.
 */
export const UIPart = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('text'), text: z.string().max(200_000) }),
  z.strictObject({ type: z.literal('reasoning'), text: z.string().max(50_000) }),
  z.strictObject({
    type: z.literal('tool'),
    callId: Id,
    name: z.string().max(64),
    state: z.enum(['input-streaming', 'input-available', 'awaiting-approval', 'output-available', 'output-error', 'output-denied', 'cancelled']),
  }),
  z.strictObject({ type: z.literal('file'), asset: AssetRef }),
  z.strictObject({ type: z.literal('source'), source: SourceRef, title: Words(200) }),
  z.strictObject({ type: z.literal('plan'), plan: PlanUpdated }),
  z.strictObject({ type: z.literal('question'), question: Question }),
  z.strictObject({ type: z.literal('confirmation'), confirmation: Confirmation }),
  z.strictObject({ type: z.literal('approval'), approvalId: Id }),
  z.strictObject({ type: z.literal('handover'), handoverId: Id }),
  z.strictObject({ type: z.literal('receipt'), receipt: Receipt }),
  z.strictObject({ type: z.literal('notice'), kind: z.enum(['compacted', 'remembered', 'steered', 'handoff', 'reconnected', 'recovered', 'restored', 'automatic_approval']), text: Words(300), link: z.string().max(500).optional() }),
  z.strictObject({ type: z.literal('component'), id: Id, component: z.string().max(120), props: z.unknown(), fallback: Words(2000) }),
]);
export type UIPart = z.infer<typeof UIPart>;
