/**
 * @dawlad/spec: the lab's contracts. The harness and the App Kit depend only on this package.
 * Every type is a zod schema (validated at the boundaries) and an inferred TypeScript type.
 * JSON Schema copies for other languages are generated into ../schema with `npm run schema`.
 */
export * from './common.ts';
export * from './identity.ts';
export * from './artifacts.ts';
export * from './errors.ts';
export * from './effects.ts';
export * from './context.ts';
export * from './tools.ts';
export * from './interaction.ts';
export * from './run.ts';
export * from './memory.ts';
export * from './parts.ts';
export * from './events.ts';
export * from './components.ts';
export * from './theme.ts';
export * from './prompts.ts';
export * from './manifests.ts';
export * from './ports.ts';

/** The contract version. A breaking change bumps the major and needs a proposal. */
export const SPEC_VERSION = '0.1.0';
export * from './shared-bots.ts';

export * from './settings.ts';
export * from './settings-catalog.ts';
export * from './settings-resolution.ts';
export * from './settings-store-rules.ts';
export * from './settings-person.ts';
export * from './records.ts';

export * from './derivations.ts';

export * from './deliveries.ts';
export * from './builder.ts';
export * from './command-inbox.ts';
export * from './engine-catalog.ts';
// H3 helpers: the synchronous helper's argument and result packets.
export * from './helpers.ts';
// H2 hooks: decisions extend the protocol without granting access.
export * from './hooks.ts';

// W5 capabilities: adapters publish versioned support in the spec.
export * from './engine-descriptor.ts';
// W1 identity: admission authority and tenant-owned identities.
export * from './authority.ts';
// W4 context: request accounting and durable context references.
export * from './context-account.ts';
// W4 context: lossless record evidence is owned by the spec.
export * from './exact-evidence.ts';
// W2 dispatch: storage promises and worker authority.
export { HostDescriptor, Fence } from './host-descriptor.ts';
// W3 effects: schemas for one outward action and its reconciliation.
export * from './effect-intents.ts';
// W8 retrieval: trusted read ports and versioned recall receipts.
export * from './retrieval.ts';
// W6 client: versioned public operations and trusted command storage contracts.
export * from './operations.ts';
// W7 tasks: durable threads, task attempts and delegation packets.
export * from './threads.ts';
export * from './tasks.ts';
// W7 tasks: the client and services share one payload schema registry.
export * from './task-operations.ts';
// W13 evals: versioned experiments, behavioral profiles and pointer budgets.
export * from './evals.ts';
export * from './module-profiles.ts';

// W12 lifecycle: durable derivation jobs and forgetting receipts.
export * from './lifecycle.ts';
// W10 release: release evidence and the gate share one checked contract.
export * from './release-gate.ts';

// W10 release: stored formats have their own compatibility boundary.
export * from './stored-format.ts';
// W11 observability: host-bound usage, allowances and payload-free monitoring facts.
export * from './usage.ts';
export * from './monitoring.ts';
// W11 observability: exporters consume the canonical span schema.
export * from './telemetry.ts';

// W11 observability: optional classifier measurements.
export { ClassifierUsage } from './usage.ts';
export type { ClassifierAccounting } from './usage.ts';

export * from "./desktop-bundles.ts";

export * from './agent-interface.ts';

export * from './distribution-catalog.ts';
export * from './converter-modules.ts';

export * from './app-manifest.ts';

export * from './handler-registry.ts';

export * from './host-slots.ts';

export * from './runtime-plugin.ts';

export * as SharedAgentPorts from './shared-agent-ports.ts';
export { ThemePortV1, InstallationLock, validateInstallationLock } from './shared-agent-ports.ts';

export * as AgentSkills from './agent-skills.ts';
export * as AgentMCP from './agent-mcp.ts';

export * from './runtime-artifact.ts';
export * from './discover.ts';
export * from './market.ts';
