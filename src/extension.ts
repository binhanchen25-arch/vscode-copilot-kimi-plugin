import * as vscode from 'vscode';

// ==========================================
// 类型定义
// ==========================================

interface KimiStreamChoice {
	index: number;
	delta?: {
		content?: string;
		tool_calls?: Array<{
			index?: number;
			id?: string;
			type?: 'function';
			function?: {
				name?: string;
				arguments?: string;
			};
		}>;
	};
	finish_reason?: string | null;
}

interface KimiStreamChunk {
	choices?: KimiStreamChoice[];
}

// ==========================================
// 模型定义
// ==========================================

interface KimiModelDefinition {
	id: string;
	name: string;
	family: string;
	version: string;
	maxInputTokens: number;
	maxOutputTokens: number;
}

const KIMI_MODELS: KimiModelDefinition[] = [
	// ===== K3 系列（最新）=====
	{
		id: 'kimi-k3',
		name: 'Kimi K3',
		family: 'kimi',
		version: 'k3',
		maxInputTokens: 131072,
		maxOutputTokens: 131072,
	},
	// ===== K2.x 系列 =====
	{
		id: 'kimi-k2.7-code',
		name: 'Kimi K2.7 Code',
		family: 'kimi',
		version: 'k2.7-code',
		maxInputTokens: 131072,
		maxOutputTokens: 16384,
	},
	{
		id: 'kimi-k2.7-code-highspeed',
		name: 'Kimi K2.7 Code (高速)',
		family: 'kimi',
		version: 'k2.7-code-highspeed',
		maxInputTokens: 131072,
		maxOutputTokens: 16384,
	},
	{
		id: 'kimi-k2.6',
		name: 'Kimi K2.6',
		family: 'kimi',
		version: 'k2.6',
		maxInputTokens: 131072,
		maxOutputTokens: 16384,
	},
	// ===== 经典 Moonshot v1 系列 =====
	{
		id: 'moonshot-v1-8k',
		name: 'Moonshot v1 8K',
		family: 'moonshot',
		version: 'v1',
		maxInputTokens: 8192,
		maxOutputTokens: 4096,
	},
	{
		id: 'moonshot-v1-32k',
		name: 'Moonshot v1 32K',
		family: 'moonshot',
		version: 'v1',
		maxInputTokens: 32768,
		maxOutputTokens: 4096,
	},
	{
		id: 'moonshot-v1-128k',
		name: 'Moonshot v1 128K',
		family: 'moonshot',
		version: 'v1',
		maxInputTokens: 131072,
		maxOutputTokens: 4096,
	},
];

// ==========================================
// KimiChatProvider — 实现 LanguageModelChatProvider 接口
// 通过 vscode.lm.registerLanguageModelChatProvider('kimi', provider)
// 注册后，Kimi 模型会直接出现在 Copilot Chat 的模型选择器下拉菜单中
// ==========================================

class KimiChatProvider implements vscode.LanguageModelChatProvider {
	private readonly onDidChangeEmitter = new vscode.EventEmitter<void>();

	readonly onDidChangeLanguageModelChatInformation = this.onDidChangeEmitter.event;

	// ---- LanguageModelChatProvider 接口 ----

	/**
	 * 返回可用的 Kimi 模型列表
	 * Copilot 会调用此方法获取模型，并展示在模型选择器下拉菜单中
	 */
	async provideLanguageModelChatInformation(
		_options: vscode.PrepareLanguageModelChatModelOptions,
		_token: vscode.CancellationToken,
	): Promise<vscode.LanguageModelChatInformation[]> {
		const hasApiKey = await this.hasApiKey();

		return KIMI_MODELS.map((m) => {
			const familyLabel = m.family === 'kimi'
				? (m.version.startsWith('k3') ? 'K3' : m.version.toUpperCase())
				: '经典 v1';
			return {
				id: m.id,
				name: m.name,
				family: m.family,
				version: m.version,
				maxInputTokens: m.maxInputTokens,
				maxOutputTokens: m.maxOutputTokens,
				isUserSelectable: true,
				isBYOK: true as const,
				statusIcon: hasApiKey ? undefined : new vscode.ThemeIcon('warning'),
				detail: hasApiKey
					? `${familyLabel} · ${m.maxInputTokens / 1024}K 上下文`
					: '⚠️ 请先设置 Kimi API Key',
				capabilities: {
					toolCalling: true,
					imageInput: false,
				},
			};
		});
	}

