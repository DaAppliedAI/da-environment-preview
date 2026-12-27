# Reproduce the Mac workspace

This research build uses a Swift window, WebKit and the three editors preserved in the browser archive. It runs locally without an account, API key or network connection. Use sample work. It has a separate app identity and does not open your Da Agent profile.

## Start

Extract **Da-Environment-Mac.zip** completely. For the web view alone, open **Workspace/index.html** in a recent desktop Chrome with local storage enabled. To see the macOS window, use macOS 13 or later with current Xcode Command Line Tools. In Terminal, change into the extracted Da-Environment-Mac directory and run

```sh
bash build.sh
open "Da Environment Preview.app"
```

The build creates a locally signed app in this folder. It refuses to overwrite an existing app. There is no installer or Developer ID signature. Keep the folder in place. A different location, WebKit data store or browser profile can have separate local files. This preview has no backup or sync service.

## Five checks

1. Start with a fresh profile. DaDesk opens first. The editor scripts stay unloaded until you choose a sample. For visual comparison use a 1440 × 900 window.
2. Right-click Office on the left and choose **Open in new tab**. Open DaAgent and type a draft. Switch among the three tabs. The draft remains. The sample Office floor and unsent draft work offline.
3. Open Settings and choose **Always** under Windows and tabs. Close the two additional tabs. DaDesk's tab remains visible. **Automatic** shows the strip for two or more items. The switcher at the top of the rail includes folded tabs.
4. Choose Samples, open a presentation, change Speaker notes and click the slide. Open that file from DaDesk. Check that the note is intact and that only one tab represents that file. Cancel closing, then close the editor and reopen the same file after relaunch.
5. Open a document and a spreadsheet from Samples. Close unused tabs if the host reaches its limit. On a delayed editor the preview offers a retry after 12 seconds. Retry keeps the file identity. The test below simulates the delay without modifying the files.

## Verify

From the extracted directory after building, run

```sh
"./Da Environment Preview.app/Contents/MacOS/Preview" --verify
```

The check uses a disposable WebKit store. A pass reports tab switching, draft retention, spreadsheet startup and elapsed time from the launch callback to the DaDesk DOM check. This excludes compilation, process startup and time to first paint.

From a source checkout with Node 24, unzip and Python 3, run `python3 mac/package.py dist-Mac.zip`. The script verifies the preserved browser ZIP before extracting the pinned editors. Compare the uncompressed files across builds because compression libraries vary. For WebKit automation, use `node mac/build.mjs` then `node mac/test.cjs` with Playwright and its WebKit engine installed. Set CHROME to a Chrome executable to test Chromium instead.

## Scope

The tab strip uses the Mac pilot's styles. The rail, DaDesk, Office and Settings reproduce selected interactions. This is a reference implementation with sample data, separate from the installed product. Live colleagues, model execution, provider settings, private adapters, signed app installation, background tasks and production file interchange are outside its scope. The demonstration caps open views at three when the browser reports reduced data use, at most four hardware threads or at most 4 GiB of device memory. Otherwise it allows six. It never silently evicts a view at this limit. Editor code loads on demand and stays cached for this session. All three editors are included on disk.

See Workspace/LICENSE, Workspace/NOTICE.md, Workspace/THIRD_PARTY_NOTICES.md and Workspace/Browser/LICENSES for terms and attribution.
