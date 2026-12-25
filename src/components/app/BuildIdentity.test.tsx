// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { BuildIdentity } from './BuildIdentity';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

afterEach(() => {
	cleanup();
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
});

describe('BuildIdentity', () => {
	it('keeps the release and full build commit in the footer', () => {
		vi.stubEnv('REACT_APP_PLATFORM_VERSION', 'v2.0.6');
		vi.stubEnv('REACT_APP_BUILD_COMMIT', 'a'.repeat(40));
		const { container, rerender } = render(<BuildIdentity />);
		expect(
			container.querySelector('p.stageLayout__platformVersion')
		).not.toBeNull();
		const label = screen.getByTestId('build-identity');
		expect(label.textContent).toBe('v2.0.6 - aaaaaaa');
		expect(label.getAttribute('data-build-commit')).toBe('a'.repeat(40));
		vi.stubEnv('REACT_APP_BUILD_COMMIT', 'b'.repeat(40));
		rerender(<BuildIdentity />);
		expect(label.textContent).toBe('v2.0.6 - bbbbbbb');
		expect(label.getAttribute('data-build-commit')).toBe('b'.repeat(40));
		expect(label.getAttribute('data-platform-version')).toBe('v2.0.6');
	});

	it('displays unknown rather than inventing a commit for a local build', () => {
		vi.stubEnv('REACT_APP_PLATFORM_VERSION', 'v2.0.6');
		vi.stubEnv('REACT_APP_BUILD_COMMIT', 'invalid');
		render(<BuildIdentity />);
		expect(screen.getByTestId('build-identity').textContent).toBe(
			'v2.0.6 - unknown'
		);
		expect(
			screen
				.getByTestId('build-identity')
				.getAttribute('data-build-commit')
		).toBe('');
	});

	it('preserves absence of an unconfigured footer label', () => {
		vi.stubEnv('REACT_APP_PLATFORM_VERSION', '');
		vi.stubEnv('REACT_APP_BUILD_COMMIT', '');
		render(<BuildIdentity />);
		expect(screen.queryByTestId('build-identity')).toBeNull();
	});

	it('still shows the build when the release is missing', () => {
		vi.stubEnv('REACT_APP_PLATFORM_VERSION', '');
		vi.stubEnv('REACT_APP_BUILD_COMMIT', 'a'.repeat(40));
		render(<BuildIdentity />);
		expect(screen.getByTestId('build-identity').textContent).toBe(
			'aaaaaaa'
		);
		expect(
			screen
				.getByTestId('build-identity')
				.getAttribute('data-platform-version')
		).toBe('');
	});
});
