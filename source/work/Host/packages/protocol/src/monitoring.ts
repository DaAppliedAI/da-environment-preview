import { z } from 'zod';
import { Id, Timestamp } from './common.ts';
import type { PortResult } from './authority.ts';
export const HealthMetric = z.enum(['queue_age', 'run_age', 'wait_age', 'lease_churn', 'recovery_backlog', 'uncertain_effects', 'approval_expiry', 'policy_denials', 'derivation_lag', 'index_lag', 'suppression_backlog', 'context_overflows', 'hook_timeouts', 'provider_failures', 'usage_incomplete', 'budget_overruns', 'telemetry_failures']);
export type HealthMetric = z.infer<typeof HealthMetric>;
export const MonitoringRef = z.strictObject({ kind: z.enum(['run', 'task', 'command', 'effect', 'wait', 'thread', 'record', 'index', 'derivation', 'exporter', 'budget']), id: Id });
export type MonitoringRef = z.infer<typeof MonitoringRef>;
export const MonitoringFact = z.strictObject({ id: Id, metric: HealthMetric, value: z.number().finite().nonnegative(), at: Timestamp, refs: z.array(MonitoringRef).max(100) });
export type MonitoringFact = z.infer<typeof MonitoringFact>;
export const MonitoringRun = z.strictObject({ runId: Id, threadId: Id, taskId: Id.optional(), startedAt: Timestamp, ended: z.boolean() });
export type MonitoringRun = z.infer<typeof MonitoringRun>;
export const AlertIntent = z.strictObject({ id: Id, ruleVersion: z.literal('monitoring/1'), metric: HealthMetric, value: z.number().finite().nonnegative(), threshold: z.number().finite().nonnegative(), recipient: Id, refs: z.array(MonitoringRef).max(100), createdAt: Timestamp });
export type AlertIntent = z.infer<typeof AlertIntent>;
export const MonitoringAlert = AlertIntent.extend({ deliveries: z.array(z.strictObject({ id: Id, at: Timestamp })), acknowledgements: z.array(z.strictObject({ recipient: Id, at: Timestamp })) });
export type MonitoringAlert = z.infer<typeof MonitoringAlert>;
export const HealthReport = z.strictObject({ at: Timestamp, metrics: z.array(z.strictObject({ metric: HealthMetric, value: z.number().finite().nonnegative().optional(), complete: z.boolean(), refs: z.array(MonitoringRef) })), alerts: z.array(MonitoringAlert) });
export type HealthReport = z.infer<typeof HealthReport>;
/** Trusted host facts contain references and numbers only. Intent, delivery and acknowledgement are distinct writes. */
export interface MonitoringStore {
  runs(): Promise<PortResult<MonitoringRun[]>>;
  record(fact: MonitoringFact): Promise<PortResult<void>>;
  facts(): Promise<PortResult<MonitoringFact[]>>;
  intent(alert: AlertIntent): Promise<PortResult<MonitoringAlert>>;
  alerts(): Promise<PortResult<MonitoringAlert[]>>;
  delivered(id: string, deliveryId: string, at: number): Promise<PortResult<MonitoringAlert>>;
  acknowledge(id: string, recipient: string, at: number): Promise<PortResult<MonitoringAlert>>;
}
