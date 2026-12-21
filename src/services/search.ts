import { Storage } from "@plasmohq/storage"

const storage = new Storage()
const storage2 = new Storage({
  area: "local"
})

const TOTAL_SEARCH_RESULTS = 2
const DEFAULT_PROVIDER = "duckduckgo"

const AVAILABLE_PROVIDERS = ["google", "duckduckgo"] as const
export const CONTEXT_DEV_API_KEY_STORAGE_KEY = "contextDevApiKey"

export const getIsSimpleInternetSearch = async () => {
  try {
    const isSimpleInternetSearch = await storage.get("isSimpleInternetSearch")
    if (!isSimpleInternetSearch || isSimpleInternetSearch.length === 0) {
      return true
    }
    return isSimpleInternetSearch === "true"
  } catch (e) {
    return true
  }
}

export const getIsVisitSpecificWebsite = async () => {
  const isVisitSpecificWebsite = await storage.get("isVisitSpecificWebsite")
  if (!isVisitSpecificWebsite || isVisitSpecificWebsite.length === 0) {
    return true
  }
  return isVisitSpecificWebsite === "true"
}

export const setIsVisitSpecificWebsite = async (
  isVisitSpecificWebsite: boolean
) => {
  await storage.set("isVisitSpecificWebsite", isVisitSpecificWebsite.toString())
}

export const setIsSimpleInternetSearch = async (
  isSimpleInternetSearch: boolean
) => {
  await storage.set("isSimpleInternetSearch", isSimpleInternetSearch.toString())
}

export const getSearchProvider = async (): Promise<
  (typeof AVAILABLE_PROVIDERS)[number]
> => {
  const searchProvider = await storage.get("searchProvider")
  if (!searchProvider || searchProvider.length === 0) {
    return DEFAULT_PROVIDER
  }
  return searchProvider as (typeof AVAILABLE_PROVIDERS)[number]
}

export const setSearchProvider = async (searchProvider: string) => {
  await storage.set("searchProvider", searchProvider)
}

export const totalSearchResults = async () => {
  const totalSearchResults = await storage.get("totalSearchResults")
  if (!totalSearchResults || totalSearchResults.length === 0) {
    return TOTAL_SEARCH_RESULTS
  }
  return parseInt(totalSearchResults)
}

export const setTotalSearchResults = async (totalSearchResults: number) => {
  await storage.set("totalSearchResults", totalSearchResults.toString())
}

export const getSearxngURL = async () => {
  const searxngURL = await storage.get("searxngURL")
  return searxngURL || ""
}

export const isSearxngJSONMode = async () => {
  const searxngJSONMode = await storage.get<boolean>("searxngJSONMode")
  return searxngJSONMode ?? false
}

export const setSearxngJSONMode = async (searxngJSONMode: boolean) => {
  await storage.set("searxngJSONMode", searxngJSONMode)
}

export const setSearxngURL = async (searxngURL: string) => {
  await storage.set("searxngURL", searxngURL)
}

export const getSearxngApiKey = async () => {
  const searxngApiKey = await storage2.get("searxngApiKey")
  return searxngApiKey || ""
}

export const setSearxngApiKey = async (searxngApiKey: string) => {
  await storage2.set("searxngApiKey", searxngApiKey)
}

export const getBraveApiKey = async () => {
  const braveApiKey = await storage2.get("braveApiKey")
  return braveApiKey || ""
}

export const getOllamaSearchApiKey = async () => {
  const ollamaSearchApiKey = await storage2.get("ollamaSearchApiKey")
  return ollamaSearchApiKey || ""
}

export const getKagiApiKey = async () => {
  const kagiApiKey = await storage2.get("kagiApiKey")
  return kagiApiKey || ""
}

export const getPerplexityApiKey = async () => {
  const perplexityApiKey = await storage2.get("perplexityApiKey")
  return perplexityApiKey || ""
}

export const getSerplyApiKey = async () => {
  const serplyApiKey = await storage2.get("serplyApiKey")
  return serplyApiKey || ""
}

export const getSofyaApiKey = async () => {
  const sofyaApiKey = await storage2.get("sofyaApiKey")
  return sofyaApiKey || ""
}

