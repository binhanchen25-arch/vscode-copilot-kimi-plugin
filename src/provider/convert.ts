import * as vscode from 'vscode';
import { safeStringify } from '../json';
import type { KimiMessage, KimiToolCall } from '../types';

export function convertMessages(
	messages: readonly vscode.LanguageModelChatRequestMessage[],
): KimiMessage[] {
	const result: KimiMessage[] = [];

	for (const message of messages) {
		const role = mapRole(message.role);
		const content = extractMessageText(message);
		const toolCalls = extractToolCalls(message);
		const toolResults = extractToolResults(message);

		if (role === 'assistant') {
			if (content || toolCalls.length > 0) {
				const converted: KimiMessage = {
					role,
					content,
				};
				if (toolCalls.length > 0) {
					converted.tool_calls = toolCalls;
				}
				result.push(converted);
			}
		} else if (content) {
			result.push({
				role,
				content,
			});
		}

		for (const toolResult of toolResults) {
			result.push({
				role: 'tool',
				content: toolResult.content,
				tool_call_id: toolResult.callId,
			});
		}
	}

	if (result.length === 0) {
		result.push({
			role: 'user',
			content: 'The request did not contain any text content.',
		});
	}

	if (result[0].role === 'assistant' || result[0].role === 'tool') {
		result.unshift({
			role: 'system',
			content: 'Continue the conversation using the latest user request and available context.',
		});
	}

	return result;
}

export function extractMessageText(message: vscode.LanguageModelChatRequestMessage): string {
	return extractTextFromParts(message.content);
}

export function extractTextFromParts(parts: readonly unknown[] | unknown): string {
	if (typeof parts === 'string') {
		return parts;
	}
	if (!Array.isArray(parts)) {
		return '';
	}
	return parts
		.map(extractTextFromPart)
		.filter((value): value is string => value !== undefined && value.length > 0)
		.join('\n');
}

function extractTextFromPart(part: unknown): string | undefined {
	if (typeof part === 'string') {
		return part;
	}
	if (!part || typeof part !== 'object') {
		return undefined;
	}
	if (part instanceof vscode.LanguageModelTextPart) {
		return part.value;
	}
	if (
		part instanceof vscode.LanguageModelToolCallPart ||
		part instanceof vscode.LanguageModelToolResultPart ||
		part instanceof vscode.LanguageModelDataPart
	) {
		return undefined;
	}

	const candidate = part as {
		value?: unknown;
		content?: unknown;
	};
	if (typeof candidate.value === 'string') {
		return candidate.value;
	}
	if (Array.isArray(candidate.content)) {
		return extractTextFromParts(candidate.content);
	}
	return undefined;
}

function extractToolCalls(message: vscode.LanguageModelChatRequestMessage): KimiToolCall[] {
	if (!Array.isArray(message.content)) {
		return [];
	}

	const result: KimiToolCall[] = [];
	for (const part of message.content) {
		if (part instanceof vscode.LanguageModelToolCallPart) {
			result.push({
				id: part.callId,
				type: 'function',
				function: {
					name: part.name,
					arguments: safeStringify(part.input),
				},
			});
		}
	}
	return result;
}

function extractToolResults(
	message: vscode.LanguageModelChatRequestMessage,
): Array<{ callId: string; content: string }> {
	if (!Array.isArray(message.content)) {
		return [];
	}

	const result: Array<{ callId: string; content: string }> = [];
	for (const part of message.content) {
		if (part instanceof vscode.LanguageModelToolResultPart) {
			const content = extractTextFromParts(part.content) || safeStringify(part.content);
			result.push({
				callId: part.callId,
				content,
			});
		}
	}
	return result;
}

function mapRole(role: vscode.LanguageModelChatMessageRole): 'system' | 'user' | 'assistant' {
	switch (role) {
		case vscode.LanguageModelChatMessageRole.User:
			return 'user';
		case vscode.LanguageModelChatMessageRole.Assistant:
			return 'assistant';
		default:
			return 'system';
	}
}
