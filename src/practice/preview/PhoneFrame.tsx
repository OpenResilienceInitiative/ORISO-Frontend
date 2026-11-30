import * as React from 'react';
import { useCallback } from 'react';
import phoneFrame from '../../resources/img/practice/phone-frame.png';
import './practicePreview.styles.scss';

export interface PhoneFrameProps {
	/** Accessible name of the phone, e.g. whose screen it shows. */
	label: string;
	/**
	 * CSS selectors of the only controls on the screen that react. Every other
	 * click and key press inside the phone is swallowed before it reaches the
	 * component, so a real view shown here can do nothing but the demo step.
	 */
	allow: readonly string[];
	children: React.ReactNode;
}

const ACTIVATION_KEYS = new Set(['Enter', ' ', 'Spacebar']);

/**
 * The phone the practice preview draws "the other side" in (P0 Übungen). The
 * frame is the Admin theme builder's phone, so both apps show the same device.
 * The screen is its own containing block (`transform`), which keeps the call
 * surfaces' `position: fixed` inside the phone instead of the app window.
 */
export const PhoneFrame = ({ label, allow, children }: PhoneFrameProps) => {
	const isAllowed = useCallback(
		(target: EventTarget | null) =>
			target instanceof Element &&
			allow.some((selector) => target.closest(selector) !== null),
		[allow]
	);

	const guardClick = (event: React.SyntheticEvent) => {
		if (isAllowed(event.target)) return;
		event.preventDefault();
		event.stopPropagation();
	};

	const guardKey = (event: React.KeyboardEvent) => {
		if (!ACTIVATION_KEYS.has(event.key) || isAllowed(event.target)) return;
		event.preventDefault();
		event.stopPropagation();
	};

	return (
		<figure
			className="practicePhone"
			role="group"
			aria-label={label}
			data-testid="practice-phone"
		>
			<div
				className="practicePhone__screen"
				onClickCapture={guardClick}
				onPointerDownCapture={guardClick}
				onSubmitCapture={guardClick}
				onKeyDownCapture={guardKey}
			>
				<div className="practicePhone__viewport">{children}</div>
			</div>
			<img
				className="practicePhone__frame"
				src={phoneFrame}
				alt=""
				aria-hidden="true"
			/>
		</figure>
	);
};
