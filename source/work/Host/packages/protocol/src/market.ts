import {z} from 'zod';
import {Namespace,SemVer} from './common.ts';
const line=(max:number)=>z.string().trim().min(1).max(max).regex(/^[^\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+$/u);
const text=z.string().trim().min(1).max(6000).regex(/^[^\0\u202a-\u202e\u2066-\u2069]+$/u);
const common={schema:z.literal(1),id:Namespace,version:SemVer,publisher:Namespace,name:line(72),description:line(175),privacy:line(380),releaseNotes:line(380)};
export const managed={github:['GitHub','https://github.com'],slack:['Slack','https://slack.com'],gmail:['Gmail','https://mail.google.com'],googledrive:['Google Drive','https://drive.google.com'],googlecalendar:['Google Calendar','https://calendar.google.com']} as const;
const destination=line(250).refine(s=>{
 try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&!u.search&&u.hostname.includes('.')&&!u.hostname.endsWith('.local')&&!/^\d+\./.test(u.hostname)}catch{return false}
},'Use a public HTTPS address without secrets or query parameters.');
export const MarketItem=z.discriminatedUnion('kind',[
 z.strictObject({...common,kind:z.literal('skill'),instructions:text,when:line(220),stop:line(240),example:z.strictObject({input:text,output:text}),targets:z.array(Namespace).max(12),connections:z.array(Namespace).min(1).max(6).optional()}),
 z.strictObject({...common,kind:z.literal('connection'),provider:z.enum(['composio','mcp']),service:Namespace,operator:line(80),destination,signIn:line(100),retention:line(280),costs:line(220).optional(),actions:z.array(z.strictObject({name:line(75),effect:z.enum(['read','draft','write','send']),purpose:line(165),data:line(160),result:line(160)})).min(1).max(12)}),
 z.strictObject({...common,kind:z.literal('kit'),members:z.array(z.strictObject({id:Namespace,version:SemVer})).min(2).max(8)})
]).superRefine((m,ctx)=>{
 const fail=(message:string)=>ctx.addIssue({code:'custom',message});
 if(m.kind==='connection'){
   if(m.provider==='composio'){
     const entry=managed[m.service as keyof typeof managed];
     if(!Object.hasOwn(managed,m.service)||m.name!==entry?.[0]||m.destination!==entry?.[1]||m.operator!==(['github','slack'].includes(m.service)?entry[0]:'Google')||m.signIn!==m.operator+' OAuth')fail('Service details do not match the managed provider.');
   }
   if(new Set(m.actions.map(a=>a.name.toLowerCase())).size!==m.actions.length)fail('Each action needs its own name.');
 }
 if(m.kind==='kit'&&new Set(m.members.map(a=>a.id)).size!==m.members.length)fail('Choose each member once.');
 if(m.kind==='skill'&&m.connections&&(m.connections.includes(m.id)||new Set(m.connections).size!==m.connections.length))fail('Choose each linked connection once.');
 if(m.kind==='skill'&&new Set(m.targets).size!==m.targets.length)fail('Choose each workspace once.');
});
export type MarketItem=z.infer<typeof MarketItem>;
export const MarketRecord=z.strictObject({item:MarketItem,commit:z.string().regex(/^[a-f0-9]{40}$/),receipt:z.string().regex(/^[a-f0-9]{64}$/),file:Namespace});
export type MarketRecord=z.infer<typeof MarketRecord>;
