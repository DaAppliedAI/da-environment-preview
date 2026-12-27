# Workspace admission and reproducibility

These checks apply equally to first-party and third-party submissions for this preview. Test with a clean profile, ordinary permissions and synthetic fixtures. Keep each app's origin, maintainers, licences and version separate from the host. The included editors are reviewed, pinned code. A same-origin frame is unsuitable for untrusted plugins.

| Requirement | What the publisher supplies | What to verify |
| --- | --- | --- |
| Identity and resources | Stable app ID, supported objects, exact source revision, entry points, digests, compressed and expanded sizes, required permissions and minimum environment | Rebuild and compare files. Start the workspace before loading optional editors. Record launch conditions and which scripts load. |
| Opening | A small startup view, readiness signal, cancellation path and recoverable errors | Suppress a dependency. Show retry and a route back, preserve the object ID, and ignore callbacks from abandoned attempts. |
| Switching | Stable object identity, tab policy and what to save on suspension | Open three views by rail and context menu. Switch back with a draft. Keep folded work reachable. At capacity, ask before closing anything. |
| Saving and closing | Durable save acknowledgement and explicit dirty, failed and pending states | Test slow saves, rejected saves and close cancellation. Never silently discard unsaved work. A user must be able to return to editing. |
| Release evidence | A versioned example, build recipe, screenshots, permitted artwork, limits, notices and checksums | Run from the public archive on another account. Compare the tag with the deposit, download both packages anonymously and follow the Lab instructions. |

## Inspect the reference build

[Mac instructions](../mac/README.md) · [Browser walkthrough](capability.md) · [Release procedure](release.md)

The Mac example uses a 12 second editor deadline, a separate 20 second startup guard and explicit retry. It checks basic DOM readiness for these three editors. Storage writes are local and synchronous. Third-party asynchronous saves, process isolation and remote agents require separate integration testing. The record checks validate metadata. They cannot establish all of the runtime requirements above.

### DaDesk with three open tabs

![DaDesk active alongside Office and DaAgent](images/mac-tabs.png)

### Switch away from a local draft

![Sample draft in the agent tab](images/mac-agent.png)

### Open an editor on demand

![Sample deck with a saved speaker note](images/mac-slides.png)

[Office sample](images/mac-office.png) · [Windows and tabs](images/mac-settings.png)
