import * as React from 'react';
import { useLayoutEffect, useRef } from 'react';
import phoneFrame from '../../resources/img/practice/phone-frame.png';
import './practicePreview.styles.scss';

export interface PhoneFrameProps {
	/** Accessible name of the phone, e.g. whose screen it shows. */
	label: string;
	/** Marks the demo control of the current step (`practicePreview` CSS). */
	hint?: string;
	children: React.ReactNode;
}

/** Logical width of the demo phone; the views lay out as on a 320 px phone. */
const LOGICAL_WIDTH = 320;

/**
 * A demo phone (P0 Übungen). Everything on its screen can be tapped, but the
 * screen only ever holds props-only views with invented data, so a tap
 * changes the demo and nothing else. As a second fence the phone never lets
 * a link navigate or a form submit.
 *
 * The frame is the Admin theme builder's phone, so both apps show the same
 * device. The screen is its own containing block (`transform`), which keeps
 * `position: fixed` surfaces inside the phone instead of the app window.
 */
export const PhoneFrame = ({ label, hint, children }: PhoneFrameProps) => {
	const screenRef = useRef<HTMLDivElement>(null);

	// The phone follows the window height (CSS); its screen content scales
	// with it, so the dialog fits without scrolling.
	useLayoutEffect(() => {
		const screen = screenRef.current;
		if (!screen || typeof ResizeObserver === 'undefined') return undefined;
		const apply = () => {
			const width = screen.getBoundingClientRect().width;
			if (width > 0) {
				screen.parentElement?.style.setProperty(
					'--practice-phone-scale',
					String(width / LOGICAL_WIDTH)
				);
			}
		};
		apply();
		const observer = new ResizeObserver(apply);
		observer.observe(screen);
		return () => observer.disconnect();
	}, []);

	const stopNavigation = (event: React.MouseEvent) => {
		const target = event.target;
		if (target instanceof Element && target.closest('a[href]')) {
			event.preventDefault();
		}
	};

	return (
		<figure
			className="practicePhone"
			role="group"
			aria-label={label}
			data-testid="practice-phone"
		>
			<div
				ref={screenRef}
				className="practicePhone__screen"
				data-hint={hint}
				onClickCapture={stopNavigation}
				onSubmitCapture={(event) => event.preventDefault()}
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
