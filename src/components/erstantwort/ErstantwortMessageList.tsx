import * as React from 'react';
import { useEffect, useRef, useState } from 'react';
import {
	CarimatMessageBubble,
	CarimatMessageFrame
} from '../carimat/CarimatMessageFrame';
import { TypingDots } from '../pseudonym/BotMessageAnimation';
import { prefersReducedMotion } from '../transition/prefersReducedMotion';
import {
	isComposerBusy,
	isTimelineAtBottom,
	shouldFollowNewMessage
} from '../messageSubmitInterface/timelineFollow';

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
	/* The count belongs to one sequence. A new beat or motion setting starts
	   a new sequence from 0: adjusted while rendering, as React recommends,
	   instead of resetting state from inside an effect. A message joining an
	   answer that is still arriving does not: the bubbles already shown stay
	   mounted (an opened FAQ stays open) and only the new one enters
	   (#2838 review). */
	const sequence = `${staggerMs}:${instant}`;
	const [shown, setShown] = useState({ sequence, count: 0 });
	if (shown.sequence !== sequence) {
		setShown({ sequence, count: 0 });
	}
	const revealed = instant
		? total
		: shown.sequence === sequence
			? Math.min(shown.count, total)
			: 0;
	/* Where a later message picks up: read by the timer effect below, which
	   runs after this one in the same commit. */
	const revealedRef = useRef(revealed);
	useEffect(() => {
		revealedRef.current = revealed;
	});

	/* Stashed in a ref so a fresh callback identity from the caller does not
	   restart the sequence from message zero. */
	const onFirstRevealRef = useRef(onFirstReveal);
	useEffect(() => {
		onFirstRevealRef.current = onFirstReveal;
	}, [onFirstReveal]);
	const firstRevealFired = useRef(false);

	useEffect(() => {
		if (instant) return undefined;
		const start = revealedRef.current;
		const timers = Array.from(
			{ length: Math.max(0, total - start) },
			(_, step) =>
				window.setTimeout(
					() =>
						setShown((current) =>
							current.sequence === sequence
								? {
										sequence,
										count: Math.max(
											current.count,
											start + step + 1
										)
									}
								: current
						),
					staggerMs * (step + 1)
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

/* The last bubble grows out of the dots in 260 ms (ErstantwortSequence.styles);
   keep following a little longer than that once every message is shown. */
const FOLLOW_SETTLE_MS = 400;

/**
 * While an answer is arriving, its bubbles open one after the other below the
 * fold. A reader who rests at the bottom and is not writing is carried along,
 * the same rule as a new chat message (`shouldFollowNewMessage`); a reader who
 * scrolled up or is typing keeps their place (#2838 review).
 */
const useFollowArrivingAnswer = (
	rootRef: React.RefObject<HTMLDivElement | null>,
	following: boolean
) => {
	useEffect(() => {
		const root = rootRef.current;
		const timeline = root?.closest<HTMLElement>(
			'#session-scroll-container'
		);
		if (
			!following ||
			!root ||
			!timeline ||
			typeof ResizeObserver === 'undefined'
		) {
			return undefined;
		}
		let lastHeight: number | null = null;
		const observer = new ResizeObserver((entries) => {
			const height = entries[entries.length - 1]?.contentRect.height ?? 0;
			const growth = lastHeight === null ? 0 : height - lastHeight;
			lastHeight = height;
			if (growth <= 0 || !root.isConnected) return;
			const composer =
				timeline
					.closest('.session')
					?.querySelector('.textarea__wrapper-send-message') ?? null;
			const follow = shouldFollowNewMessage({
				isOwnMessage: false,
				atBottom: isTimelineAtBottom({
					scrollTop: timeline.scrollTop,
					scrollHeight: timeline.scrollHeight - growth,
					clientHeight: timeline.clientHeight
				}),
				isComposing: isComposerBusy(composer, document.activeElement)
			});
			if (follow) timeline.scrollTo(0, timeline.scrollHeight);
		});
		observer.observe(root);
		return () => {
			window.setTimeout(() => observer.disconnect(), FOLLOW_SETTLE_MS);
		};
	}, [rootRef, following]);
};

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
}) => {
	const rootRef = useRef<HTMLDivElement>(null);
	useFollowArrivingAnswer(rootRef, animate && revealed < messages.length);
	return (
		<div
			ref={rootRef}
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
};
