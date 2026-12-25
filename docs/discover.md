# Add an app to Discover

A contributor supplies an editor or a collection. The host keeps the rail, app state, placement, access descriptions, preferences and document identities. In the browser all included editors share one origin. Only reviewable, pinned first-party code belongs here. There is no plugin sandbox.

## Start with DaSlides

Read [the catalogue](../browser/catalogue.json), [the validator](../browser/contract.mjs), [the build adapter](../browser/build.mjs) and [the host](../browser/app.js). Each editor has one entry point. Its home appears on its own. Opening a file replaces the home with the editor and retains the rail. Desk adds a file browser with type filters, pinned files and a Create menu. It uses upstream [collection declarations](https://github.com/DaAppliedAI/dadesk/blob/73742987dbc3339f9d4b4b613c8fa2b21f8dd173/apps/dadesk/collection.json) to request those same editors. It never writes a second copy.

![Desk showing the three files after editing](images/08-desk.png)

| Required input | How to check it |
| --- | --- |
| Unique lowercase ID, Da name, kind, file noun, summary and release notes | Describe one action the reader can do. Use short, plain text. The ID must match the name and repository. |
| Source identity | Pin a reviewed 40-character commit at the exact release tag. Match the Lab artifact ID, version, repository, entry and release link. Keep the package lock. |
| Tile and glyphs | Supply the app’s square SVG tile, plus two distinct 24-unit path descriptions in `glyph.outline` and `glyph.filled`. The host applies colour and selection. |
| Posters | Provide distinct PNGs under `lab/media`, at most 4 MiB each. Use `banner.png` at 1600 × 520, `wide.png` at 1600 × 900 and `portrait.png` at 1080 × 1350. Include a real screen, readable name and one job. |
| Views and access | Editors declare `home` and `editor` with `document` and `preferences`. Collections declare `collection` with `index` and `open`. The member list must point to distinct editors. |
| Evidence and rights | Supply two useful states of the same synthetic task, the steps that caused the change, an unavailable case and origin and licence records. Confirm the artwork and text really describe this version. |

The validator checks structure, identifiers, paths, member references, fixed access sets and glyph shapes. The build checks Git identity, upstream records and PNG dimensions and rejects identical poster bytes. A human still checks image content, legibility, visual fidelity and rights. The browser walkthrough decodes the rendered media. To add a new family update the reviewed build adapter, the starter renderer and the walkthrough alongside the catalogue. Unknown entry layouts fail closed.

## State and access

The browser host creates one ID per file, stores one serialized revision with its title and uses a separate preference namespace. The upstream engine rejects stale revisions. With Web Locks, writes serialize on the document key. Keep a file open in one tab at a time. A collection has no editor frame. Removing it changes only its enabled state. If an editor is missing, follow its Get link and open the retained file from its home.

A trusted frame receives the selected file and a scoped storage interface. Same-origin JavaScript can still access browser storage directly. Never load arbitrary URLs, secrets or unreviewed code. Managed sign-in, MCP accounts, remote tools and native installation are outside this edition. A deployment operator would arrange provider credentials behind a service and present account consent to each user. Never embed an operator project key in the browser or request it from an end user.

## Desktop compatibility

The desktop submission format is separate. Its signed manifest and app declaration must agree on the name and icon path. Its main-app review uses a square SVG or 1024 × 1024 PNG, two distinct in-use captures of at least 780 × 480 in either orientation, and optional 1920 × 1080 wide and 1200 × 1200 square posters. The first preview must match the declared cover and alternative text. Bind captures to the tested desktop package. Do not relabel browser posters or captures as native evidence.
