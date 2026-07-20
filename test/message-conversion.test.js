const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const vm = require('vm');

function createVscodeStub() {
	class Disposable {
		constructor(fn = () => undefined) {
			this.dispose = fn;
		}
	}
	class EventEmitter {
		constructor() {
			this.listeners = [];
			this.event = (listener) => {
				this.listeners.push(listener);
				return new Disposable(() => {
					this.listeners = this.listeners.filter((item) => item !== listener);
				});
			};
		}
		fire(value) {
			for (const listener of this.listeners) listener(value);
		}
	}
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
	class LanguageModelChatMessage {
		static User(content) {
			return { role: 1, content: Array.isArray(content) ? content : [new LanguageModelTextPart(content)] };
		}
	}
	return {
		Disposable,
		EventEmitter,
		LanguageModelChatMessageRole: { User: 1, Assistant: 2 },
		LanguageModelChatMessage,
		LanguageModelTextPart,
		LanguageModelToolCallPart,
		LanguageModelToolResultPart,
		LanguageModelDataPart,
		LanguageModelDataPart,
		ThemeIcon: class ThemeIcon {
			constructor(id) {
				this.id = id;
			}
		},
		workspace: {
			getConfiguration() {
				return {
					get(_key, defaultValue) {
						return defaultValue;
					},
					update() {
						return Promise.resolve();
					},
				};
			},
		},
		window: {
			createOutputChannel() {
				return {
					appendLine() {},
					show() {},
					dispose() {},
				};
			},
		},
		lm: {
			selectChatModels() {
				return Promise.resolve([]);
			},
		},
		Uri: {
			joinPath(base, ...parts) {
				return { fsPath: path.join(base.fsPath || '', ...parts), toString: () => path.join(base.fsPath || '', ...parts) };
			},
			file(fsPath) {
				return { fsPath, toString: () => fsPath };
			},
		},
	};
}

function loadModule(relativePath, vscodeStub = createVscodeStub(), cache = new Map()) {
	const normalizedPath = normalizeModulePath(relativePath);
	if (cache.has(normalizedPath)) return cache.get(normalizedPath).exports;

	const absolutePath = path.join(__dirname, '..', normalizedPath);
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
	cache.set(normalizedPath, module);
	const sandbox = {
		exports: module.exports,
		module,
		console,
		TextDecoder,
		TextEncoder,
		AbortController,
		ReadableStream,
		setTimeout,
		clearTimeout,
		require(moduleName) {
			if (moduleName === 'vscode') return vscodeStub;
			if (moduleName.startsWith('.')) {
				const next = path
					.join(path.dirname(normalizedPath), moduleName)
					.replaceAll(path.sep, '/');
				return loadModule(next, vscodeStub, cache);
			}
			return require(moduleName);
		},
	};
	vm.runInNewContext(outputText, sandbox, { filename: absolutePath });
	return module.exports;
}

function normalizeModulePath(relativePath) {
	if (relativePath.endsWith('.ts')) return relativePath;
	const filePath = path.join(__dirname, '..', `${relativePath}.ts`);
	if (fs.existsSync(filePath)) return `${relativePath}.ts`;
	return `${relativePath}/index.ts`;
}

const vscode = createVscodeStub();
const convert = loadModule('src/provider/convert.ts', vscode);
const tools = loadModule('src/provider/tools.ts', vscode);
const request = loadModule('src/provider/request.ts', vscode);
const routing = loadModule('src/provider/routing/index.ts', vscode);
const clientModule = loadModule('src/client/core.ts', vscode);
const debugModule = loadModule('src/provider/debug.ts', vscode);
const visionResolve = loadModule('src/provider/vision/resolve.ts', vscode);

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
assert.strictEqual(apiMessages[1].tool_calls[0].function.name, 'read_file');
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

const whoAreYouKind = routing.classifyProviderRequest({
	messages: [{
		role: 1,
		content: [new vscode.LanguageModelTextPart('你是第几代模型')],
		name: undefined,
	}],
	tools: undefined,
});
assert.strictEqual(whoAreYouKind, 'main-chat');
assert.strictEqual(routing.getRequestPolicy(whoAreYouKind).includeModelIdentityHint, true);

const titleKind = routing.classifyProviderRequest({
	messages: [{
		role: 1,
		content: [new vscode.LanguageModelTextPart('You are an expert in crafting pithy titles')],
		name: undefined,
	}],
	tools: undefined,
});
assert.strictEqual(titleKind, 'chat-title');
assert.strictEqual(routing.getRequestPolicy(titleKind).includeModelIdentityHint, false);

const clientSource = fs.readFileSync(path.join(__dirname, '..', 'src/client/core.ts'), 'utf8');
assert.match(clientSource, /new AbortController\(\)/);
assert.match(clientSource, /onCancellationRequested/);
assert.strictEqual(typeof clientModule.KimiClient, 'function');

assert.strictEqual(typeof debugModule.dumpKimiRequest, 'function');
assert.strictEqual(typeof debugModule.ensureRequestDumpRoot, 'function');
assert.strictEqual(typeof visionResolve.resolveImageMessages, 'function');
