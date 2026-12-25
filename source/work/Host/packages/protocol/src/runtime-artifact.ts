import{z}from'zod';
const hash=z.string().regex(/^[a-f0-9]{64}$/);
const path=z.string().min(1).max(300).regex(/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/).refine(s=>s.split('/').every(p=>p!=='.'&&p!=='..'));
const https=z.string().url().max(4096).refine(s=>{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password&&!u.hash;});
const origin=https.refine(s=>new URL(s).origin===s);
export const RuntimeArtifact=z.strictObject({
 path,role:z.enum(['entry','acp','app-server']),os:z.enum(['macos','linux']),arch:z.enum(['aarch64','x86_64']),sha256:hash,sizeBytes:z.number().int().positive().max(256_000_000),
 download:z.discriminatedUnion('kind',[
  z.strictObject({kind:z.literal('https'),url:https,origins:z.array(origin).min(1).max(4),sha256:hash,sizeBytes:z.number().int().positive().max(256_000_000)}),
  z.strictObject({kind:z.literal('local'),path,sha256:hash,sizeBytes:z.number().int().positive().max(256_000_000)}),
 ]),
 unpack:z.discriminatedUnion('format',[
  z.strictObject({format:z.literal('raw-native')}),
  z.strictObject({format:z.literal('tar-gzip-member'),member:path}),
 ]),
}).superRefine((a,ctx)=>{if(a.download.kind==='https'&&(!a.download.origins.includes(new URL(a.download.url).origin)||new Set(a.download.origins).size!==a.download.origins.length))ctx.addIssue({code:'custom',message:'Exact signed download origins required'});if(a.unpack.format==='raw-native'&&(a.download.sha256!==a.sha256||a.download.sizeBytes!==a.sizeBytes))ctx.addIssue({code:'custom',message:'Raw payload identity must match download'});});
export type RuntimeArtifact=z.infer<typeof RuntimeArtifact>;
