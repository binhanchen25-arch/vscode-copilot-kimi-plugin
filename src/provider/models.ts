import * as vscode from 'vscode';
import type { KimiModelDefinition } from '../types';

export type KimiChatInformation = vscode.LanguageModelChatInformation & {
	readonly isUserSelectable: boolean;
	readonly isBYOK: true;
	readonly statusIcon?: vscode.ThemeIcon;
};

export function toChatInfo(model: KimiModelDefinition, hasApiKey: boolean): KimiChatInformation {
	return {
		id: model.id,
		name: model.name,
		family: model.family,
		version: model.version,
		detail: hasApiKey ? model.detail : '请先设置 Kimi API Key',
		tooltip: hasApiKey ? model.detail : '请先设置 Kimi API Key',
		maxInputTokens: model.maxInputTokens,
		maxOutputTokens: model.maxOutputTokens,
		isUserSelectable: true,
		isBYOK: true,
		statusIcon: hasApiKey ? undefined : new vscode.ThemeIcon('warning'),
		capabilities: {
			toolCalling: model.capabilities.toolCalling,
			imageInput: model.capabilities.imageInput,
		},
	};
}
