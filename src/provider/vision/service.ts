import * as vscode from 'vscode';
import { getVisionModel, getVisionPrompt } from '../../config';
import { logger } from '../../logger';
import type { ImagePart, VisionDescriber } from './types';

export interface VisionService {
	get(): Promise<VisionDescriber | undefined>;
	openConfiguration(): Promise<void>;
}

export function createVisionService(_context: vscode.ExtensionContext): VisionService {
	return {
		async get() {
			const model = await selectVisionModel();
			if (!model) {
				return undefined;
			}
			return {
				describeImages: (images, token) => describeImages(model, images, token),
			};
		},
		async openConfiguration() {
			await vscode.commands.executeCommand('workbench.action.openSettings', 'copilotKimi.visionModel');
		},
	};
}

async function selectVisionModel(): Promise<vscode.LanguageModelChat | undefined> {
	const configured = getVisionModel();
	try {
		if (configured) {
			const [vendor, id] = configured.includes('/') ? configured.split('/', 2) : ['', configured];
			const models = await vscode.lm.selectChatModels({
				...(vendor ? { vendor } : {}),
				id,
			});
			const match = models.find(hasImageInputCapability);
			if (match) {
				return match;
			}
		}

		const models = await vscode.lm.selectChatModels({});
		return models.find(hasImageInputCapability);
	} catch (error) {
		logger.warn('Failed to select a VS Code vision model', error);
		return undefined;
	}
}

async function describeImages(
	model: vscode.LanguageModelChat,
	images: readonly ImagePart[],
	token: vscode.CancellationToken,
): Promise<string> {
	const content: vscode.LanguageModelInputPart[] = [
		new vscode.LanguageModelTextPart(getVisionPrompt()),
		...images.map((image) => image.part),
	];
	const response = await model.sendRequest(
		[
			vscode.LanguageModelChatMessage.User(
				content as Array<vscode.LanguageModelTextPart | vscode.LanguageModelDataPart>,
			),
		],
		{},
		token,
	);
	let text = '';
	for await (const part of response.stream) {
		if (part instanceof vscode.LanguageModelTextPart) {
			text += part.value;
		}
	}
	return text.trim();
}

function hasImageInputCapability(model: vscode.LanguageModelChat): boolean {
	return Boolean((model as { capabilities?: { imageInput?: boolean } }).capabilities?.imageInput);
}
