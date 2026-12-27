# Source and dependencies

The MIT license covers Dawlad’s runtime client, protocol and backend sources, adapter example, documentation and synthetic tests in this checkout. The inventory lists the source files used to verify the build. The host input list separately pins the backend and protocol files that the build imports.

npm downloads dependencies defined by the [package manifest](source/runtime-integration/package.json) and [lockfile](source/runtime-integration/package-lock.json). They retain their own licenses. The archive directory includes the browser and Mac workspace packages with their editor notices. Native compilation happens locally. Review the terms of those dependencies before redistributing a compiled build.

The example creates synthetic documents. No user workspaces, agent profiles or production keys are included.

The browser host, validator, original glyphs and documentation are Dawlad code. The browser build fetches independently versioned editor sources and approved product media. See THIRD_PARTY_NOTICES.md and LICENSES. The name and product marks identify the publisher. No trademark rights are granted.
