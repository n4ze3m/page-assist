import { getWebSearchPrompt } from "~/services/ollama"
import { webGoogleSearch } from "./search-engines/google"
import { webDuckDuckGoSearch } from "./search-engines/duckduckgo"
import { getIsVisitSpecificWebsite, getSearchProvider, getDomainFilterList, getBlockedDomainList } from "@/services/search"
import { webSogouSearch } from "./search-engines/sogou"
import { webBraveSearch } from "./search-engines/brave"
import { getWebsiteFromQuery, processSingleWebsite } from "./website"
import { searxngSearch } from "./search-engines/searxng"
import { braveAPISearch } from "./search-engines/brave-api"
import { tavilyAPISearch } from "./search-engines/tavily-api"
import { webBaiduSearch } from "./search-engines/baidu"
import { webBingSearch } from "./search-engines/bing"
import { stractSearch } from "./search-engines/stract"
import { startpageSearch } from "./search-engines/startpage"
import { exaAPISearch } from "./search-engines/exa"
import { firecrawlAPISearch } from "./search-engines/firecrawl"
import { ollamaAPISearch } from "./search-engines/ollama"
import { kagiAPISearch } from "./search-engines/kagi-api"
import { perplexityAPISearch } from "./search-engines/perplexity-api"
import { serplyAPISearch } from "./search-engines/serply-api"
import { sofyaAPISearch } from "./search-engines/sofya-api"
import { searchAPISearch } from "./search-engines/searchapi"

interface ProviderResults {
  url: any
  content: string | null
  // Site of the result when `url` does not show it (a redirect link).
  domain?: string
}

interface SearchProviderResult {
  url: string
  content: string | null
  answer: string | null
  results: ProviderResults[] | null
}

const getHostName = (url: string) => {
  try {
    return new URL(url).hostname
  } catch (e) {
    console.error("Failed to get hostname:", e)
    return ""
  }
}

const getResultHostName = (result: ProviderResults) =>
  result.domain || getHostName(result.url)

const searchWeb = (provider: string, query: string) => {
  switch (provider) {
    case "duckduckgo":
      return webDuckDuckGoSearch(query)
    case "sogou":
      return webSogouSearch(query)
    case "brave":
      return webBraveSearch(query)
    case "searxng":
      return searxngSearch(query)
    case "brave-api":
      return braveAPISearch(query)
    case "tavily-api":
      return tavilyAPISearch(query)
    case "baidu":
      return webBaiduSearch(query)
    case "bing":
      return webBingSearch(query)
    case "stract":
      return stractSearch(query)
    case "startpage":
      return startpageSearch(query)
    case "exa":
      return exaAPISearch(query)
    case "firecrawl":
      return firecrawlAPISearch(query)
    case "ollama-search":
      return ollamaAPISearch(query)
    case "kagi-api":
      return kagiAPISearch(query)
    case "perplexity-api":
      return perplexityAPISearch(query)
    case "serply-api":
      return serplyAPISearch(query)
    case "sofya-api":
      return sofyaAPISearch(query)
    case "searchapi":
      return searchAPISearch(query)
    default:
      return webGoogleSearch(query)
  }
}

const getProvidedURLs = (
  searchOnProviders: SearchProviderResult | ProviderResults[],
  searchOnAWebSite: ProviderResults[]
) => {
  let urlList = []
  if ('results' in searchOnProviders) {
    urlList = searchOnProviders.results
  } else if (searchOnProviders.length >= 1) {
    urlList = searchOnProviders
  } else {
    urlList = searchOnAWebSite
  }
  return urlList
}

const filterResultsByDomain = (
  results: ProviderResults[],
  domainFilterList: string[],
  blockedDomainList: string[]
): ProviderResults[] => {
  let filteredResults = results

  // First, filter out blocked domains
  if (blockedDomainList && blockedDomainList.length > 0) {
    filteredResults = filteredResults.filter((result) => {
      const hostname = getResultHostName(result)
      return !blockedDomainList.some((domain) => {
        const cleanDomain = domain.trim().toLowerCase()
        return hostname.toLowerCase().includes(cleanDomain) || cleanDomain.includes(hostname.toLowerCase())
      })
    })
  }

  // Then, if allow list exists, only keep those domains
  if (domainFilterList && domainFilterList.length > 0) {
    filteredResults = filteredResults.filter((result) => {
      const hostname = getResultHostName(result)
      return domainFilterList.some((domain) => {
        const cleanDomain = domain.trim().toLowerCase()
        return hostname.toLowerCase().includes(cleanDomain) || cleanDomain.includes(hostname.toLowerCase())
      })
    })
  }

  return filteredResults
}

