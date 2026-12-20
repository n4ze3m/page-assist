# MCP (Model Context Protocol)

Page Assist supports MCP which allows your LLM to use external tools like search, databases, and more. You can connect to any MCP server that supports Streamable HTTP or SSE transport.

## Supported Transport Types

- Streamable HTTP

## Connecting to a Remote MCP Server

1. Go to Settings
2. Go to `MCP Settings`
3. Click `Add MCP Server`
4. Enter a name and the server URL
5. Select Auth Type (None, Bearer Token, or OAuth 2.1)
6. Click `Save`

Once added, the server tools will be automatically fetched and cached.

## Human-in-the-Loop Approval

You can enable `Require approval before running MCP tools` directly from `Settings > MCP Settings`.

When this setting is on, Page Assist asks for confirmation before a tool runs. This is especially recommended for MCP servers that can:

- Write or delete files
- Create, edit, or remove records in a database
- Send messages, emails, or API mutations
- Trigger any other real-world side effect

After enabling it, you can expand a server and set each tool to:

- `Allow` to run without approval
- `Human in loop` to require approval
- `Disable` to hide the tool from the agent

::: warning
If an MCP server has write permissions, turning on human-in-the-loop is strongly recommended.
:::

## Using STDIO MCP Servers

Page Assist is a browser extension, so it can't run STDIO-based MCP servers directly. You can use [supergateway](https://github.com/supercorp-ai/supergateway) to convert any STDIO MCP server to HTTP.

For example, to use Playwright MCP:

```bash
npx -y supergateway --stdio "npx @playwright/mcp@latest" --port 8808 --cors --outputTransport streamableHttp
```

Then add `http://localhost:8808/mcp` as the server URL in MCP Settings.

## Local Streamable HTTP Example (Chrome)

[WebRouter](https://github.com/Nimbleway/webrouter) gives a tool-capable chat model web search and public page text without provider API keys. If you have [uv](https://docs.astral.sh/uv/getting-started/installation/), run this in a macOS or Linux terminal and leave it running while you use the tools:

```bash
env -i HOME="$HOME" PATH="$PATH" \
  WEB_ROUTER_MCP_CWD_ENV=off WEB_ROUTER_MCP_REMEMBERED_ENV=off \
  WEB_ROUTER_MCP_ALLOWED_ORIGINS=chrome-extension://jfgfiigpkhlkbnfnbobbkinehhfdhndo \
  WEB_ROUTER_MCP_TOOLS=search,extract \
  uvx --python '>=3.11' --from 'webrouter[mcp]==0.18.0' \
  web-router-mcp --transport http --host 127.0.0.1 --port 8809
```

The command clears inherited provider keys and skips saved `.env` files. It listens on loopback and allows the Chrome Web Store build of Page Assist. If you use an unpacked build with a different ID, substitute the ID shown for Page Assist at `chrome://extensions`.

In **Settings > MCP Settings**, add a server named `WebRouter` at `http://127.0.0.1:8809/mcp` with auth type **None**. Enable it from the MCP icon in your chat input. Try asking it to search for the official Python pathlib documentation, or to read and summarize `https://example.com/` using the extract tool.

See the [WebRouter HTTP server documentation](https://docs.webrouter.net/mcp-server#serve-over-http-for-a-team) for more configuration options.

## Authentication

Page Assist supports two authentication methods for MCP servers.

### API Key / Bearer Token

If your MCP server requires an API key or bearer token:

1. Go to MCP Settings
2. Click `Add Custom Server`
3. Select `Bearer Token` as the auth type
4. Enter your token
5. Click `Save`

The token will be sent as `Authorization: Bearer <token>` with every request.

### OAuth 2.1

Some MCP servers (like Notion) require OAuth 2.1 authorization. Page Assist supports this using your Page Share URL as the OAuth redirect endpoint.

#### Setup

1. Make sure you have a Page Share URL configured (go to Settings > Manage Share)
2. Go to MCP Settings
3. Click `Add Custom Server`
4. Enter the server name and URL (e.g. `https://mcp.notion.com/mcp`)
5. Select `OAuth 2.1` as the auth type
6. Click `Save`
7. Click the key icon in the actions column to start the OAuth flow
8. Complete the authorization in the browser tab that opens

::: tip
Page Assist does not log or store any OAuth data on the server. The Page Share app only serves as a redirect endpoint. All tokens are stored locally in your browser.
:::

#### Self-Hosting Page Share

If you prefer not to use the default Page Share server for OAuth redirects, you can self-host it. See the [Page Share](/features/page-share) docs for instructions.

Once deployed, update your Page Share URL in Settings > Manage Share.

## Enable/Disable Servers Per Chat

You can temporarily enable or disable MCP servers per chat using the MCP icon button in the chat input. This lets you control which tools are available without changing global settings.

## Custom Headers

If your MCP server requires custom headers, you can add them when creating or editing a server in MCP Settings.
