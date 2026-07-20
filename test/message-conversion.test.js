const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const vm = require('vm');

const sourcePath = path.join(__dirname, '..', 'src', 'extension.ts');
const extensionSource = fs.readFileSync(sourcePath, 'utf8');

function loadExtensionInternals() {
	const source = `${extensionSource}\nexports.__test = { extractMessageContent };\n`;
	const { outputText } = ts.transpileModule(source, {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
		},
	});

	const sandbox = {
		exports: {},
		console,
		require(moduleName) {
			if (moduleName === 'vscode') {
				return {};
			}
			return require(moduleName);
		},
	};
	vm.runInNewContext(outputText, sandbox, { filename: sourcePath });
	return sandbox.exports.__test;
}

const { extractMessageContent } = loadExtensionInternals();

const text = extractMessageContent({
	role: 1,
	content: [{ value: '你是？' }],
	name: undefined,
});

assert.strictEqual(text, '你是？');

assert.match(extensionSource, /temperature:\s*1/);
assert.doesNotMatch(extensionSource, /configuredTemperature/);
