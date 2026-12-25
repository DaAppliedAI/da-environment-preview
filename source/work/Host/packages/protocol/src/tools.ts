import { z } from 'zod';
import { AssetRef, Id, JsonSchema, Namespace, Timestamp, Words } from './common.ts';
import { Effect } from './effects.ts';
import { HarnessError } from './errors.ts';

/** Present-, past- and failed-tense labels, with {input} placeholders. The status lives in the verb. */
export const ToolDisplay = z.strictObject({
  running: Words(120),
  done: Words(120),
  failed: Words(120),
  /** The done words for several calls in a row, with {n}: "Searched your files {n} times". */
  many: Words(120).optional(),
  /** A glyph from the lab's icon set (e.g. `search`, `send`), so every surface shows the same mark for this tool. */
  icon: z.string().regex(/^[a-z0-9_]{1,60}$/).optional(),
  /** Plumbing is hidden from the steps view (listing, tool search, reading skills). */
  plumbing: z.boolean().default(false),
});
export type ToolDisplay = z.infer<typeof ToolDisplay>;

// W3 effects: passing a key alone does not promise that the provider honors it.
export const ToolIdempotency = z.enum(['idempotent', 'keyed', 'none']);
export type ToolIdempotency = z.infer<typeof ToolIdempotency>;

/** One tool. Small, single-purpose and strict. App actions and connector capabilities are tools too. */
export const ToolSpec = z.strictObject({
  name: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/, 'Use snake_case, at most 64 characters'),
  description: z.string().min(10).max(2000),
  effect: Effect,
  idempotent: z.boolean(),
  timeoutMs: z.number().int().min(100).max(15 * 60_000),
  // W3 effects: older providers keep their existing required timeout and idempotent fields.
  idempotency: ToolIdempotency.optional(),
  reconciles: z.boolean().optional(),
  input: JsonSchema,
  output: JsonSchema.optional(),
  display: ToolDisplay.optional(),
  /** Loaded only when tool search finds it. */
  deferred: z.boolean().default(false),
  // H1 compaction: a tool may keep its result in the conversation or choose a byte threshold.
  offload: z.union([z.literal(false), z.strictObject({ overBytes: z.number().int().positive() })]).optional(),
});
export type ToolSpec = z.infer<typeof ToolSpec>;

export const ContentPart = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('text'), text: z.string().max(200_000) }),
  z.strictObject({ type: z.literal('image'), asset: AssetRef }),
  z.strictObject({ type: z.literal('file'), asset: AssetRef }),
  z.strictObject({ type: z.literal('resource'), uri: z.string().max(2000), title: Words(200).optional() }),
]);
export type ContentPart = z.infer<typeof ContentPart>;

/** What a read looked at. A read always says whether it was complete. */
export const Coverage = z.strictObject({
  source: z.string().min(1).max(120),
  scope: z.string().max(200),
  looked: z.number().int().nonnegative(),
  found: z.number().int().nonnegative(),
  complete: z.boolean(),
  missing: z.array(Words(200)).max(50).optional(),
});
export type Coverage = z.infer<typeof Coverage>;

/** A paged tool always returns next: a cursor, or done. */
export const Next = z.union([z.strictObject({ cursor: z.string().min(1).max(500) }), z.strictObject({ done: z.literal(true) })]);
export type Next = z.infer<typeof Next>;

/** Proof of an outside effect. "Sent" or "Saved" is shown only when a receipt exists. */
export const Receipt = z.strictObject({
  id: Id,
  effect: Effect,
  target: z.strictObject({ system: z.string().min(1).max(80), locator: z.string().min(1).max(500), label: Words(200) }),
  at: Timestamp,
  idempotencyKey: Id,
  /** confirmed: reading the source back showed it. uncertain: done, but not yet confirmed. */
  verified: z.enum(['confirmed', 'uncertain', 'not_applicable']),
  link: z.string().url().optional(),
  /** How much changed, in a few words: "+14 rows", "1 message". */
  summary: Words(120).optional(),
});
export type Receipt = z.infer<typeof Receipt>;

export const ToolResult = z
  .strictObject({
    content: z.array(ContentPart).max(200),
    structured: z.unknown().optional(),
    next: Next.optional(),
    coverage: Coverage.optional(),
    receipt: Receipt.optional(),
    isError: z.boolean().default(false),
    error: HarnessError.optional(),
    /** `device_only`: it holds something kept only on the person's device. A record that leaves the device keeps a placeholder instead. */
    visibility: z.enum(['synced', 'device_only']).optional(),
    /** Set on that placeholder: the result's contents stayed on the device. It carries words saying so, and nothing structured. */
    withheld: z.literal(true).optional(),
  })
  .refine((r) => !r.isError || r.error !== undefined, { message: 'An error result carries its error', path: ['error'] })
  .refine((r) => !r.withheld || (r.structured === undefined && r.receipt === undefined), { message: 'A withheld result keeps no contents', path: ['withheld'] });
export type ToolResult = z.infer<typeof ToolResult>;

/** How a capability actually runs, cheapest verified first. The agent and the screen never see which one ran. */
export const Backend = z.enum(['official_api', 'published_tools', 'learned_http', 'light_html', 'browser']);
export type Backend = z.infer<typeof Backend>;
export const BACKEND_ORDER: readonly Backend[] = Backend.options;

/** One operation a connector offers. The agent sees it as a tool. */
export const Capability = z
  .strictObject({
    id: Namespace,
    tool: ToolSpec,
    /** Backends this capability can run on, in the order they are tried. */
    backends: z.array(Backend).min(1),
    /** How a write is confirmed. Writes must be confirmed by reading the source back, or by a receipt from an official API. */
    verify: z.enum(['read_back', 'receipt', 'none']),
    knowledge: z.enum(['platform', 'institution']),
  })
  .refine((c) => c.tool.effect === 'read' || c.verify !== 'none', { message: 'A capability that changes something must say how the change is confirmed', path: ['verify'] })
  .refine((c) => c.backends.every((b, i) => i === 0 || BACKEND_ORDER.indexOf(b) > BACKEND_ORDER.indexOf(c.backends[i - 1]!)), {
    message: 'List backends cheapest first: official_api, published_tools, learned_http, light_html, browser',
    path: ['backends'],
  });
export type Capability = z.infer<typeof Capability>;
