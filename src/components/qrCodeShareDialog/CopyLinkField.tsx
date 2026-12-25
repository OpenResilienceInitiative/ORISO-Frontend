import * as React from 'react';
import { useEffect, useId, useState } from 'react';
import { Button } from '@mui/material';
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined';
import CheckOutlinedIcon from '@mui/icons-material/CheckOutlined';
import './copyLinkField.styles.scss';

export interface CopyLinkFieldProps {
	'url': string;
	/** Visible label above the link ("Ihr Kontakt-Link"). Already translated. */
	'label': string;
	'copyLabel': string;
	/** Shown on the button for a moment after a successful copy. */
	'copiedLabel': string;
	/** Accessible name of the copy button; must contain `copyLabel` (WCAG 2.5.3). */
	'copyAriaLabel'?: string;
	/** Copies the link; rejects when the browser refused. */
	'onCopy': (url: string) => Promise<void>;
	/** Further actions after "Kopieren", e.g. "QR-Code". */
	'children'?: React.ReactNode;
	'data-testid'?: string;
}

const COPIED_MS = 2500;

/**
 * A link people hand out, in one calm row: label, the full link (selectable,
 * wraps on narrow screens instead of being cut) and a "Kopieren" button that
 * says "Kopiert" for a moment. Same surface as `ProfileValueRow`.
 */
export const CopyLinkField = ({
	url,
	label,
	copyLabel,
	copiedLabel,
	copyAriaLabel,
	onCopy,
	children,
	'data-testid': testId
}: CopyLinkFieldProps) => {
	const labelId = useId();
	const [copied, setCopied] = useState(false);

	useEffect(() => {
		if (!copied) return;
		const timer = window.setTimeout(() => setCopied(false), COPIED_MS);
		return () => window.clearTimeout(timer);
	}, [copied]);

	const copy = async () => {
		try {
			await onCopy(url);
			setCopied(true);
		} catch {
			setCopied(false);
		}
	};

	return (
		<div className="copyLinkField" data-testid={testId}>
			<span className="copyLinkField__label" id={labelId}>
				{label}
			</span>
			<output
				className="copyLinkField__url"
				aria-labelledby={labelId}
				data-testid="copy-link-field-url"
			>
				{url}
			</output>
			<div className="copyLinkField__actions">
				<Button
					variant="outlined"
					className="copyLinkField__action"
					startIcon={
						copied ? (
							<CheckOutlinedIcon aria-hidden="true" />
						) : (
							<ContentCopyOutlinedIcon aria-hidden="true" />
						)
					}
					onClick={copy}
					aria-label={copied ? copiedLabel : copyAriaLabel}
				>
					{copied ? copiedLabel : copyLabel}
				</Button>
				{children}
			</div>
		</div>
	);
};
