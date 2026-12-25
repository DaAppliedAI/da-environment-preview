# Dependency compatibility

The lockfile pins the ObjectStack packages to 18.6.0 and ExcelJS to 4.4.0. The overrides in package.json include unzipper 0.12.5 and uuid 11.1.1 under ExcelJS. Both are outside the dependency ranges declared by ExcelJS. The checks exercise conditional formatting, ordinary workbook reads and streaming reads of synthetic workbooks.

Streaming has intermittently returned unresolved shared strings or no rows. Run the full checks before relying on this combination. A passing runtime example says nothing about workbook compatibility.

The native SQLite binding and esbuild depend on the platform. Use a standalone Node.js installation with npm and the locked versions. The example is intended for disposable, local data.
