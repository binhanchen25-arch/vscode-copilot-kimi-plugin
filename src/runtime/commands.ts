import * as vscode from 'vscode';
import { logger } from '../logger';
import { ensureRequestDumpRoot } from '../provider/debug';

export function registerCommands(context: vscode.ExtensionContext): void {
	context.subscriptions.push(
		vscode.commands.registerCommand('copilot-kimi.showLogs', () => logger.show()),
		vscode.commands.registerCommand('copilot-kimi.openSettings', () =>
			vscode.commands.executeCommand('workbench.action.openSettings', 'copilotKimi'),
		),
		vscode.commands.registerCommand('copilot-kimi.openRequestDumpsFolder', async () => {
			const root = await ensureRequestDumpRoot(context.globalStorageUri);
			await vscode.commands.executeCommand('revealFileInOS', root);
		}),
	);
}
