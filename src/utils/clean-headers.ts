const CONVERSATION_ID_PLACEHOLDER = "{{conversation_id}}"

const sanitizeHeaderValue = (value: string) => value.replace(/[\r\n]/g, "")
const sanitizeHeaderKey = (key: string) => sanitizeHeaderValue(key).trim()

const randomConversationId = () => {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return `pa-${crypto.randomUUID()}`
    }
    return `pa-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export const resolveConversationId = (conversationId?: string | null) => {
    const value =
        typeof conversationId === "string"
            ? sanitizeHeaderValue(conversationId).trim()
            : ""
    return value || randomConversationId()
}

export const getCustomHeaders = ({
    headers,
    conversationId
}: {
    headers?: { key: string; value: string }[] | any
    conversationId?: string | null
}) => {
    try {
        if (!headers) return {}
        //@ts-ignore
        if (headers == {}) return {}

        // Check if headers is actually an array
        if (!Array.isArray(headers)) return {}

        const customHeaders: Record<string, string> = {}
        let resolvedConversationId: string | undefined
        for (const header of headers) {
            if (header && typeof header.key === 'string' && header.value !== undefined) {
                const key = sanitizeHeaderKey(header.key)
                if (!key) continue
                const lowerKey = key.toLowerCase()
                for (const existingKey of Object.keys(customHeaders)) {
                    if (existingKey.toLowerCase() === lowerKey) {
                        delete customHeaders[existingKey]
                    }
                }
                let value = header.value
                if (typeof value === "string") {
                    value = sanitizeHeaderValue(value)
                    if (value.includes(CONVERSATION_ID_PLACEHOLDER)) {
                        if (!resolvedConversationId) {
                            resolvedConversationId = resolveConversationId(conversationId)
                        }
                        value = value
                            .split(CONVERSATION_ID_PLACEHOLDER)
                            .join(resolvedConversationId)
                    }
                }
                customHeaders[key] = value
            }
        }
        return customHeaders
    } catch (e) {
        console.error(e, headers)
        return {}
    }
}

export const mergeHeaders = (
    defaults: Record<string, string>,
    overrides: Record<string, string>
) => {
    const merged: Record<string, string> = { ...defaults }
    for (const [key, value] of Object.entries(overrides)) {
        const lowerKey = key.toLowerCase()
        for (const existingKey of Object.keys(merged)) {
            if (existingKey.toLowerCase() === lowerKey) {
                delete merged[existingKey]
            }
        }
        merged[key] = value
    }
    return merged
}
