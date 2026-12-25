import * as React from 'react';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { QrCodeShareDialog } from './QrCodeShareDialog';
import { CopyLinkField } from './CopyLinkField';

/**
 * A link as a QR code (Frank, 2 Dec 2026): explanation, the code black on
 * white in every mode, PNG download, print and the same copy row the profile
 * card shows. Built on `M3Dialog`; full-screen on phones.
 */
const texts = {
	title: 'QR-Code zu Ihrem Kontakt-Link',
	description:
		'Ratsuchende scannen den Code mit der Handykamera und registrieren sich direkt bei Ihnen – zum Beispiel auf einem Flyer, Aushang oder einer Visitenkarte.',
	imageAlt: 'QR-Code zu Ihrem Kontakt-Link',
	linkLabel: 'Ihr Kontakt-Link',
	copy: 'Kopieren',
	copied: 'Kopiert',
	copyAriaLabel: 'Kontakt-Link in Zwischenablage kopieren',
	download: 'Als PNG herunterladen',
	print: 'Drucken',
	done: 'Fertig',
	close: 'Schließen'
};

const URL = 'https://dev.oriso.org/registration?cid=kim-beispiel';

const meta = {
	title: 'Components/Dialog/QrCodeShareDialog',
	component: QrCodeShareDialog,
	args: {
		open: true,
		url: URL,
		filename: 'qr-code-kontaktlink',
		texts,
		onClose: fn(),
		onCopy: fn(() => Promise.resolve()),
		onPrint: fn()
	}
} satisfies Meta<typeof QrCodeShareDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const checkDialog: Story['play'] = async ({ args }) => {
	const body = within(document.body);
	const dialog = await body.findByRole('dialog', { name: texts.title });
	const image = await within(dialog).findByRole('img', {
		name: texts.imageAlt
	});
	await waitFor(() => expect(image).toBeVisible());
	// Scanner contrast: the code sits on white in light and dark mode.
	await expect(getComputedStyle(image).backgroundColor).toBe(
		'rgb(255, 255, 255)'
	);
	await expect(
		within(dialog).getByRole('link', { name: texts.download })
	).toHaveAttribute('download', 'qr-code-kontaktlink.png');
	await userEvent.click(
		within(dialog).getByRole('button', { name: texts.print })
	);
	await expect(args.onPrint).toHaveBeenCalled();
	await userEvent.click(
		within(dialog).getByRole('button', { name: texts.copyAriaLabel })
	);
	await expect(args.onCopy).toHaveBeenCalledWith(URL);
	await waitFor(() =>
		expect(
			within(dialog).getByRole('button', { name: texts.copied })
		).toBeVisible()
	);
};

export const Light: Story = { play: checkDialog };

export const Dark: Story = {
	globals: { scheme: 'dark' },
	play: checkDialog
};

export const Phone390FullScreen: Story = {
	args: { fullScreen: true },
	globals: { viewport: { value: 'phone390' } },
	play: async () => {
		const dialog = await within(document.body).findByRole('dialog', {
			name: texts.title
		});
		await expect(
			dialog
				.closest('.m3Dialog')
				?.classList.contains('m3Dialog--fullScreen')
		).toBe(true);
	}
};

const CopyRowStage = () => {
	const [copies, setCopies] = useState(0);
	return (
		<div style={{ maxWidth: 520, padding: 24 }}>
			<CopyLinkField
				url={URL}
				label={texts.linkLabel}
				copyLabel={texts.copy}
				copiedLabel={texts.copied}
				copyAriaLabel={texts.copyAriaLabel}
				onCopy={() => {
					setCopies((n) => n + 1);
					return Promise.resolve();
				}}
			/>
			<output data-testid="copies">{copies}</output>
		</div>
	);
};

/** The copy row on its own, as the profile card shows it. */
export const CopyRow: StoryObj<typeof CopyLinkField> = {
	render: () => <CopyRowStage />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole('button', { name: texts.copyAriaLabel })
		);
		await expect(canvas.getByTestId('copies')).toHaveTextContent('1');
		await expect(
			canvas.getByRole('button', { name: texts.copied })
		).toBeVisible();
	}
};
