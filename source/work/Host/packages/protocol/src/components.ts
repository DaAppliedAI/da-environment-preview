import { z } from 'zod';
import { Id, JsonSchema, Key, Namespace, Words } from './common.ts';

/**
 * A component in the catalog. The spec is the standard; each platform renders it natively (React on the web and desktop, SwiftUI on iPhone).
 * Every component declares its data, its states and a plain-text fallback, so the agent can compose screens from it and an old surface can still show something.
 */
/** A product as the owner of what it adds (components, prompt layers): `product:` and its full id, e.g. `product:acme.desk`. */
export const ProductOwner = z.string().regex(/^product:[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)*$/, 'Use product: and the full product id, e.g. product:acme.desk');

export const ComponentSpec = z.strictObject({
  name: Namespace,
  /** `app-kit`, or the product that adds it, by full id, so it can't be mistaken for another product's. */
  owner: z.union([z.literal('app-kit'), ProductOwner]),
  summary: Words(200),
  props: JsonSchema,
  states: z.array(Key).min(1).max(20),
  /** Text shown when a surface can't render the component, with {prop} placeholders. */
  fallback: Words(300),
  /** Whether the component may contain children. */
  container: z.boolean().default(false),
});
export type ComponentSpec = z.infer<typeof ComponentSpec>;

/** Where a screen's data comes from. Agent-visible data is read from shared context; app data from the app's own storage. */
export const Binding = z.strictObject({
  source: z.enum(['context', 'app_storage', 'capability']),
  /** For context: an entity type. For app storage: a collection. For a capability: its id (a read-only capability). */
  target: z.string().min(1).max(200),
  filter: z.record(z.string(), z.unknown()).optional(),
  sort: z.strictObject({ field: z.string().max(80), direction: z.enum(['asc', 'desc']) }).optional(),
  limit: z.number().int().min(1).max(500).optional(),
});
export type Binding = z.infer<typeof Binding>;

export type ScreenNode = {
  component: string;
  props?: Record<string, unknown>;
  bind?: z.infer<typeof Binding>;
  /** An action id from the app's manifest, run when the person activates the component. */
  action?: string;
  children?: ScreenNode[];
};

/** One node of a declarative screen: a catalog component, its props, an optional data binding, an optional action and children. */
export const ScreenNode: z.ZodType<ScreenNode> = z.lazy(() =>
  z.strictObject({
    component: Namespace,
    props: z.record(z.string(), z.unknown()).optional(),
    bind: Binding.optional(),
    action: Id.optional(),
    children: z.array(ScreenNode).max(100).optional(),
  }),
);

export const MAX_SCREEN_DEPTH = 12;
export const MAX_SCREEN_NODES = 500;

function measure(node: ScreenNode, depth = 1): { depth: number; nodes: number } {
  let maxDepth = depth;
  let nodes = 1;
  for (const child of node.children ?? []) {
    const m = measure(child, depth + 1);
    maxDepth = Math.max(maxDepth, m.depth);
    nodes += m.nodes;
  }
  return { depth: maxDepth, nodes };
}

/** A declarative screen. Small enough for the agent to write, review and render on every device. */
export const ScreenSpec = z
  .strictObject({ id: Id, title: Words(80), root: ScreenNode })
  .refine((s) => measure(s.root).depth <= MAX_SCREEN_DEPTH, { message: `A screen is at most ${MAX_SCREEN_DEPTH} levels deep`, path: ['root'] })
  .refine((s) => measure(s.root).nodes <= MAX_SCREEN_NODES, { message: `A screen has at most ${MAX_SCREEN_NODES} nodes`, path: ['root'] });
export type ScreenSpec = z.infer<typeof ScreenSpec>;

/** Checks that every component a screen uses exists in the catalog it will be rendered with. */
export function unknownComponents(screen: ScreenSpec, catalog: ReadonlyArray<Pick<ComponentSpec, 'name' | 'container'>>): string[] {
  const byName = new Map(catalog.map((c) => [c.name, c]));
  const problems: string[] = [];
  const walk = (n: ScreenNode) => {
    const spec = byName.get(n.component);
    if (!spec) problems.push(`Unknown component ${n.component}`);
    else if (!spec.container && (n.children?.length ?? 0) > 0) problems.push(`${n.component} can't contain children`);
    for (const c of n.children ?? []) walk(c);
  };
  walk(screen.root);
  return problems;
}
