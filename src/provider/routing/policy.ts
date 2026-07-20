import type { RequestKind } from './classifier';

export interface RequestPolicy {
	useTools: boolean;
	useVision: boolean;
	includeModelIdentityHint: boolean;
	includeWorkspaceContext: boolean;
	debugDump: boolean;
}

const policies: Record<RequestKind, RequestPolicy> = {
	'main-chat': {
		useTools: false,
		useVision: true,
		includeModelIdentityHint: true,
		includeWorkspaceContext: true,
		debugDump: true,
	},
	'main-agent': {
		useTools: true,
		useVision: true,
		includeModelIdentityHint: true,
		includeWorkspaceContext: true,
		debugDump: true,
	},
	'workspace-context': {
		useTools: false,
		useVision: false,
		includeModelIdentityHint: false,
		includeWorkspaceContext: true,
		debugDump: true,
	},
	'chat-title': {
		useTools: false,
		useVision: false,
		includeModelIdentityHint: false,
		includeWorkspaceContext: false,
		debugDump: false,
	},
	'inline-progress': {
		useTools: false,
		useVision: false,
		includeModelIdentityHint: false,
		includeWorkspaceContext: false,
		debugDump: false,
	},
	'terminal-steering': {
		useTools: true,
		useVision: false,
		includeModelIdentityHint: false,
		includeWorkspaceContext: true,
		debugDump: true,
	},
	'settings-resolver': {
		useTools: false,
		useVision: false,
		includeModelIdentityHint: false,
		includeWorkspaceContext: false,
		debugDump: false,
	},
	'prompt-categorizer': {
		useTools: false,
		useVision: false,
		includeModelIdentityHint: false,
		includeWorkspaceContext: false,
		debugDump: false,
	},
	'todo-tracker': {
		useTools: true,
		useVision: false,
		includeModelIdentityHint: false,
		includeWorkspaceContext: true,
		debugDump: true,
	},
	'git-branch-name': {
		useTools: false,
		useVision: false,
		includeModelIdentityHint: false,
		includeWorkspaceContext: false,
		debugDump: false,
	},
	'git-commit-message': {
		useTools: false,
		useVision: false,
		includeModelIdentityHint: false,
		includeWorkspaceContext: true,
		debugDump: true,
	},
	'rename-suggestions': {
		useTools: false,
		useVision: false,
		includeModelIdentityHint: false,
		includeWorkspaceContext: true,
		debugDump: true,
	},
	background: {
		useTools: false,
		useVision: false,
		includeModelIdentityHint: false,
		includeWorkspaceContext: true,
		debugDump: true,
	},
	unknown: {
		useTools: false,
		useVision: false,
		includeModelIdentityHint: true,
		includeWorkspaceContext: true,
		debugDump: true,
	},
};

export function getRequestPolicy(kind: RequestKind): RequestPolicy {
	return policies[kind];
}
