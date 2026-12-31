import { mock } from "bun:test"

// Bun module mocks persist across test files in the same run. Share the
// storage-backed service stubs so clipboard and chat tests do not replace
// one another's exports.
export const mockAppServices = () => {
  mock.module("@/services/app", () => ({
    getCustomOllamaHeaders: async () => ({}),
    isRemoveReasoningTagFromCopy: async () => false
  }))
}
