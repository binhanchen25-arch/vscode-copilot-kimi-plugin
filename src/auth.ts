import * as vscode from 'vscode';
import { getSettingsApiKey } from './config';
import { API_KEY_SECRET } from './consts';

export class AuthManager {
	constructor(private readonly context: vscode.ExtensionContext) {}

	async getApiKey(): Promise<string | undefined> {
		const secret = await this.context.secrets.get(API_KEY_SECRET);
		if (secret?.trim()) {
			return secret.trim();
		}
		return getSettingsApiKey();
	}

	async hasApiKey(): Promise<boolean> {
		const apiKey = await this.getApiKey();
		return Boolean(apiKey);
	}

	async setApiKey(apiKey: string): Promise<void> {
		await this.context.secrets.store(API_KEY_SECRET, apiKey.trim());
	}

	async deleteApiKey(): Promise<void> {
		await this.context.secrets.delete(API_KEY_SECRET);
	}

	async promptForApiKey(): Promise<boolean> {
		const key = await vscode.window.showInputBox({
			title: '设置 Kimi API Key',
			placeHolder: '请输入你的 Kimi API Key',
			password: true,
			ignoreFocusOut: true,
			prompt: '从 https://platform.moonshot.cn 获取',
			validateInput: (value) => value.trim() ? undefined : 'API Key 不能为空',
		});

		if (!key) {
			return false;
		}

		await this.setApiKey(key);
		await vscode.workspace.getConfiguration('copilotKimi').update(
			'apiKey',
			undefined,
			vscode.ConfigurationTarget.Global,
		);
		vscode.window.showInformationMessage('Kimi API Key 已保存到 SecretStorage');
		return true;
	}
}
