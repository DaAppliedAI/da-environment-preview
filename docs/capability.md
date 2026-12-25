# Reopen the same local file

The host supplies a common file identity. DaSlides, DaDocs and DaSheets supply editing. DaDesk is an optional collection. All four releases in this walkthrough use version 0.1.0-dev.1.

Run the five steps in the [quick start](../README.md). For automation, make Playwright available to Node and run `node browser/walkthrough.cjs` from a clean browser build. Set `CHROME` to a Chrome executable if needed. The script creates a new temporary profile. `DA_SHOTS` selects the evidence directory. It never uses a personal signup or account.

| App and starting state | Action | Observed result in Chrome on Linux |
| --- | --- | --- |
| DaSlides alone, Garden talk | Add “Ask which beds get the morning sun.” beneath slide one. Quit Chrome and start it with the original profile. | The note reappeared on the same deck. |
| DaDesk, with only Slides enabled | Add Desk and open the existing deck. Remove Desk and open from Slides. | The file ID and serialized contents were identical. The list still had one file. |
| DaDocs, Garden notes | Add “Water on Sunday.” to the first paragraph. Reload. | The paragraph contained the new sentence. |
| DaSheets, Plant inventory | Change B2 from 3 to 6 and press Enter. Reload. | B4 showed 10 and E4 showed 62. |
| DaDesk with three editors | Filter, pin the deck, then choose Create → Sheets. | The pinned list showed one file and the new sheet started empty. |
| DaSlides disabled | Remove DaSlides under Settings and add it again. | The same deck reopened with the original cue. |

The walkthrough also checked for unexpected HTTP requests and page exceptions, tested desktop light and dark views and checked the width of Discover on a narrow screen. It covers desktop browser editing. Mobile editing, downloaded native packages, cross-device sync, agent tasks, live providers, and acceptance on macOS have not been demonstrated here.

If you see an empty list, confirm the original path and browser profile before creating another file. A different profile cannot read the original. If storage is unavailable, keep your tab open and copy edits elsewhere. Browser storage survives normal removal of a rail entry but cannot recover cleared site data.

## Host controls and recovery

Run `node browser/host-walkthrough.cjs` with the [two build profiles](build.md#verify-a-change). The walkthrough opens an actual presentation in the one-editor build, checks both local connectors, then adds a skill for Slides. It verifies the off state, enabling, reload, export, scope, import errors, removal and layout preferences. It checks the host at 390 pixels wide and in desktop dark mode. [Try these controls yourself](agents.md).

![Settings group apps and skills, connections, layout and local storage](images/24-settings.png)

When opening a local HTML file, storage behavior depends on the browser, path and profile. Two builds can share storage in Chrome. A build with fewer apps filters files to the editors it includes. It leaves the other records where they are. Use separate profiles to isolate experiments. This preview has no backup service or migration from legacy desktop apps.

## Questions to investigate

Does letting someone switch workspaces reduce the time it takes to resume a task? Can people predict what a connector can read before granting access? The scripts check specific behavior with sample data. Answering either question requires a study with people.
