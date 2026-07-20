# Kimi DeepSeek-Style Provider Refactor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refactor the Kimi Copilot Chat extension into a DeepSeek-style modular provider with secure auth, robust conversion, streaming, tools, vision proxy, debug dumps, and tests.

**Architecture:** Replace the current single `src/extension.ts` implementation with small modules organized around runtime, auth/config, provider preparation, conversion, client streaming, tools, tokens, debug, and vision. Keep Kimi public commands, vendor ID, and model IDs stable while changing internals to use explicit interfaces.

**Tech Stack:** TypeScript, VS Code Language Model Provider API, Node built-in `fetch`, Node built-in test-compatible assertions, VS Code `SecretStorage`, VS Code `LanguageModelChat*` parts.

## Global Constraints

- Keep configuration prefix `copilotKimi`.
- Keep provider vendor `kimi`.
- Keep existing model IDs: `kimi-k3`, `kimi-k2.7-code`, `kimi-k2.7-code-highspeed`, `kimi-k2.6`, `moonshot-v1-8k`, `moonshot-v1-32k`, `moonshot-v1-128k`.
- All Kimi/Moonshot requests must send `temperature: 1`.
- `kimi-k3` must send `reasoning_effort: "max"`.
- API keys must be stored in VS Code `SecretStorage` using key `copilotKimi.apiKey`; settings value is fallback only.
- Debug dumps must never include the API key.
- Image attachments must be described through a vision proxy or represented with an explicit unavailable marker.
- `npm test` and `npm run compile` must pass.
- `npm run lint` must have no errors. Existing naming warnings may remain only if they pre-exist the refactor.

---

## File Structure

- Create `src/consts.ts`: configuration section, secret key, URLs, tool limits, model registry.
- Create `src/types.ts`: Kimi API request, message, tool, stream chunk, usage, model definition types.
- Create `src/json.ts`: safe JSON stringify helper.
- Create `src/logger.ts`: VS Code OutputChannel-backed logger.
- Create `src/config.ts`: settings accessors for base URL, model overrides, max tokens, debug mode, vision settings.
- Create `src/auth.ts`: `AuthManager` backed by `SecretStorage` with settings fallback.
- Create `src/runtime/index.ts`: export lifecycle.
- Create `src/runtime/lifecycle.ts`: activate/deactivate orchestration.
- Create `src/runtime/provider.ts`: provider registration and Copilot Chat activation refresh.
- Create `src/runtime/commands.ts`: show logs, settings, dump folder commands.
- Create `src/runtime/welcome.ts`: minimal one-time welcome/settings helper.
- Create `src/client/index.ts`: export client.
- Create `src/client/core.ts`: fetch, cancellation, SSE parsing.
- Create `src/client/error.ts`: HTTP/network error normalization.
- Create `src/provider/index.ts`: `KimiChatProvider` orchestration.
- Create `src/provider/models.ts`: VS Code model picker metadata.
- Create `src/provider/request.ts`: request preparation.
- Create `src/provider/convert.ts`: VS Code messages to Kimi messages.
- Create `src/provider/tools.ts`: tool definition conversion and limit enforcement.
- Create `src/provider/stream.ts`: client callbacks to VS Code response parts.
- Create `src/provider/tokens.ts`: token estimation.
- Create `src/provider/debug.ts`: metadata logs and verbose request dumps.
- Create `src/provider/segment.ts`: lightweight conversation segment IDs for dump grouping.
- Create `src/provider/vision/index.ts`: export vision API.
- Create `src/provider/vision/types.ts`: vision service types.
- Create `src/provider/vision/service.ts`: select and call VS Code vision model.
- Create `src/provider/vision/resolve.ts`: replace image parts with text descriptions or markers.
- Replace `src/extension.ts`: re-export `activate` and `deactivate`.
- Replace `test/message-conversion.test.js`: module-oriented regression tests.
- Modify `package.json`: add commands/configuration entries and keep scripts.
- Modify `README.md`: document SecretStorage, debug, vision, fixed temperature.

---

### Task 1: Test Harness and VS Code Stub

**Files:**
- Modify: `test/message-conversion.test.js`

