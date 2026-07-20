import * as vscode from 'vscode';
import { logger } from '../logger';
import { KimiChatProvider } from '../provider';

export async function registerProvider(context: vscode.ExtensionContext): Promise<KimiChatProvider> {
	const provider = new KimiChatProvider(context);
	context.subscriptions.push(
		vscode.commands.registerCommand('copilot-kimi.setApiKey', () => provider.configureApiKey()),
		vscode.commands.registerCommand('copilot-kimi.clearApiKey', () => provider.clearApiKey()),
		vscode.commands.registerCommand('copilot-kimi.setVisionModel', () => provider.setVisionModel()),
		vscode.lm.registerLanguageModelChatProvider('kimi', provider),
	);

	try {
		await vscode.extensions.getExtension('github.copilot-chat')?.activate();
	} catch (error) {
		logger.warn('Copilot Chat activation unavailable; model picker refresh may be delayed', error);
	}

	provider.refreshModelPicker();
	return provider;
}
