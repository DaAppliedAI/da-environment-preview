import { z } from 'zod';
import { Id, Sha256, Timestamp } from './common.ts';
import { Actor } from './identity.ts';
import { ContextRecord, RecordChange, Tombstone } from './records.ts';
import { RecordEvidence } from './exact-evidence.ts';
import { DerivationEntry } from './derivations.ts';
import { BoundAuthority, RecordVersion } from './retrieval.ts';

export const ForgetOptions = z.strictObject({ mode: z.enum(['suppress', 'suppress_and_purge']), reason: z.string().max(2000).optional(), requestId: Id.optional() });
export type ForgetOptions = z.infer<typeof ForgetOptions>;
export const ForgetReceipt = z.strictObject({ id: Id, recordId: Id, by: Actor, mode: ForgetOptions.shape.mode, suppressedAt: Timestamp, reason: z.string().max(2000).optional(),
  destinations: z.array(z.strictObject({ destination: z.string().min(1), status: z.enum(['complete', 'pending', 'unavailable', 'not_controllable']), detail: z.string(), expiresAt: Timestamp.optional() })),
});
export type ForgetReceipt = z.infer<typeof ForgetReceipt>;
export const RecordBackup = z.strictObject({ evidence: z.array(RecordEvidence).optional(), seq: z.number().int().nonnegative().optional(), items: z.array(ContextRecord), history: z.array(ContextRecord), tombstones: z.array(Tombstone), changes: z.array(RecordChange), hashes: z.array(z.tuple([z.string(), z.string()])) });
export type RecordBackup = z.infer<typeof RecordBackup>;
export const DerivationBinding = z.strictObject({ logicalId: Id, fingerprint: Sha256, sources: z.array(RecordVersion).max(59), recipe: z.string().min(1), model: z.string().min(1), prompt: z.string().min(1), schema: z.string().min(1), mode: z.enum(['live', 'shadow']), visibility: z.enum(['synced', 'device_only']) });
export type DerivationBinding = z.infer<typeof DerivationBinding>;
export const DerivationUsage = z.strictObject({ attempt: Id, model: z.string(), inputTokens: z.number().nonnegative(), outputTokens: z.number().nonnegative(), costUsd: z.number().nonnegative().optional(), cachedInputTokens: z.number().nonnegative().optional() });
export type DerivationUsage = z.infer<typeof DerivationUsage>;
export const DerivationJob = z.strictObject({ ...DerivationBinding.shape, id: Id, generation: z.number().int().positive(), state: z.enum(['pending', 'prepared', 'accepted', 'rejected', 'cancelled']), reason: z.string().optional(), entry: DerivationEntry.optional(), outputHashes: z.array(Sha256).optional(), usage: z.array(DerivationUsage), createdAt: Timestamp, acceptedAt: Timestamp.optional() });
export type DerivationJob = z.infer<typeof DerivationJob>;
export const SuppressedSupport = z.strictObject({ id: Id, throughVersion: z.number().int().positive(), sources: z.array(Id) });
export type SuppressedSupport = z.infer<typeof SuppressedSupport>;
export const LifecycleState = z.strictObject({ blocked: z.array(SuppressedSupport).default([]), jobs: z.array(DerivationJob), ledger: z.array(Tombstone), receipts: z.array(ForgetReceipt) });
export type LifecycleState = z.infer<typeof LifecycleState>;
export interface DerivationJobs {
  open(binding: DerivationBinding): Promise<DerivationJob>;
  get(id: string): Promise<DerivationJob | undefined>;
  list(): Promise<DerivationJob[]>;
  prepare(id: string, entry: DerivationEntry): Promise<DerivationJob>;
  commit(id: string, authority: BoundAuthority): Promise<DerivationJob>;
  reject(id: string, reason: string): Promise<DerivationJob>;
  usage(id: string, usage: DerivationUsage): Promise<void>;
}
export interface SuppressionLedger {
  /** Trusted host maintenance includes completed runs when retiring offloads. */
  retainedRuns?(): Promise<string[]>;
  list(): Promise<Tombstone[]>;
  reason(record: ContextRecord): Promise<'suppressed' | 'source_suppressed' | undefined>;
  receipt(id: string): Promise<ForgetReceipt | undefined>;
  purge(receiptId: string): Promise<ForgetReceipt>;
  backup(): Promise<RecordBackup>;
  restore(backup: RecordBackup): Promise<void>;
}

export const LifecycleOperation = z.enum(['open', 'get', 'list', 'prepare', 'commit', 'reject', 'usage', 'forget', 'receipt', 'purge', 'ledger', 'blocks', 'runs', 'backup', 'restore']);
export type LifecycleOperation = z.infer<typeof LifecycleOperation>;
export const LifecycleInput = z.strictObject({ id: Id.optional(), binding: DerivationBinding.optional(), entry: DerivationEntry.optional(), authority: BoundAuthority.optional(), reason: z.string().max(2000).optional(), usage: DerivationUsage.optional(), by: Actor.optional(), options: ForgetOptions.optional(), backup: RecordBackup.optional(), hashes: z.array(Sha256).optional() });
export type LifecycleInput = z.infer<typeof LifecycleInput>;