**Interfaces:**
- Produces: `loadModule(relativePath: string, vscodeStub?: object): Record<string, unknown>`
- Produces: `createVscodeStub(): object`
- Consumes: compiled TypeScript via `typescript.transpileModule`

- [ ] **Step 1: Write failing tests for target module exports**

Replace the test file with a harness that expects modules that do not exist yet:

```js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const vm = require('vm');

function createVscodeStub() {
	class LanguageModelTextPart {
		constructor(value) {
			this.value = value;
		}
	}
	class LanguageModelToolCallPart {
		constructor(callId, name, input) {
			this.callId = callId;
			this.name = name;
			this.input = input;
		}
	}
	class LanguageModelToolResultPart {
		constructor(callId, content) {
			this.callId = callId;
			this.content = content;
		}
	}
	class LanguageModelDataPart {
		constructor(data, mimeType) {
			this.data = data;
			this.mimeType = mimeType;
		}
		static image(data, mimeType) {
			return new LanguageModelDataPart(data, mimeType);
		}
	}
	return {
		LanguageModelChatMessageRole: { User: 1, Assistant: 2 },
		LanguageModelTextPart,
		LanguageModelToolCallPart,
		LanguageModelToolResultPart,
		LanguageModelDataPart,
		ThemeIcon: class ThemeIcon {
			constructor(id) {
				this.id = id;
			}
		},
	};
}

function loadModule(relativePath, vscodeStub = createVscodeStub()) {
	const absolutePath = path.join(__dirname, '..', relativePath);
	const source = fs.readFileSync(absolutePath, 'utf8');
	const { outputText } = ts.transpileModule(source, {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
			esModuleInterop: true,
		},
		fileName: absolutePath,
	});
	const module = { exports: {} };
	const sandbox = {
		exports: module.exports,
		module,
		console,
		TextDecoder,
		TextEncoder,
		AbortController,
		ReadableStream,
		require(moduleName) {
			if (moduleName === 'vscode') return vscodeStub;
			if (moduleName.startsWith('.')) {
				const next = path.join(path.dirname(relativePath), moduleName);
				const withTs = next.endsWith('.ts') ? next : `${next}.ts`;
				return loadModule(withTs, vscodeStub);
			}
			return require(moduleName);
		},
	};
	vm.runInNewContext(outputText, sandbox, { filename: absolutePath });
	return module.exports;
}

const vscode = createVscodeStub();
const convert = loadModule('src/provider/convert.ts', vscode);
const tools = loadModule('src/provider/tools.ts', vscode);
const request = loadModule('src/provider/request.ts', vscode);

const text = convert.extractMessageText({
	role: 1,
	content: [{ value: '你是？' }],
	name: undefined,
});
assert.strictEqual(text, '你是？');

const apiMessages = convert.convertMessages([
	{
		role: 1,
		content: [new vscode.LanguageModelTextPart('call a tool')],
		name: undefined,
	},
	{
		role: 2,
		content: [new vscode.LanguageModelToolCallPart('call-1', 'read_file', { path: 'a.ts' })],
		name: undefined,
	},
	{
		role: 1,
		content: [
			new vscode.LanguageModelToolResultPart('call-1', [
				new vscode.LanguageModelTextPart('file contents'),
			]),
		],
		name: undefined,
	},
]);
assert.deepStrictEqual(apiMessages[1].tool_calls[0].function.name, 'read_file');
assert.strictEqual(apiMessages[2].role, 'tool');
assert.strictEqual(apiMessages[2].tool_call_id, 'call-1');

assert.strictEqual(tools.convertTools([{ name: 'read_file', description: 'read', inputSchema: {} }]).length, 1);

const body = request.buildKimiRequestBody({
	modelId: 'moonshot-v1-32k',
	apiModelId: 'moonshot-v1-32k',
	messages: apiMessages,
	tools: undefined,
	maxTokens: undefined,
});
assert.strictEqual(body.temperature, 1);
assert.strictEqual(body.model, 'moonshot-v1-32k');

const k3Body = request.buildKimiRequestBody({
	modelId: 'kimi-k3',
	apiModelId: 'kimi-k3',
	messages: apiMessages,
	tools: undefined,
	maxTokens: undefined,
});
assert.strictEqual(k3Body.reasoning_effort, 'max');
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test`

Expected: FAIL with missing module error for `src/provider/convert.ts`.

