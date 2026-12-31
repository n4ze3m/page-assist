import assert from "node:assert/strict"
import { test } from "node:test"
import { sanitizeMcpServerName } from "../src/libs/mcp/tool-name.ts"

// Provider tool names must match ^[a-zA-Z0-9_-]+$ (OpenAI, Anthropic), so a
// server named "Context7 (docs)" or "github.com" made the whole request 400.
const TOOL_NAME_PATTERN = /^[a-zA-Z0-9_-]+$/

for (const name of [
  "Context7 (docs)",
  "github.com",
  "Servidor de F\u00edsica",
  "\u6211\u7684\u670d\u52a1",
  "\u062e\u0627\u062f\u0645 \u0627\u0644\u0645\u0644\u0641\u0627\u062a"
]) {
  test(`server name ${JSON.stringify(name)} yields a provider-safe prefix`, () => {
    assert.match(sanitizeMcpServerName(name), TOOL_NAME_PATTERN)
  })
}

test("keeps the existing prefix for names that were already valid", () => {
  assert.equal(sanitizeMcpServerName("My Server"), "My_Server")
  assert.equal(sanitizeMcpServerName("fs-tools_v2"), "fs-tools_v2")
})
