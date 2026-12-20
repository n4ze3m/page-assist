import assert from "node:assert/strict"
import { test } from "node:test"
import {
  buildSearchApiURL,
  isGoogleRedirect,
  parseSearchApiResponse
} from "../src/web/search-engines/searchapi-parser.ts"

const goto = "https://www.google.com/goto?url=CAESawHEIkXX"

test("builds a Google search URL without a result count", () => {
  assert.equal(
    buildSearchApiURL("page assist & ollama"),
    "https://www.searchapi.io/api/v1/search?engine=google&q=page%20assist%20%26%20ollama"
  )
})

test("maps organic results and skips entries without a link", () => {
  const data = {
    search_metadata: { status: "Success" },
    organic_results: [
      {
        position: 1,
        title: "Page Assist",
        link: "https://github.com/n4ze3m/page-assist",
        snippet: "Use your locally running AI models",
        domain: "github.com"
      },
      { position: 2, title: "No link" }
    ]
  }
  assert.deepEqual(parseSearchApiResponse(data), [
    {
      title: "Page Assist",
      link: "https://github.com/n4ze3m/page-assist",
      content: "Use your locally running AI models",
      domain: "github.com"
    }
  ])
})

test("keeps goto links and takes their site from domain or the displayed link", () => {
  const data = {
    organic_results: [
      { title: "A", link: goto, snippet: "a", domain: "dev.to" },
      {
        title: "B",
        link: goto,
        snippet: "b",
        displayed_link: "https://rci.stonybrook.edu › docs › ollama"
      },
      { title: "C", link: goto, snippet: "c", displayed_link: "2 years ago" }
    ]
  }
  assert.deepEqual(parseSearchApiResponse(data), [
    { title: "A", link: goto, content: "a", domain: "dev.to" },
    { title: "B", link: goto, content: "b", domain: "rci.stonybrook.edu" },
    { title: "C", link: goto, content: "c" }
  ])
})

test("treats Google's no-results error and a bare success as zero results", () => {
  assert.deepEqual(
    parseSearchApiResponse({ error: "Google didn't return any results." }),
    []
  )
  assert.deepEqual(
    parseSearchApiResponse({ search_metadata: { status: "Success" } }),
    []
  )
})

test("throws any other error the API reports", () => {
  assert.throws(
    () => parseSearchApiResponse({ error: "Invalid API key." }),
    /SearchApi: Invalid API key\./
  )
})

test("recognises only google.com/goto links as redirects", () => {
  assert.equal(isGoogleRedirect(goto), true)
  assert.equal(isGoogleRedirect("https://www.google.com/search?q=x"), false)
  assert.equal(isGoogleRedirect("https://example.com/goto?url=x"), false)
  assert.equal(isGoogleRedirect("not a url"), false)
})
