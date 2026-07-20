import * as vscode from 'vscode';
import { CONFIG_SECTION, DEFAULT_BASE_URL, DEFAULT_VISION_PROMPT } from './consts';

export type DebugMode = 'minimal' | 'metadata' | 'verbose';

function getConfig(): vscode.WorkspaceConfiguration {
	return vscode.workspace.getConfiguration(CONFIG_SECTION);
}

export function getBaseUrl(): string {
	return getConfig().get<string>('baseUrl') || DEFAULT_BASE_URL;
}

export function getSettingsApiKey(): string | undefined {
	const key = getConfig().get<string>('apiKey')?.trim();
	return key || undefined;
}

export function getApiModelId(vscodeModelId: string): string {
	const overrides = getConfig().get<Record<string, string>>('modelIdOverrides');
	const override = overrides?.[vscodeModelId]?.trim();
	return override || vscodeModelId;
}

export function getMaxTokens(): number | undefined {
	const value = getConfig().get<number>('maxTokens', 0);
	return value && value > 0 ? value : undefined;
}

export function getDebugMode(): DebugMode {
	const mode = getConfig().get<string>('debugMode', 'minimal');
	if (mode === 'metadata' || mode === 'verbose') {
		return mode;
	}
	return 'minimal';
}

export function getVisionModel(): string | undefined {
	const value = getConfig().get<string>('visionModel')?.trim();
	return value || undefined;
}

export function getVisionPrompt(): string {
	return getConfig().get<string>('visionPrompt') || DEFAULT_VISION_PROMPT;
}
