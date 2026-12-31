import { StreamableHTTPError } from "@modelcontextprotocol/sdk/client/streamableHttp.js"

export class McpBootstrapError extends Error {
  constructor(message: string, public readonly cause?: unknown) {
    super(message)
    this.name = "McpBootstrapError"
  }
}

const LEGACY_MCP_ERROR_PATTERNS = [
  "Missing sessionId parameter",
  "No transport found for sessionId"
]

export const getMcpErrorMessage = (error: unknown) => {
  const message = error instanceof Error ? error.message : error
  if (typeof message !== "string") {
    return "Unknown MCP error"
  }

  // The SDK appends the server's response body to any failed POST. Don't
  // interpret that body as a transport signal or persist it in settings.
  if (message.includes("Error POSTing to endpoint")) {
    const status = error instanceof StreamableHTTPError ? error.code : undefined
    return status ? `MCP POST failed (HTTP ${status}).` : "MCP POST failed."
  }

  if (
    LEGACY_MCP_ERROR_PATTERNS.some((pattern) => message.includes(pattern))
  ) {
    return "Legacy MCP SSE endpoints are not supported. Use a Streamable HTTP MCP endpoint instead."
  }

  return message
}

export const isAbortLikeError = (error: unknown) => {
  const message = getMcpErrorMessage(error)

  return (
    error instanceof DOMException ||
    message === "AbortError" ||
    message.includes("AbortError")
  )
}