export const getContextDevApiKey = async () => {
  const apiKey = await storage2.get<string>(CONTEXT_DEV_API_KEY_STORAGE_KEY)
  return typeof apiKey === "string" ? apiKey : ""
}

export const isValidContextDevApiKey = (apiKey: string) =>
  /^[A-Za-z0-9._~+/-]+=*$/.test(apiKey.trim())

export const getTavilyApiKey = async () => {
  const tavilyApiKey = await storage2.get("tavilyApiKey")
  return tavilyApiKey || ""
}

export const getFirecrawlAPIKey = async () => {
  const firecrawlAPIKey = await storage2.get("firecrawlAPIKey")
  return firecrawlAPIKey || ""
}

export const setBraveApiKey = async (braveApiKey: string) => {
  await storage2.set("braveApiKey", braveApiKey)
}

export const setOllamaSearchApiKey = async (ollamaSearchApiKey: string) => {
  await storage2.set("ollamaSearchApiKey", ollamaSearchApiKey)
}

export const setKagiApiKey = async (kagiApiKey: string) => {
  await storage2.set("kagiApiKey", kagiApiKey)
}

export const setPerplexityApiKey = async (perplexityApiKey: string) => {
  await storage2.set("perplexityApiKey", perplexityApiKey)
}

export const setSerplyApiKey = async (serplyApiKey: string) => {
  await storage2.set("serplyApiKey", serplyApiKey)
}

export const setSofyaApiKey = async (sofyaApiKey: string) => {
  await storage2.set("sofyaApiKey", sofyaApiKey)
}

export const setFirecrawlAPIKey = async (firecrawlAPIKey: string) => {
  await storage2.set("firecrawlAPIKey", firecrawlAPIKey)
}

export const getExaAPIKey = async () => {
  const exaAPIKey = await storage2.get("exaAPIKey")
  return exaAPIKey || ""
}

export const setExaAPIKey = async (exaAPIKey: string) => {
  await storage2.set("exaAPIKey", exaAPIKey)
}

export const setTavilyApiKey = async (tavilyApiKey: string) => {
  await storage2.set("tavilyApiKey", tavilyApiKey)
}

export const getGoogleDomain = async () => {
  const domain = await storage2.get("searchGoogleDomain")
  return domain || "google.com"
}

export const setGoogleDomain = async (domain: string) => {
  await storage2.set("searchGoogleDomain", domain)
}

export const getDomainFilterList = async (): Promise<string[]> => {
  const domainFilterList = await storage.get("domainFilterList")
  if (!domainFilterList || domainFilterList.length === 0) {
    return []
  }
  try {
    return JSON.parse(domainFilterList)
  } catch (e) {
    return []
  }
}

export const setDomainFilterList = async (domainFilterList: string[]) => {
  await storage.set("domainFilterList", JSON.stringify(domainFilterList))
}

export const getBlockedDomainList = async (): Promise<string[]> => {
  const blockedDomainList = await storage.get("blockedDomainList")
  if (!blockedDomainList || blockedDomainList.length === 0) {
    return []
  }
  try {
    return JSON.parse(blockedDomainList)
  } catch (e) {
    return []
  }
}

export const setBlockedDomainList = async (blockedDomainList: string[]) => {
  await storage.set("blockedDomainList", JSON.stringify(blockedDomainList))
}

export const getInternetSearchOn = async () => {
  const defaultInternetSearchOn = await storage.get<boolean | undefined>(
    "defaultInternetSearchOn"
  )
  return defaultInternetSearchOn ?? false
}

export const setInternetSearchOn = async (defaultInternetSearchOn: boolean) => {
  await storage.set("defaultInternetSearchOn", defaultInternetSearchOn)
}

