import * as vscode from 'vscode';
import { safeStringify } from '../json';
import { logger } from '../logger';
import type { KimiRequest, KimiStreamChunk, KimiToolCall, KimiUsage, StreamCallbacks } from '../types';
import { createHttpError, toUserFacingError } from './error';

export class KimiClient {
	constructor(
		private readonly baseUrl: string,
		private readonly apiKey: string,
	) {}

	async streamChatCompletion(
		request: KimiRequest,
		callbacks: StreamCallbacks,
		token?: vscode.CancellationToken,
	): Promise<void> {
		const abortController = new AbortController();
		const cancellationSubscription = token?.onCancellationRequested(() => abortController.abort());
		if (token?.isCancellationRequested) {
			abortController.abort();
		}

		try {
			const response = await fetch(`${this.baseUrl}/chat/completions`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${this.apiKey}`,
				},
				body: safeStringify({
					...request,
					stream_options: { include_usage: true },
				}),
				signal: abortController.signal,
			});

			if (!response.ok) {
				throw await createHttpError(response, request);
			}
			if (!response.body) {
				throw new Error('Kimi API returned an empty response body.');
			}

			await this.readSse(response.body, callbacks, token, abortController);
		} catch (error) {
			if (isAbortError(error) && token?.isCancellationRequested) {
				return;
			}
			callbacks.onError(toUserFacingError(error));
		} finally {
			cancellationSubscription?.dispose();
		}
	}

	private async readSse(
		body: ReadableStream<Uint8Array>,
		callbacks: StreamCallbacks,
		token: vscode.CancellationToken | undefined,
		abortController: AbortController,
	): Promise<void> {
		const reader = body.getReader();
		const decoder = new TextDecoder();
		const pendingToolCalls = new Map<number, KimiToolCall>();
		let buffer = '';
		let latestUsage: KimiUsage | undefined;

		try {
			while (true) {
				if (token?.isCancellationRequested) {
					abortController.abort();
					return;
				}

				const { done, value } = await reader.read();
				if (done) {
					break;
				}

				buffer += decoder.decode(value, { stream: true });
				const lines = buffer.split('\n');
				buffer = lines.pop() || '';

				for (const rawLine of lines) {
					const line = rawLine.trim();
					if (!line || line.startsWith(':')) {
						continue;
					}
					if (line === 'data: [DONE]') {
						flushToolCalls(pendingToolCalls, callbacks);
						reportUsage(callbacks, latestUsage);
						callbacks.onDone();
						return;
					}
					if (!line.startsWith('data: ')) {
						continue;
					}

					try {
						const chunk = JSON.parse(line.slice(6)) as KimiStreamChunk;
						if (chunk.usage) {
							latestUsage = chunk.usage;
						}
						const choice = chunk.choices?.[0];
						if (!choice?.delta) {
							continue;
						}
						if (choice.delta.content) {
							callbacks.onContent(choice.delta.content);
						}
						if (choice.delta.tool_calls) {
							for (const toolCall of choice.delta.tool_calls) {
								const index = toolCall.index ?? 0;
								let pending = pendingToolCalls.get(index);
								if (!pending) {
									pending = {
										id: toolCall.id || '',
										type: 'function',
										function: {
											name: '',
											arguments: '',
										},
									};
									pendingToolCalls.set(index, pending);
								}
								if (toolCall.id) {
									pending.id = toolCall.id;
								}
								if (toolCall.function?.name) {
									pending.function.name += toolCall.function.name;
								}
								if (toolCall.function?.arguments) {
									pending.function.arguments += toolCall.function.arguments;
								}
							}
						}
						if (choice.finish_reason === 'tool_calls' || choice.finish_reason === 'stop') {
							flushToolCalls(pendingToolCalls, callbacks);
						}
					} catch (error) {
						logger.warn(`Failed to parse Kimi SSE line: ${line.slice(0, 200)}`, error);
					}
				}
			}

			flushToolCalls(pendingToolCalls, callbacks);
			reportUsage(callbacks, latestUsage);
			callbacks.onDone();
		} finally {
			reader.releaseLock();
		}
	}
}

function flushToolCalls(
	pendingToolCalls: Map<number, KimiToolCall>,
	callbacks: StreamCallbacks,
): void {
	for (const toolCall of pendingToolCalls.values()) {
		if (toolCall.id && toolCall.function.name) {
			callbacks.onToolCall(toolCall);
		}
	}
	pendingToolCalls.clear();
}

function reportUsage(callbacks: StreamCallbacks, usage: KimiUsage | undefined): void {
	if (usage) {
		callbacks.onUsage?.(usage);
	}
}

function isAbortError(error: unknown): boolean {
	return error instanceof Error && error.name === 'AbortError';
}
