import * as React from 'react';
import clsx from 'clsx';
import {
	cardRem,
	SESSION_CARD_GEOMETRY,
	SessionCardGeometry,
	sessionCardBodyHeightCss,
	sessionCardShapeOutside
} from './sessionCardGeometry';
import { useReservedTrailingWidth } from './useReservedTrailingWidth';
import './sessionCardBody.styles.scss';

export interface SessionCardBodyProps {
	/** Drawn level with the name; the preview flows around it. */
	avatar: React.ReactNode;
	name: React.ReactNode;
	/** Clamped to `previewLines` lines with an ellipsis. */
	preview?: React.ReactNode;
	/** Takes the preview's place (case handover, Figma 115). */
	action?: React.ReactNode;
	/** Marks on the last line, ending under the menu pill (Mail …). */
	trailing?: React.ReactNode;
	geometry?: SessionCardGeometry;
}

/**
 * The session card body under its chip row: owns the geometry, the list item fills the slots.
 * Storybook: https://dev.oriso.org/storybook-frontend/?path=/story/components-session-list-sessioncardbody--all-previews
 */
export const SessionCardBody = ({
	avatar,
	name,
	preview,
	action,
	trailing,
	geometry = SESSION_CARD_GEOMETRY
}: SessionCardBodyProps) => {
	const { bodyRef, trailingRef } = useReservedTrailingWidth();
	// Line boxes are rem (they follow Profil → Anzeige → Textgröße), the
	// avatar, insets and clearances stay px: in a narrow list column the
	// preview keeps its width instead of being pushed into one word a line.
	const style = {
		'--card-avatar': `${geometry.avatar}px`,
		'--card-avatar-width': `${geometry.avatarWidth ?? geometry.avatar}px`,
		'--card-gap': `${geometry.gap}px`,
		'--card-name-line': cardRem(geometry.nameLine),
		'--card-preview-line': cardRem(geometry.previewLine),
		'--card-preview-lines': geometry.previewLines,
		'--card-inset': `${geometry.inset}px`,
		'--card-mark': cardRem(geometry.mark),
		'--card-trailing-clearance': `${geometry.trailingClearance}px`,
		'--card-name-clearance': `${geometry.nameClearance}px`,
		'--card-body': sessionCardBodyHeightCss(geometry)
	} as React.CSSProperties;

	// FE#2182: with nothing under the name yet, the name is centred on the avatar.
	const nameOnly = !preview && !action;

	return (
		<div
			className={clsx('sessionCard', nameOnly && 'sessionCard--nameOnly')}
			ref={bodyRef}
			style={style}
		>
			<div className="sessionCard__name">{name}</div>
			<div className="sessionCard__flow">
				<div className="sessionCard__flowInner">
					<div
						className="sessionCard__avatar"
						style={{
							shapeOutside: sessionCardShapeOutside(geometry)
						}}
					>
						{avatar}
					</div>
					<div className="sessionCard__spacer" aria-hidden="true" />
					<div className="sessionCard__reserve" aria-hidden="true" />
					<div className="sessionCard__preview">{preview}</div>
				</div>
			</div>
			{action && <div className="sessionCard__action">{action}</div>}
			<div className="sessionCard__trailing" ref={trailingRef}>
				{trailing}
			</div>
		</div>
	);
};
