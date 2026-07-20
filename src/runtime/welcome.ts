import * as vscode from 'vscode';
import { KimiChatProvider } from '../provider';

const WELCOME_SHOWN_KEY = 'copilotKimi.welcomeShown';

export async function showWelcomeIfNeeded(
	context: vscode.ExtensionContext,
	provider: KimiChatProvider,
): Promise<void> {
	if (context.globalState.get<boolean>(WELCOME_SHOWN_KEY)) {
		return;
	}
	if (await provider.hasApiKey()) {
		await context.globalState.update(WELCOME_SHOWN_KEY, true);
		return;
	}
	await context.globalState.update(WELCOME_SHOWN_KEY, true);
}