	/**
	 * 处理 Copilot Chat 发来的对话请求
	 * Copilot 会把完整的消息上下文、工具定义、多轮对话历史全都传过来
	 * 我们只需要转发到 Kimi API 并把回复流转给 Copilot
	 */
	async provideLanguageModelChatResponse(
		modelInfo: vscode.LanguageModelChatInformation,
		messages: readonly vscode.LanguageModelChatRequestMessage[],
		options: vscode.ProvideLanguageModelChatResponseOptions,
		progress: vscode.Progress<vscode.LanguageModelResponsePart>,
		token: vscode.CancellationToken,
	): Promise<void> {
		const apiKey = await this.getApiKey();
		if (!apiKey) {
			progress.report(
				new vscode.LanguageModelTextPart(
					'⚠️ 请先设置 Kimi API Key\n\n运行命令 `Kimi: 设置 API Key` 或前往设置搜索 `copilotKimi.apiKey`',
				),
			);
			return;
		}

		const config = vscode.workspace.getConfiguration('copilotKimi');
		const baseUrl = config.get<string>('baseUrl') || 'https://api.moonshot.cn/v1';
		// Kimi K2.x/K3 系列模型只接受 temperature=1，默认设为 1
		const temperature = config.get<number>('temperature') ?? 1;

		// 转换消息格式：Copilot 消息 → Kimi 消息
		// 过滤掉空内容的消息（Kimi 不允许空 content）
		const kimiMessages = messages
			.map((msg) => {
				const role = mapRole(msg.role);
				const content = extractMessageContent(msg);
				console.log(`[Kimi] Copilot 消息 → role=${role}, roleRaw=${msg.role}, content前50字="${content.substring(0, 50)}"`);
				return { role, content };
			})
			.filter((msg) => {
				const keep = msg.content.length > 0;
				if (!keep) {
					console.log(`[Kimi] ⚠️ 过滤掉空消息: role=${msg.role}`);
				}
				return keep;
			});

		// Kimi 要求第一条消息必须是 user 或 system，不能是 assistant
		// 如果第一条是 assistant，在前面插入一个占位 system 消息
		if (kimiMessages.length > 0 && kimiMessages[0].role === 'assistant') {
			kimiMessages.unshift({
				role: 'system',
				content: '你是 Kimi，由 Moonshot AI 开发的智能助手。',
			});
		}

		// 兜底：如果过滤后没有任何有效消息，插入一条占位消息
		if (kimiMessages.length === 0) {
			kimiMessages.push({
				role: 'system',
				content: '你是 Kimi，由 Moonshot AI 开发的智能助手。请用中文回答。',
			});
		}

		// 打印最终发送给 Kimi 的消息概要
		console.log(`[Kimi] 最终发送 ${kimiMessages.length} 条消息:`,
			kimiMessages.map(m => `[${m.role}] ${m.content.substring(0, 80)}...`));

		// 构建 Kimi API 请求
		const requestBody: Record<string, unknown> = {
			model: modelInfo.id,
			messages: kimiMessages,
			temperature,
			stream: true,
		};

		// Kimi K2.x/K3 系列模型强制 temperature=1（API 限制）
		// K3 额外需要 reasoning_effort 参数
		if (modelInfo.family === 'kimi') {
			requestBody.temperature = 1;
		}
		if (modelInfo.id === 'kimi-k3') {
			requestBody.reasoning_effort = 'max';
		}

		// 如果 Copilot 传了工具定义（如文件读写、终端等），转发给 Kimi
		if (options.tools && options.tools.length > 0) {
			requestBody.tools = options.tools.map((t) => ({
				type: 'function',
				function: {
					name: t.name,
					description: t.description,
					parameters: t.inputSchema,
				},
			}));
		}

		// 调用 Kimi API（流式 SSE）
		try {
			const response = await fetch(`${baseUrl}/chat/completions`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${apiKey}`,
				},
				body: JSON.stringify(requestBody),
				signal: token.isCancellationRequested ? AbortSignal.abort() : undefined,
			});

			if (!response.ok) {
				const errorText = await response.text();
				progress.report(
					new vscode.LanguageModelTextPart(
						`❌ Kimi API 错误 (HTTP ${response.status}): ${errorText}`,
					),
				);
				return;
			}

			if (!response.body) {
				progress.report(new vscode.LanguageModelTextPart('⚠️ 空响应'));
				return;
			}

			// 流式读取 SSE 并转换为 VS Code 的 LanguageModelResponsePart
			await this.streamSSE(response.body, progress, token);
		} catch (error: any) {
			if (error.name === 'AbortError') {
				return;
			}
			progress.report(
				new vscode.LanguageModelTextPart(
					`❌ Kimi 调用出错: ${error.message || error}`,
				),
			);
		}
	}

	/**
	 * 流式读取 Kimi API 的 SSE 响应
	 * 将文本 delta 转为 LanguageModelTextPart
	 * 将工具调用转为 LanguageModelToolCallPart
	 */
	private async streamSSE(
		body: ReadableStream<Uint8Array>,
		progress: vscode.Progress<vscode.LanguageModelResponsePart>,
		token: vscode.CancellationToken,
	): Promise<void> {
		const reader = body.getReader();
		const decoder = new TextDecoder();
		let buffer = '';

		// 累积 tool_calls 的 delta 片段
		const pendingTools = new Map<
			number,
			{ id: string; name: string; arguments: string }
		>();

		try {
			while (true) {
				if (token.isCancellationRequested) { return; }

				const { done, value } = await reader.read();
				if (done) { break; }

				buffer += decoder.decode(value, { stream: true });
				const lines = buffer.split('\n');
				buffer = lines.pop() || '';

				for (const line of lines) {
					if (!line.startsWith('data: ')) { continue; }
					const data = line.slice(6).trim();
					if (data === '[DONE]') { continue; }

					try {
						const chunk = JSON.parse(data) as KimiStreamChunk;
						const choice = chunk.choices?.[0];
						if (!choice) { continue; }

						const delta = choice.delta;
						if (!delta) { continue; }

						// 普通文本
						if (delta.content) {
							progress.report(
								new vscode.LanguageModelTextPart(delta.content),
							);
						}

						// 工具调用 delta（累积）
						if (delta.tool_calls) {
							for (const tc of delta.tool_calls) {
								const idx = tc.index ?? 0;
								if (!pendingTools.has(idx)) {
									pendingTools.set(idx, {
										id: tc.id || '',
										name: '',
										arguments: '',
									});
								}
								const pending = pendingTools.get(idx)!;
								if (tc.id) { pending.id = tc.id; }
								if (tc.function?.name) { pending.name = tc.function.name; }
								if (tc.function?.arguments) {
									pending.arguments += tc.function.arguments;
								}
							}
						}

						// 工具调用完成
						if (choice.finish_reason === 'tool_calls') {
							for (const [, tool] of pendingTools) {
								try {
									const parsed = JSON.parse(tool.arguments);
									progress.report(
										new vscode.LanguageModelToolCallPart(
											tool.id,
											tool.name,
											parsed,
										),
									);
								} catch {
									progress.report(
										new vscode.LanguageModelToolCallPart(
											tool.id,
											tool.name,
											{ raw: tool.arguments },
										),
									);
								}
							}
							pendingTools.clear();
						}
					} catch {
						// 跳过无法解析的行
					}
				}
			}
		} finally {
			reader.releaseLock();
		}
	}

	/**
	 * 估算 token 数量
	 * Copilot 用于决定是否截断上下文
	 */
	async provideTokenCount(
		model: vscode.LanguageModelChatInformation,
		text: string | vscode.LanguageModelChatRequestMessage,
		_token: vscode.CancellationToken,
	): Promise<number> {
		const content = typeof text === 'string' ? text : extractMessageContent(text);
		// 粗略估算：中文约 1.5 字符/token，英文约 4 字符/token
		const chineseChars = (content.match(/[\u4e00-\u9fff]/g) || []).length;
		const otherChars = content.length - chineseChars;
		return Math.ceil(chineseChars / 1.5 + otherChars / 4);
	}

	// ---- API Key 管理 ----

	async configureApiKey(): Promise<void> {
		const key = await vscode.window.showInputBox({
			title: '设置 Kimi API Key',
			placeHolder: '请输入你的 Kimi API Key',
			password: true,
			prompt: '从 https://platform.moonshot.cn 获取',
		});

		if (key) {
			await vscode.workspace.getConfiguration('copilotKimi').update(
				'apiKey',
				key,
				vscode.ConfigurationTarget.Global,
			);
			vscode.window.showInformationMessage('✅ Kimi API Key 已设置');
			this.refreshModelPicker();
		}
	}

	async clearApiKey(): Promise<void> {
		await vscode.workspace.getConfiguration('copilotKimi').update(
			'apiKey',
			'',
			vscode.ConfigurationTarget.Global,
		);
		vscode.window.showInformationMessage('🗑️ Kimi API Key 已清除');
		this.refreshModelPicker();
	}

	private async hasApiKey(): Promise<boolean> {
		return !!vscode.workspace.getConfiguration('copilotKimi').get<string>('apiKey');
	}

	private async getApiKey(): Promise<string> {
		return vscode.workspace.getConfiguration('copilotKimi').get<string>('apiKey') || '';
	}

	/** 通知 Copilot 刷新模型列表 */
	refreshModelPicker(): void {
		this.onDidChangeEmitter.fire();
	}
}

// ==========================================
// 工具函数
// ==========================================

function mapRole(role: vscode.LanguageModelChatMessageRole): 'system' | 'user' | 'assistant' {
	// VS Code LanguageModelChatMessageRole: 1=User, 2=Assistant, 3=System(未公开)
	switch (role) {
		case 1:
			return 'user';
		case 2:
			return 'assistant';
		default:
			return 'system';
	}
}

function extractMessageContent(msg: vscode.LanguageModelChatRequestMessage): string {
	if (typeof msg.content === 'string') {
		return msg.content;
	}
	if (Array.isArray(msg.content)) {
		return msg.content
			.map(extractTextFromPart)
			.filter((value): value is string => value !== undefined)
			.join('\n');
	}
	return '';
}

function extractTextFromPart(part: unknown): string | undefined {
	if (typeof part === 'string') {
		return part;
	}
	if (!part || typeof part !== 'object') {
		return undefined;
	}

	const candidate = part as {
		value?: unknown;
		content?: unknown;
	};

	if (typeof candidate.value === 'string') {
		return candidate.value;
	}

	if (Array.isArray(candidate.content)) {
		return candidate.content
			.map(extractTextFromPart)
			.filter((value): value is string => value !== undefined)
			.join('\n');
	}

	return undefined;
}

// ==========================================
// 插件生命周期
// ==========================================

let provider: KimiChatProvider | undefined;

export function activate(context: vscode.ExtensionContext) {
	console.log('🚀 Kimi for Copilot Chat 启动中...');

	provider = new KimiChatProvider();

	// 🔑 核心：注册 LanguageModelChatProvider
	// Kimi 模型将出现在 Copilot Chat 的模型选择器下拉菜单中
	context.subscriptions.push(
		vscode.lm.registerLanguageModelChatProvider('kimi', provider),
	);

	// 命令
	context.subscriptions.push(
		vscode.commands.registerCommand('copilot-kimi.setApiKey', () =>
			provider!.configureApiKey(),
		),
		vscode.commands.registerCommand('copilot-kimi.clearApiKey', () =>
			provider!.clearApiKey(),
		),
	);

	// 通知 Copilot 刷新模型列表
	provider.refreshModelPicker();

	// 监听配置变更，自动刷新模型列表
	context.subscriptions.push(
		vscode.workspace.onDidChangeConfiguration((e) => {
			if (e.affectsConfiguration('copilotKimi.apiKey')) {
				provider?.refreshModelPicker();
			}
		}),
	);

	console.log('✅ Kimi for Copilot Chat 已就绪！');
	console.log('   打开 Copilot Chat → 模型选择器 → 选择 "Kimi"');
}

export function deactivate() {
	console.log('👋 Kimi for Copilot Chat 已停用');
	provider = undefined;
}
