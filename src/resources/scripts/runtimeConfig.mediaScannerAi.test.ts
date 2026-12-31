// @vitest-environment oriso-jsdom
/**
 * #2976: the AI image check runs on its own scanner path. The deployment
 * (Helm) names it; an empty value means it is not deployed, and the client
 * must then fail closed rather than guess a URL.
 */
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

const loadConfig = async (config: Record<string, string | undefined>) => {
	(window as any).__ORISO_RUNTIME_CONFIG__ = config;
	vi.resetModules();
	return import('./runtimeConfig');
};

describe('AI media scanner runtime config (#2976)', () => {
	beforeEach(() => {
		delete (window as any).__ORISO_RUNTIME_CONFIG__;
	});

	it('is empty when nothing is configured, never inferred from the host', async () => {
		const { getMediaScannerAiUrl, getMediaScannerAiVerdictUrl } =
			await loadConfig({});

		expect(getMediaScannerAiUrl()).toBe('');
		expect(getMediaScannerAiVerdictUrl()).toBe('');
	});

	it('reads the VITE_ keys Helm renders, without trailing slashes', async () => {
		const { getMediaScannerAiUrl, getMediaScannerAiVerdictUrl } =
			await loadConfig({
				VITE_MEDIA_SCANNER_AI_URL:
					'https://app.example.test/_media_ai/_matrix/media_proxy/unstable/',
				VITE_MEDIA_SCANNER_AI_VERDICT_URL:
					'https://app.example.test/_media_ai/verdict//'
			});

		expect(getMediaScannerAiUrl()).toBe(
			'https://app.example.test/_media_ai/_matrix/media_proxy/unstable'
		);
		expect(getMediaScannerAiVerdictUrl()).toBe(
			'https://app.example.test/_media_ai/verdict'
		);
	});

	it('accepts the REACT_APP_ aliases the entrypoint writes', async () => {
		const { getMediaScannerAiUrl, getMediaScannerAiVerdictUrl } =
			await loadConfig({
				REACT_APP_MEDIA_SCANNER_AI_URL:
					'https://app.example.test/_media_ai/_matrix/media_proxy/unstable',
				REACT_APP_MEDIA_SCANNER_AI_VERDICT_URL:
					'https://app.example.test/_media_ai/verdict'
			});

		expect(getMediaScannerAiUrl()).toBe(
			'https://app.example.test/_media_ai/_matrix/media_proxy/unstable'
		);
		expect(getMediaScannerAiVerdictUrl()).toBe(
			'https://app.example.test/_media_ai/verdict'
		);
	});

	it('keeps the virus-only scanner separate from the AI path', async () => {
		const { getMediaScannerUrl, getMediaScannerAiUrl } = await loadConfig({
			VITE_MEDIA_SCANNER_URL:
				'https://app.example.test/_matrix/media_proxy/unstable'
		});

		expect(getMediaScannerUrl()).toBe(
			'https://app.example.test/_matrix/media_proxy/unstable'
		);
		expect(getMediaScannerAiUrl()).toBe('');
	});
});
