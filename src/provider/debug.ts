import { mkdir, writeFile } from 'fs/promises';
import * as path from 'path';
import * as vscode from 'vscode';
import { getDebugMode } from '../config';
import { REQUEST_DUMPS_DIRECTORY } from '../consts';
import { safeStringifyPretty } from '../json';
import { logger } from '../logger';
import type { KimiRequest } from '../types';
import { extractMessageText } from './convert';
import type { RequestKind } from './routing';

let dumpCounter = 0;

export interface DumpProviderInputOptions {
	globalStorageUri: vscode.Uri;
	segmentId: string;
	modelInfo: vscode.LanguageModelChatInformation;
	messages: readonly vscode.LanguageModelChatRequestMessage[];
	requestOptions: vscode.ProvideLanguageModelChatResponseOptions;
	requestKind?: RequestKind;
}

export interface DumpKimiRequestOptions {
	globalStorageUri: vscode.Uri;
	segmentId: string;
	modelInfo: vscode.LanguageModelChatInformation;
	inputMessages: readonly vscode.LanguageModelChatRequestMessage[];
	resolvedMessages: readonly vscode.LanguageModelChatRequestMessage[];
	visionStats?: unknown;
	requestKind?: RequestKind;
}

export async function ensureRequestDumpRoot(globalStorageUri: vscode.Uri): Promise<vscode.Uri> {
	const root = vscode.Uri.joinPath(globalStorageUri, REQUEST_DUMPS_DIRECTORY);
	await vscode.workspace.fs.createDirectory(root);
	return root;
}

export function dumpProviderInput(options: DumpProviderInputOptions): void {
	const mode = getDebugMode();
	if (mode === 'minimal') {
		return;
	}

	const messageChars = countVscodeMessageChars(options.messages);
	const toolCount = options.requestOptions.tools?.length ?? 0;
	logger.info(
		`provider-input kind=${options.requestKind ?? 'unknown'} model=${options.modelInfo.id} messages=${options.messages.length} tools=${toolCount} chars=${messageChars}`,
	);

	if (mode !== 'verbose') {
		return;
	}

	void writeDump(options.globalStorageUri, options.segmentId, 'provider-input', {
		model: options.modelInfo.id,
		requestKind: options.requestKind,
		messageCount: options.messages.length,
		toolCount,
		messages: options.messages.map((message) => ({
			role: message.role,
			name: message.name,
			text: extractMessageText(message),
			partCount: message.content.length,
		})),
		tools: options.requestOptions.tools?.map((tool) => ({
			name: tool.name,
			description: tool.description,
			inputSchema: tool.inputSchema,
		})),
	});
}

export function dumpKimiRequest(request: KimiRequest, options: DumpKimiRequestOptions): void {
	const mode = getDebugMode();
	if (mode === 'minimal') {
		return;
	}

	logger.info(
		`kimi-request kind=${options.requestKind ?? 'unknown'} model=${options.modelInfo.id} apiModel=${request.model} messages=${request.messages.length} tools=${request.tools?.length ?? 0}`,
	);

	if (mode !== 'verbose') {
		return;
	}

	void writeDump(options.globalStorageUri, options.segmentId, 'kimi-request', {
		model: options.modelInfo.id,
		requestKind: options.requestKind,
		apiRequest: request,
		inputMessageCount: options.inputMessages.length,
		resolvedMessageCount: options.resolvedMessages.length,
		visionStats: options.visionStats,
	});
}

async function writeDump(
	globalStorageUri: vscode.Uri,
	segmentId: string,
	kind: string,
	value: unknown,
): Promise<void> {
	try {
		const root = await ensureRequestDumpRoot(globalStorageUri);
		const directory = vscode.Uri.joinPath(root, segmentId);
		await vscode.workspace.fs.createDirectory(directory);
		const filename = `${String(++dumpCounter).padStart(4, '0')}-${kind}.json`;
		const target = vscode.Uri.joinPath(directory, filename);
		await writeUriFile(target, safeStringifyPretty(value));
	} catch (error) {
		logger.warn('Failed to write Kimi request dump', error);
	}
}

async function writeUriFile(uri: vscode.Uri, content: string): Promise<void> {
	if (uri.scheme === 'file') {
		await mkdir(path.dirname(uri.fsPath), { recursive: true });
		await writeFile(uri.fsPath, content, 'utf8');
		return;
	}
	await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(content));
}

function countVscodeMessageChars(messages: readonly vscode.LanguageModelChatRequestMessage[]): number {
	return messages.reduce((sum, message) => sum + extractMessageText(message).length, 0);
}
