import { z } from 'zod';
import { Id, Timestamp } from './common.ts';
import { LimitBudget } from './tasks.ts';
import type { PortResult } from './authority.ts';

export const UsageOperation = z.enum(['model', 'compaction', 'derivation', 'embedding', 'classifier', 'verification', 'storage', 'indexing', 'sandbox', 'egress']);
export type UsageOperation = z.infer<typeof UsageOperation>;
export const UsageUnit = z.enum(['model_calls', 'input_tokens', 'output_tokens', 'usd', 'bytes', 'milliseconds']);
export type UsageUnit = z.infer<typeof UsageUnit>;
export const UsageScope = z.strictObject({ runId: Id.optional(), taskId: Id.optional(), rootRunId: Id.optional() });
export type UsageScope = z.infer<typeof UsageScope>;
const amount = z.number().finite().nonnegative();
export const UsageEntry = z.strictObject({
  id: Id, runId: Id, stepId: Id, attempt: z.int().positive(), rootRunId: Id, taskId: Id.optional(),
  operation: UsageOperation, unit: UsageUnit, kind: z.enum(['measured', 'estimated', 'unknown']), value: amount.optional(),
  source: z.strictObject({ kind: z.enum(['provider', 'engine', 'host']), id: Id, version: z.string().min(1).max(200) }),
  priceVersion: z.string().min(1).max(200), completeness: z.enum(['complete', 'partial', 'unknown']), at: Timestamp,
}).superRefine((entry, ctx) => {
  if ((entry.kind === 'unknown') !== (entry.value === undefined)) ctx.addIssue({ code: 'custom', message: 'Unknown usage has no numeric value; known usage needs one.' });
  if (entry.kind === 'unknown' && entry.completeness !== 'unknown') ctx.addIssue({ code: 'custom', message: 'Unknown usage has unknown completeness.' });
});
export type UsageEntry = z.infer<typeof UsageEntry>;
export const BudgetAmounts = z.strictObject({ modelCalls: amount, inputTokens: amount, outputTokens: amount, costUsd: amount });
export type BudgetAmounts = z.infer<typeof BudgetAmounts>;
export const UsageAccount = z.strictObject({ id: Id, limit: LimitBudget, used: BudgetAmounts, held: BudgetAmounts, overruns: z.int().nonnegative(), unknownSettlements: z.int().nonnegative() });
export type UsageAccount = z.infer<typeof UsageAccount>;
export const UsageReservation = z.strictObject({ id: Id, accounts: z.array(Id).max(32), reserved: BudgetAmounts, state: z.enum(['reserved', 'settled']), actual: BudgetAmounts.optional(), unknown: z.boolean().optional(), estimated: z.array(z.enum(['inputTokens', 'outputTokens', 'costUsd'])).optional(), overrun: BudgetAmounts.optional() });
export type UsageReservation = z.infer<typeof UsageReservation>;
export const UsageReserve = z.strictObject({ id: Id, accounts: z.array(z.strictObject({ id: Id, limit: LimitBudget })).max(32), amount: BudgetAmounts, outputCap: z.strictObject({ inputUsdPerToken: amount, outputUsdPerToken: amount }).optional() });
export type UsageReserve = z.infer<typeof UsageReserve>;
export const UsageSettlement = z.strictObject({ id: Id, actual: BudgetAmounts, unknown: z.boolean(), estimated: z.array(z.enum(['inputTokens', 'outputTokens', 'costUsd'])).optional() });
export type UsageSettlement = z.infer<typeof UsageSettlement>;
/** A host binds tenancy outside these arguments. A reservation and all of its accounts change atomically. */
export interface UsageLedger {
  record(entry: UsageEntry): Promise<PortResult<UsageEntry>>;
  entries(scope?: UsageScope): Promise<PortResult<UsageEntry[]>>;
  reserve(input: UsageReserve): Promise<PortResult<UsageReservation>>;
  settle(input: UsageSettlement): Promise<PortResult<UsageReservation>>;
  accounts(): Promise<PortResult<UsageAccount[]>>;
}

// W11 observability: classifiers may report cumulative measurements without changing their result shapes.
export const ClassifierUsage = z.strictObject({ inputTokens: amount.optional(), outputTokens: amount.optional(), costUsd: amount.optional() });
export type ClassifierUsage = z.infer<typeof ClassifierUsage>;
export interface ClassifierAccounting { source: UsageEntry['source']; priceVersion?: string }