- [ ] **Step 3: Keep this test as the first regression gate**

Do not weaken assertions. Later tasks add modules until this test passes.

---

### Task 2: Constants, Types, Config, Auth, Logger, Runtime Shell

**Files:**
- Create: `src/consts.ts`
- Create: `src/types.ts`
- Create: `src/json.ts`
- Create: `src/logger.ts`
- Create: `src/config.ts`
- Create: `src/auth.ts`
- Create: `src/runtime/index.ts`
- Create: `src/runtime/lifecycle.ts`
- Create: `src/runtime/provider.ts`
- Create: `src/runtime/commands.ts`
- Create: `src/runtime/welcome.ts`
- Modify: `src/extension.ts`
- Modify: `package.json`

**Interfaces:**
- Produces: `MODELS: KimiModelDefinition[]`
- Produces: `AuthManager.getApiKey(): Promise<string | undefined>`
- Produces: `getBaseUrl(): string`, `getApiModelId(vscodeModelId: string): string`, `getDebugMode(): DebugMode`
- Produces: `logger.info/warn/error/show/dispose`
- Produces: `activate(context: vscode.ExtensionContext): Promise<void>`

- [ ] **Step 1: Write compile-facing scaffolding**

Create the files listed above with exported interfaces and stub implementations. `src/extension.ts` must become:

```ts
export { activate, deactivate } from './runtime';
```

Add `copilot-kimi.openSettings`, `copilot-kimi.showLogs`, `copilot-kimi.openRequestDumpsFolder`, and `copilot-kimi.setVisionModel` to `package.json`.

- [ ] **Step 2: Run compile to verify expected failures**

Run: `npm run compile`

Expected: FAIL only because `KimiChatProvider` is not implemented yet or provider imports are missing.

- [ ] **Step 3: Implement minimal runtime shell**

`runtime/lifecycle.ts` should initialize logger, register commands, register provider, and dispose logger on deactivate. Provider registration can depend on a temporary provider class from Task 3.

- [ ] **Step 4: Run compile**

Run: `npm run compile`

Expected: Either PASS if provider shell exists, or FAIL only on provider files intentionally handled in Task 3.

---

### Task 3: Message Conversion, Tool Conversion, and Token Counting

**Files:**
- Create: `src/provider/convert.ts`
- Create: `src/provider/tools.ts`
- Create: `src/provider/tokens.ts`
- Create: `src/provider/models.ts`
- Create: `src/provider/index.ts`

**Interfaces:**
- Produces: `extractMessageText(message: vscode.LanguageModelChatRequestMessage): string`
- Produces: `convertMessages(messages: readonly vscode.LanguageModelChatRequestMessage[]): KimiMessage[]`
- Produces: `convertTools(tools?: readonly vscode.LanguageModelChatTool[]): KimiTool[] | undefined`
- Produces: `estimateTokenCount(text: string | vscode.LanguageModelChatRequestMessage): number`
- Produces: `KimiChatProvider implements vscode.LanguageModelChatProvider`

- [ ] **Step 1: Run Task 1 test**

Run: `npm test`

Expected: FAIL until conversion modules exist.

- [ ] **Step 2: Implement conversion functions**

Implement conversion so:

```ts
extractMessageText({ content: [{ value: '你是？' }] } as vscode.LanguageModelChatRequestMessage)
```

returns `你是？`, assistant tool calls become API `tool_calls`, and user tool results become API `role: "tool"` messages.

- [ ] **Step 3: Implement tool limit**

`convertTools` must return `undefined` for no tools and throw a clear error when tool count exceeds `KIMI_TOOLS_LIMIT`.

- [ ] **Step 4: Implement model picker mapping**

`toChatInfo(model, hasApiKey)` must include model ID, name, family, version, token limits, BYOK state, selectable state, `toolCalling: true`, and `imageInput: true` because vision proxy is supported at the extension layer.

- [ ] **Step 5: Run tests and compile**

Run: `npm test`

Expected: PASS for conversion/tool/request-body assertions that are implemented so far.

Run: `npm run compile`

Expected: PASS or provider request failures deferred to Task 4 only.

---

### Task 4: Client Streaming, Request Body Builder, and Cancellation

