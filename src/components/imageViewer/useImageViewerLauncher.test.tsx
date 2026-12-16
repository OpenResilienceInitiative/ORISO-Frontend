// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { galleryItem, imageGalleryAttributes } from './imageGallery';
import { useImageViewerLauncher } from './useImageViewerLauncher';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

const first = galleryItem({
	src: 'blob:first',
	title: 'first.png',
	fileName: 'first.png'
});
const second = galleryItem({
	src: 'blob:second',
	title: 'second.png',
	fileName: 'second.png'
});

const Timeline = ({ showSecond = true }: { showSecond?: boolean }) => {
	const { open, viewer } = useImageViewerLauncher();
	return (
		<div className="session__content">
			{[first, ...(showSecond ? [second] : [])].map((item) => (
				<button
					key={item.id}
					type="button"
					aria-label={`open ${item.title}`}
					onClick={(event) => open(event.currentTarget, item)}
					{...imageGalleryAttributes(item)}
				/>
			))}
			{viewer}
		</div>
	);
};

afterEach(cleanup);

describe('useImageViewerLauncher', () => {
	it('opens on the clicked image with the timeline as its gallery', () => {
		render(<Timeline />);
		fireEvent.click(
			screen.getByRole('button', { name: 'open second.png' })
		);
		expect(screen.getByRole('dialog', { name: 'second.png' })).toBeTruthy();
		expect(screen.getByText('attachments.viewer.position')).toBeTruthy();
	});

	it('withholds a shown image as soon as its message leaves the timeline', async () => {
		const { rerender } = render(<Timeline />);
		fireEvent.click(
			screen.getByRole('button', { name: 'open second.png' })
		);
		expect(screen.getByRole('img', { name: 'second.png' })).toBeTruthy();

		rerender(<Timeline showSecond={false} />);
		// The MutationObserver reports asynchronously.
		await act(async () => {
			await Promise.resolve();
		});
		expect(screen.queryByRole('img', { name: 'second.png' })).toBeNull();
		expect(screen.getByRole('status').textContent).toBe(
			'attachments.viewer.unavailable'
		);
		expect(screen.queryByRole('link')).toBeNull();
	});
});

describe('galleryItem', () => {
	it('keys two images of one message apart by their source', () => {
		expect(first.id).not.toBe(second.id);
		expect(first.downloadHref).toBe('blob:first');
	});
});
