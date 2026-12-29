import { cleanUrl } from "~/libs/clean-url"
import {
  getIsSimpleInternetSearch,
  getSerpApiKey,
  totalSearchResults
} from "@/services/search"
import { pageAssistEmbeddingModel } from "@/models/embedding"
import type { Document } from "@langchain/core/documents"
import { MemoryVectorStore } from "@langchain/classic/vectorstores/memory"
import { PageAssistHtmlLoader } from "@/loader/html"
import {
  defaultEmbeddingModelForRag,
  getOllamaURL,
  getSelectedModel
} from "~/services/ollama"
import { getPageAssistTextSplitter } from "@/utils/text-splitter"

interface SerpApiResponse {
  organic_results?: { title?: string; link: string; snippet?: string }[]
  organic_results_state?: string
  search_information?: { organic_results_state?: string }
  search_metadata?: { status?: string }
  error?: string
}

export const serpAPISearch = async (query: string) => {
  const serpApiKey = (await getSerpApiKey()).trim()
  if (!serpApiKey) {
    throw new Error("SerpApi API key not configured")
  }

  const maxResults = await totalSearchResults()
  const searchResults = (await apiSerpApiSearch(serpApiKey, query))
    .filter((result) => result.link)
    .slice(0, maxResults)
  if (searchResults.length === 0) {
    return []
  }

  if (await getIsSimpleInternetSearch()) {
    return searchResults.map((result) => ({
      url: result.link,
      content: result.snippet || result.title || ""
    }))
  }

  const docs: Document<Record<string, any>>[] = []
  for (const result of searchResults) {
    const loader = new PageAssistHtmlLoader({ html: "", url: result.link })
    for (const doc of await loader.loadByURL()) {
      docs.push(doc)
    }
  }
  if (docs.length === 0) {
    return []
  }

  const ollamaUrl = await getOllamaURL()
  const embeddingModel = await defaultEmbeddingModelForRag()
  const selectedModel = await getSelectedModel()
  const ollamaEmbedding = await pageAssistEmbeddingModel({
    model: embeddingModel || selectedModel || "",
    baseUrl: cleanUrl(ollamaUrl)
  })

  const textSplitter = await getPageAssistTextSplitter()
  const chunks = await textSplitter.splitDocuments(docs)
  const store = new MemoryVectorStore(ollamaEmbedding)
  await store.addDocuments(chunks)

  const resultsWithEmbeddings = await store.similaritySearch(query, 3)
  return resultsWithEmbeddings.map((result) => ({
    url: result.metadata.url,
    content: result.pageContent
  }))
}

const apiSerpApiSearch = async (serpApiKey: string, query: string) => {
  const url = new URL("https://serpapi.com/search.json")
  url.search = new URLSearchParams({
    engine: "google_light",
    q: query,
    api_key: serpApiKey
  }).toString()

  const abortController = new AbortController()
  const timeout = setTimeout(() => abortController.abort(), 20000)

  try {
    // The request URL contains the API key, so do not forward fetch errors.
    const response = await fetch(url, {
      method: "GET",
      redirect: "error",
      signal: abortController.signal
    }).catch(() => {
      throw new Error("SerpApi request failed")
    })
    if (!response.ok) {
      throw new Error(`SerpApi request failed (HTTP ${response.status})`)
    }

    const data: SerpApiResponse = await response.json().catch(() => {
      throw new Error("SerpApi returned invalid JSON")
    })
    const status = data.search_metadata?.status
    const error = data.error?.trim()
    const fullyEmpty =
      data.search_information?.organic_results_state === "Fully empty" ||
      data.organic_results_state === "Fully empty"
    const noResults =
      (fullyEmpty || status === "Success") &&
      error?.includes("hasn't returned any results")
    if (status === "Error" || (error && !noResults)) {
      throw new Error("SerpApi search failed")
    }
    if (fullyEmpty || noResults) {
      return []
    }

    return data.organic_results ?? []
  } finally {
    clearTimeout(timeout)
  }
}
