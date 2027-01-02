export type WebDAVConfig = {
  url: string
  username?: string
  password?: string
}

const normalizeBaseUrl = (url: string) => url.trim().replace(/\/+$/, "")

const normalizePath = (path: string) => path.replace(/^\/+|\/+$/g, "")

const base64Encode = (value: string) => {
  const bytes = new TextEncoder().encode(value)
  let binary = ""
  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }
  return btoa(binary)
}

const authHeaders = (config: WebDAVConfig): Record<string, string> => {
  if (!config.username) return {}
  const token = base64Encode(`${config.username}:${config.password ?? ""}`)
  return { Authorization: `Basic ${token}` }
}

const request = async (
  config: WebDAVConfig,
  path: string,
  init: RequestInit
): Promise<Response> => {
  const base = normalizeBaseUrl(config.url)
  const normalizedPath = normalizePath(path)
  const url = normalizedPath ? `${base}/${normalizedPath}` : base

  return await fetch(url, {
    ...init,
    headers: {
      ...authHeaders(config),
      ...(init.headers as Record<string, string> | undefined)
    }
  })
}

const ensureOk = (res: Response, operation: string) => {
  if (!res.ok) {
    throw new Error(
      `WebDAV ${operation} failed: ${res.status} ${res.statusText}`.trim()
    )
  }
}

export const webdavGet = async (
  config: WebDAVConfig,
  path: string
): Promise<string | null> => {
  const res = await request(config, path, { method: "GET" })
  if (res.status === 404) return null
  ensureOk(res, "GET")
  return await res.text()
}

export const webdavPut = async (
  config: WebDAVConfig,
  path: string,
  body: string
): Promise<void> => {
  const res = await request(config, path, {
    method: "PUT",
    body,
    headers: { "Content-Type": "application/json" }
  })
  ensureOk(res, "PUT")
}

export const webdavExists = async (
  config: WebDAVConfig,
  path: string
): Promise<boolean> => {
  const res = await request(config, path, {
    method: "PROPFIND",
    headers: { Depth: "0" }
  })
  return res.ok
}

export const webdavMkcol = async (
  config: WebDAVConfig,
  path: string
): Promise<void> => {
  const res = await request(config, path, { method: "MKCOL" })
  // 405 means the collection already exists on most servers
  if (!res.ok && res.status !== 405) {
    ensureOk(res, "MKCOL")
  }
}

export const webdavEnsureCollection = async (
  config: WebDAVConfig,
  path: string
): Promise<void> => {
  const segments = normalizePath(path).split("/").filter(Boolean)
  let current = ""
  for (const segment of segments) {
    current = current ? `${current}/${segment}` : segment
    if (!(await webdavExists(config, current))) {
      await webdavMkcol(config, current)
    }
  }
}

export const testWebdavConnection = async (
  config: WebDAVConfig
): Promise<void> => {
  const res = await request(config, "", {
    method: "PROPFIND",
    headers: { Depth: "0" }
  })
  ensureOk(res, "PROPFIND")
}
