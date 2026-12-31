import assert from "node:assert/strict"
import { test } from "node:test"
import { resolveSearchQuery } from "../src/web/search-query.ts"

const original = "Find the latest Page Assist release"

test("falls back to the user's question when the rewrite contains only reasoning", () => {
  assert.equal(
    resolveSearchQuery(original, "<think>no final query</think>"),
    original
  )
  assert.equal(resolveSearchQuery(original, "no final query</think>"), original)
})

test("falls back when no usable rewrite is returned", () => {
  assert.equal(resolveSearchQuery(original), original)
  assert.equal(resolveSearchQuery(original, "  \t  "), original)
})

test("passes through a nonempty rewritten query without its reasoning", () => {
  assert.equal(
    resolveSearchQuery(
      original,
      "<think>reasoning</think> Page Assist release"
    ),
    "Page Assist release"
  )
})
