import { pageAssistModel } from "@/models"
import { Storage } from "@plasmohq/storage"
import { getOllamaURL } from "./ollama"
import { cleanUrl } from "@/libs/clean-url"
import { HumanMessage } from "@langchain/core/messages"
import { removeReasoning } from "@/libs/reasoning"
import { ChatHistory } from "@/store/option"
import { isConversationMessage } from "@/libs/mcp/utils"
import { getTitleById, updateHistory } from "@/db/dexie/helpers"
import { useStoreMessageOption } from "@/store/option"
import { useStoreMessage } from "@/store"
import { updatePageTitle } from "@/utils/update-page-title"
const storage = new Storage()

export const HISTORY_TITLE_UPDATED_EVENT = "page-assist:history-title-updated"

export const DEFAULT_TITLE_GEN_PROMPT = `Here is the conversation:

--------------

{{query}}

--------------

Create a concise, 3-5 word phrase as a title for this conversation. Avoid quotation marks or special formatting. RESPOND ONLY WITH THE TITLE TEXT. ANSWER USING THE SAME LANGUAGE AS THE CONVERSATION.

Examples of titles:

Stellar Achievement Celebration
Family Bonding Activities
🇫🇷 Voyage à Paris
🍜 Receta de Ramen Casero
Shakespeare Analyse Literarische
日本の春祭り体験
Древнегреческая Философия Обзор

Response:`

const formatHistoryAsQuery = (history: ChatHistory): string => {
    const conversationHistory = history.filter((message) =>
        isConversationMessage(message)
    )

    if (conversationHistory.length === 0) return ""

    if (conversationHistory.length === 1) {
        return conversationHistory[0].content
    }

    return conversationHistory
        .map(msg => `${msg.role === "user" ? "User" : "Assistant"}: ${removeReasoning(msg.content)}`)
        .join("\n")
}


export const isTitleGenEnabled = async () => {
    const enabled = await storage.get<boolean | undefined>("titleGenEnabled")
    return enabled ?? false
}

export const setTitleGenEnabled = async (enabled: boolean) => {
    await storage.set("titleGenEnabled", enabled)
}

export const getTitleGenerationPrompt = async () => {
    const title = await storage.get<string | undefined>("titleGenerationPrompt")
    return title ?? DEFAULT_TITLE_GEN_PROMPT
}


export const setTitleGenerationPrompt = async (prompt: string) => {
    await storage.set("titleGenerationPrompt", prompt)
}


export const titleGenerationModel = async () => {
    const model = await storage.get<string | undefined>("titleGenerationModel")
    return model
}

export const setTitleGenerationModel = async (model: string) => {
    await storage.set("titleGenerationModel", model)
}

export const generateTitle = async (
    model: string,
    history: ChatHistory,
    fallBackTitle: string,
    conversationId?: string | null
) => {

    const isEnabled = await isTitleGenEnabled()

    if (!isEnabled) {
        return fallBackTitle
    }

    try {
        const url = await getOllamaURL()


        const defaultTitleModel = await titleGenerationModel();
        const titleGenModel = defaultTitleModel || model

        const titleModel = await pageAssistModel({
            baseUrl: cleanUrl(url),
            model: titleGenModel,
            conversationId
        })

        const titlePrompt = await getTitleGenerationPrompt()

        const query = formatHistoryAsQuery(history) || fallBackTitle

        const formattedPrompt = titlePrompt.replace("{{query}}", query)

        const messages = [new HumanMessage(formattedPrompt)]

        const title = await titleModel.invoke(messages)

        return removeReasoning(title.content.toString())
    } catch (error) {
        console.error(`Error generating title: ${error}`)
        return fallBackTitle
    }
}

// Generates the title without blocking the chat lifecycle. The history must
// already be saved with `provisionalTitle`; it is replaced once the model responds.
export const generateTitleInBackground = ({
    historyId,
    model,
    history,
    provisionalTitle
}: {
    historyId: string
    model: string
    history: ChatHistory
    provisionalTitle: string
}) => {
    void (async () => {
        if (!(await isTitleGenEnabled())) return

        const title = (await generateTitle(model, history, provisionalTitle, historyId))?.trim()
        if (!title || title === provisionalTitle) return

        // chat was deleted or renamed by the user while the title was generating
        const currentTitle = await getTitleById(historyId)
        if (currentTitle !== provisionalTitle) return

        await updateHistory(historyId, title)

        const isActiveChat =
            useStoreMessageOption.getState().historyId === historyId ||
            useStoreMessage.getState().historyId === historyId
        if (isActiveChat) {
            updatePageTitle(title)
        }

        window.dispatchEvent(
            new CustomEvent(HISTORY_TITLE_UPDATED_EVENT, {
                detail: { historyId, title }
            })
        )
    })().catch((error) => {
        console.error(`Error generating title in background: ${error}`)
    })
}
