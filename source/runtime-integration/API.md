# Public developer interface 0.3.0

Target **{{SOURCE}}**; inventory **{{INVENTORY_SHA256}}**; candidate **{{CANDIDATE_SHA256}}**. Interface 0.3.0, backend 0.1.0, host API 0.1.35, ObjectStack 18.6.0, MCP 2025-11-25. One pinned candidate supplies API, literal declaration types, schemas, example, deploy and rendered docs. Node >=24.23.0 <25 required; Mac kit 24.18.1 unqualified.

## Transport and authority

`createRuntimeClient({gate, compatibility, provider?})` returns a frozen client. The default provider is `dawlad.metadata`. The trusted host supplies `gate(request)` and retains app identity, actor identity, grants, current frame and process custody. Each wire request is exactly:

```json
{"method":"services.call","provider":"dawlad.metadata","service":"metadata","tool":"backend_get","arguments":{"object":"da_document_resource","id":"note-1"}}
```

The result envelope is `{availability, result?, message?}`. The original r7 transport validates the availability and its result schema. Unknown availability, a mismatched receipt/resource identity or invalid result cannot establish success. Calls carry no endpoint, bearer credential, app ID, actor, frame or `_meta`. Native admission supplies its own metadata downstream. Passing a user-controlled callback gives that callback only its own authority; the client cannot grant access.

`SERVICE_TOOLS` is the actual independently reviewed r7/r8 signed-service schema subset, bundled unchanged. The example adapter compiles its input schemas with Ajv. Full machine-readable copies are in `schemas/service-tools.json`. `index.d.ts` is the standalone public type surface. Runtime schemas remain authoritative. Arbitrary objects/actions are refused by the r7 backend even if a caller supplies syntactically valid strings.

## Operations

| Method | Tool and result | Behaviour |
| --- | --- | --- |
| `discover()` | `backend_references_context` | Fresh context: workspace ID, current allowed object names, declared six-tool subset. Contains no records. Inventory is not permission. |
| `query(object, params?, {signal}?)` | `backend_query` | Current-app records with supported ObjectUI query parameters. Unsupported expansion refuses; page limit 1,000. |
| `list(object, {signal}?)` | `backend_list` | At most 100 current-app records; use query for paging. |
| `get(object, id, {signal}?)` | `backend_get` | Exact current-app record or null. Reference identity grants no access. |
| `invoke(request, {signal}?)` | `backend_invoke` | Named create/update/undo with revision and durable request identity. No implicit retry. |
| `receipt(requestId)` / `recover(requestId)` | `backend_receipt` | Original durable receipt in current actor/app/workspace scope, or null. Read-only. |

Action fields: `action` is `da_record_create`, `da_record_update` or `da_record_undo`; `object`, `id`, `requestId` are bounded IDs; `expectedRevision` is nonnegative; optional `values` and `undoReceiptId` follow the r7 schema. Create uses expected revision 0 (absent). Identity, namespace, owner and revision fields cannot be supplied in values. A request is capped at 2 MB by the backend. Undo requires its permitted update receipt and the current exact revision.

Resource identity is `{workspaceId, owningApp, object, id, revision}`. A receipt is `{receiptId, requestId, state:'committed', resource, record, replayed}`. Replays preserve receipt identity and effect revision. `recover` alone does not compare a caller's proposed body against the original body; retain the original and never infer a new body is authorized from receipt presence.

## Stop, withdrawal and errors

The unchanged r7 client checks AbortSignal before dispatch (zero gate calls), and after dispatch (a write becomes `uncertain`). It never reconstructs or retries an interrupted request. The host remains responsible for cancellation of already-running work. The example adds an adapter-level persistent Stop and live object withdrawal. Receipt reads remain possible after Stop; after withdrawal receipts referring to withdrawn objects refuse. Discovery may still return declarations while stopped: no discovered operation bypasses current checks.

`BackendRefusal.code` is one of `unavailable`, `not-installed`, `disconnected`, `denied`, `conflict`, `uncertain`, `stopped`. `conflict` requires current revision/body reconciliation; `denied` requires the owner to change access outside this API; `uncertain` requires original receipt/state inspection. There is no broad catch-and-retry policy. Schema decoding errors also fail closed; they do not prove an effect absent.

## Replaceable adapter

`example/adapter.ts` implements the supported six tools over the unmodified r7 `openLocalBackend`, not an imitation data store. Its ObjectKernel bootstraps the actual ObjectStack plugins, r7 metadata, request ledger and SQLite transactions. Its host-only methods `stop`, `withdraw`, `close` are not public consumer tools. Each root is single-writer; concurrent promises are serialized by the r7 backend. Neither the example constructor nor its local policy is a production authentication boundary. Replace only this composition with the native gate; do not expose `openLocalBackend`, an engine or host binding to an untrusted app.