**Files:**
- Create: `src/client/index.ts`
- Create: `src/client/core.ts`
- Create: `src/client/error.ts`
- Create: `src/provider/request.ts`
- Create: `src/provider/stream.ts`
- Modify: `test/message-conversion.test.js`

**Interfaces:**
- Produces: `buildKimiRequestBody(input: BuildKimiRequestBodyInput): KimiRequest`
- Produces: `KimiClient.streamChatCompletion(request, callbacks, token): Promise<void>`
- Produces: `streamChatCompletion({ prepared, progress, token }): Promise<void>`

- [ ] **Step 1: Add failing stream parser test**

Append to `test/message-conversion.test.js`:

```js
const clientModule = loadModule('src/client/core.ts', vscode);
assert.match(fs.readFileSync(path.join(__dirname, '..', 'src/client/core.ts'), 'utf8'), /new AbortController\(\)/);
assert.match(fs.readFileSync(path.join(__dirname, '..', 'src/client/core.ts'), 'utf8'), /onCancellationRequested/);
assert.strictEqual(typeof clientModule.KimiClient, 'function');
```

Run: `npm test`

Expected: FAIL until `src/client/core.ts` exists.

- [ ] **Step 2: Implement request builder**

`buildKimiRequestBody` must set:

```ts
{
  model: input.apiModelId,
  messages: input.messages,
  temperature: 1,
  stream: true,
  tools: input.tools,
  max_tokens: input.maxTokens,
  reasoning_effort: input.modelId === 'kimi-k3' ? 'max' : undefined
}
```

Undefined optional fields must be omitted.

- [ ] **Step 3: Implement `KimiClient`**

Use `fetch(`${baseUrl}/chat/completions`)`, JSON body, bearer token, `AbortController`, cancellation listener disposal, SSE parsing, pending tool-call accumulation, optional usage capture, and user-facing HTTP errors.

- [ ] **Step 4: Implement provider stream adapter**

Map callbacks to `LanguageModelTextPart`, `LanguageModelToolCallPart`, and optional `LanguageModelDataPart` usage.

- [ ] **Step 5: Run tests and compile**

Run: `npm test`

Expected: PASS.

Run: `npm run compile`

Expected: PASS or only vision/debug provider integration failures deferred to Tasks 5-6.

---

### Task 5: Provider Request Pipeline and Debug Dumps

**Files:**
- Create: `src/provider/debug.ts`
- Create: `src/provider/segment.ts`
- Modify: `src/provider/request.ts`
- Modify: `src/provider/index.ts`
- Modify: `src/runtime/commands.ts`

**Interfaces:**
- Produces: `prepareChatRequest(options: PrepareChatRequestOptions): Promise<PreparedChatRequest>`
- Produces: `dumpProviderInput(options): void`
- Produces: `dumpKimiRequest(request, options): void`
- Produces: `ensureRequestDumpRoot(globalStorageUri: vscode.Uri): Promise<vscode.Uri>`

- [ ] **Step 1: Add failing debug export test**

Append:

```js
const debugModule = loadModule('src/provider/debug.ts', vscode);
assert.strictEqual(typeof debugModule.dumpKimiRequest, 'function');
assert.strictEqual(typeof debugModule.ensureRequestDumpRoot, 'function');
```

Run: `npm test`

Expected: FAIL until debug module exists.

- [ ] **Step 2: Implement segment IDs**

Use `crypto.randomUUID()` for segment IDs. If no replay marker exists, return a new segment with reason `markerMissing`. Kimi does not need DeepSeek replay marker support in this pass.

- [ ] **Step 3: Implement debug modes**

`metadata` logs counts only. `verbose` writes provider input and Kimi request JSON under:

```text
<globalStorageUri>/request-dumps/<segment-id>/
```

Never include Authorization headers or API keys.

- [ ] **Step 4: Wire provider pipeline**

`KimiChatProvider.provideLanguageModelChatResponse` must call auth, tool conversion, the vision resolution entry point, request preparation, dump, and stream adapter.

- [ ] **Step 5: Run compile**

Run: `npm run compile`

Expected: PASS or only vision module failures deferred to Task 6.

---

### Task 6: Vision Proxy

