import * as React from 'react';
import { useEffect, useState } from 'react';
import { Box } from '@mui/material';
import { AgencyDataInterface } from '../../../globalState/interfaces';
import { apiGetAgenciesByTenant, FETCH_ERRORS } from '../../../api';
import { InputField, InputFieldItem } from '../../inputField/InputField';
import '../../agencySelection/agencySelection.styles';
import '../profile.styles';
import { Text } from '../../text/Text';
import { Headline } from '../../headline/Headline';
import { Button, BUTTON_TYPES } from '../../button/Button';
import { useTranslation } from 'react-i18next';
import { AgencyRadioSelect } from '../../agencyRadioSelect/AgencyRadioSelect';
import { VALID_POSTCODE_LENGTH } from '../../agencySelection/agencySelectionHelpers';
import { sortKnownAgenciesFirst } from '../../../utils/sortKnownAgenciesFirst';

export interface AdditionalAgencySelectionProps {
	onAgencyChange: Function;
	onPostcodeChange: Function;
	selectedTopicId: number;
	/** Prefill for the postcode input - user can still change it. */
	initialPostcode?: string;
	/** Agencies the asker already talks to; listed first with a badge. */
	knownAgencyIds?: number[];
}

/** The outcome of one search: the centres on offer, or `null` if it failed. */
interface SearchAnswer {
	key: string;
	agencies: AgencyDataInterface[] | null;
}

export const AdditionalAgencySelection = (
	props: AdditionalAgencySelectionProps
) => {
	const { t: translate } = useTranslation(['common', 'agencies']);
	const [answer, setAnswer] = useState<SearchAnswer | null>(null);
	const [attempt, setAttempt] = useState(0);
	const [selectedPostcode, setSelectedPostcode] = useState(
		props.initialPostcode ?? ''
	);
	const [selectedAgency, setSelectedAgency] =
		useState<AgencyDataInterface | null>(null);

	const validPostcode = () =>
		selectedPostcode?.length === VALID_POSTCODE_LENGTH;

	/* An answer counts only for the postcode and topic it was asked for: a
	   late one for the topic picked before must not fill this topic's list
	   (ORISO-Frontend#3066). */
	const searchKey = validPostcode()
		? `${selectedPostcode}|${props.selectedTopicId}|${attempt}`
		: null;
	const currentAnswer = answer?.key === searchKey ? answer : null;
	const proposedAgencies = currentAnswer?.agencies;
	const searchFailed = currentAnswer?.agencies === null;

	/* The proposals are scoped to postcode + topic, so an agency picked before
	   the change may not serve the new pair at all. Keeping it would submit the
	   enquiry to a counselling centre that never offered the topic
	   (ORISO-Frontend#1143), so only a selection that is still on offer counts. */
	const offeredAgency =
		proposedAgencies?.find((agency) => agency.id === selectedAgency?.id) ??
		null;

	useEffect(() => {
		if (offeredAgency) {
			props.onAgencyChange({
				...offeredAgency,
				postcode: selectedPostcode
			});
			props.onPostcodeChange(selectedPostcode);
		} else {
			props.onAgencyChange(null);
			props.onPostcodeChange(null);
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [offeredAgency, selectedPostcode]);

	useEffect(() => {
		if (searchKey === null) {
			setSelectedAgency(null);
			return;
		}
		let superseded = false;
		const accept = (agencies: AgencyDataInterface[] | null) => {
			if (superseded) return;
			setAnswer({ key: searchKey, agencies });
			if (agencies) {
				setSelectedAgency((current) =>
					current && agencies.some((a) => a.id === current.id)
						? current
						: (agencies[0] ?? null)
				);
			}
		};
		apiGetAgenciesByTenant(selectedPostcode, props.selectedTopicId).then(
			(agencies) =>
				accept(sortKnownAgenciesFirst(agencies, props.knownAgencyIds)),
			(error: Error) =>
				accept(error?.message === FETCH_ERRORS.EMPTY ? [] : null)
		);
		return () => {
			superseded = true;
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [searchKey]);

	const postcodeInputItem: InputFieldItem = {
		name: 'postcode',
		class: 'asker__registration__postcodeInput',
		id: 'postcode',
		type: 'number',
		label: translate('registration.agencySelection.postcode.label'),
		content: selectedPostcode,
		maxLength: VALID_POSTCODE_LENGTH,
		pattern: '^[0-9]+$'
	};

	const handlePostcodeInput = (e) => {
		setSelectedPostcode(e.target.value);
	};

	const introItemsTranslations = [
		'registration.agencySelection.intro.point1',
		'registration.agencySelection.intro.point2',
		'registration.agencySelection.intro.point3'
	];

	return (
		<div className="agencySelection">
			<>
				<Headline
					semanticLevel="5"
					text={translate('registration.agencySelection.headline')}
				/>
				<div className="agencySelection__intro">
					<Text
						text={translate(
							'registration.agencySelection.intro.overline'
						)}
						type="standard"
					/>
					<div className="agencySelection__intro__content">
						<Text
							text={translate(
								'registration.agencySelection.intro.subline'
							)}
							type="standard"
						/>
						<ul>
							{introItemsTranslations.map(
								(introItemTranslation, i) => (
									<li key={i}>
										<Text
											text={translate(
												introItemTranslation
											)}
											type="standard"
										/>
									</li>
								)
							)}
						</ul>
					</div>
				</div>

				<InputField
					item={postcodeInputItem}
					inputHandle={(e) => handlePostcodeInput(e)}
				/>
				{validPostcode() && (
					<div
						className="agencySelection__proposedAgencies"
						aria-busy={!currentAnswer}
					>
						<h3>
							{translate(
								'registration.agencySelection.title.start'
							)}{' '}
							{selectedPostcode}
							{translate(
								'registration.agencySelection.title.end'
							)}
						</h3>
						{/* An empty list says no centre serves the topic here
						    (ORISO-Frontend#1655), the same as no list. */}
						{proposedAgencies?.length ? (
							proposedAgencies.map(
								(proposedAgency: AgencyDataInterface) => (
									<div key={`agency-${proposedAgency.id}`}>
										{props.knownAgencyIds?.includes(
											proposedAgency.id
										) && (
											<Text
												text={translate(
													'profile.data.register.agencyKnownBadge'
												)}
												type="infoLargeAlternative"
											/>
										)}
										<AgencyRadioSelect
											agency={proposedAgency}
											checkedValue={
												offeredAgency?.id.toString() ||
												''
											}
											showTooltipAbove={true}
											onChange={(agency) => {
												setSelectedAgency(agency);
											}}
										/>
									</div>
								)
							)
						) : proposedAgencies ? (
							<Text
								text={translate(
									'registration.agencySelection.noAgencies'
								)}
								type="infoLargeAlternative"
							/>
						) : null}
						{/* In place, not as the error pop-up: that one lies
						    under this dialog and its backdrop. */}
						{searchFailed && (
							<Box
								role="alert"
								sx={{
									display: 'grid',
									gap: 2,
									justifyItems: 'start'
								}}
							>
								<Text
									text={translate(
										'registration.agencySelection.loadError'
									)}
									type="infoLargeAlternative"
								/>
								<Button
									item={{
										label: translate(
											'registration.agencySelection.loadErrorRetry'
										),
										type: BUTTON_TYPES.SECONDARY
									}}
									buttonHandle={() =>
										setAttempt((count) => count + 1)
									}
								/>
							</Box>
						)}
					</div>
				)}
			</>
		</div>
	);
};
