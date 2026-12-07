// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';

import { ImageViewer, ImageViewerItem } from './ImageViewer';
import {
	collectImageGallery,
	imageGalleryAttributes,
	isGalleryItemCurrent
} from './imageGallery';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: Record<string, unknown>) =>
			options ? `${key}:${Object.values(options).join('/')}` : key
	})
}));

const items: ImageViewerItem[] = [
	{
		id: 'a',
		src: 'blob:a',
		title: 'first.png',
		fileName: 'first.png',
		downloadHref: 'blob:a'
	},
	{
		id: 'b',
		src: 'blob:b',
		title: 'second.png',
		fileName: 'second.png',
		downloadHref: 'blob:b'
	}
];

const Harness = ({
	start = 0,
	onClose = () => undefined,
	list = items
}: {
	start?: number;
	onClose?: () => void;
	list?: ImageViewerItem[];
}) => {
	const [open, setOpen] = React.useState(false);
	const [index, setIndex] = React.useState(start);
	return (
		<>
			<button type="button" onClick={() => setOpen(true)}>
				preview
			</button>
			<ImageViewer
				open={open}
				items={list}
				index={index}
				onIndexChange={setIndex}
				onClose={() => {
					setOpen(false);
					onClose();
				}}
			/>
		</>
	);
};

const openViewer = (props: React.ComponentProps<typeof Harness> = {}) => {
	render(<Harness {...props} />);
	const trigger = screen.getByRole('button', { name: 'preview' });
	trigger.focus();
	fireEvent.click(trigger);
	return trigger;
};

// jsdom has no PointerEvent; without it the coordinates of a swipe are lost.
class TestPointerEvent extends MouseEvent {
	pointerId: number;
	pointerType: string;
	constructor(type: string, init: PointerEventInit = {}) {
		super(type, init);
		this.pointerId = init.pointerId ?? 1;
		this.pointerType = init.pointerType ?? 'mouse';
	}
}
beforeAll(() => {
	if (typeof window.PointerEvent === 'undefined') {
		(window as { PointerEvent?: unknown }).PointerEvent = TestPointerEvent;
	}
});

afterEach(cleanup);

