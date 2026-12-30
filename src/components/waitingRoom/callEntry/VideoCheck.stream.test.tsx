// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { VideoCheck } from './VideoCheck';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { resolvedLanguage: 'de' }
	})
}));
vi.mock('../../pseudonym/AnimalAvatar', () => ({ AnimalAvatar: () => null }));

const avatar = { file: 'owl.svg', bg: '#eee', iconColor: '#333' } as never;
const stream = { id: 'live' } as unknown as MediaStream;

const view = (cameraOn: boolean) => (
	<VideoCheck
		name="eule_mika_4821"
		avatar={avatar}
		stream={stream}
		cameraOn={cameraOn}
		micOn
		micLevel={0}
		onToggleCamera={() => undefined}
		onToggleMic={() => undefined}
	/>
);

/**
 * Dev, Frank 2026-12-05: the preview stayed dark until the camera was
 * switched off and on. Whenever the video element appears, it gets the
 * stream and is told to play, without waiting for a prop to change.
 */
describe('VideoCheck preview', () => {
	afterEach(cleanup);

	it('attaches the stream and starts playback when the picture appears', () => {
		const play = vi
			.spyOn(HTMLMediaElement.prototype, 'play')
			.mockResolvedValue(undefined);
		const { container, rerender } = render(view(true));
		const first = container.querySelector('video')!;
		expect(first.srcObject).toBe(stream);
		expect(play).toHaveBeenCalled();

		rerender(view(false));
		expect(container.querySelector('video')).toBeNull();
		play.mockClear();
		rerender(view(true));
		expect(container.querySelector('video')!.srcObject).toBe(stream);
		expect(play).toHaveBeenCalled();
		play.mockRestore();
	});
});
