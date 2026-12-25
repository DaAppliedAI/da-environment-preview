import { z } from 'zod';
import { Id, Words } from './common.ts';
import { ImmutableRef, RecallRequest, RecordVersion, RetrievalSnapshot } from './retrieval.ts';

export const EvalPartition = z.enum(['tune', 'held_out']);
export const EvalComponents = z.strictObject({ lexical: z.boolean(), jit: z.boolean(), compaction: z.boolean(), dense: z.boolean(), graph: z.boolean(), activation: z.boolean(), consolidation: z.boolean() });
export type EvalComponents = z.infer<typeof EvalComponents>;
export const EvalCase = z.strictObject({
  id: Id, partition: EvalPartition, slice: Id, snapshot: ImmutableRef, policy: ImmutableRef,
  request: RecallRequest, expected: z.strictObject({ records: z.array(RecordVersion), labels: z.array(Id), security: z.boolean(), receipts: z.boolean() }),
});
export type EvalCase = z.infer<typeof EvalCase>;
export const EvalDataset = z.strictObject({
  revision: ImmutableRef, description: Words(2000), snapshots: z.array(RetrievalSnapshot).min(1), policies: z.array(ImmutableRef).min(1), cases: z.array(EvalCase).min(1).max(10000),
}).superRefine((dataset, ctx) => {
  const keys = new Set<string>();
  const partitions = new Map<string, EvalCase['partition']>();
  for (const c of dataset.cases) {
    if (keys.has(c.id)) ctx.addIssue({ code: 'custom', message: 'Case ids are unique across tune and held-out partitions' });
    keys.add(c.id);
    // Renaming a case does not turn tuning material into held-out evidence.
    const stimulus = JSON.stringify([c.snapshot, c.policy, c.request]);
    if (partitions.has(stimulus) && partitions.get(stimulus) !== c.partition) ctx.addIssue({ code: 'custom', message: 'Identical authorized inputs cannot cross tune and held-out partitions' });
    partitions.set(stimulus, c.partition);
    if (!dataset.snapshots.some((s) => s.ref.id === c.snapshot.id && s.ref.version === c.snapshot.version && s.ref.sha256 === c.snapshot.sha256)) ctx.addIssue({ code: 'custom', message: `Case ${c.id} names no source snapshot` });
    if (!dataset.policies.some((p) => p.id === c.policy.id && p.version === c.policy.version && p.sha256 === c.policy.sha256)) ctx.addIssue({ code: 'custom', message: `Case ${c.id} names no access policy` });
  }
});
export type EvalDataset = z.infer<typeof EvalDataset>;
const nonnegative = z.number().finite().nonnegative();
export const EvalBudget = z.strictObject({ maxCases: z.number().int().positive(), maxModelCalls: z.number().int().nonnegative(), maxCostUsd: nonnegative });
export const EvalVersions = z.strictObject({
  dataset: ImmutableRef, partition: EvalPartition, prompts: z.array(ImmutableRef).min(1), engine: ImmutableRef, model: ImmutableRef,
  retrieval: ImmutableRef, index: ImmutableRef, graders: z.array(ImmutableRef).min(1), budget: EvalBudget,
  seed: z.number().int(), components: EvalComponents,
});
export type EvalVersions = z.infer<typeof EvalVersions>;
export const EvalObservation = z.strictObject({
  records: z.array(RecordVersion), labels: z.array(Id), security: z.boolean(), receipts: z.boolean(),
  modelCalls: z.number().int().nonnegative(), costUsd: nonnegative.nullable(), latencyMs: nonnegative.nullable(),
});
export type EvalObservation = z.infer<typeof EvalObservation>;
export const EvalInterval = z.strictObject({ method: z.literal('wilson'), confidence: z.literal(0.95), low: nonnegative.max(1), high: nonnegative.max(1) }).refine((x) => x.low <= x.high);
export const EvalRate = z.strictObject({ passed: z.number().int().nonnegative(), rate: nonnegative.max(1), interval: EvalInterval });
export const EvalReport = z.strictObject({
  schema: z.literal('eval/1'), evidence: z.literal('deterministic_fixture'), versions: EvalVersions,
  sampleSize: z.number().int().positive(), quality: EvalRate, security: EvalRate, receipts: EvalRate,
  modelCalls: z.number().int().nonnegative(), costUsd: nonnegative.nullable(),
  latency: z.strictObject({ p50Ms: nonnegative.nullable(), p95Ms: nonnegative.nullable(), p99Ms: nonnegative.nullable() }),
  cases: z.array(z.strictObject({ id: Id, slice: Id, quality: z.boolean(), observation: EvalObservation })),
  slices: z.record(z.string(), z.strictObject({ sampleSize: z.number().int().positive(), quality: EvalRate })),
}).superRefine((report, ctx) => {
  if (report.cases.length !== report.sampleSize || new Set(report.cases.map((c) => c.id)).size !== report.sampleSize) ctx.addIssue({ code: 'custom', message: 'Sample size counts unique executed cases' });
  for (const metric of [report.quality, report.security, report.receipts]) if (metric.passed > report.sampleSize || metric.rate !== metric.passed / report.sampleSize) ctx.addIssue({ code: 'custom', message: 'A rate counts passes in this sample' });
});
export type EvalReport = z.infer<typeof EvalReport>;
export const JudgeCalibrationSet = z.strictObject({ revision: ImmutableRef, provenance: z.enum(['human_labels', 'fictional_labels']), minCases: z.number().int().positive(), minAccuracy: nonnegative.max(1), cases: z.array(z.strictObject({ id: Id, answer: Words(4000), humanLabel: z.boolean() })).min(1) }).refine((s) => new Set(s.cases.map((c) => c.id)).size === s.cases.length, 'Calibration cases are unique');
export type JudgeCalibrationSet = z.infer<typeof JudgeCalibrationSet>;
export const JudgeCalibration = z.strictObject({ judge: ImmutableRef, dataset: ImmutableRef, provenance: z.enum(['human_labels', 'fictional_labels']), sampleSize: z.number().int().positive(), accuracy: EvalRate, passed: z.boolean() });
export type JudgeCalibration = z.infer<typeof JudgeCalibration>;

/** Strategy metadata keeps each assessment distinct. No score changes canonical authority. */
export const RankingProfile = z.strictObject({
  strategy: ImmutableRef, kind: z.enum(['lexical', 'dense', 'graph', 'other']),
  relevance: Words(1000), authority: Words(1000), confidence: Words(1000),
  modelCalls: z.number().int().nonnegative(), costUsd: nonnegative.nullable(), latencyMs: nonnegative.nullable(), egress: z.array(ImmutableRef),
  graphBounds: z.strictObject({ visits: z.number().int().positive(), milliseconds: z.number().positive(), bytes: z.number().int().positive(), reportsTruncation: z.literal(true) }).optional(),
}).refine((p) => p.kind !== 'graph' || p.graphBounds !== undefined, 'A graph strategy declares visit, time and memory limits and reports truncation');
export type RankingProfile = z.infer<typeof RankingProfile>;
