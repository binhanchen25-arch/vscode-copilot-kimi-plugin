import * as vscode from 'vscode';

class Logger {
	private output: vscode.OutputChannel | undefined;

	initialize(): void {
		if (!this.output) {
			this.output = vscode.window.createOutputChannel('Kimi for Copilot Chat');
		}
	}

	info(message: string): void {
		this.write('INFO', message);
	}

	warn(message: string, error?: unknown): void {
		this.write('WARN', `${message}${formatError(error)}`);
	}

	error(message: string, error?: unknown): void {
		this.write('ERROR', `${message}${formatError(error)}`);
	}

	show(): void {
		this.output?.show();
	}

	dispose(): void {
		this.output?.dispose();
		this.output = undefined;
	}

	private write(level: string, message: string): void {
		this.initialize();
		this.output?.appendLine(`[${new Date().toISOString()}] [${level}] ${message}`);
	}
}

function formatError(error: unknown): string {
	if (!error) {
		return '';
	}
	if (error instanceof Error) {
		return `: ${error.message}`;
	}
	return `: ${String(error)}`;
}

export const logger = new Logger();
