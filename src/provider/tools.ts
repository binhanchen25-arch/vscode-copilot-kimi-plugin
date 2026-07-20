import * as vscode from 'vscode';
import { KIMI_TOOLS_LIMIT } from '../consts';
import type { KimiTool } from '../types';

export function convertTools(
	tools: readonly vscode.LanguageModelChatTool[] | undefined,
): KimiTool[] | undefined {
	if (!tools || tools.length === 0) {
		return undefined;
	}
	if (tools.length > KIMI_TOOLS_LIMIT) {
		throw new Error(`Kimi supports at most ${KIMI_TOOLS_LIMIT} tools; received ${tools.length}.`);
	}
	return tools.map((tool) => ({
		type: 'function' as const,
		function: {
			name: tool.name,
			description: tool.description,
			parameters: tool.inputSchema as Record<string, unknown> | undefined,
		},
	}));
}
