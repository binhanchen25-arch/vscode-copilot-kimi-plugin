import type { KimiModelDefinition } from './types';

export const CONFIG_SECTION = 'copilotKimi';
export const API_KEY_SECRET = 'copilotKimi.apiKey';
export const DEFAULT_BASE_URL = 'https://api.moonshot.cn/v1';
export const KIMI_TOOLS_LIMIT = 128;
export const REQUEST_DUMPS_DIRECTORY = 'request-dumps';
export const IMAGE_UNAVAILABLE_MARKER =
	'[Image attachment could not be described: no VS Code vision model is configured or available.]';

export const DEFAULT_VISION_PROMPT = [
	'Describe all image attachments in this message.',
	'Return one concise factual description suitable for inserting into a text-only chat prompt.',
	'Include visible text, objects, UI elements, people, and relevant context. Do not invent details.',
].join('\n\n');

export const MODELS: KimiModelDefinition[] = [
	{
		id: 'kimi-k3',
		name: 'Kimi K3',
		family: 'kimi',
		version: 'k3',
		detail: 'K3 · 128K context',
		maxInputTokens: 131072,
		maxOutputTokens: 131072,
		capabilities: {
			toolCalling: true,
			imageInput: true,
		},
	},
	{
		id: 'kimi-k2.7-code',
		name: 'Kimi K2.7 Code',
		family: 'kimi',
		version: 'k2.7-code',
		detail: 'K2.7 Code · 128K context',
		maxInputTokens: 131072,
		maxOutputTokens: 16384,
		capabilities: {
			toolCalling: true,
			imageInput: true,
		},
	},
	{
		id: 'kimi-k2.7-code-highspeed',
		name: 'Kimi K2.7 Code (高速)',
		family: 'kimi',
		version: 'k2.7-code-highspeed',
		detail: 'K2.7 Code Highspeed · 128K context',
		maxInputTokens: 131072,
		maxOutputTokens: 16384,
		capabilities: {
			toolCalling: true,
			imageInput: true,
		},
	},
	{
		id: 'kimi-k2.6',
		name: 'Kimi K2.6',
		family: 'kimi',
		version: 'k2.6',
		detail: 'K2.6 · 128K context',
		maxInputTokens: 131072,
		maxOutputTokens: 16384,
		capabilities: {
			toolCalling: true,
			imageInput: true,
		},
	},
	{
		id: 'moonshot-v1-8k',
		name: 'Moonshot v1 8K',
		family: 'moonshot',
		version: 'v1',
		detail: 'Classic v1 · 8K context',
		maxInputTokens: 8192,
		maxOutputTokens: 4096,
		capabilities: {
			toolCalling: true,
			imageInput: true,
		},
	},
	{
		id: 'moonshot-v1-32k',
		name: 'Moonshot v1 32K',
		family: 'moonshot',
		version: 'v1',
		detail: 'Classic v1 · 32K context',
		maxInputTokens: 32768,
		maxOutputTokens: 4096,
		capabilities: {
			toolCalling: true,
			imageInput: true,
		},
	},
	{
		id: 'moonshot-v1-128k',
		name: 'Moonshot v1 128K',
		family: 'moonshot',
		version: 'v1',
		detail: 'Classic v1 · 128K context',
		maxInputTokens: 131072,
		maxOutputTokens: 4096,
		capabilities: {
			toolCalling: true,
			imageInput: true,
		},
	},
];
