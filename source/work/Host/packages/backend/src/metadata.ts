import {defineStack} from '@objectstack/spec';
import {ObjectSchema, Field} from '@objectstack/spec/data';
import type {Field as FieldDefinition} from '@objectstack/spec/data';
import {ActionSchema, ViewSchema} from '@objectstack/spec/ui';

export const UPSTREAM_VERSION = '18.6.0' as const;
export const FIXTURE_VERSION = '0.1.0' as const;
const common = {
  workspace_id: Field.text({required:true,hidden:true,readonly:true}),
  owning_app: Field.text({required:true,hidden:true,readonly:true}),
  owner_id: Field.text({hidden:true,readonly:true}),
  content_revision: Field.number({required:true,hidden:true,readonly:true}),
  title: Field.text({required:true}),
  resource_id: Field.text({required:true,hidden:true,readonly:true}),
};
const object = (name: string, label: string, fields: Record<string, FieldDefinition>) => ObjectSchema.create({
  name, label, pluralLabel: `${label}s`, systemFields:false,
  fields:{...common,...fields}, sharingModel:'private',tenancy:{enabled:true,tenantField:'workspace_id'},
});
export const objects = [
  object('da_course_reference','Course reference',{course_id:Field.text({required:true}),source:Field.json()}),
  object('da_lecture_note','Lecture note',{course_id:Field.text({required:true}),body:Field.textarea(),source_anchor:Field.json()}),
  object('da_study_kit','Study kit',{course_id:Field.text({required:true}),payload:Field.json({required:true})}),
  object('da_study_progress','Study progress',{course_id:Field.text({required:true}),payload:Field.json({required:true})}),
  object('da_document_resource','Document resource',{body:Field.textarea(),document_reference:Field.json(),media_type:Field.text()}),
  object('da_attachment','Attachment',{document_id:Field.text({required:true}),document_revision:Field.number({required:true}),sha256:Field.text({required:true}),byte_length:Field.number({required:true}),media_type:Field.text({required:true})}),
];
export const views = objects.map(o => ViewSchema.parse({object:o.name,
  list:{label:`All ${o.pluralLabel}`,type:'grid',columns:[{field:'title'},{field:'content_revision'}],sort:[{field:'title',order:'asc'}],pagination:{pageSize:25}},
  form:{type:'simple',sections:[{label:'Details',fields:Object.keys(o.fields).filter(f=>!['workspace_id','owning_app','owner_id','content_revision','resource_id'].includes(f))}]},
}));
export const actions = ['create','update','undo'].map(verb => ActionSchema.parse({
  name:`da_record_${verb}`,label:`${verb[0]!.toUpperCase()}${verb.slice(1)} record`,type:'api',
  target:`da_record_${verb}`,
}));
export const stack = defineStack({
  manifest:{id:'ai.dawlad.backend-example',namespace:'da',version:FIXTURE_VERSION,type:'app',name:'DA learning resources',engines:{protocol:'^18'}},
  objects, views, actions,
});
/** Adapter's private request ledger: not another app metadata framework. */
export const receiptObject = ObjectSchema.create({name:'da_backend_receipt',label:'DA backend receipt',systemFields:false,
  fields:{request_key:Field.text({required:true,unique:true}),scope_key:Field.text({required:true}),body_hash:Field.text({required:true}),payload:Field.json({required:true}),before:Field.json()},
});
/** Native workspace identity lives in the same durable database and backup. */
export const workspaceObject=ObjectSchema.create({name:'da_backend_workspace',label:'DA native workspace identity',systemFields:false,fields:{workspace_id:Field.text({required:true})}});
