import assert from "node:assert/strict"
import { test } from "node:test"
import { convertMathDelimiters } from "../src/utils/math-delimiter.ts"

test("wraps block math in two dollar signs", () => {
  assert.equal(
    convertMathDelimiters("Energy: \\[E=mc^2\\]"),
    "Energy: $$\nE=mc^2\n$$"
  )
})

test("keeps a multi-line block between two dollar signs", () => {
  assert.equal(
    convertMathDelimiters("\\[a^2 + b^2\n= c^2\\]"),
    "$$\na^2 + b^2\n= c^2\n$$"
  )
})

test("wraps inline math in one dollar sign", () => {
  assert.equal(
    convertMathDelimiters("where \\(x^2\\) is positive"),
    "where $x^2$ is positive"
  )
})

test("converts block and inline math in the same message", () => {
  assert.equal(
    convertMathDelimiters("\\[a\\] and \\(b\\) then \\[c\\]"),
    "$$\na\n$$ and $b$ then $$\nc\n$$"
  )
})
