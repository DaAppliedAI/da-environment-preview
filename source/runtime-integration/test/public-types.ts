import {createRuntimeClient,COMPATIBILITY,type Gate,type ActionRequest,type RuntimeClient} from '../index.js';
declare const admitted:Gate;
const client:RuntimeClient=createRuntimeClient({gate:admitted,compatibility:COMPATIBILITY});
const request:ActionRequest={action:'da_record_create',object:'da_document_resource',id:'type-example',expectedRevision:0,requestId:'type-create',values:{title:'Typed consumer'}};
void client.invoke(request);void client.discover();void client.recover(request.requestId);
// @ts-expect-error The public interface has no claimed actor field.
const forged:ActionRequest={...request,actorId:'forged'};
void forged;
