import assert from "node:assert/strict"
import { test } from "node:test"
import { StreamableHTTPError } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import { getMcpErrorMessage } from "../src/libs/mcp/errors.ts"

test("MCP POST failures report the status without exposing the response body", () => {
  for (const [status, body] of [
    [404, "Missing sessionId parameter"],
    [429, "rate limited"],
    [503, "internal server details"]
  ] as const) {
    const error = new StreamableHTTPError(
      status,
      `Error POSTing to endpoint: ${body}`
    )
    const message = getMcpErrorMessage(error)
    assert.equal(message, `MCP POST failed (HTTP ${status}).`)

    const wrapped = new Error(`Failed to connect: ${message}`)
    assert.equal(getMcpErrorMessage(wrapped), wrapped.message)
  }
})

test("an MCP POST error without a status does not imply legacy SSE", () => {
  assert.equal(
    getMcpErrorMessage("Error POSTing to endpoint: bad request"),
    "MCP POST failed."
  )
})

test("specific legacy SSE errors still get migration guidance", () => {
  assert.match(
    getMcpErrorMessage("Missing sessionId parameter"),
    /Legacy MCP SSE/
  )
  assert.match(
    getMcpErrorMessage(new Error("No transport found for sessionId")),
    /Legacy MCP SSE/
  )
})

test("unrelated Streamable HTTP errors keep their original message", () => {
  const error = new StreamableHTTPError(
    404,
    "Failed to open SSE stream: Not Found"
  )
  assert.equal(getMcpErrorMessage(error), error.message)
})
