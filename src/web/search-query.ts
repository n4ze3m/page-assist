import { removeReasoning } from "../libs/reasoning"

export function resolveSearchQuery(original: string, rewrite?: string): string {
  return removeReasoning(rewrite ?? "") || original
}
