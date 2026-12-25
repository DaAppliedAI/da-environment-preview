import { z } from 'zod';
import { Id, Namespace, SemVer, Sha256, Timestamp } from './common.ts';
import { Actor } from './identity.ts';
import { HarnessError } from './errors.ts';
import { AgentProfile } from './manifests.ts';

export const TenantId = Id;
export type TenantId = z.infer<typeof TenantId>;

export const Principal = z.strictObject({ kind: z.enum(['person', 'service']), id: Id, accountId: Id.optional() });
export type Principal = z.infer<typeof Principal>;

export const Authority = z.strictObject({
  id: Id, tenantId: TenantId, personId: Id, accountId: Id, deviceId: Id.optional(),
  organizationId: Id.optional(), epoch: z.int().nonnegative(), expiresAt: Timestamp,
});
export type Authority = z.infer<typeof Authority>;

export const RunIdentity = z.strictObject({
  tenantId: TenantId,
  for: z.strictObject({ personId: Id, accountId: Id.optional(), organizationId: Id.optional() }),
  startedBy: Actor, startedOn: Id.optional(), agentIdentityId: Id.optional(), delegationId: Id.optional(),
});
export type RunIdentity = z.infer<typeof RunIdentity>;

export const AgentDefinitionRef = z.strictObject({ name: Namespace, version: SemVer, sha256: Sha256 });
export type AgentDefinitionRef = z.infer<typeof AgentDefinitionRef>;

export const AgentIdentity = z.strictObject({
  id: Id, tenantId: TenantId, revision: z.int().min(1), definition: AgentDefinitionRef,
  state: z.enum(['active', 'retired']), createdAt: Timestamp, revisedAt: Timestamp,
});
export type AgentIdentity = z.infer<typeof AgentIdentity>;

export const DelegationGrant = z.strictObject({
  id: Id, tenantId: TenantId, issuer: Principal, grantee: Principal,
  beneficiary: z.strictObject({ personId: Id }),
  // W7 tasks: task grants stay distinct from run controls and evidence authorship.
  operations: z.array(z.enum(['run', 'steer', 'cancel', 'decide', 'task.create', 'task.start', 'task.retry', 'task.submit', 'task.accept', 'task.review', 'task.revise', 'task.reopen', 'task.assign', 'task.cancel', 'task.get', 'thread.branch', 'thread.archive', 'thread.resume'])).min(1),
  expiresAt: Timestamp, revokedAt: Timestamp.optional(), parentGrantId: Id.optional(),
});
export type DelegationGrant = z.infer<typeof DelegationGrant>;

/**
 * Only trusted host code builds this object; public request fields are not authentication.
 * Unlike 0004's opaque authority reference, this admission slice carries the resolved Authority.
 */
export const CallContext = z.strictObject({ authority: Authority, principal: Principal, requestId: Id, delegationId: Id.optional() });
export type CallContext = z.infer<typeof CallContext>;

export const HostAuthority = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('fixture'), context: CallContext }),
  z.strictObject({ kind: z.literal('local_account'), context: CallContext }),
  z.strictObject({ kind: z.literal('per_call') }),
]);
export type HostAuthority = z.infer<typeof HostAuthority>;

/** A profile keeps its admitted restrictions and words even if the product changes during a wait. */
export const PinnedRun = z.strictObject({
  definition: AgentDefinitionRef,
  profile: z.strictObject({ profile: AgentProfile, layer: z.strictObject({ id: Id, owner: Id, text: z.string() }) }).optional(),
  policyRevision: Id.optional(),
});
export type PinnedRun = z.infer<typeof PinnedRun>;

export const portResult = <T extends z.ZodType>(value: T) => z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), value }), z.strictObject({ ok: z.literal(false), error: HarnessError }),
]);
export type PortResult<T> = z.infer<ReturnType<typeof portResult<z.ZodType<T>>>>;

/** Trusted host stores; these methods are not public operations for an untrusted caller. */
export interface AgentIdentities {
  get(id: string): Promise<PortResult<AgentIdentity | undefined>>;
  create(identity: AgentIdentity): Promise<PortResult<AgentIdentity>>;
  revise(id: string, definition: AgentDefinitionRef, expectedRevision: number): Promise<PortResult<AgentIdentity>>;
  retire(id: string): Promise<PortResult<AgentIdentity>>;
}
export interface DelegationGrants {
  get(id: string): Promise<PortResult<DelegationGrant | undefined>>;
  put(grant: DelegationGrant): Promise<PortResult<DelegationGrant>>;
  revoke(id: string): Promise<PortResult<DelegationGrant>>;
  find(input: { grantee: Principal; beneficiary: { personId: string }; operation: string; now: number }): Promise<PortResult<DelegationGrant | undefined>>;
}
