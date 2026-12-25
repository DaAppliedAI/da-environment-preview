import { z } from 'zod';
import { Id, Timestamp } from './common.ts';
import { Entity } from './context.ts';
import { HarnessError } from './errors.ts';
import { RunEvent } from './events.ts';
import { HarnessCommand } from './ports.ts';

// Select existing variants by name; no copied payload schema can drift from direct commands.
function variant<T extends HarnessCommand['command']>(name: T) {
  return HarnessCommand.options.find((option) => option.shape.command.value === name)! as Extract<
    (typeof HarnessCommand.options)[number], { shape: { command: z.ZodLiteral<T> } }
  >;
}

/** The caller chooses locality explicitly. The host binds personId to authenticated identity. */
export const InboxCommand = z.strictObject({
  id: Id,
  personId: Id,
  visibility: Entity.shape.visibility.removeDefault(),
  payload: z.union([variant('cancel'), variant('steer')]),
});
export type InboxCommand = z.infer<typeof InboxCommand>;

const positive = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const receipt = { id: Id, runId: Id, order: positive, acceptedAt: Timestamp };
const settled = { settledAt: Timestamp, leaseToken: positive, eventSeq: positive };

/** No command words are repeated in receipts. Acceptance alone never says the command took effect. */
export const InboxResult = z.discriminatedUnion('state', [
  z.strictObject({ ...receipt, state: z.literal('accepted') }),
  z.strictObject({ ...receipt, state: z.literal('applied'), ...settled }),
  z.strictObject({ ...receipt, state: z.literal('rejected'), ...settled, reason: z.enum(['no_active_run', 'run_mismatch', 'run_settling', 'run_ended']) }),
]).refine((result) => result.state === 'accepted' || result.settledAt >= result.acceptedAt, {
  message: 'A command cannot settle before it was accepted.', path: ['settledAt'],
});
export type InboxResult = z.infer<typeof InboxResult>;

/** Command errors contain fixed copy, never submitted text or a validation dump. */
export class InboxError extends Error {
  readonly error: HarnessError;
  constructor(code: 'product.invalid_command' | 'user.inbox_access' | 'host.inbox_missing' | 'user.inbox_identity' | 'host.inbox_locality' | 'host.inbox_fenced' | 'host.inbox_conflict' | 'host.inbox_evidence') {
    const messages = {
      'product.invalid_command': 'The command does not match the inbox contract.',
      'user.inbox_access': 'This person cannot control or read this run.',
      'host.inbox_missing': 'This run is not available.',
      'user.inbox_identity': 'Sign in as the person submitting this command.',
      'host.inbox_locality': 'This command must stay on this device.',
      'host.inbox_fenced': 'This worker no longer holds the run. Read its current lease.',
      'host.inbox_conflict': 'This command already has a different stored value.',
      'host.inbox_evidence': 'The recorded event does not prove this command result.',
    };
    super(messages[code]);
    this.error = HarnessError.parse({ owner: code.split('.')[0], code, retry: code.startsWith('user.') ? 'after_user' : 'after_fix', message: messages[code], traceId: 'command-inbox', spanId: 'contract' });
  }
}

/** Only identity/locality validation. The host must also authorize access to the target run. */
export function checkInboxSubmission(command: InboxCommand, authenticatedPersonId: string | undefined, record: 'on_device' | 'synced'): void {
  if (!authenticatedPersonId || command.personId !== authenticatedPersonId) throw new InboxError('user.inbox_identity');
  if (command.visibility === 'device_only' && record === 'synced') throw new InboxError('host.inbox_locality');
}

/** Compare parsed commands, including identity, locality and every field of the existing payload. */
export function sameInboxCommand(first: InboxCommand, second: InboxCommand): boolean {
  return JSON.stringify(InboxCommand.parse(first)) === JSON.stringify(InboxCommand.parse(second));
}

/** A live-object argument, adapted from the harness lease store; no new lease storage contract. */
export function checkInboxLease(
  requested: { holder: string; token: number },
  current: { holder: string; token: number; until: number } | undefined,
  now: number,
): void {
  if (!Id.safeParse(requested.holder).success || !positive.safeParse(requested.token).success ||
    !Timestamp.safeParse(now).success || !current || !Timestamp.safeParse(current.until).success ||
    current.until <= now || current.holder !== requested.holder || current.token !== requested.token) {
    throw new InboxError('host.inbox_fenced');
  }
}

/** Server acceptance metadata never changes, and a terminal result can only be replayed unchanged. */
export function checkInboxTransition(before: InboxResult, after: InboxResult): void {
  const previous = InboxResult.parse(before); const next = InboxResult.parse(after);
  if (previous.id !== next.id || previous.runId !== next.runId || previous.order !== next.order || previous.acceptedAt !== next.acceptedAt ||
    (previous.state !== 'accepted' && JSON.stringify(previous) !== JSON.stringify(next))) throw new InboxError('host.inbox_conflict');
}

/** The host loads this event itself. A caller's event object is never proof of durable storage. */
export function checkInboxSettlement(command: InboxCommand, result: Exclude<InboxResult, { state: 'accepted' }>, evidence: RunEvent, leaseToken: number): void {
  const parsed = InboxResult.parse(result); const event = RunEvent.parse(evidence);
  const target = command.payload;
  let matches = parsed.state !== 'accepted' && parsed.leaseToken === leaseToken && parsed.id === command.id && parsed.runId === target.runId &&
    event.path.length === 1 && event.path[0] === 'run' && event.runId === target.runId && event.seq === parsed.eventSeq && event.at >= parsed.acceptedAt && event.at <= parsed.settledAt;
  if (target.command === 'steer') {
    matches = matches && 'steerId' in event && event.steerId === command.id && event.clientMessageId === target.clientMessageId &&
      ((parsed.state === 'applied' && event.type === 'steer.applied') ||
       (parsed.state === 'rejected' && event.type === 'steer.rejected' && event.reason === parsed.reason));
  } else {
    matches = matches && event.type === 'run.ended' &&
      ((parsed.state === 'applied' && event.end.outcome === 'cancelled') ||
       (parsed.state === 'rejected' && parsed.reason === 'run_ended' && event.end.outcome !== 'cancelled'));
  }
  if (!matches) throw new InboxError('host.inbox_evidence');
}

// W2 dispatch: a server order is a stable cursor even when earlier commands settle.
export const InboxCursor = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export type InboxCursor = z.infer<typeof InboxCursor>;
