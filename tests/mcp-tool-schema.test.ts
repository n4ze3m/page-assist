import assert from "node:assert/strict"
import { test } from "node:test"
import { normalizeMcpToolSchema } from "../src/libs/mcp/tool-schema.ts"

for (const keyword of ["anyOf", "oneOf"] as const) {
  test(`does not require fields from an optional ${keyword} branch`, () => {
    const normalized = normalizeMcpToolSchema({
      type: "object",
      [keyword]: [
        {
          type: "object",
          properties: { query: { type: "string" } },
          required: ["query"]
        },
        { type: "object", properties: { recent: { type: "boolean" } } }
      ]
    })

    assert.deepEqual(normalized.required ?? [], [])
    assert.deepEqual(normalized.properties, {
      query: { type: "string" },
      recent: { type: "boolean" }
    })
  })
}

test("retains required fields shared by all union branches", () => {
  const normalized = normalizeMcpToolSchema({
    type: "object",
    anyOf: [
      {
        type: "object",
        properties: { id: { type: "string" }, query: { type: "string" } },
        required: ["id", "query"]
      },
      {
        type: "object",
        properties: { id: { type: "string" }, recent: { type: "boolean" } },
        required: ["id", "recent"]
      }
    ]
  })

  assert.deepEqual(normalized.required, ["id"])
})

test("preserves required fields declared outside the union", () => {
  const normalized = normalizeMcpToolSchema({
    type: "object",
    properties: { id: { type: "string" } },
    required: ["id"],
    anyOf: [
      {
        type: "object",
        properties: { query: { type: "string" } },
        required: ["query"]
      },
      {
        type: "object",
        properties: { recent: { type: "boolean" } },
        required: []
      }
    ]
  })

  assert.deepEqual(normalized.required, ["id"])
})
