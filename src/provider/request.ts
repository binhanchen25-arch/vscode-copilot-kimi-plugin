import * as vscode from 'vscode';
import { AuthManager } from '../auth';
import { KimiClient } from '../client';
import { getApiModelId, getBaseUrl, getMaxTokens } from '../config';
import type { KimiMessage, KimiRequest, KimiTool } from '../types';
import { convertMessages } from './convert';
import { dumpKimiRequest } from './debug';
import { convertTools } from './tools';
import { resolveImageMessages, type VisionDescriber } from './vision';

export interface PreparedChatRequest {
	client: KimiClient;
	request: KimiRequest;
	totalRequestChars: number;
}

export interface PrepareChatRequestOptions {
	authManager: AuthManager;
	globalStorageUri: vscode.Uri;
	modelInfo: vscode.LanguageModelChatInformation;
	messages: readonly vscode.LanguageModelChatRequestMessage[];
	options: vscode.ProvideLanguageModelChatResponseOptions;
	token: vscode.CancellationToken;
	segmentId: string;
	getVisionDescriber: () => Promise<VisionDescriber | undefined>;
}

export async function prepareChatRequest({
	authManager,
	globalStorageUri,
	modelInfo,
	messages,
	options,
	token,
	segmentId,
	getVisionDescriber,
}: PrepareChatRequestOptions): Promise<PreparedChatRequest> {
	const apiKey = await authManager.getApiKey();
	if (!apiKey) {
		throw new Error('请先设置 Kimi API Key');
	}

	const resolvedMessages = await resolveImageMessages(messages, token, getVisionDescriber);
	const kimiMessages = convertMessages(resolvedMessages.messages);
	const tools = convertTools(options.tools);
	const request = buildKimiRequestBody({
		modelId: modelInfo.id,
		apiModelId: getApiModelId(modelInfo.id),
		messages: kimiMessages,
		tools,
		maxTokens: getMaxTokens(),
	});

	dumpKimiRequest(request, {
		globalStorageUri,
		segmentId,
		modelInfo,
		inputMessages: messages,
		resolvedMessages: resolvedMessages.messages,
		visionStats: resolvedMessages.stats,
	});

	return {
		client: new KimiClient(getBaseUrl(), apiKey),
		request,
		totalRequestChars: countRequestChars(kimiMessages),
	};
}

export interface BuildKimiRequestBodyInput {
	modelId: string;
	apiModelId: string;
	messages: KimiMessage[];
	tools: KimiTool[] | undefined;
	maxTokens: number | undefined;
}

export function buildKimiRequestBody({
	modelId,
	apiModelId,
	messages,
	tools,
	maxTokens,
}: BuildKimiRequestBodyInput): KimiRequest {
	const request: KimiRequest = {
		model: apiModelId,
		messages,
		temperature: 1,
		stream: true,
	};
	if (tools && tools.length > 0) {
		request.tools = tools;
		request.tool_choice = 'auto';
	}
	if (maxTokens && maxTokens > 0) {
		request.max_tokens = maxTokens;
	}
	if (modelId === 'kimi-k3') {
		request.reasoning_effort = 'max';
	}
	return request;
}

function countRequestChars(messages: KimiMessage[]): number {
	let total = 0;
	for (const message of messages) {
		total += message.content.length;
		if (message.tool_calls) {
			for (const toolCall of message.tool_calls) {
				total += toolCall.id.length;
				total += toolCall.function.name.length;
				total += toolCall.function.arguments.length;
			}
		}
	}
	return total;
}
