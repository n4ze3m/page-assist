// Provider APIs (OpenAI, Anthropic, Gemini) only accept [a-zA-Z0-9_-] in tool
// names, so every other character in a server name must be replaced.
export const sanitizeMcpServerName = (name: string) => {
  const sanitized = name.replace(/[^a-zA-Z0-9_-]+/g, "_")
  // A name made only of non-ASCII characters would leave an empty prefix.
  return /[a-zA-Z0-9]/.test(sanitized) ? sanitized : "server"
}
