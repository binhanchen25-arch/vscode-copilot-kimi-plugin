import { randomUUID } from 'crypto';
import * as vscode from 'vscode';

export interface ConversationSegment {
	segmentId: string;
	reason: 'markerMissing';
	messageCount: number;
}

export function resolveConversationSegment(
	messages: readonly vscode.LanguageModelChatRequestMessage[],
): ConversationSegment {
	return {
		segmentId: randomUUID(),
		reason: 'markerMissing',
		messageCount: messages.length,
	};
}
