import { Storage } from "@plasmohq/storage"
import { browser } from "wxt/browser"
import {
  ALL_EXPORT_SECTIONS,
  buildPageAssistExport,
  importPageAssistDataFromObject
} from "@/libs/export-import"
import {
  testWebdavConnection,
  webdavEnsureCollection,
  webdavGet,
  webdavPut,
  type WebDAVConfig
} from "./webdav"

// All sync configuration and state lives in the local storage area and must
// never be part of a snapshot, otherwise devices would overwrite each other's
// server configuration.
export const SYNC_STORAGE_KEYS = [
  "syncEnabled",
  "syncWebdavUrl",
  "syncWebdavUsername",
  "syncWebdavPassword",
  "syncAutoInterval",
  "syncDeviceId",
  "syncLastLocalHash",
  "syncLastRemoteHash",
  "syncLastSyncAt",
  "syncLastSyncDirection",
  "syncPendingConflict",
  "syncLastError",
  "syncLastAutoRunAt",
  "syncLock"
] as const

export const SYNC_CONFLICT_NOTIFICATION_ID = "page-assist-sync-conflict"

const SYNC_COLLECTION = "page-assist-sync"
const BACKUP_FILE = "backup.json"
const META_FILE = "meta.json"
const SYNC_FORMAT_VERSION = 1
const LOCK_TTL = 5 * 60 * 1000

const storage = new Storage({ area: "local" })

export type SyncConfig = {
  enabled: boolean
  url: string
  username: string
  password: string
  autoInterval: number
}

export type SyncMeta = {
  version: number
  deviceId: string
  updatedAt: number
  hash: string
}

export type SyncStatus =
  | "not-configured"
  | "disabled"
  | "up-to-date"
  | "pushed"
  | "pulled"
  | "conflict"
  | "busy"
  | "error"

export type SyncResult = {
  status: SyncStatus
  message?: string
}

export const getSyncConfig = async (): Promise<SyncConfig> => {
  const [enabled, url, username, password, autoInterval] = await Promise.all([
    storage.get<boolean>("syncEnabled"),
    storage.get<string>("syncWebdavUrl"),
    storage.get<string>("syncWebdavUsername"),
    storage.get<string>("syncWebdavPassword"),
    storage.get<number>("syncAutoInterval")
  ])

  return {
    enabled: enabled ?? false,
    url: url ?? "",
    username: username ?? "",
    password: password ?? "",
    autoInterval: autoInterval ?? 0
  }
}

export const isSyncConfigured = (config: SyncConfig) =>
  Boolean(config.url?.trim())

const getDavConfig = (config: SyncConfig): WebDAVConfig => ({
  url: config.url,
  username: config.username,
  password: config.password
})

export const getSyncDeviceId = async (): Promise<string> => {
  let deviceId = await storage.get<string>("syncDeviceId")
  if (!deviceId) {
    deviceId = crypto.randomUUID()
    await storage.set("syncDeviceId", deviceId)
  }
  return deviceId
}

export const testSyncConnection = async (): Promise<void> => {
  const config = await getSyncConfig()
  if (!isSyncConfigured(config)) {
    throw new Error("WebDAV server URL is not configured")
  }
  await testWebdavConnection(getDavConfig(config))
}

const stableStringify = (value: any): string => {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null"
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`
  }
  const keys = Object.keys(value).sort()
  const entries = keys.map(
    (key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`
  )
  return `{${entries.join(",")}}`
}

export const hashSyncData = async (data: any): Promise<string> => {
  const serialized = stableStringify(data)
  if (globalThis.crypto?.subtle) {
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(serialized)
    )
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("")
  }
  // FNV-1a fallback for environments without WebCrypto
  let hash = 0x811c9dc5
  for (let i = 0; i < serialized.length; i++) {
    hash ^= serialized.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16)
}

const stripSyncKeys = (data: any) => {
  for (const area of ["storageLocal", "storageSync"] as const) {
    if (data?.[area] && typeof data[area] === "object") {
      for (const key of SYNC_STORAGE_KEYS) {
        delete data[area][key]
      }
    }
  }
  return data
}

