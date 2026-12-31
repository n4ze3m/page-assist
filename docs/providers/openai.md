# OpenAI Compatible API

Page Assist supports OpenAI Compatible API endpoints. You can use any OpenAI Compatible API endpoint with Page Assist.

By default, Page Assist supports the following OpenAI Compatible API endpoints:

- AIHubMix
- Atlas Cloud
- LLaMA.cpp
- LM Studio
- Llamafile
- Ollama
- OpenAI
- OpenCode Go
- DeepSeek
- Fireworks
- Novita AI
- Hugging Face
- Groq
- Together
- OpenRouter
- Google AI
- Gemini Enterprise Agent Platform (Vertex AI)
- Mistral
- Infinigence AI
- SiliconFlow
- VolcEngine
- TencentCloud
- AlibabaCloud
- vLLM
- Moonshot
- xAI
- Vercel AI Gateway
- Chutes
- Anthropic (Claude)
- CanopyWave
- BigModel (Zhipu)
- MiniMax
- XiaomiMimo
- Evolink
- WebWright
- Wally
- TrueOpen
- Protoface

### OpenCode Go

[OpenCode Go](https://opencode.ai/docs/console/go/) requires a stable session header on chat inference requests (decision and embedding requests do not need it). Page Assist adds `x-opencode-session` automatically for the OpenCode Go provider (and for custom endpoints on `opencode.ai/zen/go` or `opencode.ai/inference/go/openai`), using one chat id for the whole conversation. The id is allocated before the first model call and becomes the chat's saved id, so the first message, follow-up messages, and title request stay in one session; each temporary chat gets its own id.

1. Open `Settings` → `OpenAI Compatible API` → `Add Provider`.
2. Select `OpenCode Go`, paste the API key from the [OpenCode Console](https://opencode.ai/console), and save.
3. Open the provider's model list and add the models you want to use.

If you configure a different provider that needs a per-chat header, use `{{conversation_id}}` in a Custom Header value:

```
x-opencode-session: {{conversation_id}}
```

The placeholder is replaced with the active chat id. Requests that run outside a chat — model-list, capability checks, and connection tests — use a fresh random `pa-…` id for the placeholder; the built-in OpenCode Go adapter does not add its automatic header to those metadata requests. It is useful for other session-aware providers that read a per-chat id from a header.

::: info
Want your provider added to this list? Please contact us at [add-provider@pageassist.xyz](mailto:add-provider@pageassist.xyz) before opening a pull request, and offer credits so we can try the platform.
:::

## Adding OpenAI Compatible API


1. Click on the Page Assist icon on the browser toolbar.

2. Click on the `Settings` icon.

3. Go to the `OpenAI Compatible API` tab.

4. Click on the `Add Provider` button.

5. Select the API from the dropdown. In case it is not listed in the default list, select `Custom` and enter the API URL and API Key.

6. Add API key if required.

7. Click on the `Save` button.


::: info
For Ollama, LM Studio, and Llamafile, you don't need to add any models since Page Assist will automatically fetch them from the API.
:::