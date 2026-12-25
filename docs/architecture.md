# How the environment fits together

A team wants to carry a project from a workbook to a presentation. It should be able to change the way it finds files without changing who owns the files. It should also be able to ask which app opens a file without exposing the contents of the workbook. These are the two questions behind the current preview.

## Current implementation

```mermaid
flowchart TD
  Person --> Host["Da Environment browser host"]
  Host --> UI["Discover • Settings • one rail"]
  Host --> Store["Browser file index and revisions"]
  Host --> Editors["Independent editor frames"]
  Host --> Desk["Optional DaDesk view"]
  Desk -->|existing file ID| Host
  Editors -->|scoped storage interface| Store
  Host --> Consent["Local tool consent and skill choices"]
  Consent --> Details["Read selected file metadata"]
  Client["External MCP client"] --> Catalogue["stdio • public catalogue only"]
```

**Host.** The browser application owns navigation, file IDs, local preferences and which apps are enabled. Every packaged editor uses the same rail. The Desk view asks the host to open an existing file. It holds no private copy of the file.

**Application.** A working experience with its own home, icon and version. The independently maintained apps can also run from their own repositories. A collection names compatible editors and contributes a way to find and open work. The catalogue describes the inputs to this build.

**Capability.** An outcome someone can demonstrate. Reopening a file across workspaces involves several applications. A single application can provide several capabilities. In the [Lab record](../lab/records.json), the software artifact names the tested version, entry point and source revision. Its capability states what to try and how to judge the result.

**Adapter.** The [build adapter](../browser/build.mjs) connects a pinned editor to the host storage interface. When the upstream entry changes, the build refuses an unknown layout. The [tool adapter](../browser/tools.mjs) handles read-only operations. The [runtime adapter example](../source/runtime-integration/example/adapter.ts) is a separate experiment in durable writes.

**Runtime.** The local service example persists an operation receipt so a caller can recover a result after an interrupted reply. It uses SQLite and synthetic data. The browser does not use this service. Neither the recovery example nor the catalogue server authorizes screen control.

## Design principles for this edition

1. Start from the existing system of record. Route a user back to the same file ID. Prove that removing a workspace leaves the file intact.
2. Separate instructions from authority. A person can inspect, save or remove a skill without connecting a service. Recheck access at each tool call.
3. Describe results precisely. A tool list is evidence of discovery. A receipt represents a specific operation. Reopen the record to test the outcome.
4. Keep components independently useful. A contributor can build just one editor, reuse the tool example, implement a different adapter or reproduce the runtime experiment separately.
5. Make changes inspectable. Pin releases, preserve original authorship and document what fails. Use synthetic examples for public evidence.

## What we are investigating

Can a person and an authorized agent use the same revision of a file and recover safely when a response is lost? Which operations need a fresh decision? How do alternative workspaces affect the time and mistakes involved in resuming work? These are questions for further study. The walkthroughs demonstrate behavior on synthetic examples. They are not comparative studies.

A production deployment would also need authenticated identity, durable organizational permissions, revocation, provider choice and supervision. Agents with continuing team responsibilities, remote MCP connections and shared institutional memory are intended areas of work. This edition provides no such service.
