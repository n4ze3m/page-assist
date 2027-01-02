// this is a temp fix for firefox
// because chunks getting 4mb+ and it's not working on firefox addon store
import { lazy } from "react"
import { Route, Routes } from "react-router-dom"

const SidepanelChat = lazy(() => import("./sidepanel-chat"))
const SidepanelSettings = lazy(() => import("./sidepanel-settings"))
const SidepanelSettingsOpenAI = lazy(() => import("./sidepanel-settings-openai"))
const SidepanelSettingsModel = lazy(() => import("./sidepanel-settings-model"))
const SidepanelSettingsPrompt = lazy(() => import("./sidepanel-settings-prompt"))

const OptionIndex = lazy(() => import("./option-index"))
const OptionModal = lazy(() => import("./option-settings-model"))
const OptionPrompt = lazy(() => import("./option-settings-prompt"))
const OptionOllamaSettings = lazy(() => import("./options-settings-ollama"))
const OptionSettings = lazy(() => import("./option-settings"))
const OptionShare = lazy(() => import("./option-settings-share"))
const OptionKnowledgeBase = lazy(() => import("./option-settings-knowledge"))
const OptionAbout = lazy(() => import("./option-settings-about"))
const OptionRagSettings = lazy(() => import("./option-rag"))
const OptionOpenAI = lazy(() => import("./option-settings-openai"))
const OptionMCP = lazy(() => import("./option-settings-mcp"))
const OptionMemory = lazy(() => import("./option-settings-memory"))
const OptionSync = lazy(() => import("./option-settings-sync"))

export const OptionRoutingFirefox = () => {
  return (
    <Routes>
      <Route path="/" element={<OptionIndex />} />
      <Route path="/settings" element={<OptionSettings />} />
      <Route path="/settings/model" element={<OptionModal />} />
      <Route path="/settings/prompt" element={<OptionPrompt />} />
      <Route path="/settings/ollama" element={<OptionOllamaSettings />} />
      <Route path="/settings/openai" element={<OptionOpenAI />} />
      <Route path="/settings/mcp" element={<OptionMCP />} />
      <Route path="/settings/memory" element={<OptionMemory />} />
      <Route path="/settings/sync" element={<OptionSync />} />
      <Route path="/settings/share" element={<OptionShare />} />
      <Route path="/settings/knowledge" element={<OptionKnowledgeBase />} />
      <Route path="/settings/about" element={<OptionAbout />} />
      <Route path="/settings/rag" element={<OptionRagSettings />} />
    </Routes>
  )
}

export const SidepanelRoutingFirefox = () => {
  return (
    <Routes>
      <Route path="/" element={<SidepanelChat />} />
      <Route path="/settings" element={<SidepanelSettings />} />
      <Route path="/settings/openai" element={<SidepanelSettingsOpenAI />} /> 
      <Route path="/settings/model" element={<SidepanelSettingsModel />} />
      <Route path="/settings/prompt" element={<SidepanelSettingsPrompt />} />
    </Routes>
  )
}
