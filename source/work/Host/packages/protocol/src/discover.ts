import {z} from 'zod';
import {Id,Namespace, SemVer, Sha256} from './common.ts';
import type {AppManifestV2} from './desktop-bundles.ts';

const line=(length:number)=>z.string().max(length).regex(/^[^\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+$/u).refine(s=>s.trim().length>0);
const publicLink=z.string().url().max(300).refine(s=>{
  if(!URL.canParse(s))return false;
  const url=new URL(s);
  return url.protocol==='https:'&&!url.username&&!url.password&&!url.search&&!url.hash;
});
/** Included in the signed raw archive, alongside index.html. Never a source of permissions. */
export const DiscoverListing=z.strictObject({
  schema:z.literal(1), id:Namespace, version:SemVer, publisher:line(100),
  price:z.literal('free').optional(),
  source:z.strictObject({commit:z.string().regex(/^[a-f0-9]{40}$/),repository:z.string().regex(/^https:\/\/github\.com\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/).optional()}).optional(),
  posters:z.strictObject({
    wide:z.strictObject({file:z.literal('poster-wide.png'),alt:line(160)}).optional(),
    square:z.strictObject({file:z.literal('poster-square.png'),alt:line(160)}).optional()
  }).optional(),
  previews:z.array(z.strictObject({file:z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,80}\.png$/),headline:line(65),alt:line(160)})).min(1).max(6).optional(),
  skills:z.array(z.strictObject({name:line(80),description:line(200),instructions:z.string().trim().min(1).max(6000)})).max(6).optional(),
  kit:z.strictObject({name:line(70),outcome:line(140),members:z.array(z.strictObject({id:Namespace,version:SemVer})).min(2).max(8)}).optional(),
  category:line(48), outcome:line(140), keywords:z.array(line(40)).max(12),
  releaseNotes:line(500), privacy:line(400), support:publicLink.optional(), privacyUrl:publicLink.optional(),
  coverAlt:line(140).optional(), theme:z.enum(['sand','slate','plum']).optional(),
  sidebars:z.array(z.strictObject({place:Id,lists:z.array(Id).max(24)})).max(6).optional(),
  connections:z.array(z.strictObject({
    id:Namespace, name:line(60), provider:z.enum(['composio','mcp']), operator:line(100),
    destination:publicLink, signIn:line(80),retention:line(240),
    actions:z.array(z.strictObject({name:line(80),effect:z.enum(['read','draft','write','send']),purpose:line(160),data:line(160)})).min(1).max(12)
  })).max(8)
});
export type DiscoverListing=z.infer<typeof DiscoverListing>;
export function listingFor(manifest:AppManifestV2,input:unknown){
  const parsed=DiscoverListing.safeParse(input);
  if(!parsed.success) return;
  const d=parsed.data;
  if(d.id!==manifest.id||d.version!==manifest.version||d.publisher!==manifest.publisher||
    Boolean(manifest.cover)!==Boolean(d.coverAlt)|| (d.theme && manifest.app?.kind!=='main') ||
    new Set(d.connections.map(c=>c.id)).size!==d.connections.length) return;
  if(d.kit&&(!d.kit.members.some(m=>m.id===manifest.id&&m.version===manifest.version)||new Set(d.kit.members.map(m=>m.id)).size!==d.kit.members.length))return;
  if(d.previews&&(d.previews[0]?.file!==manifest.cover||d.previews[0]?.alt!==d.coverAlt||new Set(d.previews.map(p=>p.file)).size!==d.previews.length))return;
  if(d.posters && (!d.previews || (!d.posters.wide&&!d.posters.square) ||
    d.previews.some(p=>/^poster-(wide|square)\.png$/i.test(p.file)) ||
    Object.values(d.posters).some(p=>p?.file===manifest.icon))) return;
  if(d.skills&&new Set(d.skills.map(s=>s.name.toLowerCase())).size!==d.skills.length)return;
  if(d.sidebars){
    const app=manifest.app;
    if(app?.kind!=='main'||new Set(d.sidebars.map(s=>s.place)).size!==d.sidebars.length)return;
    const places=app.places.map(p=>typeof p==='string'?p:p.id);
    if(d.sidebars.some(s=>!places.includes(s.place)||new Set(s.lists).size!==s.lists.length||
      s.lists.some(id=>!app.sidebarLists.includes(id))))return;
  }
  return d;
}
export const RegistryPin=z.strictObject({
  schema:z.literal(1),id:Namespace,version:SemVer,publisher:line(100),
  repository:z.literal('local-git').or(z.string().regex(/^https:\/\/github\.com\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/)),
  commit:z.string().regex(/^[a-f0-9]{40}$/),sha256:Sha256
});
