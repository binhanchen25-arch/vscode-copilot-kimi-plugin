import type { KimiRequest } from '../types';

export class KimiHttpError extends Error {
	constructor(
		readonly status: number,
		readonly body: string,
		readonly request: KimiRequest,
	) {
		super(`Kimi API 错误 (HTTP ${status}): ${body}`);
	}
}

export async function createHttpError(response: Response, request: KimiRequest): Promise<KimiHttpError> {
	const body = await response.text();
	return new KimiHttpError(response.status, body.slice(0, 4000), request);
}

export function toUserFacingError(error: unknown): Error {
	if (error instanceof Error) {
		return error;
	}
	return new Error(String(error));
}
