# Kimi DeepSeek-Style Provider Refactor Design

## Goal

Refactor the Kimi Copilot Chat extension from a single-file prototype into a DeepSeek-style provider architecture with secure API key storage, robust message conversion, streaming, tool handling, vision proxy support, debug dumps, and regression tests.

## Current State

The Kimi extension currently implements nearly all behavior in `src/extension.ts`. It registers a `kimi` language model provider, exposes Kimi and Moonshot models, reads API key and base URL from VS Code settings, converts VS Code chat messages into OpenAI-compatible chat messages, streams Kimi SSE responses, and emits text/tool-call response parts.

The current structure has practical weaknesses:

- API key is primarily stored in settings, which can leak through `settings.json`.
- Message conversion is minimal and has already caused user text to be dropped.
- Tool calls are supported, but historical assistant tool calls and user tool results are not converted with full fidelity.
- Request cancellation was incomplete until the recent `AbortController` fix.
- Debugging relies on console logs instead of inspectable request dumps.
- Image attachments are not supported.
- The single-file design makes each fix risky because unrelated concerns are interleaved.

## Target Architecture

The refactor will adopt a modular structure similar to the DeepSeek plugin while staying specific to Kimi/Moonshot APIs.

```text
src/
  extension.ts
  consts.ts
  types.ts
  auth.ts
  config.ts
  logger.ts
  json.ts
  runtime/
    index.ts
    lifecycle.ts
    provider.ts
    commands.ts
    welcome.ts
  client/
    index.ts
    core.ts
    error.ts
  provider/
    index.ts
    models.ts
    request.ts
    convert.ts
    stream.ts
    tokens.ts
    debug.ts
    tools.ts
    segment.ts
    vision/
      index.ts
      service.ts
      resolve.ts
      types.ts
```

`src/extension.ts` will only re-export `activate` and `deactivate` from `runtime`.

## Model Behavior

The extension will continue to expose the current Kimi/Moonshot model set:

- `kimi-k3`
- `kimi-k2.7-code`
- `kimi-k2.7-code-highspeed`
- `kimi-k2.6`
- `moonshot-v1-8k`
- `moonshot-v1-32k`
- `moonshot-v1-128k`

All requests will send `temperature: 1`. This is a hard rule because Moonshot-compatible models currently reject non-1 temperature in observed usage.

`kimi-k3` will keep `reasoning_effort: "max"` because the existing implementation already uses it. The refactor will not implement DeepSeek-style configurable thinking mode because Kimi does not expose the same `thinking` / `reasoning_content` contract through this plugin.

## Configuration

The configuration prefix remains `copilotKimi`.

Settings:

- `copilotKimi.apiKey`: fallback only, retained for compatibility.
- `copilotKimi.baseUrl`: defaults to `https://api.moonshot.cn/v1`.
- `copilotKimi.temperature`: retained as a fixed `1` compatibility setting.
- `copilotKimi.maxTokens`: optional output cap; `0` or missing means omit from API request.
- `copilotKimi.modelIdOverrides`: optional object that maps VS Code model IDs to API model IDs for proxy endpoints.
- `copilotKimi.visionModel`: optional VS Code model selector value used for image description.
- `copilotKimi.visionPrompt`: prompt used to describe image attachments.
- `copilotKimi.debugMode`: `"minimal" | "metadata" | "verbose"`.

API keys will be stored in VS Code `SecretStorage` using key `copilotKimi.apiKey`. The settings API key is only a fallback for migration, CI, or manual testing.

## Runtime and Commands

`runtime/lifecycle.ts` owns activation and deactivation. Activation will initialize the logger, register commands, register the provider, and show a welcome walkthrough only if lightweight support is practical. This refactor will not add marketplace screenshots or full walkthrough media in the first implementation.

Commands:

- `copilot-kimi.setApiKey`
- `copilot-kimi.clearApiKey`
- `copilot-kimi.openSettings`
- `copilot-kimi.showLogs`
- `copilot-kimi.openRequestDumpsFolder`
- `copilot-kimi.setVisionModel`

Existing command IDs remain compatible.

## Provider Request Pipeline

`KimiChatProvider.provideLanguageModelChatResponse` will become orchestration only:

1. Resolve conversation segment for debug grouping.
2. Dump raw provider input when `debugMode` is `verbose`.
3. Resolve images through vision proxy.
4. Convert VS Code messages into Kimi API messages.
5. Convert tools into OpenAI-compatible tool schemas.
6. Create `KimiClient` with base URL and API key.
7. Stream response into VS Code response parts.

The provider should avoid injecting identity prompts except for a narrow API-shape compatibility fallback. If all user content is empty, the fallback message must say the request had no text content, not claim the assistant is Kimi.

## Message Conversion

`provider/convert.ts` will convert:

