// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { QrCodeShareDialog } from './QrCodeShareDialog';

vi.mock('qrcode', () => ({
	default: { toDataURL: vi.fn(() => Promise.resolve('data:image/png;qr')) }
}));

const URL = 'https://beratung.example.org/registration?cid=team-2';
const texts = {
	title: 'QR title',
	description: 'QR description',
	imageAlt: 'QR image',
	linkLabel: 'Your contact link',
	copy: 'Copy',
	copied: 'Copied',
	copyAriaLabel: 'Copy contact link',
	download: 'Download as PNG',
	print: 'Print',
	done: 'Done',
	close: 'Close'
};

const mount = (
	props: Partial<React.ComponentProps<typeof QrCodeShareDialog>> = {}
) => {
	const onClose = vi.fn();
	const onCopy = vi.fn(() => Promise.resolve());
	const onPrint = vi.fn();
	render(
		<QrCodeShareDialog
			open
			onClose={onClose}
			url={URL}
			filename="qr-code-kontaktlink"
			texts={texts}
			onCopy={onCopy}
			onPrint={onPrint}
			{...props}
		/>
	);
	return { onClose, onCopy, onPrint };
};

afterEach(cleanup);

describe('QrCodeShareDialog', () => {
	it('shows the code, the explanation and the link', async () => {
		mount();

		expect(
			(await screen.findByRole('img', { name: 'QR image' })).getAttribute(
				'src'
			)
		).toBe('data:image/png;qr');
		const describedBy = screen
			.getByRole('dialog')
			.getAttribute('aria-describedby');
		expect(document.getElementById(String(describedBy))?.textContent).toBe(
			'QR description'
		);
		expect(screen.getByTestId('copy-link-field-url').textContent).toBe(URL);
	});

	it('downloads the code as a PNG with the given name', async () => {
		mount();
		await screen.findByRole('img', { name: 'QR image' });

		const download = screen.getByRole('link', { name: 'Download as PNG' });
		expect(download.getAttribute('href')).toBe('data:image/png;qr');
		expect(download.getAttribute('download')).toBe(
			'qr-code-kontaktlink.png'
		);
	});

	it('prints the code', async () => {
		const { onPrint } = mount();
		await screen.findByRole('img', { name: 'QR image' });

		fireEvent.click(screen.getByRole('button', { name: 'Print' }));

		expect(onPrint).toHaveBeenCalledWith('data:image/png;qr');
	});

	it('copies the link and says so on the button', async () => {
		const { onCopy } = mount();

		fireEvent.click(
			screen.getByRole('button', { name: 'Copy contact link' })
		);

		expect(onCopy).toHaveBeenCalledWith(URL);
		await waitFor(() =>
			expect(screen.getByRole('button', { name: 'Copied' })).toBeTruthy()
		);
	});

	it('closes with "Done"', () => {
		const { onClose } = mount();

		fireEvent.click(screen.getByRole('button', { name: 'Done' }));

		expect(onClose).toHaveBeenCalled();
	});
});
