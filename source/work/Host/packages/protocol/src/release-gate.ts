import { z } from 'zod';
import { EngineDescriptorRef } from './engine-descriptor.ts';
import { Sha256 } from './common.ts';

const words = z.string().trim().min(1).max(2000);
export const ReleaseArtifact = z.strictObject({ path: words, sha256: Sha256 });
export type ReleaseArtifact = z.infer<typeof ReleaseArtifact>;
export const EVIDENCE_LEVELS = ['source', 'compile', 'controlledFixtures', 'installedAdapters', 'providerAcceptance', 'packagePublication', 'docsDeployment', 'productAdoption'] as const;
export const ReleaseEvidence = z.strictObject(Object.fromEntries(EVIDENCE_LEVELS.map(level => [level, z.array(ReleaseArtifact)])) as Record<typeof EVIDENCE_LEVELS[number], z.ZodArray<typeof ReleaseArtifact>>);
export type ReleaseEvidence = z.infer<typeof ReleaseEvidence>;
export const ReleaseOwners = z.strictObject({ release: words, runtime: words, context: words, security: words, operations: words, independentReviewer: words });
export const ReleaseProfile = z.strictObject({ id: words, host: EngineDescriptorRef, engine: EngineDescriptorRef, requirements: z.array(z.string().regex(/^[A-Z][A-Z0-9]*-\d{3}$/)).min(1) });
export type ReleaseProfile = z.infer<typeof ReleaseProfile>;
const artifacts = z.array(ReleaseArtifact).min(1);
const bound = z.number().finite().nonnegative();
export const RELEASE_SLICES = ['corrections', 'temporal_conflicts', 'revocation', 'private_graph_influence', 'forget_cascade', 'cold_start', 'multilingual', 'pending_effect_compaction', 'offloaded_child_restart'] as const;

/** Shape validation never grants promotion. The release checker verifies decisions and executed artifacts separately. */
export const ReleaseGate = z.strictObject({
  schemaVersion: z.literal('harness-release-gate/0.1'), status: z.literal('configured'), promotionAllowed: z.boolean(), contractRevision: z.literal('harness/0.1'),
  acceptedProposal: z.literal('0005'), thresholdDecision: words,
  implementation: z.strictObject({ commit: z.string().regex(/^[a-f0-9]{40}$/), dirtyProvenance: z.literal('clean'), artifactDigest: Sha256, artifact: ReleaseArtifact }),
  owners: ReleaseOwners, profiles: z.array(ReleaseProfile).min(1),
  requiredConformance: z.strictObject({ catalog: words, passFraction: z.literal(1), allowRequiredSkips: z.literal(false), resultArtifacts: artifacts }),
  quality: z.strictObject({ datasetRevision: words, heldOutPartitionDigest: Sha256, baselineArtifact: ReleaseArtifact, candidateArtifact: ReleaseArtifact, minimumSamples: z.int().positive(), repetitions: z.int().positive(), confidenceMethod: words, maximumQualityRegression: bound, maximumHarmfulPointerRate: bound.max(1), judgeRevision: words, humanCalibrationArtifact: ReleaseArtifact, requiredSlices: z.array(words).min(RELEASE_SLICES.length).refine(slices => RELEASE_SLICES.every(slice => slices.includes(slice)), 'Every required quality slice must be named.'), resultArtifacts: artifacts }),
  performance: z.strictObject({ workloadRevision: words, hardwareAndOperatingSystem: words, concurrencyAndCorpusSize: words, warmColdProtocol: words, maxP95ContextMs: bound, maxP99ContextMs: bound, maxControlApplicationMs: bound, maxQueueAgeMs: bound, maxCostUsdPerAcceptedTask: bound, maxIdleMemoryBytes: bound, resultArtifacts: artifacts }),
  operations: z.strictObject({ sloRevision: words, alertRoutingRevision: words, runbookRevision: words, backupRestoreEvidence: ReleaseArtifact, suppressionRestoreEvidence: ReleaseArtifact, rollbackCompatibilityArtifact: ReleaseArtifact, canaryPopulation: words, rollbackTriggers: z.array(words).min(1) }),
  evidenceLevels: ReleaseEvidence, note: words.optional(),
}).superRefine((gate, ctx) => {
  if (Object.entries(gate.owners).some(([role, owner]) => role !== 'independentReviewer' && owner === gate.owners.independentReviewer)) ctx.addIssue({ code: 'custom', path: ['owners', 'independentReviewer'], message: 'The independent reviewer must differ from the release owners.' });
  if (new Set(gate.profiles.map(profile => profile.id)).size !== gate.profiles.length) ctx.addIssue({ code: 'custom', path: ['profiles'], message: 'Release profile ids must be unique.' });
  if (gate.performance.maxP99ContextMs < gate.performance.maxP95ContextMs) ctx.addIssue({ code: 'custom', path: ['performance'], message: 'The P99 bound cannot be lower than P95.' });
});
export type ReleaseGate = z.infer<typeof ReleaseGate>;

const binding = { commit: z.string().regex(/^[a-f0-9]{40}$/), profiles: z.array(ReleaseProfile).min(1) };
export const ConformanceExecution = z.strictObject({ ...binding, results: z.array(z.strictObject({ requirementId: words, profileId: words, test: words, status: z.enum(['passed', 'failed', 'skipped']) })).min(1) });
export const QualityExecution = z.strictObject({ ...binding, datasetRevision: words, heldOutPartitionDigest: Sha256, confidenceMethod: words, judgeRevision: words, sampleSize: z.int().positive(), repetitions: z.int().positive(), qualityRegressionUpperBound: bound, harmfulPointerRateUpperBound: bound.max(1), slices: z.array(words), isolation: z.strictObject({ passed: z.literal(true), failures: z.literal(0) }) });
export const PerformanceExecution = z.strictObject({ ...binding, workloadRevision: words, hardwareAndOperatingSystem: words, concurrencyAndCorpusSize: words, warmColdProtocol: words, p95ContextMs: bound, p99ContextMs: bound, controlApplicationMs: bound, queueAgeMs: bound, costUsdPerAcceptedTask: bound, idleMemoryBytes: bound });
export const OperationalExecution = z.strictObject({ ...binding, passed: z.literal(true) });
export const ReleaseDecisions = z.strictObject({ owners: ReleaseOwners, decisions: z.array(z.strictObject({ id: words, status: z.literal('accepted'), acceptedBy: words, reviewedBy: words, thresholdsSha256: Sha256 })) });
export type ReleaseDecisions = z.infer<typeof ReleaseDecisions>;
