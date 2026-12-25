import * as React from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import PersonRemoveOutlinedIcon from '@mui/icons-material/PersonRemoveOutlined';
import type { CallGuest } from './callGuests';

export interface CallShareGuestsProps {
	/** The guests in the call now (`callGuestsOf`). */
	guests: readonly CallGuest[];
	/** Rejects when the server removed nobody; the row then says so. */
	onRemove: (guest: CallGuest) => Promise<void>;
}

type Status =
	| { kind: 'removed'; name: string }
	| { kind: 'failed'; name: string }
	| null;

/**
 * The guests of the running call inside the share surface, each with
 * "Entfernen" (#1052, UserService#1487): the counsellor takes a guest's
 * access to this call back. Removing asks once, in place: the surface is a
 * popover over a live call, so no second dialog opens on top of it.
 *
 * Nothing is drawn while the call has no guests and nothing to report.
 */
export const CallShareGuests = ({ guests, onRemove }: CallShareGuestsProps) => {
	const { t } = useTranslation();
	const id = useId();
	const [asking, setAsking] = useState<string | null>(null);
	const [removing, setRemoving] = useState<string | null>(null);
	const [status, setStatus] = useState<Status>(null);
	// Opened by a click on "Entfernen": the answer is next, also by keyboard.
	const confirmButton = useRef<HTMLButtonElement>(null);
	useEffect(() => {
		if (asking) confirmButton.current?.focus();
	}, [asking]);
	/*
	 * Closing the question takes the focused buttons away. Focus goes back
	 * to that guest's "Entfernen" after "Abbrechen" or a failure, and to
	 * the status line after a removal: that guest's row is about to go.
	 */
	/*
	 * The guest left while the question was open (review of #3057): the
	 * question goes with the row and must not come back if they return.
	 */
	const askingGone =
		asking !== null &&
		!guests.some((guest) => guest.matrixUserId === asking);
	if (askingGone && removing !== asking) setAsking(null);
	const rowButtons = useRef(new Map<string, HTMLButtonElement>());
	const statusLine = useRef<HTMLOutputElement>(null);
	const focusNext = useRef<{ row: string } | 'status' | null>(null);
	useEffect(() => {
		const next = focusNext.current;
		if (!next || asking) return;
		focusNext.current = null;
		if (next === 'status') statusLine.current?.focus();
		else (rowButtons.current.get(next.row) ?? statusLine.current)?.focus();
	});

	if (guests.length === 0 && !status) return null;

	const nameOf = (guest: CallGuest) =>
		guest.name ?? t('calls.share.guests.unnamed');

	const remove = async (guest: CallGuest) => {
		if (removing) return;
		const name = nameOf(guest);
		setRemoving(guest.matrixUserId);
		setStatus(null);
		try {
			await onRemove(guest);
			focusNext.current = 'status';
			setStatus({ kind: 'removed', name });
		} catch {
			focusNext.current = { row: guest.matrixUserId };
			setStatus({ kind: 'failed', name });
		} finally {
			setRemoving(null);
			setAsking(null);
		}
	};

	return (
		<section
			className="callShare__section"
			aria-labelledby={`${id}-guests`}
			data-testid="call-share-guests"
		>
			<p id={`${id}-guests`} className="callShare__sectionLabel">
				{t('calls.share.guests.label')}
			</p>
			<ul className="callShare__guests">
				{guests.map((guest) => {
					const name = nameOf(guest);
					const busy = removing === guest.matrixUserId;
					return (
						<li
							className="callShare__guest"
							key={guest.matrixUserId}
						>
							{asking === guest.matrixUserId ? (
								<fieldset className="callShare__guestConfirm">
									<legend className="callShare__guestQuestion">
										{t('calls.share.guests.confirm', {
											name
										})}
									</legend>
									<p className="callShare__toggleDescription">
										{t('calls.share.guests.confirmHint')}
									</p>
									<div className="callShare__guestActions">
										<button
											type="button"
											className="callShare__tonal"
											disabled={busy}
											onClick={() => {
												focusNext.current = {
													row: guest.matrixUserId
												};
												setAsking(null);
											}}
										>
											{t('calls.share.guests.cancel')}
										</button>
										<button
											type="button"
											className="callShare__tonal callShare__tonal--danger"
											disabled={busy}
											ref={confirmButton}
											onClick={() => remove(guest)}
										>
											{t(
												busy
													? 'calls.share.guests.removing'
													: 'calls.share.guests.remove'
											)}
										</button>
									</div>
								</fieldset>
							) : (
								<>
									<span className="callShare__guestName">
										{name}
									</span>
									<button
										type="button"
										className="callShare__guestRemove"
										ref={(node) => {
											if (node)
												rowButtons.current.set(
													guest.matrixUserId,
													node
												);
											else
												rowButtons.current.delete(
													guest.matrixUserId
												);
										}}
										aria-label={t(
											'calls.share.guests.removeNamed',
											{ name }
										)}
										disabled={!!removing}
										onClick={() => {
											setStatus(null);
											setAsking(guest.matrixUserId);
										}}
									>
										<PersonRemoveOutlinedIcon aria-hidden />
										<span>
											{t('calls.share.guests.remove')}
										</span>
									</button>
								</>
							)}
						</li>
					);
				})}
			</ul>
			<output
				className="callShare__status"
				ref={statusLine}
				tabIndex={-1}
			>
				{status
					? t(
							status.kind === 'removed'
								? 'calls.share.guests.removed'
								: 'calls.share.guests.failed',
							{ name: status.name }
						)
					: ''}
			</output>
		</section>
	);
};
