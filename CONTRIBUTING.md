# Contributing

Start with a small reproducible case using synthetic data. Open an issue for an unexpected result or a pull request for a focused change. Describe what happened before and after the change, include your Node and npm versions, and list any checks that failed or could not run.

For runtime changes, run `bash build-runtime.sh` from the repository root. For changes to dependency resolution or workbook handling, also run `bash build-runtime.sh --full`. Use a new temporary workspace for each trial. Keep local databases, logs, credentials, private adapters and generated packages out of commits.

For a change under `source/runtime-integration`, run `node scripts/refresh.mjs` before rebuilding. Include the inventory and descriptor changes for review. The tool refuses changes to the pinned host inputs. Propose host contract changes separately with a description of the compatibility impact and a test. Never edit a checksum just to make a failing test pass.

If you change how a write is dispatched, add a test with a concurrent duplicate, a conflicting body and a restart. Check the durable result and the receipt. Explain what happens if the caller stops before dispatch or loses the reply after dispatch.

Submit only work you have the right to contribute under the repository license. Identify the origin and terms of any third-party material. For sensitive issues use the [private reporting instructions](SECURITY.md).

## Browser changes

Read [Add an app](docs/discover.md) and [Reopen the same local file](docs/capability.md). Run `node --test browser/*.test.mjs lab/check.test.mjs`. Build both profiles and run the [two browser walkthroughs](docs/build.md#verify-a-change). Include a small, synthetic before-and-after case. Test adding the editor before Desk, removing the editor, reinstalling it and removing only Desk. A screenshot alone cannot establish file identity.

Propose changes to editor engines in their individual repositories. In this repository, pin an upstream release only after reviewing its entry, dependencies, rights, visual assets and access requirements. Keep generated files out of source.