describe('ImageViewer', () => {
	it('opens as a named modal dialog and moves focus into it', () => {
		openViewer();
		const dialog = screen.getByRole('dialog', { name: 'first.png' });
		expect(dialog.getAttribute('aria-modal')).toBe('true');
		expect(screen.getByRole('img', { name: 'first.png' })).toBeTruthy();
		expect(document.activeElement).toBe(
			screen.getByRole('button', { name: 'attachments.viewer.close' })
		);
	});

	it('closes with Escape and returns focus to the preview', () => {
		const onClose = vi.fn();
		const trigger = openViewer({ onClose });
		fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
		expect(onClose).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole('dialog')).toBeNull();
		expect(document.activeElement).toBe(trigger);
	});

	it('closes with the close button', () => {
		const onClose = vi.fn();
		openViewer({ onClose });
		fireEvent.click(
			screen.getByRole('button', { name: 'attachments.viewer.close' })
		);
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it('closes on a tap on the scrim but not on the picture', () => {
		const onClose = vi.fn();
		openViewer({ onClose });
		fireEvent.click(screen.getByRole('img', { name: 'first.png' }));
		expect(onClose).not.toHaveBeenCalled();
		fireEvent.click(screen.getByTestId('image-viewer-stage'));
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it('keeps the download with the file name', () => {
		openViewer();
		const download = screen.getByRole('link', {
			name: 'attachments.download.aria:first.png'
		});
		expect(download.getAttribute('href')).toBe('blob:a');
		expect(download.getAttribute('download')).toBe('first.png');
	});

	it('steps through the images with the arrow keys and the buttons', () => {
		openViewer();
		const dialog = screen.getByRole('dialog');
		expect(
			screen.queryByRole('button', {
				name: 'attachments.viewer.previous'
			})
		).toBeNull();
		expect(
			screen.getByText('attachments.viewer.position:1/2')
		).toBeTruthy();

		fireEvent.keyDown(dialog, { key: 'ArrowRight' });
		expect(screen.getByRole('img', { name: 'second.png' })).toBeTruthy();
		expect(
			screen.getByText('attachments.viewer.position:2/2')
		).toBeTruthy();
		// The last image goes no further.
		fireEvent.keyDown(dialog, { key: 'ArrowRight' });
		expect(screen.getByRole('img', { name: 'second.png' })).toBeTruthy();

		fireEvent.click(
			screen.getByRole('button', { name: 'attachments.viewer.previous' })
		);
		expect(screen.getByRole('img', { name: 'first.png' })).toBeTruthy();
	});

	it('shows no position or step buttons for a single image', () => {
		openViewer({ list: [items[0]] });
		expect(screen.queryByText(/attachments.viewer.position/)).toBeNull();
		expect(
			screen.queryByRole('button', { name: 'attachments.viewer.next' })
		).toBeNull();
	});

	it('toggles zoom from the keyboard-reachable zoom button', () => {
		openViewer();
		fireEvent.click(
			screen.getByRole('button', { name: 'attachments.viewer.zoomIn' })
		);
		expect(
			screen.getByRole('button', { name: 'attachments.viewer.zoomOut' })
		).toBeTruthy();
		expect(
			screen.getByRole('img', { name: 'first.png' }).style.transform
		).toContain('scale(2)');
	});

	it('closes on a swipe down at rest', () => {
		const onClose = vi.fn();
		openViewer({ onClose });
		const stage = screen.getByTestId('image-viewer-stage');
		fireEvent.pointerDown(stage, {
			pointerId: 1,
			pointerType: 'touch',
			clientX: 100,
			clientY: 100
		});
		fireEvent.pointerMove(stage, {
			pointerId: 1,
			pointerType: 'touch',
			clientX: 100,
			clientY: 260
		});
		fireEvent.pointerUp(stage, {
			pointerId: 1,
			pointerType: 'touch',
			clientX: 100,
			clientY: 260
		});
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it('shows a withheld image as a notice without picture or download', () => {
		openViewer({
			list: [{ ...items[0], withheld: { label: 'Withheld by check' } }]
		});
		expect(screen.getByRole('status').textContent).toBe(
			'Withheld by check'
		);
		expect(screen.queryByRole('img')).toBeNull();
		expect(screen.queryByRole('link')).toBeNull();
	});
});

describe('ImageViewer review fixes', () => {
	const press = (
		target: Element,
		type: 'pointerDown' | 'pointerMove' | 'pointerUp',
		clientY = 100
	) =>
		fireEvent[type](target, {
			pointerId: 1,
			pointerType: 'mouse',
			button: 0,
			clientX: 100,
			clientY
		});

	it('does not close when a drag starts on the picture and ends on the scrim', () => {
		const onClose = vi.fn();
		openViewer({ onClose });
		const image = screen.getByRole('img', { name: 'first.png' });
		const stage = screen.getByTestId('image-viewer-stage');
		press(image, 'pointerDown');
		press(stage, 'pointerUp');
		fireEvent.click(stage);
		expect(onClose).not.toHaveBeenCalled();
	});

	it('leaves presses on the step buttons to the buttons', () => {
		const onClose = vi.fn();
		openViewer({ onClose });
		const next = screen.getByRole('button', {
			name: 'attachments.viewer.next'
		});
		press(next, 'pointerDown');
		press(next, 'pointerUp');
		fireEvent.click(next);
		expect(onClose).not.toHaveBeenCalled();
		expect(screen.getByRole('img', { name: 'second.png' })).toBeTruthy();
	});

	it('keeps presses and keys inside the viewer from reaching the message around it', () => {
		const onPointerDown = vi.fn();
		const onKeyDown = vi.fn();
		render(
			// eslint-disable-next-line jsx-a11y/no-static-element-interactions
			<div onPointerDown={onPointerDown} onKeyDown={onKeyDown}>
				<ImageViewer
					open
					items={items}
					index={0}
					onIndexChange={() => undefined}
					onClose={() => undefined}
				/>
			</div>
		);
		press(screen.getByRole('img', { name: 'first.png' }), 'pointerDown');
		fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowRight' });
		expect(onPointerDown).not.toHaveBeenCalled();
		expect(onKeyDown).not.toHaveBeenCalled();
	});

	it('returns focus to the given element even when nothing had focus at opening', () => {
		const target = document.createElement('button');
		document.body.append(target);
		const { rerender } = render(
			<ImageViewer
				open
				items={items}
				index={0}
				onIndexChange={() => undefined}
				onClose={() => undefined}
				returnFocusTo={target}
			/>
		);
		rerender(
			<ImageViewer
				open={false}
				items={items}
				index={0}
				onIndexChange={() => undefined}
				onClose={() => undefined}
				returnFocusTo={target}
			/>
		);
		expect(document.activeElement).toBe(target);
		target.remove();
	});

	it('zooms with a two-finger pinch and does not close when the fingers lift', () => {
		const onClose = vi.fn();
		openViewer({ onClose });
		const stage = screen.getByTestId('image-viewer-stage');
		const touch = (
			type: 'pointerDown' | 'pointerMove' | 'pointerUp',
			pointerId: number,
			clientX: number,
			clientY = 300
		) =>
			fireEvent[type](stage, {
				pointerId,
				pointerType: 'touch',
				clientX,
				clientY
			});
		touch('pointerDown', 1, 150);
		touch('pointerDown', 2, 250);
		touch('pointerMove', 2, 350);
		expect(
			screen.getByRole('img', { name: 'first.png' }).style.transform
		).toContain('scale(2)');
		touch('pointerUp', 2, 350);
		// The remaining finger moving down is a pan, never a swipe to close.
		touch('pointerMove', 1, 150, 500);
		touch('pointerUp', 1, 150, 500);
		expect(onClose).not.toHaveBeenCalled();
	});

	it('drops a drag still in progress when the image changes', () => {
		openViewer();
		fireEvent.click(
			screen.getByRole('button', { name: 'attachments.viewer.zoomIn' })
		);
		const stage = screen.getByTestId('image-viewer-stage');
		press(screen.getByRole('img', { name: 'first.png' }), 'pointerDown');
		fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowRight' });
		press(stage, 'pointerMove', 400);
		expect(
			screen.getByRole('img', { name: 'second.png' }).style.transform
		).toBe('translate(0px, 0px) scale(1)');
	});

	it('opens the next image unzoomed', () => {
		openViewer({ start: 1 });
		fireEvent.click(
			screen.getByRole('button', { name: 'attachments.viewer.zoomIn' })
		);
		fireEvent.click(
			screen.getByRole('button', { name: 'attachments.viewer.previous' })
		);
		expect(
			screen.getByRole('img', { name: 'first.png' }).style.transform
		).toContain('scale(1)');
	});

	it('says so when a borrowed source has gone away', () => {
		openViewer();
		fireEvent.error(screen.getByRole('img', { name: 'first.png' }));
		expect(screen.getByRole('status').textContent).toBe(
			'attachments.viewer.unavailable'
		);
		expect(screen.queryByRole('link')).toBeNull();
	});
});

describe('collectImageGallery', () => {
	const preview = (item: ImageViewerItem) => {
		const button = document.createElement('button');
		Object.entries(imageGalleryAttributes(item)).forEach(([key, value]) =>
			button.setAttribute(key, value)
		);
		return button;
	};

	it('walks only the images of the trigger’s own timeline, in order', () => {
		const main = document.createElement('div');
		main.className = 'session__content';
		const side = document.createElement('div');
		side.className = 'sidePanel__timeline';
		const [first, second] = items.map(preview);
		main.append(first, second);
		side.append(preview({ ...items[0], id: 'side', src: 'blob:side' }));
		document.body.append(main, side);

		const gallery = collectImageGallery(second);
		expect(gallery.index).toBe(1);
		expect(gallery.items.map((item) => item.src)).toEqual([
			'blob:a',
			'blob:b'
		]);
		expect(gallery.items[1]).toMatchObject({
			title: 'second.png',
			fileName: 'second.png',
			downloadHref: 'blob:b'
		});

		main.remove();
		side.remove();
	});

	it('takes only the opened image outside a known timeline', () => {
		const loose = preview(items[0]);
		const other = preview(items[1]);
		document.body.append(loose, other);
		expect(collectImageGallery(loose).items.map((item) => item.id)).toEqual(
			['blob:a']
		);
		expect(isGalleryItemCurrent(items[1])).toBe(true);
		other.remove();
		expect(isGalleryItemCurrent(items[1])).toBe(false);
		loose.remove();
	});
});
