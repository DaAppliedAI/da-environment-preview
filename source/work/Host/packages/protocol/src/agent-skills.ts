import { z } from "zod";
export const releaseVersionSchema=z.string().regex(/^\d{1,8}\.\d{1,8}\.\d{1,8}$/);
export const skillContentSchema=z.strictObject({
 instructions:z.string().min(1).max(24000),
 references:z.array(z.strictObject({path:z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}\.md$/),content:z.string().min(1).max(32000),sha256:z.string().regex(/^[a-f0-9]{64}$/)})).max(16),
}).superRefine((s,ctx)=>{if(new Set(s.references.map(r=>r.path)).size!==s.references.length)ctx.addIssue({code:"custom",message:"Duplicate skill reference."});});

export type SkillContent=z.infer<typeof skillContentSchema>;
const skillId=z.string().min(1).max(160);
export const selectedSkillSchema=z.strictObject({id:skillId,revision:z.number().int().positive()});
export type SelectedSkill=z.infer<typeof selectedSkillSchema>;
export const skillRecordSchema=z.strictObject({
 id:skillId,name:z.string().min(1).max(100),description:z.string().max(1000),revision:z.number().int().positive(),
 installed:z.boolean(),enabled:z.boolean(),content:skillContentSchema,updatedAt:z.number().int().nonnegative(),
 source:z.discriminatedUnion("kind",[
  z.strictObject({kind:z.literal("private"),provenance:z.string().min(1).max(1000),proposal:z.strictObject({taskId:skillId,runId:skillId,requestId:skillId,digest:z.string().regex(/^[a-f0-9]{64}$/)}).optional()}),
  z.strictObject({kind:z.literal("catalog"),id:z.string().min(1).max(100),version:releaseVersionSchema,sha256:z.string().regex(/^[a-f0-9]{64}$/),publisher:z.string().min(1).max(100)}),
 ]),
});
export type SkillRecord=z.infer<typeof skillRecordSchema>;
export type SkillState={records:Record<string,SkillRecord>;revisions?:Record<string,SkillRecord>};
export const selectedSkillCommandSchema=z.discriminatedUnion("method",[
 z.strictObject({method:z.literal("skills.list")}),
 z.strictObject({method:z.literal("skills.instructions"),id:skillId,revision:z.number().int().positive()}),
 z.strictObject({method:z.literal("skills.reference"),id:skillId,revision:z.number().int().positive(),path:z.string().min(1).max(84),sha256:z.string().regex(/^[a-f0-9]{64}$/)}),
]);
export type SelectedSkillCommand=z.infer<typeof selectedSkillCommandSchema>;
/** A chat may save a private procedure for review, but cannot enable it or grant tools. */
export const privateSkillDraftSchema=z.strictObject({method:z.literal("skills.propose"),requestId:skillId,name:z.string().min(1).max(100),description:z.string().max(1000),instructions:z.string().min(1).max(24000)});
export const skillCommandSchema=z.union([selectedSkillCommandSchema,privateSkillDraftSchema]);
export type SkillCommand=z.infer<typeof skillCommandSchema>;

export const skillsStateSchema=z.strictObject({version:z.literal("skills-state/1"),records:z.record(z.string(),skillRecordSchema),revisions:z.record(z.string(),skillRecordSchema).optional()});
