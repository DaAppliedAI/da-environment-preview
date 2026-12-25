# Use a connector or a skill

A connector gives you an operation with a specific input and result. A skill gives you instructions you can read and reuse. Adding instructions never grants access to files. This preview does not run a model or send instructions to a provider.

## Inspect a connection

1. Open a sample in an editor. Go to **Discover → Connectors → File details**.
2. Read the access description. Choose **Connect**. Cancel to leave access unchanged, or choose **Allow access**.
3. Select one file. **Read file details** stays unavailable until you choose a file. Check the result against the title in the editor.
4. Reload the page. The connection remains enabled, but the selection is empty. Select the file again if you want a fresh result.
5. Open **Settings → Connections**, choose **File details** and disconnect. The read control disappears. You can reconnect later.

![A read-only result for one selected sample deck](images/18-result.png)

| Tool and location | What it returns | What it cannot do |
| --- | --- | --- |
| `read_file_info` in the page | Name, editor and modification time for a file selected in the host | Read content, choose a path, list other files or edit them |
| `list_apps` in the page | IDs, names and versions included in the current build | See which apps you enabled or what you opened |
| `list_apps` over standard input and output | The public catalogue in the source checkout, including apps omitted from a custom build | Connect to your browser, use its permissions or see its data |

Both browser tools run inside the host. These choices govern the tool interface. They do not isolate untrusted code. The bundled editors share browser storage. Build only from reviewed sources and use sample data in a separate profile.

## Try the Model Context Protocol (MCP) example

Run this from the repository root with Node 24. Each input line is one message. The three responses describe the server, list its one tool and return the app catalogue. The initialization notification has no response.

```sh
node browser/catalogue-server.mjs <<'JSON'
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","clientInfo":{"name":"example","version":"1"},"capabilities":{}}}
{"jsonrpc":"2.0","method":"notifications/initialized"}
{"jsonrpc":"2.0","id":2,"method":"tools/list"}
{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"list_apps","arguments":{}}}
JSON
```

For a local MCP client, configure `node` as the command with the absolute path to [catalogue-server.mjs](../browser/catalogue-server.mjs) as its only argument. The process reads the adjacent catalogue and exits when input closes. No key is needed. The [shared implementation](../browser/tools.mjs) implements a small subset of [MCP tools](https://modelcontextprotocol.io/specification/2025-06-18/server/tools) over [stdio](https://modelcontextprotocol.io/specification/2025-06-18/basic/transports). Each tool takes an empty object. Unsupported methods and extra fields in the tool arguments fail. There is no HTTP listener, OAuth flow or external file tool.

## Add and reuse a skill

Open **Discover → Skills → Check my work**. Read the instructions and choose **Add skill**. Select an editor and confirm. Skills start off. Turn the skill on, open a file in that editor and select **Skills** on the rail. Expand the instructions or save a copy. You can disable or remove the skill from Settings.

![Choose where the instructions appear before adding the skill](images/22-add.png)

For your own instructions choose **Add skill** in the skills catalogue. Import a UTF-8 `SKILL.md` with two plain header fields and a nonempty body, up to 32 KiB in total. For example, save the following as a text file.

```markdown
---
name: check-dates
description: Compare the dates in a handoff before you share it.
---

List each date and its source. Flag conflicts and ask the author to choose the correct date.
```

Use a unique lowercase name with digits or single hyphens between words, up to 64 characters. Keep the description to one plain line up to 1,024 characters. Review the text before adding it. A duplicate name is rejected. Export a copy before removing an imported skill. This is a [single-file subset](../browser/skills.mjs) of the [Agent Skills format](https://agentskills.io/specification). Scripts, dependency installation, extra fields and directories of supporting files are outside this preview. Treat imported text as untrusted before sharing it with any external agent.

## Where writes happen

The separate [runtime example](../source/runtime-integration/API.md) uses synthetic data to show how a client checks a receipt after losing a response. It cannot act on this browser's files. The [host tests](../browser/host.test.mjs) and [walkthrough](../browser/host-walkthrough.cjs) exercise the local read and instruction flows.
