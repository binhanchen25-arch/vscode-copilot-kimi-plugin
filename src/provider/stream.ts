import * as vscode from 'vscode';
import type { KimiToolCall, KimiUsage } from '../types';
import type { PreparedChatRequest } from './request';

const COPILOT_USAGE_DATA_PART_MIME = 'usage';

export interface StreamChatCompletionOptions {
	prepared: PreparedChatRequest;
	progress: vscode.Progress<vscode.LanguageModelResponsePart>;
	token: vscode.CancellationToken;
}

export async function streamChatCompletion({
	prepared,
	progress,
	token,
}: StreamChatCompletionOptions): Promise<void> {
	await prepared.client.streamChatCompletion(
		prepared.request,
		{
			onContent: (content) => {
				progress.report(new vscode.LanguageModelTextPart(content));
			},
			onToolCall: (toolCall) => {
				progress.report(toToolCallPart(toolCall));
			},
			onUsage: (usage) => {
				reportUsage(progress, usage);
			},
			onDone: () => undefined,
			onError: (error) => {
				throw error;
			},
		},
		token,
	);
}

function toToolCallPart(toolCall: KimiToolCall): vscode.LanguageModelToolCallPart {
	try {
		return new vscode.LanguageModelToolCallPart(
			toolCall.id,
			toolCall.function.name,
			JSON.parse(toolCall.function.arguments || '{}') as object,
		);
	} catch {
		return new vscode.LanguageModelToolCallPart(toolCall.id, toolCall.function.name, {
			raw: toolCall.function.arguments,
		});
	}
}

function reportUsage(
	progress: vscode.Progress<vscode.LanguageModelResponsePart>,
	usage: KimiUsage,
): void {
	try {
		progress.report(
			new vscode.LanguageModelDataPart(
				new TextEncoder().encode(JSON.stringify(usage)),
				COPILOT_USAGE_DATA_PART_MIME,
			),
		);
	} catch {
		// Usage reporting is best effort; text/tool streaming should not fail because of it.
	}
}
