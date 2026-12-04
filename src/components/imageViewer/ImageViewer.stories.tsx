import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { ImageViewer, ImageViewerItem } from './ImageViewer';
import { AttachmentCard } from '../message/AttachmentCard';
import { collectImageGallery, imageGalleryAttributes } from './imageGallery';
import {
	desktop1440Globals,
	phone390Globals,
	tablet820Globals
} from '../message/messageStoryShell';

/** A self-contained picture, so the story needs no network. */
const picture = (label: string, from: string, to: string, ratio = 4 / 3) => {
	const width = 1200;
	const height = Math.round(width / ratio);
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><text x="50%" y="50%" fill="#fff" font-family="sans-serif" font-size="72" text-anchor="middle" dominant-baseline="middle">${label}</text></svg>`;
	return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

const ITEMS: ImageViewerItem[] = [
	{
		id: '1',
		src: picture('image.png', '#a5000a', '#3b0005'),
		title: 'image.png',
		fileName: 'image.png'
	},
	{
		id: '2',
		src: picture('Whiteboard', '#00639b', '#001d32', 3 / 4),
		title: 'whiteboard-session-notes.jpg',
		fileName: 'whiteboard-session-notes.jpg'
	},
	{
		id: '3',
		src: picture('Screenshot', '#386a20', '#0c2000', 16 / 9),
		title: 'screenshot.png',
		fileName: 'screenshot.png'
	}
].map((item) => ({ ...item, downloadHref: item.src }));

/** The viewer opened from a preview, as the chat does it. */
const Controlled = ({
	items = ITEMS,
	start = 0,
	initiallyOpen = true
}: {
	items?: ImageViewerItem[];
	start?: number;
	initiallyOpen?: boolean;
}) => {
	const [open, setOpen] = React.useState(initiallyOpen);
	const [index, setIndex] = React.useState(start);
	return (
		<>
			<button type="button" onClick={() => setOpen(true)}>
				Open viewer
			</button>
			<ImageViewer
				open={open}
				items={items}
				index={index}
				onIndexChange={setIndex}
				onClose={() => setOpen(false)}
			/>
		</>
	);
};

/** Three attachment cards in one chat timeline, each opening the viewer. */
const ChatTimeline = () => {
	const [viewer, setViewer] = React.useState<{
		items: ImageViewerItem[];
		index: number;
	} | null>(null);
	return (
		<div
			className="session__content"
			style={{ display: 'grid', gap: 16, padding: 16, maxWidth: 432 }}
		>
			{ITEMS.map((item) => (
				<AttachmentCard
					key={item.id}
					action={{
						kind: 'download',
						href: item.src,
						fileName: item.fileName
					}}
					fileName={item.title}
					meta="PNG | 63 KB"
					actionLabel={`Download ${item.title}`}
					preview={
						<span className="attachmentCard__preview">
							<img src={item.src} alt={item.title} />
						</span>
					}
					previewAction={{
						label: `Open ${item.title} full screen`,
						attributes: imageGalleryAttributes(item),
						onOpen: (trigger) =>
							setViewer(collectImageGallery(trigger))
					}}
				/>
			))}
			{viewer && (
				<ImageViewer
					open
					items={viewer.items}
					index={viewer.index}
					onIndexChange={(index) => setViewer({ ...viewer, index })}
					onClose={() => setViewer(null)}
				/>
			)}
		</div>
	);
};

const meta = {
	title: 'Components/Chat/ImageViewer',
	component: Controlled,
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				component:
					'Full-screen viewer (lightbox) for image attachments in every chat type: mail counselling, live chat, group chats and the supervision side room.\n\n' +
					'- Opens from the image preview of an `AttachmentCard`; the info row below stays the download link.\n' +
					'- Closes with Escape, the ✕, a tap on the dark scrim or a swipe down; focus starts on the ✕ and returns to the preview.\n' +
					'- Arrow keys, the side buttons or a sideways swipe step through the images of the same timeline (`.session__content` / `.sidePanel__timeline`) that already show a preview.\n' +
					'- Pinch, double click or the zoom button zoom in; a zoomed image pans by dragging.\n' +
					'- The viewer only borrows the preview URL. A decrypted (E2EE) object URL stays owned by `MessageAttachment`, which revokes it when the message unmounts — the inline preview keeps showing it after the viewer closes.\n' +
					'- `withheld` is the slot for the upload image screening: the image is replaced by a notice and offers no download.\n\n' +
					'Built on MUI `Modal`, the primitive under `M3Dialog`, because a lightbox has none of the dialog anatomy (sheet, title, text buttons).'
			}
		}
	}
} satisfies Meta<typeof Controlled>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Opened on the first of three images. */
export const Gallery: Story = {
	args: { initiallyOpen: true },
	play: async () => {
		const body = within(document.body);
		const dialog = await body.findByRole('dialog', { name: 'image.png' });
		await waitFor(() =>
			expect(document.activeElement).toBe(
				within(dialog).getByRole('button', { name: /close|schließen/i })
			)
		);
		await userEvent.keyboard('{ArrowRight}');
		await expect(
			await body.findByRole('dialog', {
				name: 'whiteboard-session-notes.jpg'
			})
		).toBeInTheDocument();
	}
};

export const GalleryPhone: Story = {
	...Gallery,
	globals: phone390Globals
};

export const GalleryTablet: Story = {
	...Gallery,
	globals: tablet820Globals
};

/** One image: no position and no step buttons. */
export const SingleImage: Story = {
	args: { items: [ITEMS[0]] }
};

/**
 * The slot for the upload image screening (designed separately): a withheld
 * image shows a notice instead of the picture and offers no download.
 */
export const Withheld: Story = {
	args: {
		items: [
			{
				...ITEMS[0],
				withheld: {
					label: 'This image is hidden until the image check is done.'
				}
			}
		]
	}
};

/** From the chat: click a preview, step on, close, and focus is back. */
export const FromChatTimeline: Story = {
	render: () => <ChatTimeline />,
	globals: desktop1440Globals,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const preview = canvas.getByRole('button', {
			name: 'Open whiteboard-session-notes.jpg full screen'
		});
		await userEvent.click(preview);
		const body = within(document.body);
		await body.findByRole('dialog', {
			name: 'whiteboard-session-notes.jpg'
		});
		await userEvent.keyboard('{ArrowRight}');
		await body.findByRole('dialog', { name: 'screenshot.png' });
		await userEvent.keyboard('{Escape}');
		await waitFor(() => expect(body.queryByRole('dialog')).toBeNull());
		await waitFor(() => expect(document.activeElement).toBe(preview));
		// The info row is still the download.
		await expect(
			canvas.getByRole('link', {
				name: 'Download whiteboard-session-notes.jpg'
			})
		).toHaveAttribute('download', 'whiteboard-session-notes.jpg');
	}
};

export const FromChatTimelinePhone: Story = {
	render: () => <ChatTimeline />,
	globals: phone390Globals
};

export const FromChatTimelineTablet: Story = {
	render: () => <ChatTimeline />,
	globals: tablet820Globals
};
