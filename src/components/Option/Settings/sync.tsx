import { useState } from "react"
import { useTranslation } from "react-i18next"
import { Alert, Button, Input, Popconfirm, Select, Switch, message } from "antd"
import { Storage } from "@plasmohq/storage"
import { useStorage } from "@plasmohq/storage/hook"
import {
  UploadCloudIcon,
  DownloadCloudIcon,
  RefreshCwIcon,
  PlugZapIcon,
  SaveIcon
} from "lucide-react"
import dayjs from "dayjs"
import {
  forcePullSync,
  forcePushSync,
  resolveSyncConflict,
  syncNow,
  type SyncResult
} from "@/services/sync"
import { refreshSyncAlarm } from "@/services/sync/auto"
import { testWebdavConnection } from "@/services/sync/webdav"

const syncStorage = new Storage({ area: "local" })

const AUTO_INTERVAL_OPTIONS = [0, 15, 30, 60, 180, 720]

export const SyncSettings = () => {
  const { t } = useTranslation(["settings", "common"])
  const [enabled, setEnabled] = useStorage<boolean>(
    { key: "syncEnabled", instance: syncStorage },
    false
  )
  const [autoInterval, setAutoInterval] = useStorage<number>(
    { key: "syncAutoInterval", instance: syncStorage },
    0
  )
  const [savedUrl] = useStorage<string>({
    key: "syncWebdavUrl",
    instance: syncStorage
  })
  const [savedUsername] = useStorage<string>({
    key: "syncWebdavUsername",
    instance: syncStorage
  })
  const [savedPassword] = useStorage<string>({
    key: "syncWebdavPassword",
    instance: syncStorage
  })
  const [lastSyncAt] = useStorage<number>({
    key: "syncLastSyncAt",
    instance: syncStorage
  })
  const [lastDirection] = useStorage<"push" | "pull">({
    key: "syncLastSyncDirection",
    instance: syncStorage
  })
  const [lastError] = useStorage<string>({
    key: "syncLastError",
    instance: syncStorage
  })
  const [pendingConflict, setPendingConflict] = useStorage<boolean>({
    key: "syncPendingConflict",
    instance: syncStorage
  })

  const [url, setUrl] = useState<string | undefined>(undefined)
  const [username, setUsername] = useState<string | undefined>(undefined)
  const [password, setPassword] = useState<string | undefined>(undefined)
  const [isSyncing, setIsSyncing] = useState(false)
  const [isTesting, setIsTesting] = useState(false)

  // Local form state falls back to the persisted values once hydrated.
  const formUrl = url ?? savedUrl ?? ""
  const formUsername = username ?? savedUsername ?? ""
  const formPassword = password ?? savedPassword ?? ""

  const handleSaveConfig = async () => {
    await syncStorage.set("syncWebdavUrl", formUrl.trim())
    await syncStorage.set("syncWebdavUsername", formUsername.trim())
    await syncStorage.set("syncWebdavPassword", formPassword)
    setUrl(undefined)
    setUsername(undefined)
    setPassword(undefined)
    await refreshSyncAlarm()
    message.success(t("sync.actions.saved", "Configuration saved"))
  }

  const handleTestConnection = async () => {
    setIsTesting(true)
    try {
      await testWebdavConnection({
        url: formUrl.trim(),
        username: formUsername.trim(),
        password: formPassword
      })
      message.success(t("sync.actions.testOk", "Connection successful"))
    } catch (error) {
      message.error(
        t("sync.actions.testFailed", "Connection failed: {{message}}", {
          message: error instanceof Error ? error.message : String(error)
        })
      )
    } finally {
      setIsTesting(false)
    }
  }

  const handleSyncResult = (result: SyncResult) => {
    switch (result.status) {
      case "pushed":
        message.success(t("sync.status.pushed", "Local data uploaded to the server"))
        break
      case "pulled":
        message.success(
          t("sync.status.pulled", "Server data downloaded to this device")
        )
        break
      case "up-to-date":
        message.info(t("sync.status.upToDate", "Everything is up to date"))
        break
      case "conflict":
        message.warning(
          t("sync.status.conflict", "Conflict detected, please choose which version to keep")
        )
        break
      case "busy":
        message.warning(t("sync.status.busy", "Another sync is already running"))
        break
      case "not-configured":
        message.warning(
          t("sync.status.notConfigured", "Please configure the WebDAV server first")
        )
        break
      case "error":
        message.error(
          t("sync.status.error", "Sync failed: {{message}}", {
            message: result.message
          })
        )
        break
      default:
        break
    }
  }

  const runSyncAction = async (action: () => Promise<SyncResult>) => {
    setIsSyncing(true)
    try {
      handleSyncResult(await action())
    } finally {
      setIsSyncing(false)
    }
  }

  const handleResolveConflict = async (choice: "local" | "remote") => {
    setIsSyncing(true)
    try {
      const result = await resolveSyncConflict(choice)
      handleSyncResult(result)
      if (result.status === "pushed" || result.status === "pulled") {
        setPendingConflict(false)
      }
    } finally {
      setIsSyncing(false)
    }
  }

  return (
    <div>
      <div className="flex flex-row justify-between items-center mb-4">
        <h2 className="text-base font-semibold leading-7 text-gray-900 dark:text-white">
          {t("sync.title", "Sync")}
        </h2>
      </div>

      <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
        {t(
          "sync.subheading",
          "Synchronize all Page Assist data (settings, prompts, models, knowledge bases and chats) between your devices through a WebDAV server."
        )}
      </p>

      {pendingConflict && (
        <Alert
          className="mb-4"
          type="warning"
          showIcon
          message={t("sync.conflict.title", "Sync conflict detected")}
          description={t(
            "sync.conflict.description",
            "This device and the WebDAV server both contain changes since the last sync. Choose which version to keep: the other one will be overwritten."
          )}
          action={
            <div className="flex flex-col gap-2">
              <Button
                size="small"
                type="primary"
                loading={isSyncing}
                onClick={() => handleResolveConflict("local")}>
                {t("sync.conflict.keepLocal", "Keep this device (upload)")}
              </Button>
              <Button
                size="small"
                danger
                loading={isSyncing}
                onClick={() => handleResolveConflict("remote")}>
                {t("sync.conflict.keepRemote", "Use server version (download)")}
              </Button>
            </div>
          }
        />
      )}

      <div className="flex flex-row justify-between items-center mb-4">
        <span className="text-gray-700 dark:text-neutral-50">
          {t("sync.enable.label", "Enable automatic sync")}
        </span>
        <Switch
          checked={enabled}
          onChange={async (checked) => {
            await setEnabled(checked)
            await refreshSyncAlarm()
          }}
        />
      </div>

      <div className="mb-4">
        <label className="block text-sm font-medium text-gray-700 dark:text-neutral-50 mb-1">
          {t("sync.server.url.label", "WebDAV server URL")}
        </label>
        <Input
          value={formUrl}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={t(
            "sync.server.url.placeholder",
            "https://example.com/remote.php/dav/files/username"
          )}
        />
      </div>

      <div className="mb-4">
        <label className="block text-sm font-medium text-gray-700 dark:text-neutral-50 mb-1">
          {t("sync.server.username.label", "Username")}
        </label>
        <Input
          value={formUsername}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="off"
        />
      </div>

      <div className="mb-2">
        <label className="block text-sm font-medium text-gray-700 dark:text-neutral-50 mb-1">
          {t("sync.server.password.label", "Password")}
        </label>
        <Input.Password
          value={formPassword}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
        />
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
          {t(
            "sync.server.password.hint",
            "The password is stored in the extension's local storage and is never included in the synchronized data. Consider using an app-specific password."
          )}
        </p>
      </div>

      <div className="flex flex-wrap gap-2 mb-6">
        <Button icon={<SaveIcon className="w-4 h-4" />} onClick={handleSaveConfig}>
          {t("sync.actions.save", "Save configuration")}
        </Button>
        <Button
          icon={<PlugZapIcon className="w-4 h-4" />}
          loading={isTesting}
          disabled={!formUrl.trim()}
          onClick={handleTestConnection}>
          {t("sync.actions.test", "Test connection")}
        </Button>
      </div>

      <div className="flex flex-row justify-between items-center mb-4">
        <span className="text-gray-700 dark:text-neutral-50">
          {t("sync.autoSync.label", "Automatic sync interval")}
        </span>
        <Select
          value={autoInterval}
          onChange={async (value) => {
            await setAutoInterval(value)
            await refreshSyncAlarm()
          }}
          className="w-44"
          options={AUTO_INTERVAL_OPTIONS.map((minutes) => ({
            value: minutes,
            label:
              minutes === 0
                ? t("sync.autoSync.off", "Disabled")
                : t("sync.autoSync.interval", "Every {{count}} minutes", {
                    count: minutes
                  })
          }))}
        />
      </div>

      <div className="flex flex-wrap gap-2 mb-6">
        <Button
          type="primary"
          icon={<RefreshCwIcon className="w-4 h-4" />}
          loading={isSyncing}
          disabled={!savedUrl}
          onClick={() => runSyncAction(syncNow)}>
          {t("sync.actions.syncNow", "Sync now")}
        </Button>
        <Popconfirm
          title={t(
            "sync.confirmPush",
            "This will overwrite the data on the server with this device's data. Continue?"
          )}
          onConfirm={() => runSyncAction(forcePushSync)}
          okText={t("sync.confirmOk", "Yes")}
          cancelText={t("sync.confirmCancel", "No")}>
          <Button
            icon={<UploadCloudIcon className="w-4 h-4" />}
            loading={isSyncing}
            disabled={!savedUrl}>
            {t("sync.actions.forcePush", "Upload (erase server copy)")}
          </Button>
        </Popconfirm>
        <Popconfirm
          title={t(
            "sync.confirmPull",
            "This will overwrite the data on this device with the server's data. Continue?"
          )}
          onConfirm={() => runSyncAction(forcePullSync)}
          okText={t("sync.confirmOk", "Yes")}
          cancelText={t("sync.confirmCancel", "No")}>
          <Button
            danger
            icon={<DownloadCloudIcon className="w-4 h-4" />}
            loading={isSyncing}
            disabled={!savedUrl}>
            {t("sync.actions.forcePull", "Download (erase local data)")}
          </Button>
        </Popconfirm>
      </div>

      <div className="rounded-md border border-gray-200 dark:border-gray-700 p-4">
        <h3 className="text-sm font-medium text-gray-900 dark:text-white mb-2">
          {t("sync.status.title", "Status")}
        </h3>
        <div className="text-sm text-gray-600 dark:text-gray-400 space-y-1">
          <p>
            {lastSyncAt
              ? t("sync.status.lastSync", "Last sync: {{date}}", {
                  date: dayjs(lastSyncAt).format("YYYY-MM-DD HH:mm")
                })
              : t("sync.status.never", "Never synced")}
          </p>
          {lastDirection && (
            <p>
              {lastDirection === "push"
                ? t("sync.status.directionPush", "Last action: uploaded to server")
                : t(
                    "sync.status.directionPull",
                    "Last action: downloaded from server"
                  )}
            </p>
          )}
          {lastError && (
            <p className="text-red-500">
              {t("sync.status.lastError", "Last error: {{message}}", {
                message: lastError
              })}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
