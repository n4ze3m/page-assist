import { SettingsLayout } from "~/components/Layouts/SettingsOptionLayout"
import OptionLayout from "~/components/Layouts/Layout"
import { SyncSettings } from "~/components/Option/Settings/sync"

const OptionSync = () => {
  return (
    <OptionLayout>
      <SettingsLayout>
        <SyncSettings />
      </SettingsLayout>
    </OptionLayout>
  )
}

export default OptionSync