export interface AgentSearchResult {
  url: string
  content: string
  hostname: string
}

export interface AgentSearchResponse {
  answer: string | null
  results: AgentSearchResult[]
}

export const searchWebForAgent = async (
  query: string
): Promise<AgentSearchResponse> => {
  const websiteVisit = getWebsiteFromQuery(query)
  const isVisitSpecificWebsite = await getIsVisitSpecificWebsite()
  const domainFilterList = await getDomainFilterList()
  const blockedDomainList = await getBlockedDomainList()

  if (isVisitSpecificWebsite && websiteVisit.hasUrl) {
    const rawSiteResults = await processSingleWebsite(
      websiteVisit.url,
      websiteVisit.queryWithouUrls
    )
    const filtered = filterResultsByDomain(
      rawSiteResults,
      domainFilterList,
      blockedDomainList
    )

    return {
      answer: null,
      results: filtered.map((result) => ({
        url: result.url,
        content: result.content || "",
        hostname: getResultHostName(result)
      }))
    }
  }

  const searchProvider = await getSearchProvider()
  const providerResponse = await searchWeb(searchProvider, query)

  if ("answer" in providerResponse && providerResponse.answer) {
    const filtered = filterResultsByDomain(
      providerResponse.results || [],
      domainFilterList,
      blockedDomainList
    )

    return {
      answer: providerResponse.answer,
      results: filtered.map((result) => ({
        url: result.url,
        content: result.content || "",
        hostname: getResultHostName(result)
      }))
    }
  }

  const filtered = filterResultsByDomain(
    providerResponse as ProviderResults[],
    domainFilterList,
    blockedDomainList
  )

  return {
    answer: null,
    results: filtered.map((result) => ({
      url: result.url,
      content: result.content || "",
      hostname: getResultHostName(result)
    }))
  }
}

export const isQueryHaveWebsite = async (query: string) => {
  const websiteVisit = getWebsiteFromQuery(query)

  const isVisitSpecificWebsite = await getIsVisitSpecificWebsite()

  return isVisitSpecificWebsite && websiteVisit.hasUrl
}

export const getSystemPromptForWeb = async (query: string, returnSearchResults: boolean = false) => {
  try {
    const websiteVisit = getWebsiteFromQuery(query)
    let searchOnAWebSite: ProviderResults[] = []
    let searchOnProviders: SearchProviderResult | ProviderResults[] = []

    const isVisitSpecificWebsite = await getIsVisitSpecificWebsite()
    const domainFilterList = await getDomainFilterList()
    const blockedDomainList = await getBlockedDomainList()
    let search_results: string = ""

    if (isVisitSpecificWebsite && websiteVisit.hasUrl) {
      const url = websiteVisit.url
      const queryWithoutUrl = websiteVisit.queryWithouUrls
      searchOnAWebSite = await processSingleWebsite(url, queryWithoutUrl)
      searchOnAWebSite = filterResultsByDomain(searchOnAWebSite, domainFilterList, blockedDomainList)
      for (const result of searchOnAWebSite) {
        search_results += `<result source="${result.url}" id="0">${result?.content}</result>`
        search_results += (`\n`)
      }
    } else {
      const searchProvider = await getSearchProvider()
      searchOnProviders = await searchWeb(searchProvider, query)
      if ('answer' in searchOnProviders) {
        search_results += `<result id="0">${searchOnProviders.answer}</result>`
        search_results += (`\n`)
      } else {
        const filteredResults = filterResultsByDomain(searchOnProviders as ProviderResults[], domainFilterList, blockedDomainList)
        search_results = filteredResults.map((result: ProviderResults, idx) =>
          `<result source="${result.url}" id="${idx}">${result?.content}</result>`
        )
          .join("\n")
        searchOnProviders = filteredResults
      }
    }

    const urlProvided = getProvidedURLs(searchOnProviders, searchOnAWebSite)

    if (returnSearchResults) {
      return {
        prompt: search_results,
        source: urlProvided.map((result) => {
          return {
            url: result.url,
            name: getResultHostName(result),
            type: "url"
          }
        })
      }
    }

    const current_date_time = new Date().toLocaleString()

    const system = await getWebSearchPrompt()

    const prompt = system
      .replace("{current_date_time}", current_date_time)
      .replace("{search_results}", search_results)
      .replace("{query}", query)


    return {
      prompt,
      source: urlProvided.map((result) => {
        return {
          url: result.url,
          name: getResultHostName(result),
          type: "url"
        }
      })
    }
  } catch (e) {
    console.error(e)
    return {
      prompt: "",
      source: []
    }
  }
}
