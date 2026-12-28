import { getCustomHeaders, resolveConversationId } from "./clean-headers.ts"

export const OPENCODE_GO_SESSION_HEADER = "x-opencode-session"

const isOpenCodeGoUrl = (baseUrl?: string | null) => {
  try {
    const url = new URL(String(baseUrl || ""))
    if (url.protocol !== "https:") return false
    const host = url.hostname.toLowerCase()
    if (host !== "opencode.ai" && !host.endsWith(".opencode.ai")) return false
    return /^\/(?:zen\/go|inference\/go\/openai)(?:\/v1)?\/?$/i.test(
      url.pathname
    )
  } catch {
    return false
  }
}

export const isOpenCodeGoProvider = (
  provider?: string | null,
  baseUrl?: string | null
) => {
  const id = String(provider || "").trim().toLowerCase()
  return id === "opencode-go" || isOpenCodeGoUrl(baseUrl)
}

/**
 * OpenCode Go rejects inference requests without x-opencode-session (HTTP 400
 * MissingSessionID). Keep one opaque id for the lifetime of a conversation so
 * routing and prompt caching stay stable; respect a user-configured header.
 */
export const withOpenCodeGoSessionHeader = (
  headers: Record<string, string>,
  {
    provider,
    baseUrl,
    conversationId
  }: {
    provider?: string | null
    baseUrl?: string | null
    conversationId?: string | null
  }
) => {
  if (!isOpenCodeGoProvider(provider, baseUrl)) return headers
  const configuredKeys = Object.keys(headers).filter(
    (key) => key.trim().toLowerCase() === OPENCODE_GO_SESSION_HEADER
  )
  const configuredWithValue = configuredKeys.filter((key) => {
    const value = headers[key]
    return typeof value === "string" && value.trim()
  })
  if (configuredWithValue.length > 0) {
    const keep = configuredWithValue[configuredWithValue.length - 1]
    const next = { ...headers }
    for (const key of configuredKeys) {
      if (key !== keep) delete next[key]
    }
    return next
  }
  const next = { ...headers }
  for (const key of configuredKeys) delete next[key]
  return {
    ...next,
    [OPENCODE_GO_SESSION_HEADER]: resolveConversationId(conversationId)
  }
}

export const buildOpenCodeAwareHeaders = ({
  headers,
  provider,
  baseUrl,
  conversationId
}: {
  headers?: { key: string; value: string }[] | any
  provider?: string | null
  baseUrl?: string | null
  conversationId?: string | null
}) => {
  if (!isOpenCodeGoProvider(provider, baseUrl)) {
    return getCustomHeaders({ headers, conversationId })
  }
  const resolvedConversationId = resolveConversationId(conversationId)
  return withOpenCodeGoSessionHeader(
    getCustomHeaders({
      headers,
      conversationId: resolvedConversationId
    }),
    {
      provider,
      baseUrl,
      conversationId: resolvedConversationId
    }
  )
}
