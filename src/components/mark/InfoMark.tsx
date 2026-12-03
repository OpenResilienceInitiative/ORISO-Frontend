import * as React from 'react';
import clsx from 'clsx';
import './infoMark.styles.scss';

export type InfoMarkTone = 'neutral' | 'supervision';

interface InfoMarkProps {
	/** What the mark means; read as its name and shown on hover. */
	label: string;
	tone?: InfoMarkTone;
	testId?: string;
	className?: string;
	/** The glyph; it is decoration, the label names it. */
	children: React.ReactNode;
}

/**
 * ADR-023: a round mark that only informs. It never looks clickable (default
 * cursor, no hover change of its own); its tooltip says what it means. A mark
 * that does something is a `<button>` instead.
 */
export const InfoMark = ({
	label,
	tone = 'neutral',
	testId,
	className,
	children,
	...rest
}: InfoMarkProps & Omit<React.HTMLAttributes<HTMLSpanElement>, 'onClick'>) => (
	<span
		{...rest}
		className={clsx('infoMark', `infoMark--${tone}`, className)}
		// An <img> cannot hold the inline SVG glyph; the span is a named image.
		// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
		role="img"
		aria-label={label}
		title={label}
		data-testid={testId}
	>
		{children}
	</span>
);
