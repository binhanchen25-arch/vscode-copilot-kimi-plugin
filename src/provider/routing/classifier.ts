import * as vscode from 'vscode';
import { extractMessageText } from '../convert';

export type RequestKind =
	| 'main-chat'
	| 'main-agent'
	| 'workspace-context'
	| 'chat-title'
	| 'inline-progress'
	| 'terminal-steering'
	| 'settings-resolver'
	| 'prompt-categorizer'
	| 'todo-tracker'
	| 'git-branch-name'
	| 'git-commit-message'
	| 'rename-suggestions'
	| 'background'
	| 'unknown';

export interface ClassifyProviderRequestInput {
	messages: readonly vscode.LanguageModelChatRequestMessage[];
	tools?: readonly vscode.LanguageModelChatTool[];
}

const todoTrackerPrefix = 'You are a background task tracker';
const promptCategorizerPrefix = 'You are an expert classifier for AI coding assistant prompts';
const settingsResolverPrefix =
	'You are a Visual Studio Code assistant. Your job is to assist users in using Visual Studio Code by returning settings';
const chatTitlePrefixes = [
	'You are an expert in crafting ultra-compact titles',
	'You are an expert in crafting pithy titles',
] as const;
const inlineProgressPrefix =
	'You are an expert in writing short, catchy, and encouraging progress messages';
const gitBranchNamePrefix = 'You are an expert in crafting pithy branch names';
const gitCommitMessagePrefix =
	'You are an AI programming assistant, helping a software developer to come with the best git commit message';
const renameSuggestionsPrefix = 'You are a distinguished software engineer';
const mainAgentPrefix = 'You are an expert AI programming assistant';
const terminalNotificationPattern = /^\[Terminal\s+\S+\s+notification:/;
const modelIdentityQuestionPattern =
	/(你是第几代|你是什么模型|你是哪个模型|模型版本|model\s*(name|version)|which model|what model)/i;

export function classifyProviderRequest(input: ClassifyProviderRequestInput): RequestKind {
	const firstText = getFirstVscodeText(input.messages).trimStart();
	const latestUserText = getLatestVscodeUserText(input.messages).trimStart();
	const toolNames = input.tools?.map((tool) => tool.name) ?? [];

	if (terminalNotificationPattern.test(latestUserText)) {
		return 'terminal-steering';
	}
	if (isOnlyTool(toolNames, 'manage_todo_list') || firstText.startsWith(todoTrackerPrefix)) {
		return 'todo-tracker';
	}
	if (
		isOnlyTool(toolNames, 'categorize_prompt') ||
		firstText.startsWith(promptCategorizerPrefix)
	) {
		return 'prompt-categorizer';
	}
	if (firstText.startsWith(settingsResolverPrefix)) {
		return 'settings-resolver';
	}
	if (startsWithAny(firstText, chatTitlePrefixes)) {
		return 'chat-title';
	}
	if (firstText.startsWith(inlineProgressPrefix)) {
		return 'inline-progress';
	}
	if (firstText.startsWith(gitBranchNamePrefix)) {
		return 'git-branch-name';
	}
	if (firstText.startsWith(gitCommitMessagePrefix)) {
		return 'git-commit-message';
	}
	if (firstText.startsWith(renameSuggestionsPrefix)) {
		return 'rename-suggestions';
	}
	if (
		firstText.startsWith(mainAgentPrefix) ||
		firstText.includes('<skills>') ||
		firstText.includes('<agents>')
	) {
		return 'main-agent';
	}
	if (modelIdentityQuestionPattern.test(latestUserText)) {
		return toolNames.length > 0 ? 'main-agent' : 'main-chat';
	}
	if (latestUserText.length > 0 && toolNames.length > 0) {
		return 'main-agent';
	}
	if (latestUserText.length > 0) {
		return 'main-chat';
	}
	if (looksLikeWorkspaceContext(firstText)) {
		return 'workspace-context';
	}
	if (toolNames.length > 0 || firstText.length > 0) {
		return 'background';
	}
	return 'unknown';
}

export function getLatestVscodeUserText(
	messages: readonly vscode.LanguageModelChatRequestMessage[],
): string {
	for (let index = messages.length - 1; index >= 0; index -= 1) {
		const message = messages[index];
		if (message.role === vscode.LanguageModelChatMessageRole.User) {
			return getVscodeMessageText(message);
		}
	}
	return '';
}

export function getVscodeMessageText(message: vscode.LanguageModelChatRequestMessage): string {
	return extractMessageText(message);
}

function getFirstVscodeText(messages: readonly vscode.LanguageModelChatRequestMessage[]): string {
	const first = messages[0];
	return first ? getVscodeMessageText(first) : '';
}

function startsWithAny(text: string, prefixes: readonly string[]): boolean {
	return prefixes.some((prefix) => text.startsWith(prefix));
}

function isOnlyTool(toolNames: readonly string[], toolName: string): boolean {
	return toolNames.length === 1 && toolNames[0] === toolName;
}

function looksLikeWorkspaceContext(text: string): boolean {
	return (
		text.includes('workspace') ||
		text.includes('工作区') ||
		text.includes('当前打开') ||
		text.includes('Program.cs') ||
		text.includes('.dib')
	);
}
