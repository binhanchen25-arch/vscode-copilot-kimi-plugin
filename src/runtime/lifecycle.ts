import * as vscode from 'vscode';
import { logger } from '../logger';
import { KimiChatProvider } from '../provider';
import { registerCommands } from './commands';
import { registerProvider } from './provider';
import { showWelcomeIfNeeded } from './welcome';

let activeProvider: KimiChatProvider | undefined;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
	logger.initialize();
	registerCommands(context);
	activeProvider = await registerProvider(context);
	void showWelcomeIfNeeded(context, activeProvider);
	logger.info(`Extension activated version=${context.extension.packageJSON.version}`);
}

export async function deactivate(): Promise<void> {
	activeProvider = undefined;
	logger.info('Extension deactivated');
	logger.dispose();
}
