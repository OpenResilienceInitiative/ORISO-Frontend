import * as React from 'react';
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import QrCode2OutlinedIcon from '@mui/icons-material/QrCode2Outlined';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { CopyLinkField } from './CopyLinkField';
import './qrCodeShareDialog.styles.scss';

/** Already-translated texts; this component never calls `t`. */
export interface QrCodeShareDialogTexts {
	title: string;
	description: string;
	/** Accessible name of the QR image. */
	imageAlt: string;
	/** Accessible name of the read-only link field. */
	linkLabel: string;
	copy: string;
	copied: string;
	copyAriaLabel: string;
	download: string;
	print: string;
	done: string;
	close: string;
}

export interface QrCodeShareDialogProps {
	open: boolean;
	onClose: () => void;
	url: string;
	/** File name of the PNG, without extension. */
	filename: string;
	texts: QrCodeShareDialogTexts;
	/** Copies the link; resolves when done. The caller confirms (snackbar). */
	onCopy: (url: string) => Promise<void>;
	/** M3 full-screen dialog on phones (`useResponsive().untilL`). */
	fullScreen?: boolean;
	/** Replaces `window.print` of the print frame (tests and stories). */
	onPrint?: (qrDataUrl: string) => void;
}

/** Scanner-safe: always dark modules on white, in light and dark mode. */
const QR_OPTIONS = {
	errorCorrectionLevel: 'M' as const,
	margin: 2,
	width: 480,
	color: { dark: '#000000', light: '#ffffff' }
};

/**
 * Prints only the code, the title and the link, in a frame of its own, so the
 * app around the dialog does not end up on the paper.
 */
export const printQrCode = (qrDataUrl: string, title: string, url: string) => {
	const frame = document.createElement('iframe');
	frame.setAttribute('aria-hidden', 'true');
	frame.style.position = 'fixed';
	frame.style.width = '0';
	frame.style.height = '0';
	frame.style.border = '0';
	document.body.appendChild(frame);
	const doc = frame.contentDocument;
	if (!doc || !frame.contentWindow) {
		frame.remove();
		return;
	}
	doc.title = title;
	const wrapper = doc.createElement('div');
	wrapper.style.cssText =
		'font-family:sans-serif;text-align:center;padding:48px 24px';
	const heading = doc.createElement('h1');
	heading.style.cssText = 'font-size:22px;font-weight:500;margin:0 0 24px';
	heading.textContent = title;
	const image = doc.createElement('img');
	image.style.cssText = 'width:320px;height:320px';
	image.alt = '';
	const link = doc.createElement('p');
	link.style.cssText = 'font-size:14px;word-break:break-all;margin-top:16px';
	link.textContent = url;
	wrapper.append(heading, image, link);
	doc.body.appendChild(wrapper);
	const print = () => {
		frame.contentWindow?.focus();
		frame.contentWindow?.print();
		// Some browsers return from print() before the dialog closes.
		window.setTimeout(() => frame.remove(), 60_000);
	};
	image.onload = print;
	image.src = qrDataUrl;
};

/**
 * A link as a QR code, with copy, download (PNG) and print (#2734, profile
 * contact link). Built on `M3Dialog`; the link row is the same `CopyLinkField`
 * the profile card shows, so the two never drift apart.
 */
export const QrCodeShareDialog = ({
	open,
	onClose,
	url,
	filename,
	texts,
	onCopy,
	fullScreen = false,
	onPrint
}: QrCodeShareDialogProps) => {
	const [qr, setQr] = useState('');

	useEffect(() => {
		if (!open) return;
		let current = true;
		QRCode.toDataURL(url, QR_OPTIONS)
			.then((dataUrl) => {
				if (current) setQr(dataUrl);
			})
			.catch(() => {
				if (current) setQr('');
			});
		return () => {
			current = false;
		};
	}, [open, url]);

	return (
		<M3Dialog
			open={open}
			onClose={onClose}
			fullScreen={fullScreen}
			width={480}
			closeLabel={texts.close}
			icon={<QrCode2OutlinedIcon />}
			title={texts.title}
			description={texts.description}
			className="qrCodeShareDialog"
			data-testid="qr-code-share-dialog"
			actions={[{ label: texts.done, onClick: onClose, primary: true }]}
		>
			<div className="qrCodeShareDialog__code">
				{qr ? (
					<img
						src={qr}
						alt={texts.imageAlt}
						width={224}
						height={224}
						data-testid="qr-code-share-dialog-image"
					/>
				) : (
					<span className="qrCodeShareDialog__placeholder" />
				)}
			</div>
			<div className="qrCodeShareDialog__fileActions">
				<a
					className="qrCodeShareDialog__fileAction"
					href={qr || undefined}
					download={`${filename}.png`}
					aria-disabled={!qr || undefined}
				>
					<FileDownloadOutlinedIcon aria-hidden="true" />
					{texts.download}
				</a>
				<button
					type="button"
					className="qrCodeShareDialog__fileAction"
					disabled={!qr}
					onClick={() =>
						onPrint
							? onPrint(qr)
							: printQrCode(qr, texts.title, url)
					}
				>
					<PrintOutlinedIcon aria-hidden="true" />
					{texts.print}
				</button>
			</div>
			<CopyLinkField
				url={url}
				label={texts.linkLabel}
				copyLabel={texts.copy}
				copiedLabel={texts.copied}
				copyAriaLabel={texts.copyAriaLabel}
				onCopy={onCopy}
			/>
		</M3Dialog>
	);
};
