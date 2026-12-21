import {
  getContextDevApiKey,
  isValidContextDevApiKey,
  totalSearchResults
} from "@/services/search"

interface ContextDevResult {
  url?: unknown
  title?: unknown
  description?: unknown
}

export const contextDevAPISearch = async (query: string) => {
  const apiKey = (await getContextDevApiKey()).trim()
  if (!isValidContextDevApiKey(apiKey)) {
    throw new Error("A valid Context.dev API key is required")
  }
  if (!query.trim() || Array.from(query).length > 500) {
    throw new Error("Context.dev requires a query of 1 to 500 characters")
  }
  const count = await totalSearchResults()
  const limit = Number.isFinite(count) ? Math.max(1, Math.min(100, count)) : 2
  const signal = AbortSignal.timeout(20_000)
  let response: Response
  try {
    response = await fetch("https://api.context.dev/v1/search", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ query, limit }),
      signal,
      redirect: "error",
      credentials: "omit"
    })
  } catch {
    throw new Error(
      signal.aborted ? "Context.dev search timed out" : "Context.dev search request failed"
    )
  }
  if (!response.ok) {
    throw new Error(`Context.dev search failed (HTTP ${response.status})`)
  }

  const data = await response.json().catch(() => {
    throw new Error(
      signal.aborted ? "Context.dev search timed out" : "Invalid Context.dev search response"
    )
  }) as { results?: ContextDevResult[] } | null
  if (!Array.isArray(data?.results)) {
    throw new Error("Invalid Context.dev search response")
  }

  const results: { url: string; content: string }[] = []
  for (const result of data.results) {
    if (typeof result?.url !== "string") continue
    let url: URL
    try {
      url = new URL(result.url)
    } catch {
      continue
    }
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
      continue
    }
    const description = typeof result.description === "string" ? result.description.trim() : ""
    const title = typeof result.title === "string" ? result.title.trim() : ""
    results.push({ url: url.href, content: (description || title).slice(0, 4000) })
    if (results.length === limit) break
  }
  return results
}
