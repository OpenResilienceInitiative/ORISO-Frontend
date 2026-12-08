import * as React from 'react';
import {
	ComponentProps,
	FC,
	useContext,
	useEffect,
	useMemo,
	useState
} from 'react';
import { Alert, Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { RegistrationContext } from '../../../globalState';
import { apiAgencySelection } from '../../../api';
import {
	apiPostAgencyMatch,
	type AgencyMatch
} from '../../../api/apiPostAgencyMatch';
import { useAppConfig } from '../../../hooks/useAppConfig';
import { Loading } from '../../app/Loading';
import { textIn } from '../../journey/journeyModel';
import type { RegistrationStep } from '../registrationSteps';
import { registrationScreenTitleSx } from '../registrationDesign/registrationDesign';
import { AgencySelectionResults } from '../agencySelection/AgencySelectionResults';
import { isAgencyOffered } from '../agencySelection/agencySelectionState';
import { AGENCY_STEP } from './checkInPlan';
import { centreBoundDemographics } from './checkInSteps';
import { isCentreRefusedState } from './centreRefusal';
import { agencyMatchRequest, chosenLanguage } from './checkInRequest';
import { journeyStepsOf, shownSteps } from './stepConditions';
import { useAgenciesSpeaking } from './useAgenciesSpeaking';

type StepProps = ComponentProps<RegistrationStep['component']>;

/**
 * "Beratungsstelle wählen" of a check-in (ADR-040 decisions 9 to 12): the server offers the
 * centres of the topic whose criteria fit the answers so far; the chosen language narrows them by
 * their counsellors. Nothing fitting is never a dead end: the server then sends every centre of
 * the topic, and a language nobody speaks keeps them all, each with a note.
 */
export const MatchedAgencySelection: FC<StepProps> = ({
	journeyStep,
	onChange,
	onNextClick,
	nextStepUrl
}) => {
	const { t, i18n } = useTranslation();
	const settings = useAppConfig();
	const {
		registrationData,
		updateRegistrationData,
		availableSteps,
		checkInJourney,
		multipleTopics
	} = useContext(RegistrationContext);
	const centreRefused = isCentreRefusedState(useLocation().state);

	const staleRegistrationRef = registrationData?.registrationRef;
	useEffect(() => {
		if (staleRegistrationRef !== undefined) {
			updateRegistrationData?.({ registrationRef: undefined });
		}
	}, [staleRegistrationRef, updateRegistrationData]);

	const draft = useMemo(
		() => ({
			...registrationData,
			mainTopicId: registrationData?.mainTopic?.id,
			multipleTopics
		}),
		[registrationData, multipleTopics]
	);
	const before = useMemo(() => {
		const shown = shownSteps(availableSteps ?? [], draft);
		const at = shown.findIndex((step) => step.name === AGENCY_STEP);
		return shown
			.slice(0, at < 0 ? shown.length : at)
			.flatMap((step) => journeyStepsOf(step));
	}, [availableSteps, draft]);
	const request = useMemo(
		() => agencyMatchRequest(before, draft),
		[before, draft]
	);
	const requestKey = JSON.stringify(request);
	const [match, setMatch] = useState<{ key: string; result: AgencyMatch }>();

	useEffect(() => {
		if (request.topicId === undefined) return undefined;
		const abort = new AbortController();
		apiPostAgencyMatch(request, abort.signal)
			.catch(() =>
				// Matching unavailable: the topic's centres as the registration found them before.
				apiAgencySelection(
					{
						topicId: request.topicId,
						postcode: request.postcode,
						consultingType:
							settings.registration?.defaultConsultingTypeId ?? 1,
						fetchConsultingTypeDetails: true
					},
					abort.signal
				).then((agencies) => ({
					agencies: agencies ?? [],
					fallback: false
				}))
			)
			.catch(() => ({ agencies: [], fallback: false }))
			.then((result) => {
				if (!abort.signal.aborted)
					setMatch({ key: requestKey, result });
			});
		return () => abort.abort();
		// eslint-disable-next-line react-hooks/exhaustive-deps -- `requestKey` names the request
	}, [requestKey, settings.registration?.defaultConsultingTypeId]);

	const current = match?.key === requestKey ? match.result : undefined;
	const { agencies, matched: languageMatched } = useAgenciesSpeaking(
		current?.agencies,
		chosenLanguage(before, draft)
	);

	const chosenAgencyDropped =
		current !== undefined &&
		registrationData?.agency !== undefined &&
		!isAgencyOffered(registrationData.agency, agencies);
	useEffect(() => {
		if (chosenAgencyDropped) {
			updateRegistrationData?.({
				agency: undefined,
				...centreBoundDemographics(checkInJourney)
			});
		}
	}, [chosenAgencyDropped, updateRegistrationData, checkInJourney]);

	if (!current) {
		return (
			<Box sx={{ mt: '80px', display: 'flex', justifyContent: 'center' }}>
				<Loading />
			</Box>
		);
	}

	const title =
		textIn(journeyStep?.title, i18n.language || 'de') ||
		(agencies?.length === 1
			? t('registration.agency.consultantheadline')
			: t('registration.agency.headline'));
	const notes = [
		current.fallback && t('registration.agency.matching.fallback'),
		!languageMatched && t('registration.counsellingLanguage.noMatch')
	].filter((note): note is string => Boolean(note));

	return (
		<>
			<Typography
				component="h1"
				variant="h3"
				sx={registrationScreenTitleSx}
			>
				{title}
			</Typography>
			{centreRefused && (
				<Alert
					severity="warning"
					role="alert"
					sx={{ mt: 2 }}
					data-cy="agency-refused-note"
				>
					{t('registration.agency.matching.refused')}
				</Alert>
			)}
			{notes.map((note) => (
				<Alert
					key={note}
					severity="info"
					sx={{ mt: 2 }}
					data-cy="agency-matching-note"
				>
					{note}
				</Alert>
			))}
			<AgencySelectionResults
				onChange={onChange}
				nextStepUrl={nextStepUrl ?? ''}
				onNextClick={onNextClick}
				zipcode={request.postcode ?? ''}
				showResultHeadline={Boolean(request.postcode)}
				results={agencies}
				fallbackUrl={registrationData?.mainTopic?.fallbackUrl}
			/>
		</>
	);
};
