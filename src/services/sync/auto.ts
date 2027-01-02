import { Storage } from "@plasmohq/storage"
import { browser } from "wxt/browser"
import {
  getSyncConfig,
  isSyncConfigured,
  SYNC_CONFLICT_NOTIFICATION_ID,
  syncNow
} from "./index"

export const SYNC_ALARM_NAME = "page-assist-webdav-sync"

// In MV3 the service worker wakes up frequently. Without throttling, every
// wake would trigger a full export + upload check, so background-start syncs
// are limited to once per interval.
const AUTO_START_THROTTLE = 10 * 60 * 1000

const storage = new Storage({ area: "local" })

const runAutoSyncThrottled = async () => {
  const lastRun = await storage.get<number>("syncLastAutoRunAt")
  if (lastRun && Date.now() - lastRun < AUTO_START_THROTTLE) {
    return
  }
  await storage.set("syncLastAutoRunAt", Date.now())
  await syncNow()
}

export const refreshSyncAlarm = async () => {
  try {
    // The alarms API is not available on every platform (e.g. some
    // mobile browsers); skip scheduling there.
    if (!browser.alarms) return
    const config = await getSyncConfig()
    if (config.enabled && isSyncConfigured(config) && config.autoInterval > 0) {
      await browser.alarms.create(SYNC_ALARM_NAME, {
        periodInMinutes: config.autoInterval
      })
    } else {
      await browser.alarms.clear(SYNC_ALARM_NAME)
    }
  } catch (error) {
    console.error("Failed to refresh the sync alarm", error)
  }
}

export const initAutoSync = () => {
  browser.runtime.onStartup.addListener(() => {
    runAutoSyncThrottled()
  })

  // Guard platform-specific APIs so a missing API never breaks the
  // background initialization (e.g. Firefox for Android).
  if (browser.alarms?.onAlarm) {
    browser.alarms.onAlarm.addListener((alarm) => {
      if (alarm.name === SYNC_ALARM_NAME) {
        runAutoSyncThrottled()
      }
    })
  }

  if (browser.notifications?.onClicked) {
    browser.notifications.onClicked.addListener((notificationId) => {
      if (notificationId === SYNC_CONFLICT_NOTIFICATION_ID) {
        browser.tabs.create({
          url: browser.runtime.getURL("/options.html#/settings/sync")
        })
      }
    })
  }

  refreshSyncAlarm()

  // Also sync when the background page/service worker starts, which covers
  // extension reloads where onStartup does not fire.
  runAutoSyncThrottled()
}
