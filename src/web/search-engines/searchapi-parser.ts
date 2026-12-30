// SearchApi answers HTTP 200 with this error when Google has no results.
export const SEARCHAPI_NO_RESULTS = "Google didn't return any results."

export interface SearchApiResult {
  title: string
  link: string
  content: string
  domain?: string
}

export const buildSearchApiURL = (query: string) =>
  `https://www.searchapi.io/api/v1/search?engine=google&q=${encodeURIComponent(
    query
  )}`

// Some results, top ones included, link to an opaque google.com/goto URL that
// redirects to the page. The link still opens the page in a browser, but its
// host is google.com, so the result's site is taken from `domain` instead.
export const isGoogleRedirect = (link: string) => {
  try {
    const url = new URL(link)
    return /(^|\.)google\.com$/.test(url.hostname) && url.pathname === "/goto"
  } catch {
    return false
  }
}

const getResultDomain = (result: any) => {
  if (result.domain) return result.domain as string
  if (!isGoogleRedirect(result.link)) return undefined
  // Without `domain`, the displayed link may still start with the site URL
  // ("https://github.com › user › repo").
  const displayed = String(result.displayed_link || "").split(" ")[0]
  try {
    return new URL(displayed).hostname
  } catch {
    return undefined
  }
}

// Zero results come back as an empty list; any other error the API reports
// is thrown with its message so a wrong key does not look like an empty search.
export const parseSearchApiResponse = (data: any): SearchApiResult[] => {
  if (data?.error && data.error !== SEARCHAPI_NO_RESULTS) {
    throw new Error(`SearchApi: ${data.error}`)
  }

  return (data?.organic_results ?? []).flatMap((result: any) => {
    if (!result?.link) return []
    const domain = getResultDomain(result)
    return [
      {
        title: result.title || "",
        link: result.link,
        content: result.snippet || "",
        ...(domain ? { domain } : {})
      }
    ]
  })
}