export const buildLocalSnapshot = async () => {
  const data = await buildPageAssistExport(ALL_EXPORT_SECTIONS)
  // Most settings written through plasmo's useStorage live in the sync
  // storage area, and the shared exporter gates that area on the
  // browser-sync toggle. A WebDAV backup must always contain both areas,
  // otherwise settings are silently dropped from the snapshot.
  data.storageSync = await browser.storage.sync.get()
  return stripSyncKeys(data)
}

const acquireLock = async (): Promise<boolean> => {
  const lock = await storage.get<{ at: number }>("syncLock")
  if (lock?.at && Date.now() - lock.at < LOCK_TTL) {
    return false
  }
  await storage.set("syncLock", { at: Date.now() })
  return true
}

const releaseLock = async () => {
  await storage.remove("syncLock")
}

const updateSyncState = async (state: {
  localHash: string
  remoteHash: string
  direction: "push" | "pull"
}) => {
  await storage.set("syncLastLocalHash", state.localHash)
  await storage.set("syncLastRemoteHash", state.remoteHash)
  await storage.set("syncLastSyncAt", Date.now())
  await storage.set("syncLastSyncDirection", state.direction)
  await storage.remove("syncLastError")
}

const pushSnapshot = async (
  davConfig: WebDAVConfig,
  data: any,
  hash: string
) => {
  const deviceId = await getSyncDeviceId()
  const meta: SyncMeta = {
    version: SYNC_FORMAT_VERSION,
    deviceId,
    updatedAt: Date.now(),
    hash
  }
  await webdavPut(davConfig, `${SYNC_COLLECTION}/${BACKUP_FILE}`, JSON.stringify(data))
  await webdavPut(davConfig, `${SYNC_COLLECTION}/${META_FILE}`, JSON.stringify(meta))
}

const pullSnapshot = async (davConfig: WebDAVConfig) => {
  const backupRaw = await webdavGet(davConfig, `${SYNC_COLLECTION}/${BACKUP_FILE}`)
  if (!backupRaw) {
    throw new Error("Sync metadata exists on the server but the backup file is missing")
  }
  const remoteData = stripSyncKeys(JSON.parse(backupRaw))
  await importPageAssistDataFromObject(remoteData, ALL_EXPORT_SECTIONS)
  // The shared importer skips the sync area when the browser-sync toggle
  // is off; a WebDAV restore must always apply both storage areas.
  if (remoteData?.storageSync && typeof remoteData.storageSync === "object") {
    await browser.storage.sync.set(remoteData.storageSync)
  }
  // Recompute the local hash after the import so a lossy import is not
  // detected as a local change on the next sync.
  const localHash = await hashSyncData(await buildLocalSnapshot())
  const metaRaw = await webdavGet(davConfig, `${SYNC_COLLECTION}/${META_FILE}`)
  const meta: SyncMeta | null = metaRaw ? JSON.parse(metaRaw) : null
  return { localHash, remoteHash: meta?.hash ?? localHash }
}

const notifySyncConflict = async () => {
  try {
    // The notifications API is not available on every platform
    // (e.g. Firefox for Android); the in-app conflict banner still works.
    if (!browser.notifications) return
    await browser.notifications.create(SYNC_CONFLICT_NOTIFICATION_ID, {
      type: "basic",
      iconUrl: browser.runtime.getURL("/icon/128.png"),
      title: "Page Assist - Sync conflict",
      message:
        "This device and the WebDAV server both have changes. Open the sync settings to choose which version to keep."
    })
  } catch (error) {
    console.error("Failed to send sync conflict notification", error)
  }
}

type SyncMode = "auto" | "push" | "pull"

