import * as vscode from 'vscode';
import { safeStringify } from '../json';

const IMAGE_PART_ESTIMATED_CHARS = 1020;
const DEFAULT_CHARS_PER_TOKEN = 4;

export function estimateTokenCount(
	text: string | vscode.LanguageModelChatRequestMessage,
	charsPerToken = DEFAULT_CHARS_PER_TOKEN,
): number {
	if (typeof text === 'string') {
		return Math.max(1, Math.ceil(text.length / charsPerToken));
	}
	if (!Array.isArray(text.content)) {
		return 1;
	}

	let chars = 0;
	for (const part of text.content) {
		chars += estimatePartChars(part);
	}
	return Math.max(1, Math.ceil(chars / charsPerToken));
}

function estimatePartChars(part: unknown): number {
	if (part instanceof vscode.LanguageModelTextPart) {
		return part.value.length;
	}
	if (part instanceof vscode.LanguageModelToolCallPart) {
		return part.callId.length + part.name.length + safeStringify(part.input).length;
	}
	if (part instanceof vscode.LanguageModelToolResultPart) {
		return part.callId.length + part.content.reduce<number>(
			(sum, item) => sum + estimatePartChars(item),
			0,
		);
	}
	if (part instanceof vscode.LanguageModelDataPart) {
		return part.mimeType.startsWith('image/')
			? IMAGE_PART_ESTIMATED_CHARS
			: Math.min(part.data.byteLength, 10000);
	}
	if (part && typeof part === 'object') {
		return safeStringify(part).length;
	}
	return typeof part === 'string' ? part.length : 0;
}
