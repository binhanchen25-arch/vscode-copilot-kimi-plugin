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
	class LanguageModelDataPartCtor extends LanguageModelDataPart {}

	return {
		LanguageModelChatMessageRole: { User: 1, Assistant: 2 },
		LanguageModelTextPart,
		LanguageModelToolCallPart,
		LanguageModelToolResultPart,
		LanguageModelDataPart: LanguageModelDataPartCtor,
		LanguageModelDataPartCtor,
		LanguageModelChatMessage: {
			User(content) {
				return { role: 1, content, name: undefined };
			},
		},
		ThemeIcon: class ThemeIcon {
			constructor(id) {
				this.id = id;
			}
		},
	};
}

function loadModule(relativePath, vscodeStub = createVscodeStub(), cache = new Map()) {
	let normalizedPath = relativePath.endsWith('.ts') ? relativePath : `${relativePath}.ts`;
	if (!fs.existsSync(path.join(__dirname, '..', normalizedPath))) {
		normalizedPath = path.join(relativePath, 'index.ts');
	}
	if (cache.has(normalizedPath)) {
		return cache.get(normalizedPath);
	}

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
	cache.set(normalizedPath, module.exports);
	const sandbox = {
		exports: module.exports,
		module,
		console,
		TextDecoder,
		TextEncoder,
		AbortController,
		ReadableStream,
		require(moduleName) {
			if (moduleName === 'vscode') {
				return vscodeStub;
			}
			if (moduleName.startsWith('.')) {
				const next = path.join(path.dirname(normalizedPath), moduleName);
				return loadModule(next, vscodeStub, cache);
			}
			return require(moduleName);
		},
	};
	vm.runInNewContext(outputText, sandbox, { filename: absolutePath });
	cache.set(normalizedPath, module.exports);
	return module.exports;
}

const vscode = createVscodeStub();
const convert = loadModule('src/provider/convert', vscode);
const tools = loadModule('src/provider/tools', vscode);
const request = loadModule('src/provider/request', vscode);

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

assert.strictEqual(apiMessages[0].role, 'user');
assert.strictEqual(apiMessages[0].content, 'call a tool');
assert.strictEqual(apiMessages[1].role, 'assistant');
assert.strictEqual(apiMessages[1].tool_calls[0].function.name, 'read_file');
assert.strictEqual(apiMessages[2].role, 'tool');
assert.strictEqual(apiMessages[2].tool_call_id, 'call-1');
assert.strictEqual(apiMessages[2].content, 'file contents');

assert.strictEqual(
	tools.convertTools([{ name: 'read_file', description: 'read', inputSchema: {} }]).length,
	1,
);

const body = request.buildKimiRequestBody({
	modelId: 'moonshot-v1-32k',
	apiModelId: 'moonshot-v1-32k',
	messages: apiMessages,
	tools: undefined,
	maxTokens: undefined,
});
assert.strictEqual(body.temperature, 1);
assert.strictEqual(body.model, 'moonshot-v1-32k');
assert.ok(!('max_tokens' in body));

const k3Body = request.buildKimiRequestBody({
	modelId: 'kimi-k3',
	apiModelId: 'kimi-k3',
	messages: apiMessages,
	tools: undefined,
	maxTokens: undefined,
});
assert.strictEqual(k3Body.reasoning_effort, 'max');

const clientSource = fs.readFileSync(path.join(__dirname, '..', 'src/client/core.ts'), 'utf8');
const clientModule = loadModule('src/client/core', vscode);
assert.match(clientSource, /new AbortController\(\)/);
assert.match(clientSource, /onCancellationRequested/);
assert.strictEqual(typeof clientModule.KimiClient, 'function');

const debugModule = loadModule('src/provider/debug', vscode);
assert.strictEqual(typeof debugModule.dumpKimiRequest, 'function');
assert.strictEqual(typeof debugModule.ensureRequestDumpRoot, 'function');

const visionResolve = loadModule('src/provider/vision/resolve', vscode);
assert.strictEqual(typeof visionResolve.resolveImageMessages, 'function');
