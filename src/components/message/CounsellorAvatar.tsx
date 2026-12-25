import * as React from 'react';
import { useEffect, useState } from 'react';
import { renderAvatarSvg } from '../../utils/pseudonymGenerator';
import type { AvatarChoice } from '../../utils/avatarChoice';
import {
	COUNSELLOR_AVATAR_FILL,
	COUNSELLOR_AVATAR_INK
} from '../../utils/avatarColours';
import {
	type CounsellorNameParts,
	counsellorInitials
} from '../../utils/counsellorAvatar';

export interface CounsellorAvatarProps extends CounsellorNameParts {
	choice: Exclude<AvatarChoice, { kind: 'animal' }>;
	/** Outer diameter in px. */
	size?: number;
	/** Accessible name; omitted → decorative, because a name is already visible. */
	label?: string;
}

/**
 * The counsellor's CHOSEN avatar (#1047): the monochrome motif they picked, or
 * their initials — always on the Träger's configured brand colour, taken raw
 * (`utils/avatarColours.ts`): never a colour hash and never the per-mode
 * `--m3-primary`, so dark mode and contrast cannot change it.
 *
 * Counsellors who never chose render here too, as initials (Frank,
 * 2026-12-01): callers pass `counsellorChoiceOf(...)` /
 * `personAvatarChoiceOf(..., true)`. Only advice seekers get the derived animal.
 */
export const CounsellorAvatar: React.FC<CounsellorAvatarProps> = ({
	choice,
	displayName,
	firstName,
	lastName,
	username,
	size = 32,
	label
}) => {
	const motifFile = choice.kind === 'motif' ? choice.file : null;
	const [motifHtml, setMotifHtml] = useState<string | null>(null);

	useEffect(() => {
		let canceled = false;
		setMotifHtml(null);
		if (!motifFile) {
			return undefined;
		}
		renderAvatarSvg({
			file: motifFile,
			bg: COUNSELLOR_AVATAR_FILL,
			// SVG fill attributes cannot hold var(): the artwork takes the
			// span's colour below.
			iconColor: 'currentColor'
		})
			.then((html) => {
				if (!canceled) {
					setMotifHtml(html);
				}
			})
			// A motif that will not load must not blank the avatar: staying at
			// null renders the initials underneath instead.
			.catch(() => {
				if (!canceled) {
					setMotifHtml(null);
				}
			});

		return () => {
			canceled = true;
		};
	}, [motifFile]);

	const initials = counsellorInitials({
		displayName,
		firstName,
		lastName,
		username
	});
	const glyphSize = Math.round(size * 0.6);

	return (
		<span
			data-testid="counsellor-avatar"
			data-avatar-kind={motifHtml ? 'ICON' : 'INITIALS'}
			data-avatar-id={
				motifHtml
					? motifFile?.replace(/\.svg$/i, '').toLowerCase()
					: undefined
			}
			role={label ? 'img' : undefined}
			aria-label={label || undefined}
			aria-hidden={label ? undefined : true}
			style={{
				display: 'inline-flex',
				alignItems: 'center',
				justifyContent: 'center',
				width: size,
				height: size,
				borderRadius: '50%',
				// The raw brand pair, final in every mode (Frank, 2026-12-01).
				background: COUNSELLOR_AVATAR_FILL,
				color: COUNSELLOR_AVATAR_INK,
				fontSize: Math.round(size * 0.4),
				fontWeight: 600,
				lineHeight: 1,
				boxSizing: 'border-box',
				flexShrink: 0,
				overflow: 'hidden'
			}}
		>
			{motifHtml ? (
				<span
					style={{
						width: glyphSize,
						height: glyphSize,
						display: 'flex',
						// The motif is recoloured to `currentColor`: the ink above.
						color: 'inherit'
					}}
					aria-hidden="true"
					dangerouslySetInnerHTML={{ __html: motifHtml }}
				/>
			) : (
				initials
			)}
		</span>
	);
};
