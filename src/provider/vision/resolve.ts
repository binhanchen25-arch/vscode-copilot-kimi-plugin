import * as vscode from 'vscode';
import { IMAGE_UNAVAILABLE_MARKER } from '../../consts';
import { logger } from '../../logger';
import type { ImagePart, VisionDescriber, VisionResolution } from './types';

export async function resolveImageMessages(
	messages: readonly vscode.LanguageModelChatRequestMessage[],
	token: vscode.CancellationToken,
	getVisionDescriber: () => Promise<VisionDescriber | undefined>,
): Promise<VisionResolution> {
	let imageCount = 0;
	let describedImageCount = 0;
	let fallbackImageCount = 0;
	const resolved: vscode.LanguageModelChatRequestMessage[] = [];
	let describer: VisionDescriber | undefined;

	for (const message of messages) {
		const images = collectImages(message);
		imageCount += images.length;
		if (images.length === 0) {
			resolved.push(message);
			continue;
		}

		describer ??= await getVisionDescriber();
		let description = '';
		if (describer) {
			try {
				description = await describer.describeImages(images, token);
			} catch (error) {
				logger.warn('Vision proxy failed to describe image attachments', error);
			}
		}

		if (description) {
			describedImageCount += images.length;
		} else {
			description = IMAGE_UNAVAILABLE_MARKER;
			fallbackImageCount += images.length;
		}

		resolved.push({
			...message,
			content: replaceImagesWithDescription(message.content, description),
		});
	}

	return {
		messages: resolved,
		stats: {
			imageCount,
			describedImageCount,
			fallbackImageCount,
		},
	};
}

function collectImages(message: vscode.LanguageModelChatRequestMessage): ImagePart[] {
	const images: ImagePart[] = [];
	for (const [index, part] of message.content.entries()) {
		if (part instanceof vscode.LanguageModelDataPart && part.mimeType.startsWith('image/')) {
			images.push({ part, index });
		}
	}
	return images;
}

function replaceImagesWithDescription(
	content: readonly (vscode.LanguageModelInputPart | unknown)[],
	description: string,
): vscode.LanguageModelInputPart[] {
	const filtered = content.filter((part) => {
		return !(part instanceof vscode.LanguageModelDataPart && part.mimeType.startsWith('image/'));
	}) as vscode.LanguageModelInputPart[];
	filtered.push(new vscode.LanguageModelTextPart(description));
	return filtered;
}
