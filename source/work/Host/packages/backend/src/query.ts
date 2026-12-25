import {QueryWithTransportSchema} from '@objectstack/spec/data';
import {serializeOrderBy} from '@object-ui/data-objectstack';
import type {QueryParams} from '@object-ui/types';
import {BackendRefusal} from './client.ts';

/** Mechanical boundary lowering only; ObjectStack owns predicates, operators and evaluation. */
export function parseBackendQuery(object:string,params:QueryParams={}){
  const allowed=['$select','$filter','$orderby','$skip','$top','$expand','$search','$searchFields','$count'];
  if(Object.keys(params).some(k=>!allowed.includes(k)))throw new BackendRefusal('denied','Only public ObjectUI query parameters are accepted; native context cannot be supplied.');
  if(params.$expand?.length)throw new BackendRefusal('unavailable','This candidate does not expose cross-resource expansion; resolve a permitted resource explicitly.');
  const sort=serializeOrderBy(params.$orderby);
  const orderBy=sort?.split(',').filter(Boolean).map(clause=>{const [field,order='asc']=clause.trim().split(/\s+/);return {field,order};});
  const parsed=QueryWithTransportSchema.safeParse({object,...params,$orderby:undefined,...(orderBy?{orderBy}:{})});
  if(!parsed.success)throw new BackendRefusal('unavailable',`Unsupported query: ${parsed.error.issues[0]?.message??'invalid input'}`);
  const query=parsed.data;
  if((query.limit??100)>1000)throw new BackendRefusal('unavailable','Query page exceeds 1000 records.');
  return query;
}

/** Map only record-id columns, retaining operator/value semantics from the upstream parse. */
export function nativeRecordPredicate(where:unknown):unknown{
  if(!where||typeof where!=='object'||Array.isArray(where))return where;
  return Object.fromEntries(Object.entries(where).map(([key,value])=>[
    key==='id'?'resource_id':key,
    key==='$and'||key==='$or'?Array.isArray(value)?value.map(nativeRecordPredicate):value:key==='$not'?nativeRecordPredicate(value):value,
  ]));
}
