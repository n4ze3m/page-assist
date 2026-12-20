import { cleanUrl } from "~/libs/clean-url"
import {
  getIsSimpleInternetSearch,
  totalSearchResults,
  getSearchApiKey
} from "@/services/search"
import { pageAssistEmbeddingModel } from "@/models/embedding"
import { Document } from "@langchain/core/documents"
import { MemoryVectorStore } from "@langchain/classic/vectorstores/memory"
import { PageAssistHtmlLoader } from "@/loader/html"
import {
  defaultEmbeddingModelForRag,
  getOllamaURL,
  getSelectedModel
} from "~/services/ollama"
import { getPageAssistTextSplitter } from "@/utils/text-splitter"
import {
  buildSearchApiURL,
  isGoogleRedirect,
  parseSearchApiResponse
} from "./searchapi-parser"

export const searchAPISearch = async (query: string) => {
  const searchApiKey = await getSearchApiKey()
  if (!searchApiKey || searchApiKey.trim() === "") {
    throw new Error("SearchApi API key not configured")
  }
  const results = await apiSearchApiSearch(searchApiKey, query)
  const TOTAL_SEARCH_RESULTS = await totalSearchResults()

  // Google returns up to 10 results per page, so trim on our side.
  const searchResults = results.slice(0, TOTAL_SEARCH_RESULTS)

  const isSimpleMode = await getIsSimpleInternetSearch()

  if (isSimpleMode) {
    await getOllamaURL()
    return searchResults.map((result) => {
      return {
        url: result.link,
        content: result?.content || result?.title,
        domain: result.domain
      }
    })
  }

  const docs: Document<Record<string, any>>[] = []
  try {
    for (const result of searchResults) {
      if (isGoogleRedirect(result.link)) {
        // A goto link often answers with Google's own redirect page instead
        // of the result, so loading it would index that page. Use the snippet.
        docs.push(
          new Document({
            pageContent: result.content || result.title,
            metadata: {
              url: result.link,
              source: result.link,
              domain: result.domain
            }
          })
        )
        continue
      }

      const loader = new PageAssistHtmlLoader({
        html: "",
        url: result.link
      })

      const documents = await loader.loadByURL()
      documents.forEach((doc) => {
        docs.push(doc)
      })
    }
  } catch (error) {
    console.error(error)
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

  const searchResult = resultsWithEmbeddings.map((result) => {
    return {
      url: result.metadata.url,
      content: result.pageContent,
      domain: result.metadata.domain
    }
  })

  return searchResult
}

const apiSearchApiSearch = async (searchApiKey: string, query: string) => {
  const abortController = new AbortController()
  setTimeout(() => abortController.abort(), 20000)

  let response: Response
  let data: any
  try {
    response = await fetch(buildSearchApiURL(query), {
      signal: abortController.signal,
      headers: {
        Authorization: `Bearer ${searchApiKey}`,
        Accept: "application/json"
      }
    })
    data = await response.json().catch(() => null)
  } catch (error) {
    console.error("SearchApi search failed:", error)
    return []
  }

  if (!response.ok) {
    throw new Error(
      `SearchApi request failed (${response.status})${
        data?.error ? `: ${data.error}` : ""
      }`
    )
  }

  return parseSearchApiResponse(data)
}
