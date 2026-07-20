import * as vscode from 'vscode';
import { AuthManager } from '../auth';
import { KimiClient } from '../client';
import { getApiModelId, getBaseUrl, getMaxTokens } from '../config';
import type { KimiMessage, KimiRequest, KimiTool } from '../types';
import { convertMessages } from './convert';
import { dumpKimiRequest } from './debug';
import type { RequestKind, RequestPolicy } from './routing';
import { convertTools } from './tools';
import { resolveImageMessages, type VisionDescriber } from './vision';

export interface PreparedChatRequest {
	client: KimiClient;
	request: KimiRequest;
	totalRequestChars: number;
	requestKind: RequestKind;
}

export interface PrepareChatRequestOptions {
	authManager: AuthManager;
	globalStorageUri: vscode.Uri;
	modelInfo: vscode.LanguageModelChatInformation;
	messages: readonly vscode.LanguageModelChatRequestMessage[];
	options: vscode.ProvideLanguageModelChatResponseOptions;
	token: vscode.CancellationToken;
	segmentId: string;
	requestKind: RequestKind;
	policy: RequestPolicy;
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
	requestKind,
	policy,
	getVisionDescriber,
}: PrepareChatRequestOptions): Promise<PreparedChatRequest> {
	const apiKey = await authManager.getApiKey();
	if (!apiKey) {
		throw new Error('请先设置 Kimi API Key');
	}

	const resolvedMessages = policy.useVision
		? await resolveImageMessages(messages, token, getVisionDescriber)
		: { messages, stats: { imageCount: 0, describedImageCount: 0, failedImageCount: 0 } };
	const kimiMessages = maybeAddModelIdentityHint(
		convertMessages(resolvedMessages.messages),
		modelInfo.id,
		policy,
	);
	const tools = policy.useTools ? convertTools(options.tools) : undefined;
	const request = buildKimiRequestBody({
		modelId: modelInfo.id,
		apiModelId: getApiModelId(modelInfo.id),
		messages: kimiMessages,
		tools,
		maxTokens: getMaxTokens(),
	});

	if (policy.debugDump) {
		dumpKimiRequest(request, {
			globalStorageUri,
			segmentId,
			modelInfo,
			inputMessages: messages,
			resolvedMessages: resolvedMessages.messages,
			visionStats: resolvedMessages.stats,
			requestKind,
		});
	}

	return {
		client: new KimiClient(getBaseUrl(), apiKey),
		request,
		totalRequestChars: countRequestChars(kimiMessages),
		requestKind,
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

function maybeAddModelIdentityHint(
	messages: KimiMessage[],
	modelId: string,
	policy: RequestPolicy,
): KimiMessage[] {
	if (!policy.includeModelIdentityHint) {
		return messages;
	}
	return [
		{
			role: 'system',
			content: [
				`当前 VS Code 模型选择器中使用的模型 ID 是 "${modelId}"。`,
				'如果用户询问模型名称、版本或“第几代模型”，请基于该模型 ID 回答。',
				'不要因为工作区摘要、历史上下文或打开文件信息转移话题。',
			].join('\n'),
		},
		...messages,
	];
}
