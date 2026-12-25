import { z } from 'zod';
import { Key } from './common.ts';

/**
 * The prompt is built from layers, general to specific, always in this order.
 * core is the lab's; product, agent and kind layers come from a product (or an agent's publisher); skills from their publishers;
 * place from whoever keeps the place; person is the person's own rules, last. A person's words narrow what the agent does: they
 * never grant a tool or change what needs approval, which the harness checks in code whatever any layer says.
 */
export const PROMPT_LAYERS = ['core', 'product', 'agent', 'skill', 'kind', 'place', 'delivered', 'person'] as const;
export const PromptLayerKind = z.enum(PROMPT_LAYERS);
export type PromptLayerKind = z.infer<typeof PromptLayerKind>;

/** UTF-8 bytes one layer may use. Over budget is refused when the layer is defined; it is never cut silently. */
export const PROMPT_BUDGET_BYTES = { core: 4000, product: 4000, agent: 8000, skill: 24000, kind: 3000, place: 4000, delivered: 2000, person: 4000 } as const satisfies Record<PromptLayerKind, number>;

/** The personal settings and rules are checked separately; neither takes space from the other. */
export const PERSON_LAYER_PARTS = { settings: 1000, rules: 3000 } as const;

/** UTF-8 length, counted the same way on every platform. */
export function utf8Bytes(text: string): number {
  let n = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0) ?? 0;
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
  }
  return n;
}

/**
 * The person layer's words: the rules the person wrote, as the model reads them. Their settings are checked against the layer's
 * budget with these same words, so rules the settings accept always fit.
 */
export function personRulesText(rules: readonly string[]): string {
  return ['The person’s own rules:', ...rules.map((r) => `- ${r.trim()}`)].join('\n');
}

/** A prompt layer a product declares. The core layer is the lab's and place layers come with places, so a product declares only these three. */
export const ProductPrompt = z
  .strictObject({
    id: Key,
    layer: z.enum(['product', 'agent', 'kind']),
    /** For a kind layer: the place type it speaks for. */
    placeType: Key.optional(),
    text: z.string().min(1).max(PROMPT_BUDGET_BYTES.agent),
  })
  .superRefine((p, ctx) => {
    const bytes = utf8Bytes(p.text);
    const budget = PROMPT_BUDGET_BYTES[p.layer];
    if (bytes > budget) ctx.addIssue({ code: 'custom', message: `A ${p.layer} layer is at most ${budget} bytes; this one is ${bytes}`, path: ['text'] });
    if (p.layer === 'kind' && !p.placeType) ctx.addIssue({ code: 'custom', message: 'A kind layer names the place type it speaks for', path: ['placeType'] });
    if (p.layer !== 'kind' && p.placeType) ctx.addIssue({ code: 'custom', message: 'Only a kind layer names a place type', path: ['placeType'] });
  });
export type ProductPrompt = z.infer<typeof ProductPrompt>;
