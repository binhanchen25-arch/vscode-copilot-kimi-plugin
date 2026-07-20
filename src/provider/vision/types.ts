import * as vscode from 'vscode';

export interface ImagePart {
	part: vscode.LanguageModelDataPart;
	index: number;
}

export interface VisionDescriber {
	describeImages(
		images: readonly ImagePart[],
		token: vscode.CancellationToken,
	): Promise<string>;
}

export interface VisionResolutionStats {
	imageCount: number;
	describedImageCount: number;
	fallbackImageCount: number;
}

export interface VisionResolution {
	messages: readonly vscode.LanguageModelChatRequestMessage[];
	stats: VisionResolutionStats;
}
