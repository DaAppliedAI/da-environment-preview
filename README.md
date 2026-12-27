# Da Environment

**Research Preview · Browser and Mac · 0.1.0-dev.1**

[Archived edition · 10.5281/zenodo.25675199](https://doi.org/10.5281/zenodo.25675199) · [All versions](https://doi.org/10.5281/zenodo.25675198) · [Lab artifact](https://daappliedai.org/research/work/artifacts/da-environment/Overview?version=0.1.0-dev.1)

Da Environment is a modular host for applications, skills and local tools. We are investigating how people and AI agents can work on the same task while a person controls which tools are available and what those tools can read.

![Da Environment surrounded by DaDesk, DaDocs, DaSheets and DaSlides](lab/media/wide.png)

The poster illustrates the project's direction. The agent in the Mac example keeps a local draft. Neither download runs a model.

| What you want to try | How to start |
| --- | --- |
| [**Mac workspace ZIP**](https://github.com/DaAppliedAI/da-environment-preview/releases/download/v0.1.0-dev.1/Da-Environment-Mac.zip) | Extract the folder and open `Workspace/index.html` in Chrome. To use the Swift window, run `bash build.sh` in that folder on a Mac with Xcode Command Line Tools. [Five checks](mac/README.md) |
| [**Browser ZIP**](https://github.com/DaAppliedAI/da-environment-preview/releases/download/v0.1.0-dev.1/Da-Environment-browser.zip) | Extract the folder and open `Browser/index.html` in Chrome. Use Discover to add or remove apps. [Walkthrough](docs/capability.md) |

Both ZIPs are also in [archive](archive) for offline use. They use separate local stores. Start with sample data in a fresh profile.

[Checksums](archive/SHA256SUMS.txt) · [Screenshots and requirements](docs/workspace.md) · [Guides](docs/README.md) · [Contribute](CONTRIBUTING.md)

![Mac workspace with DaDesk, Office and DaAgent open together](docs/images/mac-tabs.png)

## Why we are building this

Imagine a team that already keeps presentation decks. They want a shared way to find a deck, check its details and prepare a handoff. Should adding a workspace require migrating the files? Should a tool that identifies the editor be able to read every slide?

We want a person and their AI colleagues to be able to turn an unforeseen need into a capability they can reuse, change and share. Da Applied AI Lab is testing which parts of that work can be shared across applications. This edition starts with three concrete decisions.

* The host controls the rail, settings and identity of a local file. The editor controls how to work on it.
* Adding a workspace gives the person another route to the same file. Removing it leaves the work with its editor.
* A skill supplies instructions. Permission to read information is a separate choice. A connector gets a specific operation with a defined result.

## Try the browser edition

1. Choose **Discover → DaSlides → Get**. Open **Garden talk** and add a question in Speaker notes. Click the slide to finish the edit.
2. Close Chrome and reopen the same page with the same profile. Choose **Slides → Garden talk** and check the note.
3. Add **DaDesk**. Open the same deck from Recent. Under **Settings → Apps and skills**, remove Desk and reopen the deck from Slides.
4. Open **Discover → Connectors → File details**. Review access, connect and choose the deck. Read its name, editor and modification time. Disconnect it under **Settings → Connections**.
5. Open **Discover → Skills → Check my work**. Read the instructions, add the skill for Slides and turn it on. Open the deck and choose **Skills** in the rail. Review or save the instructions.

![The Slides editor with a saved speaker note](docs/images/04-edit.png)

## What ships

| Component | What you can try |
| --- | --- |
| Browser host | Discover, settings, app placement, local file identity, pinned files, editor preferences and optional Desk navigation |
| Independent editors | [DaSlides](https://github.com/DaAppliedAI/daslides), [DaDocs](https://github.com/DaAppliedAI/dadocs) and [DaSheets](https://github.com/DaAppliedAI/dasheets) from their own pinned releases |
| Collection | [DaDesk](https://github.com/DaAppliedAI/dadesk) supplies the member declaration. The host renders the file browser and opens the requested editor. |
| Tools | Two local read-only tools in the browser, plus an MCP stdio server that exposes the public source catalogue |
| Skills | Three example instruction files, local Markdown import, editor assignment, enable, disable, inspect, export and remove |
| Runtime example | A separate client and adapter with durable receipts, interrupted write recovery and a stop check |

The browser does not run a model, sign in to third-party services, install native apps or sync devices. The local runtime example uses a separate store. The integration between an external agent and your actual editor data is an open engineering problem in this preview. See [agent access](docs/agents.md) and [evidence and limits](docs/capability.md).

Use synthetic files in a dedicated browser profile. All included editors share an origin. Moving the page, changing profiles or clearing browser data can make saved work unavailable. Keep independent copies of important work.

## Build a host

Use Git, tar, Node 24.23.x and npm 11 on a POSIX system. The first build fetches the selected Git tags and locked dependencies. Use a new checkout for distribution.

```sh
node --test browser/*.test.mjs lab/check.test.mjs
node browser/build.mjs
# Or include a single editor
node browser/build.mjs --apps=daslides
```

Open `dist/index.html` or `dist-daslides/index.html`. Keep the licence files and notices alongside the download. See [build profiles](docs/build.md) for other combinations, offline mirrors, layout standards and the adapter boundary.

## Build on this work

* [Architecture and design principles](docs/architecture.md) explain where the host stops, what an app supplies and which decisions are still open.
* [Add an app](docs/discover.md) covers the declaration, media checks, permissions and reference adapter.
* [Connect a tool or add a skill](docs/agents.md) documents the exact protocol, scope and recovery limits.
* [Run and evaluate the preview](docs/capability.md) includes reproducible tasks and unanswered research questions. [Stewardship](GOVERNANCE.md) describes how proposed changes are reviewed.
* Cite the exact software version using [CITATION.cff](CITATION.cff). [Lab records](lab/records.json) pair the artifact with the shared-file capability. Check [release status](docs/release.md) before citing a release or an archive identifier.

## Run the portable runtime separately

The runtime example demonstrates recovery after an interrupted response. The browser edition uses browser storage and does not depend on this service. Neither demonstration connects to a managed cloud provider.

Build a client that can recover the result of a write after a lost reply. This source release includes a TypeScript client, a replaceable example adapter and the backend and protocol code they use. It runs locally with ObjectStack and SQLite. You can try it without a model, account, API key or running desktop app.

## Try a write, a restart and a stopped request

Use a fresh checkout, Bash, standalone Node.js 24.23 or newer in the 24 series, and npm 11. Allow access to the public npm registry for locked dependencies. Use a platform supported by the native SQLite package. The build uses a separate temporary directory and prints its location.

```sh
bash build-runtime.sh
```

Look for `"records":1`, `"receipts":1` and `"stoppedActionWrites":0` on each example run. The [example](source/runtime-integration/example/smoke.mjs) submits the same write twice concurrently. Both calls must return the same receipt. Changing the body under the same key must fail. The example stops the host, opens it again, looks up the receipt and checks that a new write produced no effect. It reads the database after closing the host.

The command checks the source inventory, compiles the library and a typed client, then runs the example and runtime tests against the build and the standalone deployment. It checks runtime identity and behavior separately from the workbook compatibility tests.

## What to change

| Goal | Start here |
| --- | --- |
| Call the six tools or handle an uncertain write | [Interface](source/runtime-integration/API.md) and [client](source/runtime-integration/src/index.ts) |
| Adapt an existing service | [Local adapter](source/runtime-integration/example/adapter.ts) and [host responsibilities](source/runtime-integration/NATIVE-WIRING.md) |
| Inspect transaction and recovery behavior | [Backend](source/work/Host/packages/backend/src) and [behavior tests](source/runtime-integration/test/runtime.test.mjs) |
| Verify dependency compatibility | [Dependencies](source/runtime-integration/DEPENDENCIES.md) and [workbook tests](source/runtime-integration/test/exceljs.test.mjs) |

## Current limits

The local adapter uses synthetic data and a single writer per workspace. It does not authenticate production users. A request interrupted after dispatch can have an unknown result. Recover its receipt before deciding whether another write is safe.

The optional workbook checks have intermittently lost shared strings or rows during streaming reads. To include all workbook checks, run `bash build-runtime.sh --full`. A failure exits unsuccessfully. Keep the failure output and avoid using this path for important workbooks.

This repository excludes the native desktop installer, signed distribution channel, private adapters and production integrations. The browser build fetches the editors at their own releases.

Dawlad AI maintains this research preview on a best-effort basis. See [contributions](CONTRIBUTING.md), [security reports](SECURITY.md), [source and dependencies](NOTICE.md) and the [MIT license](LICENSE).
