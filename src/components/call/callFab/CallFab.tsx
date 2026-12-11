import * as React from 'react';
import { ReactComponent as PhoneIcon } from '../../../resources/img/icons/call.svg';
import './callFab.scss';

export type CallFabKind = 'answer' | 'hangup' | 'neutral';

export interface CallFabProps
	extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
	/**
	 * `answer` = the handset (yes, let in, call); `hangup` = turned down (no);
	 * `neutral` = a control beside them that decides nothing (mute, back to
	 * the call), on the quiet surface; give it its own `icon`.
	 */
	kind: CallFabKind;
	/** The accessible name and tooltip. The button shows the icon only. */
	label: string;
	/** `large` (56px) for the ringing call; default 44px for cards. */
	size?: 'compact' | 'large';
	/** Another icon in place of the handset (the video camera to answer video). */
	icon?: React.ReactNode;
	/** A decision is on its way: clicks are ignored, focus stays. */
	busy?: boolean;
}

/**
 * The one round handset button of every call decision (FE#2926, Frank,
 * 11 Dec 2026): answer, let in, knock again = the handset on the scheme's
 * ink; decline, stop waiting = the handset turned down on the error
 * container. No text links for a call decision anywhere.
 */
export const CallFab = React.forwardRef<HTMLButtonElement, CallFabProps>(
	(
		{
			kind,
			label,
			size = 'compact',
			icon,
			busy = false,
			className,
			onClick,
			...rest
		},
		ref
	) => (
		<button
			{...rest}
			ref={ref}
			type="button"
			aria-label={label}
			title={label}
			aria-disabled={busy || undefined}
			className={[
				'call-fab-button',
				`call-fab-button--${kind}`,
				size === 'large' ? 'call-fab-button--large' : '',
				className ?? ''
			]
				.filter(Boolean)
				.join(' ')}
			onClick={(event) => {
				if (busy) return;
				onClick?.(event);
			}}
		>
			{icon ?? <PhoneIcon aria-hidden="true" focusable="false" />}
		</button>
	)
);
CallFab.displayName = 'CallFab';
