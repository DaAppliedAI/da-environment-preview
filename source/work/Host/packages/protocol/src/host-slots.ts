import { z } from 'zod';
import { Id, Namespace, Words } from './common.ts';
/** Targets are owning-app routes, never arbitrary URLs or execution requests. */
export const SlotTarget = z.strictObject({ route: Id });
export const AttentionItem = z.strictObject({id: Id, title: Words(80), state: z.enum(['needs-you','new','running','done']), sourceApp: Namespace, openTarget: SlotTarget});
export const SidebarSection = z.strictObject({id: Id, title: Words(80), rows: z.array(z.strictObject({id: Id,title: Words(80),openTarget: SlotTarget})).max(200)});
export const SlotToast = z.strictObject({id: Id,title: Words(80),openTarget: SlotTarget.optional()});
export const SlotPublishRequest = z.strictObject({method: z.literal('slots.publish'), attention: z.array(AttentionItem).max(200), sidebarSections: z.array(SidebarSection).max(30), toasts: z.array(SlotToast).max(3, 'Show at most 3 toasts at a time.'), composer: z.strictObject({id: Id}).optional()});
export type SlotPublishRequest = z.infer<typeof SlotPublishRequest>;
const published = <T extends z.ZodType>(item:T) => z.strictObject({publisher:Namespace,item});
export const HostSlotSnapshot = z.strictObject({attention:z.array(published(AttentionItem)),sidebar:z.strictObject({sections:z.array(published(SidebarSection))}),toasts:z.array(published(SlotToast)),composer:z.strictObject({publisher:Namespace,registration:z.strictObject({id:Id})}).nullable(),needsYouCount:z.number().int().nonnegative(),headerText:z.string().nullable()});
export type HostSlotSnapshot = z.infer<typeof HostSlotSnapshot>;
