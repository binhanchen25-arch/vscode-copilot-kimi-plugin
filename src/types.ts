export interface KimiModelDefinition {
	id: string;
	name: string;
	family: string;
	version: string;
	detail: string;
	maxInputTokens: number;
	maxOutputTokens: number;
	capabilities: {
		toolCalling: boolean | number;
		imageInput: boolean;
	};
}

export interface KimiToolCall {
	id: string;
	type: 'function';
	function: {
		name: string;
		arguments: string;
	};
}

export interface KimiMessage {
	role: 'system' | 'user' | 'assistant' | 'tool';
	content: string;
	tool_call_id?: string;
	tool_calls?: KimiToolCall[];
}

export interface KimiTool {
	type: 'function';
	function: {
		name: string;
		description?: string;
		parameters?: Record<string, unknown>;
	};
}

export interface KimiUsage {
	prompt_tokens: number;
	completion_tokens: number;
	total_tokens: number;
}

export interface KimiRequest {
	model: string;
	messages: KimiMessage[];
	stream: true;
	temperature: 1;
	max_tokens?: number;
	tools?: KimiTool[];
	tool_choice?: 'auto';
	reasoning_effort?: 'max';
	stream_options?: {
		include_usage: boolean;
	};
}

export interface KimiStreamChunk {
	choices?: Array<{
		index: number;
		delta?: {
			content?: string;
			tool_calls?: Array<{
				index?: number;
				id?: string;
				type?: string;
				function?: {
					name?: string;
					arguments?: string;
				};
			}>;
		};
		finish_reason?: string | null;
	}>;
	usage?: KimiUsage;
}

export interface StreamCallbacks {
	onContent: (content: string) => void;
	onToolCall: (toolCall: KimiToolCall) => void;
	onUsage?: (usage: KimiUsage) => void;
	onDone: () => void;
	onError: (error: Error) => void;
}