- `LanguageModelTextPart` to message text.
- `LanguageModelToolCallPart` in assistant messages to `tool_calls`.
- `LanguageModelToolResultPart` in user messages to `role: "tool"` messages.
- Unknown text-like parts with a string `value` field as a fallback.
- `LanguageModelDataPart` image data through the vision resolution pipeline before conversion.

Roles:

- VS Code `User` -> API `user`.
- VS Code `Assistant` -> API `assistant`.
- Unknown/system-like role -> API `system` only when the content is actually system prompt text.

Empty text-only messages are dropped unless they contain tool calls or tool results.

## Tool Handling

`provider/tools.ts` will convert VS Code tool definitions to OpenAI-compatible `tools`.

Tool call streaming will accumulate deltas by index and emit `LanguageModelToolCallPart` when the API reports `finish_reason: "tool_calls"` or the stream ends with pending tool calls.

The first implementation will include a conservative tool count limit of 128. If Copilot supplies more tools, the provider will return a clear error rather than sending an oversized API request.

DeepSeek's experimental tool preflight and tool list stabilization will not be copied fully in this pass. The architecture will leave a `tools.ts` boundary so a future change can add that behavior without touching request conversion or streaming code.

## Vision Proxy

Kimi models exposed by this extension are treated as text-only unless a future model explicitly supports image input.

When a user message contains image `LanguageModelDataPart` objects:

1. `provider/vision/resolve.ts` detects image parts.
2. `provider/vision/service.ts` selects a VS Code vision-capable model.
3. The service sends the image plus `copilotKimi.visionPrompt` to the selected model.
4. The returned description is inserted into the user message as text before the Kimi request.

If no vision model is available or image description fails, the provider will insert a clear marker such as:

```text
[Image attachment could not be described: no VS Code vision model is configured or available.]
```

This prevents silent image loss.

## Streaming and Cancellation

`client/core.ts` will own fetch and SSE parsing.

Requirements:

- Always use `AbortController`.
- Bind VS Code `CancellationToken` to `abortController.abort()`.
- Dispose cancellation subscriptions in `finally`.
- Parse streaming text deltas.
- Parse streaming tool call deltas.
- Parse optional usage chunks if the endpoint returns them.
- Ignore malformed SSE lines after logging a concise warning.
- Convert HTTP errors into user-facing messages with status code and response body excerpt.

## Debugging

`provider/debug.ts` will implement two modes:

- `metadata`: log request kind, model ID, message count, tool count, image count, and character counts.
- `verbose`: write full provider input and final Kimi request JSON to `context.globalStorageUri/request-dumps/<segment-id>/`.

The API key must never be written to dump files.

Debug dumps are explicitly opt-in because they may include user prompt text, tool schemas, file snippets, and image descriptions.

## Token Counting

`provider/tokens.ts` will estimate token counts from VS Code content parts:

- Text parts: text length.
- Tool calls: call ID, name, and JSON input length.
- Tool results: recursive content length.
- Image parts: stable estimated character count.
- Unknown parts: JSON length fallback.

The default ratio is 4 characters per token. If Kimi returns usage data, the stream layer may update this ratio using an exponential moving average.

## Testing

The existing lightweight Node test harness will be replaced or expanded so tests can import compiled modules without depending on a real VS Code runtime.

Required tests:

- Message text extraction keeps `[{ value: "你是？" }]` content.
- Request body always uses `temperature: 1`.
- API key manager prefers `SecretStorage` and falls back to settings.
- Tool calls convert from VS Code assistant parts into API `tool_calls`.
- Tool results convert from VS Code user parts into API `role: "tool"` messages.
- Image failure path inserts an explicit text marker instead of dropping the image.
- Client uses `AbortController` and cancellation token binding.
- Stream parser emits text and tool calls from SSE chunks.

## Migration Strategy

This is a large refactor, so the implementation will be staged but delivered as one end-to-end change:

1. Add modular files while keeping existing public contribution points.
2. Move constants and model definitions.
3. Move auth/config.
4. Move conversion/request/stream logic.
5. Add vision proxy.
6. Add debug/logging.
7. Replace `src/extension.ts` with runtime re-export.
8. Update package metadata and README.
9. Run tests, compile, and lint.

## Success Criteria

- Kimi models still appear in the Copilot Chat model picker.
- Existing commands still work.
- API key is stored in `SecretStorage` after using `Kimi: 设置 API Key`.
- Old settings-based API keys still work as fallback.
- Text-only chat works.
- Tool calling works at least as well as before.
- Tool result history is preserved.
- Image attachments are described through a vision proxy or explicitly marked as unavailable.
- Final Kimi request can be dumped in verbose debug mode.
- `npm test` and `npm run compile` pass.
- `npm run lint` has no new errors. Existing naming warnings can remain unless the refactor naturally removes them.
