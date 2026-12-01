import * as React from 'react';
import clsx from 'clsx';
import type { CSSProperties } from 'react';

// A few cipher signs; each letter shows one briefly before it settles.
const SIGNS = '0123456789ABCDEFHKLMNPRSTXYZ#*+=';

const segmenter = 'Segmenter' in Intl ? new Intl.Segmenter() : null;
const graphemes = (value: string) =>
	segmenter
		? Array.from(segmenter.segment(value), ({ segment }) => segment)
		: Array.from(value);

/** Same word, same signs: pure, so a re-render never flickers. */
const signFor = (letter: string, index: number) =>
	SIGNS[((letter.codePointAt(0) ?? 0) * 7 + index * 13) % SIGNS.length];

/**
 * A step word over the heading or the button label (#2446). The original text
 * stays in place, only transparent, so the layout and the accessible name do
 * not change; this copy is decoration (`aria-hidden`). Mount it with the word
 * as `key`, so every new word decodes letter by letter from the start.
 */
export const LoginStepWord = ({
	text,
	quiet = false,
	lead = false
}: {
	text: string;
	/** Fades in as a whole, for the step counter in the button. */
	quiet?: boolean;
	/** The first word waits a moment: the button answers the press first. */
	lead?: boolean;
}) => (
	<span
		className={clsx(
			'loginStepWord',
			quiet && 'loginStepWord--quiet',
			lead && 'loginStepWord--lead'
		)}
		aria-hidden="true"
		data-cy="login-step-word"
	>
		{quiet
			? text
			: graphemes(text).map((letter, index) =>
					letter.trim() ? (
						<span
							key={index}
							data-sign={signFor(letter, index)}
							// SAFETY: React's style type has no slot for custom
							// properties; `--i` is the letter's plain index.
							style={{ '--i': index } as CSSProperties}
						>
							{letter}
						</span>
					) : (
						letter
					)
				)}
	</span>
);
