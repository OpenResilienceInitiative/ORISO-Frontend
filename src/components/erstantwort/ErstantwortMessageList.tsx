import * as React from 'react';
import { useEffect, useRef, useState } from 'react';
import {
	CarimatMessageBubble,
	CarimatMessageFrame
} from '../carimat/CarimatMessageFrame';
import { TypingDots } from '../pseudonym/BotMessageAnimation';
import { prefersReducedMotion } from '../transition/prefersReducedMotion';

/* Short beat between two messages. The old 1400 ms of typing dots before every
   bubble read as "slowly typing", not as an answer (Frank, 04.12.). */
export const ERSTANTWORT_STAGGER_MS = 450;

/**
 * How many of `total` messages are visible. With `skipAnimation`, or when the
 * person asked the system for reduced motion, every message is there from the
 * first render: no beat, no dots, nothing to wait for (WCAG 2.3.3).
 */
export const useStaggeredReveal = ({
	total,
	staggerMs,
	skipAnimation,
	onFirstReveal
}: {
	total: number;
	staggerMs: number;
	skipAnimation: boolean;
	onFirstReveal?: () => void;
}) => {
	const instant = skipAnimation || prefersReducedMotion();
	/* The count belongs to one sequence. A new `total`, beat or motion setting
	   starts a new sequence from 0: adjusted while rendering, as React
	   recommends, instead of resetting state from inside an effect. */
	const sequence = `${total}:${staggerMs}:${instant}`;
	const [shown, setShown] = useState({ sequence, count: 0 });
	if (shown.sequence !== sequence) {
		setShown({ sequence, count: 0 });
	}
	const revealed = instant
		? total
		: shown.sequence === sequence
			? shown.count
			: 0;

	/* Stashed in a ref so a fresh callback identity from the caller does not
	   restart the sequence from message zero. */
	const onFirstRevealRef = useRef(onFirstReveal);
	useEffect(() => {
		onFirstRevealRef.current = onFirstReveal;
	}, [onFirstReveal]);
	const firstRevealFired = useRef(false);

	useEffect(() => {
		if (instant) return undefined;
		firstRevealFired.current = false;
		const timers = Array.from({ length: total }, (_, index) =>
			window.setTimeout(
				() =>
					setShown((current) =>
						current.sequence === sequence
							? {
									sequence,
									count: Math.max(current.count, index + 1)
								}
							: current
					),
				staggerMs * (index + 1)
			)
		);
		return () => timers.forEach((timer) => window.clearTimeout(timer));
	}, [total, staggerMs, instant, sequence]);

	useEffect(() => {
		if (revealed < 1 || firstRevealFired.current) return;
		firstRevealFired.current = true;
		onFirstRevealRef.current?.();
	}, [revealed]);

	return { revealed, animate: !instant };
};

export interface ErstantwortListMessage {
	key: string;
	content: React.ReactNode;
}

/**
 * Every bubble of a first answer is its own Carimat message (Frank, 04.12.):
 * the welcome card and the e-mail card are two messages, each with the avatar;
 * only the first carries the name line. One polite live region around all of
 * them, so each new message is announced once.
 *
 * While messages are still coming, a short typing-dots bubble holds the next
 * spot and the next message grows out of it (Frank's pick "dots-morph"). The
 * dots are decoration: hidden from assistive technology, so the live region
 * announces messages, not "typing".
 */
export const ErstantwortMessageList = ({
	messages,
	revealed,
	animate,
	subtitle,
	testId
}: {
	messages: ErstantwortListMessage[];
	revealed: number;
	animate: boolean;
	subtitle: React.ReactNode;
	testId?: string;
}) => (
	<div
		className={`erstantwort${animate ? ' erstantwort--enter' : ''}`}
		aria-live="polite"
		data-testid={testId}
	>
		{messages.slice(0, revealed).map((message, index) => (
			<CarimatMessageFrame
				key={message.key}
				className="erstantwort__message"
				continued={index > 0}
				subtitle={subtitle}
			>
				{message.content}
			</CarimatMessageFrame>
		))}

		{animate && revealed < messages.length && (
			<CarimatMessageFrame
				className="erstantwort__message erstantwort__message--typing"
				continued={revealed > 0}
				subtitle={subtitle}
				aria-hidden="true"
				data-testid="erstantwort-typing"
			>
				<CarimatMessageBubble className="erstantwort__bubble erstantwort__bubble--typing">
					<TypingDots />
				</CarimatMessageBubble>
			</CarimatMessageFrame>
		)}
	</div>
);
