export function safeStringify(value: unknown): string {
	try {
		return JSON.stringify(value);
	} catch {
		return JSON.stringify(String(value));
	}
}

export function safeStringifyPretty(value: unknown): string {
	try {
		return JSON.stringify(value, null, 2);
	} catch {
		return JSON.stringify(String(value), null, 2);
	}
}
