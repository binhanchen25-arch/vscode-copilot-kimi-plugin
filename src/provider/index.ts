import * as vscode from 'vscode';
import { AuthManager } from '../auth';
import { MODELS } from '../consts';
import { logger } from '../logger';
import { dumpProviderInput } from './debug';
import { toChatInfo } from './models';
import { prepareChatRequest } from './request';
import { classifyProviderRequest, getRequestPolicy } from './routing';
import { resolveConversationSegment } from './segment';
import { streamChatCompletion } from './stream';
import { estimateTokenCount } from './tokens';
import { createVisionService, type VisionService } from './vision';

export class KimiChatProvider implements vscode.LanguageModelChatProvider {
	private readonly authManager: AuthManager;
	private readonly onDidChangeEmitter = new vscode.EventEmitter<void>();
	private readonly vision: VisionService;

	readonly onDidChangeLanguageModelChatInformation = this.onDidChangeEmitter.event;

	constructor(private readonly context: vscode.ExtensionContext) {
		this.authManager = new AuthManager(context);
		this.vision = createVisionService(context);
		context.subscriptions.push(
			this.onDidChangeEmitter,
			vscode.workspace.onDidChangeConfiguration((event) => {
				if (
					event.affectsConfiguration('copilotKimi.apiKey') ||
					event.affectsConfiguration('copilotKimi.baseUrl')
				) {
					this.refreshModelPicker();
				}
			}),
			context.secrets.onDidChange((event) => {
				if (event.key === 'copilotKimi.apiKey') {
					this.refreshModelPicker();
				}
			}),
		);
	}

	async provideLanguageModelChatInformation(
		_options: vscode.PrepareLanguageModelChatModelOptions,
		_token: vscode.CancellationToken,
	): Promise<vscode.LanguageModelChatInformation[]> {
		const hasApiKey = await this.authManager.hasApiKey();
		return MODELS.map((model) => toChatInfo(model, hasApiKey));
	}

	async provideLanguageModelChatResponse(
		modelInfo: vscode.LanguageModelChatInformation,
		messages: readonly vscode.LanguageModelChatRequestMessage[],
		options: vscode.ProvideLanguageModelChatResponseOptions,
		progress: vscode.Progress<vscode.LanguageModelResponsePart>,
		token: vscode.CancellationToken,
	): Promise<void> {
		const segment = resolveConversationSegment(messages);
		const requestKind = classifyProviderRequest({
			messages,
			tools: options.tools,
		});
		const policy = getRequestPolicy(requestKind);
		if (policy.debugDump) {
			dumpProviderInput({
				globalStorageUri: this.context.globalStorageUri,
				segmentId: segment.segmentId,
				modelInfo,
				messages,
				requestOptions: options,
				requestKind,
			});
		}

		try {
			const prepared = await prepareChatRequest({
				authManager: this.authManager,
				globalStorageUri: this.context.globalStorageUri,
				modelInfo,
				messages,
				options,
				token,
				segmentId: segment.segmentId,
				requestKind,
				policy,
				getVisionDescriber: () => this.vision.get(),
			});
			await streamChatCompletion({
				prepared,
				progress,
				token,
			});
		} catch (error) {
			if (token.isCancellationRequested) {
				return;
			}
			const message = error instanceof Error ? error.message : String(error);
			logger.warn('Kimi provider request failed', error);
			progress.report(new vscode.LanguageModelTextPart(message));
		}
	}

	async provideTokenCount(
		_model: vscode.LanguageModelChatInformation,
		text: string | vscode.LanguageModelChatRequestMessage,
		_token: vscode.CancellationToken,
	): Promise<number> {
		return estimateTokenCount(text);
	}

	async configureApiKey(): Promise<void> {
		if (await this.authManager.promptForApiKey()) {
			this.refreshModelPicker();
		}
	}

	async clearApiKey(): Promise<void> {
		await this.authManager.deleteApiKey();
		vscode.window.showInformationMessage('Kimi API Key 已清除');
		this.refreshModelPicker();
	}

	async hasApiKey(): Promise<boolean> {
		return this.authManager.hasApiKey();
	}

	async setVisionModel(): Promise<void> {
		await this.vision.openConfiguration();
	}

	refreshModelPicker(): void {
		this.onDidChangeEmitter.fire();
	}
}
