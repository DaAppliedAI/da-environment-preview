# Build and lay out a host

Use Git, tar, npm 11 and Node 24.23.x. Work from a fresh checkout. A command selects the source inputs **before** fetching them. This is also the order in which to diagnose a missing editor.

| Desired distribution | Command | Open |
| --- | --- | --- |
| All four apps | `node browser/build.mjs` | `dist/index.html` |
| DaSlides alone | `node browser/build.mjs --apps=daslides` | `dist-daslides/index.html` |
| DaDocs and DaSheets | `node browser/build.mjs --apps=dadocs,dasheets` | `dist-dadocs-dasheets/index.html` |
| Desk with DaSlides | `node browser/build.mjs --apps=daslides,dadesk` | `dist-daslides-dadesk/index.html` |

Order in the output name follows the catalogue. Unknown IDs, duplicates and Desk with no compatible editor are rejected. An editor has its own starter. Desk projects its upstream membership onto the selected editors. It never fetches an extra editor at runtime. A narrower build still contains the host's skills and connectors.

**Get** adds an included app to this profile. It does not download code. **Remove** takes it off the rail and keeps local files. A new app family needs a reviewed build adapter, starter and tests. This host cannot install arbitrary remote plug-ins. See [the declaration contract](discover.md).

For local Git mirrors, set `DA_SOURCES` to a folder with repositories named by catalogue ID. Each must contain the pinned commit. The package cache also needs the locked dependencies for an offline build. After a full build, add `--shell-only` with the same app selection to iterate on the host. Use a fresh full build for distribution. Zip the complete output folder with the notices, licences and `index.html`. A local checksum can be obtained with `shasum -a 256` followed by the ZIP path.

## What is centralized

| Concern | Authoritative files and behavior |
| --- | --- |
| Palette and type | [Contour host tokens](../browser/tokens.css), [font faces and host layout](../browser/app.css) and locally bundled Inter and Newsreader. The host follows system light and dark appearance. |
| Actions and layout | [Shared rendering](../browser/library.js) and [host surfaces](../browser/library.css) provide rows, scope disclosures, keyboard-operable switches, information panels, dialogs and Settings navigation. |
| Identity | [Solar paths](../browser/solar.json) and [catalogue](../browser/catalogue.json). Apps supply their coloured tile, two glyph states, release identity and poster variants. The host chooses where to display each. |
| Navigation | [Host shell](../browser/app.js). Desktop shows one rail, 76 pixels normally and 60 compact. The sidebar belongs to Desk or Settings. Selecting a file replaces the home and uses the remaining area. At widths up to 760 pixels navigation moves below the content. |

Editors own their internal canvas and controls. The shared host stylesheet stops at the editor frame. This is a portable copy of the host theme, with no live dependency on the Lab's private design workspace. Application teams can use different internal technology. The host checks metadata and paths. Rendered screenshots and keyboard interaction still need review.

## Verify a change

Run `node --test browser/*.test.mjs lab/check.test.mjs`. Build the full and Slides-only profiles. With Playwright available to Node and Chrome on the machine, run `node browser/walkthrough.cjs` followed by `node browser/host-walkthrough.cjs`. Set `CHROME` to a browser executable and `DA_SHOTS` to a directory for screenshots if desired. The scripts use disposable profiles and check for network requests. [What to look for](capability.md).
