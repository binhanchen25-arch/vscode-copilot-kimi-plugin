const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const vm = require('vm');

function loadExtensionInternals() {
	const sourcePath = path.join(__dirname, '..', 'src', 'extension.ts');
	const source = `${fs.readFileSync(sourcePath, 'utf8')}\nexports.__test = { extractMessageContent };\n`;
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