export const getSearchSettings = async () => {
  const [
    isSimpleInternetSearch,
    searchProvider,
    totalSearchResult,
    visitSpecificWebsite,
    searxngURL,
    searxngJSONMode,
    searxngApiKey,
    braveApiKey,
    tavilyApiKey,
    googleDomain,
    defaultInternetSearchOn,
    exaAPIKey,
    firecrawlAPIKey,
    ollamaSearchApiKey,
    kagiApiKey,
    perplexityApiKey,
    serplyApiKey,
    sofyaApiKey,
    contextDevApiKey,
    domainFilterList,
    blockedDomainList
  ] = await Promise.all([
    getIsSimpleInternetSearch(),
    getSearchProvider(),
    totalSearchResults(),
    getIsVisitSpecificWebsite(),
    getSearxngURL(),
    isSearxngJSONMode(),
    getSearxngApiKey(),
    getBraveApiKey(),
    getTavilyApiKey(),
    getGoogleDomain(),
    getInternetSearchOn(),
    getExaAPIKey(),
    getFirecrawlAPIKey(),
    getOllamaSearchApiKey(),
    getKagiApiKey(),
    getPerplexityApiKey(),
    getSerplyApiKey(),
    getSofyaApiKey(),
    getContextDevApiKey(),
    getDomainFilterList(),
    getBlockedDomainList()
  ])

  return {
    isSimpleInternetSearch,
    searchProvider,
    totalSearchResults: totalSearchResult,
    visitSpecificWebsite,
    searxngURL,
    searxngJSONMode,
    searxngApiKey,
    braveApiKey,
    tavilyApiKey,
    googleDomain,
    defaultInternetSearchOn,
    exaAPIKey,
    firecrawlAPIKey,
    ollamaSearchApiKey,
    kagiApiKey,
    perplexityApiKey,
    serplyApiKey,
    sofyaApiKey,
    contextDevApiKey,
    domainFilterList,
    blockedDomainList
  }
}

export const setSearchSettings = async ({
  isSimpleInternetSearch,
  searchProvider,
  totalSearchResults,
  visitSpecificWebsite,
  searxngJSONMode,
  searxngURL,
  searxngApiKey,
  braveApiKey,
  tavilyApiKey,
  googleDomain,
  defaultInternetSearchOn,
  exaAPIKey,
  firecrawlAPIKey,
  ollamaSearchApiKey,
  kagiApiKey,
  perplexityApiKey,
  serplyApiKey,
  sofyaApiKey,
  contextDevApiKey,
  domainFilterList,
  blockedDomainList
}: {
  isSimpleInternetSearch: boolean
  searchProvider: string
  totalSearchResults: number
  visitSpecificWebsite: boolean
  searxngURL: string
  searxngJSONMode: boolean
  searxngApiKey: string
  braveApiKey: string
  tavilyApiKey: string
  googleDomain: string
  defaultInternetSearchOn: boolean
  exaAPIKey: string
  firecrawlAPIKey: string
  ollamaSearchApiKey: string
  kagiApiKey: string
  perplexityApiKey: string
  serplyApiKey: string
  sofyaApiKey: string
  contextDevApiKey: string
  domainFilterList: string[]
  blockedDomainList: string[]
}) => {
  const useContextDev = searchProvider === "context-dev"
  if (useContextDev && !isValidContextDevApiKey(contextDevApiKey)) {
    throw new Error("A valid Context.dev API key is required")
  }
  await Promise.all([
    setIsSimpleInternetSearch(isSimpleInternetSearch),
    setSearchProvider(searchProvider),
    setTotalSearchResults(totalSearchResults),
    setIsVisitSpecificWebsite(visitSpecificWebsite),
    setSearxngJSONMode(searxngJSONMode),
    setSearxngURL(searxngURL),
    setSearxngApiKey(searxngApiKey),
    setBraveApiKey(braveApiKey),
    setTavilyApiKey(tavilyApiKey),
    setGoogleDomain(googleDomain),
    setInternetSearchOn(defaultInternetSearchOn),
    setExaAPIKey(exaAPIKey),
    setFirecrawlAPIKey(firecrawlAPIKey),
    setOllamaSearchApiKey(ollamaSearchApiKey),
    setKagiApiKey(kagiApiKey),
    setPerplexityApiKey(perplexityApiKey),
    setSerplyApiKey(serplyApiKey),
    setSofyaApiKey(sofyaApiKey),
    ...(useContextDev
      ? [storage2.set(CONTEXT_DEV_API_KEY_STORAGE_KEY, contextDevApiKey.trim())]
      : []),
    setDomainFilterList(domainFilterList),
    setBlockedDomainList(blockedDomainList)
  ])
}
