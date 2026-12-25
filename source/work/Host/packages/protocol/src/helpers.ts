import { z } from 'zod';
import { Id, Namespace, Words } from './common.ts';
import { Outcome } from './run.ts';
import { JsonValue } from './settings.ts';
// W7 tasks: optional packets preserve every H3 request and result.
import { DelegationPacket, HandoffResult } from './tasks.ts';

/** A bounded task for a registered helper. The harness checks the allowed helpers before it starts one. */
export const DelegateArguments = z.strictObject({
  // W7 tasks: a typed packet narrows the parent's admitted envelope.
  packet: DelegationPacket.optional(),
  agent: Namespace,
  title: Words(160),
  instructions: Words(8000),
  /** References and other input travel as JSON; they never grant access. */
  input: JsonValue.optional(),
});
export type DelegateArguments = z.infer<typeof DelegateArguments>;

/** The helper's judged outcome and a short account of what it returned. Artifacts stay with the host. */
export const DelegateResult = z.strictObject({
  // W7 tasks: proposals remain references to the normal record path.
  handoff: HandoffResult.optional(),
  handbackId: Id.optional(),
  outcome: Outcome,
  resultSummary: Words(600),
  gaps: z.array(Words(300)).max(50),
  artifacts: z.array(Id).max(100).optional(),
});
export type DelegateResult = z.infer<typeof DelegateResult>;
