/**
 * The owner's open colleague offer as a pennant beside the topic tag
 * (Frank, 2026-12-01: "so ein Banner … neben Schulden hängen", and where it
 * gets tight an understandable button whose hover says what is meant).
 *
 * Same shape as the appointment and team-chat pennants (FE#2494). An open
 * offer hangs dashed, like an appointment request nobody answered yet; a
 * declined one solid. The word shows on desktop; on the phone, or beside
 * other pennants, only the bubble stays and the tooltip / accessible name
 * carries the whole sentence.
 *
 * Only the case owner gets the data (`openOffer` is on the owner's own
 * status), so the advice seeker never sees it; it is no chat message.
 */
import * as React from 'react';
import clsx from 'clsx';
import { useTranslation } from 'react-i18next';
import '../sessionsList/timeline/appointmentPennant.styles.scss';
import { ReactComponent as HandoverGlyph } from '../../resources/img/icons/case-handover/case-handover.svg';
import type { CaseHandoverOfferIndicator } from './useCaseHandoverOfferIndicator';

export interface CaseHandoverOfferPennantProps {
	'indicator': CaseHandoverOfferIndicator;
	'onOpen': () => void;
	'data-cy'?: string;
}

export const CaseHandoverOfferPennant = ({
	indicator,
	onOpen,
	'data-cy': dataCy = 'session-header-handover-offer'
}: CaseHandoverOfferPennantProps) => {
	const { t } = useTranslation();
	const declined = indicator.kind === 'declined';
	const label = t(
		declined
			? 'caseHandover.offer.pennant.declined'
			: indicator.status === 'PENDING_CLIENT_CONSENT'
				? 'caseHandover.offer.pennant.awaitingClient'
				: 'caseHandover.offer.pennant.pending'
	);
	const name = indicator.recipientName;
	const detail = t(
		declined
			? name
				? 'caseHandover.offer.pennant.declinedBy'
				: 'caseHandover.offer.pennant.declinedNoName'
			: indicator.status === 'PENDING_CLIENT_CONSENT'
				? name
					? 'caseHandover.offer.pennant.awaitingClientFor'
					: 'caseHandover.offer.pennant.awaitingClientNoName'
				: name
					? 'caseHandover.offer.pennant.pendingFor'
					: 'caseHandover.offer.pennant.pendingNoName',
		{ name }
	);
	const description = `${detail} ${t(
		declined
			? 'caseHandover.offer.pennant.declinedHint'
			: 'caseHandover.offer.pennant.pendingHint'
	)} ${t('caseHandover.offer.pennant.staffOnly')}`;
	return (
		<span className="roomAppointmentPennants roomHandoverPennant">
			<button
				type="button"
				className={clsx(
					'appointmentPennant',
					'appointmentPennant--handover',
					!declined && 'appointmentPennant--requested',
					declined && 'appointmentPennant--handoverDeclined'
				)}
				aria-label={description}
				title={description}
				onClick={onOpen}
				data-cy={dataCy}
				data-handover-kind={indicator.kind}
			>
				<span className="appointmentPennant__bubble" aria-hidden>
					<HandoverGlyph focusable="false" />
				</span>
				<span className="appointmentPennant__label" aria-hidden>
					<span className="appointmentPennant__text">{label}</span>
				</span>
			</button>
		</span>
	);
};