const runSync = async (mode: SyncMode): Promise<SyncResult> => {
  const config = await getSyncConfig()

  if (!config.enabled && mode === "auto") {
    return { status: "disabled" }
  }
  if (!isSyncConfigured(config)) {
    return { status: "not-configured" }
  }

  if (mode === "auto") {
    const pendingConflict = await storage.get<boolean>("syncPendingConflict")
    if (pendingConflict) {
      return { status: "conflict" }
    }
  }

  if (!(await acquireLock())) {
    return { status: "busy" }
  }

  try {
    const davConfig = getDavConfig(config)
    await webdavEnsureCollection(davConfig, SYNC_COLLECTION)

    if (mode === "pull") {
      const metaRaw = await webdavGet(davConfig, `${SYNC_COLLECTION}/${META_FILE}`)
      if (!metaRaw) {
        return { status: "error", message: "No backup found on the server" }
      }
      const { localHash, remoteHash } = await pullSnapshot(davConfig)
      await updateSyncState({ localHash, remoteHash, direction: "pull" })
      return { status: "pulled" }
    }

    const localData = await buildLocalSnapshot()
    const localHash = await hashSyncData(localData)

    if (mode === "push") {
      await pushSnapshot(davConfig, localData, localHash)
      await updateSyncState({
        localHash,
        remoteHash: localHash,
        direction: "push"
      })
      return { status: "pushed" }
    }

    const lastLocalHash = await storage.get<string>("syncLastLocalHash")
    const lastRemoteHash = await storage.get<string>("syncLastRemoteHash")
    const metaRaw = await webdavGet(davConfig, `${SYNC_COLLECTION}/${META_FILE}`)

    if (!metaRaw) {
      // First sync against this server: upload the local data.
      await pushSnapshot(davConfig, localData, localHash)
      await updateSyncState({
        localHash,
        remoteHash: localHash,
        direction: "push"
      })
      return { status: "pushed" }
    }

    let meta: SyncMeta
    try {
      meta = JSON.parse(metaRaw)
    } catch {
      throw new Error("Invalid sync metadata found on the server")
    }

    const localChanged = localHash !== lastLocalHash
    const remoteChanged = meta.hash !== lastRemoteHash

    if (!localChanged && !remoteChanged) {
      await storage.set("syncLastSyncAt", Date.now())
      return { status: "up-to-date" }
    }

    if (localChanged && remoteChanged) {
      await storage.set("syncPendingConflict", true)
      await notifySyncConflict()
      return { status: "conflict" }
    }

    if (remoteChanged) {
      const { localHash: postImportHash, remoteHash } = await pullSnapshot(davConfig)
      await updateSyncState({
        localHash: postImportHash,
        remoteHash,
        direction: "pull"
      })
      return { status: "pulled" }
    }

    await pushSnapshot(davConfig, localData, localHash)
    await updateSyncState({
      localHash,
      remoteHash: localHash,
      direction: "push"
    })
    return { status: "pushed" }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error("Page Assist sync failed", error)
    await storage.set("syncLastError", message)
    return { status: "error", message }
  } finally {
    await releaseLock()
  }
}

export const syncNow = async (): Promise<SyncResult> => {
  return await runSync("auto")
}

export const forcePushSync = async (): Promise<SyncResult> => {
  return await runSync("push")
}

export const forcePullSync = async (): Promise<SyncResult> => {
  return await runSync("pull")
}

export const resolveSyncConflict = async (
  choice: "local" | "remote"
): Promise<SyncResult> => {
  const result =
    choice === "local" ? await runSync("push") : await runSync("pull")
  if (result.status === "pushed" || result.status === "pulled") {
    await storage.set("syncPendingConflict", false)
  }
  return result
}

export const getSyncState = async () => {
  const [
    lastSyncAt,
    lastDirection,
    lastError,
    pendingConflict,
    deviceId
  ] = await Promise.all([
    storage.get<number>("syncLastSyncAt"),
    storage.get<"push" | "pull">("syncLastSyncDirection"),
    storage.get<string>("syncLastError"),
    storage.get<boolean>("syncPendingConflict"),
    storage.get<string>("syncDeviceId")
  ])

  return {
    lastSyncAt: lastSyncAt ?? null,
    lastDirection: lastDirection ?? null,
    lastError: lastError ?? null,
    pendingConflict: pendingConflict ?? false,
    deviceId: deviceId ?? null
  }
}