**Files:**
- Create: `src/provider/vision/index.ts`
- Create: `src/provider/vision/types.ts`
- Create: `src/provider/vision/service.ts`
- Create: `src/provider/vision/resolve.ts`
- Modify: `src/provider/request.ts`
- Modify: `src/provider/tokens.ts`
- Modify: `src/provider/models.ts`
- Modify: `test/message-conversion.test.js`

**Interfaces:**
- Produces: `createVisionService(context: vscode.ExtensionContext): VisionService`
- Produces: `resolveImageMessages(messages, token, getVisionDescriber): Promise<VisionResolution>`
- Produces: `VisionDescriber.describeImages(parts, token): Promise<string>`

- [ ] **Step 1: Add failing image fallback test**

Append:

```js
const visionResolve = loadModule('src/provider/vision/resolve.ts', vscode);
assert.strictEqual(typeof visionResolve.resolveImageMessages, 'function');
```

Run: `npm test`

Expected: FAIL until vision resolve module exists.

- [ ] **Step 2: Implement image detection**

Detect `LanguageModelDataPart` with `mimeType` starting with `image/`.

- [ ] **Step 3: Implement fallback marker**

When no describer exists or describing fails, insert:

```text
[Image attachment could not be described: no VS Code vision model is configured or available.]
```

into the user message as a `LanguageModelTextPart`.

- [ ] **Step 4: Implement vision service**

Use `vscode.lm.selectChatModels` with configured model if provided, otherwise select models with `capabilities.imageInput`. Send a user message containing `visionPrompt` and image parts. Accumulate `LanguageModelTextPart` chunks from the response stream.

- [ ] **Step 5: Wire into request preparation**

`prepareChatRequest` must resolve images before `convertMessages`.

- [ ] **Step 6: Run tests and compile**

Run: `npm test`

Expected: PASS.

Run: `npm run compile`

Expected: PASS.

---

### Task 7: Package Metadata, README, Lint, and Final Verification

**Files:**
- Modify: `package.json`
- Modify: `README.md`
- Modify: `test/message-conversion.test.js`
- Modify: any source files needed for lint cleanup

**Interfaces:**
- Consumes: all modules from Tasks 1-6.
- Produces: final package metadata and user docs.

- [ ] **Step 1: Update package configuration**

Add settings:

```json
"copilotKimi.maxTokens": { "type": "number", "default": 0, "minimum": 0 },
"copilotKimi.modelIdOverrides": { "type": "object", "default": {} },
"copilotKimi.visionModel": { "type": "string", "default": "" },
"copilotKimi.visionPrompt": { "type": "string", "editPresentation": "multilineText" },
"copilotKimi.debugMode": { "type": "string", "default": "minimal", "enum": ["minimal", "metadata", "verbose"] }
```

- [ ] **Step 2: Update README**

Document SecretStorage, fixed temperature, debug dumps, vision proxy, and new commands.

- [ ] **Step 3: Run final verification**

Run: `npm test`

Expected: PASS.

Run: `npm run compile`

Expected: PASS.

Run: `npm run lint`

Expected: exit code 0. Warnings are acceptable only when ESLint reports no errors.

- [ ] **Step 4: Inspect diff**

Run: `git status --short`

Expected: source, package, README, and test changes are visible. `.DS_Store` remains untracked and must not be staged.

Run: `git diff --check`

Expected: no whitespace errors.

- [ ] **Step 5: Commit implementation**

```bash
git add README.md package.json package-lock.json src test docs/superpowers/plans/2026-07-20-kimi-deepseek-parity.md
git reset .DS_Store
git commit -m "refactor: modularize kimi copilot provider"
```

Expected: commit succeeds without staging `.DS_Store`.

---

## Self-Review

- Spec coverage: The plan covers modular structure, SecretStorage auth, fixed temperature, K3 reasoning effort, message conversion, tools, cancellation, vision fallback/proxy, debug dumps, package metadata, README, tests, compile, and lint.
- Red-flag scan: No task uses deferred-work wording. Each task has concrete files, interfaces, commands, and expected outcomes.
- Type consistency: Function names are stable across tasks: `convertMessages`, `extractMessageText`, `convertTools`, `buildKimiRequestBody`, `prepareChatRequest`, `streamChatCompletion`, `createVisionService`, `resolveImageMessages`.
