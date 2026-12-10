import * as React from 'react';
import {
	ComponentProps,
	FC,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState
} from 'react';
import {
	Accordion,
	AccordionDetails,
	AccordionSummary,
	Box,
	Checkbox,
	FormControlLabel,
	FormGroup,
	Radio,
	RadioGroup,
	Typography
} from '@mui/material';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import CakeRoundedIcon from '@mui/icons-material/CakeRounded';
import WcRoundedIcon from '@mui/icons-material/WcRounded';
import TranslateRoundedIcon from '@mui/icons-material/TranslateRounded';
import { useTranslation } from 'react-i18next';
import { RegistrationContext } from '../../../globalState';
import { LocaleContext } from '../../../globalState/context/LocaleContext';
import { apiGetTopicsData } from '../../../api/apiGetTopicsData';
import type { TopicsDataInterface } from '../../../globalState/interfaces';
import { OrisoTextField } from '../../form/OrisoTextField';
import { JourneyCheckInStep } from '../../journey/JourneyCheckInStep';
import {
	emptyAnswers,
	textIn,
	type JourneyStep,
	type StepAnswers
} from '../../journey/journeyModel';
import type { RegistrationStep } from '../registrationSteps';
import {
	registrationMd3,
	registrationScreenIntroSx,
	registrationScreenTitleSx
} from '../registrationDesign/registrationDesign';
import { DemographicSelectInput } from '../demographicInput/DemographicSelectInput';
import { StateInput } from '../demographicInput/StateInput';
import { ZipcodeInput } from '../zipcodeInput/ZipcodeInput';
import { AGENCY_STEP, POSTCODE_STEP } from './checkInPlan';
import { ANY_LANGUAGE } from './checkInRequest';
import { conditionDataBefore, journeyStepsOf } from './stepConditions';

type StepProps = ComponentProps<RegistrationStep['component']>;

export const GENDERS = ['female', 'male', 'diverse', 'notStated'] as const;

const COUNSELLING_LANGUAGES = [
	'de',
	'en',
	'tr',
	'ar',
	'ru',
	'uk',
	'fa',
	'fr',
	'es',
	'pl',
	'ro',
	'ti'
];

const MAX_AGE = 120;

export const isAgeInYears = (value: string) =>
	/^[0-9]{1,3}$/.test(value) && Number(value) > 0 && Number(value) <= MAX_AGE;

const useStepLanguage = () => {
	const { i18n } = useTranslation();
	return i18n.language || 'de';
};

const useReady = (ready: boolean) => {
	const { setDisabledNextButton } = useContext(RegistrationContext);
	useEffect(() => {
		setDisabledNextButton?.(!ready);
	}, [ready, setDisabledNextButton]);
};

const Heading = ({
	step,
	fallback
}: {
	step?: JourneyStep;
	fallback?: string;
}) => {
	const language = useStepLanguage();
	const title = textIn(step?.title, language) || fallback;
	const description = textIn(step?.description, language);
	return (
		<Box sx={{ display: 'grid', gap: 1 }}>
			{title && (
				<Typography component="h1" sx={registrationScreenTitleSx}>
					{title}
				</Typography>
			)}
			{description && (
				<Typography sx={registrationScreenIntroSx}>
					{description}
				</Typography>
			)}
		</Box>
	);
};

/**
 * A question step of the check-in: one question per screen (ADR-036 decision 41), or all at once
 * when it shares its screen with other steps (ADR-040).
 */
export const JourneyQuestionStep: FC<StepProps> = ({ journeyStep, joined }) => {
	const language = useStepLanguage();
	const {
		registrationData,
		updateRegistrationData,
		setDisabledNextButton,
		availableSteps,
		multipleTopics
	} = useContext(RegistrationContext);
	const all = registrationData?.processAnswers;
	const mainTopicId = registrationData?.mainTopic?.id;
	const topicIds = registrationData?.topicIds;
	const conditions = useMemo(
		() =>
			journeyStep &&
			conditionDataBefore(
				(availableSteps ?? []).flatMap((step) => journeyStepsOf(step)),
				{
					mainTopicId,
					topicIds,
					processAnswers: all,
					multipleTopics
				},
				journeyStep.id
			),
		[
			all,
			availableSteps,
			journeyStep,
			mainTopicId,
			multipleTopics,
			topicIds
		]
	);
	const onCompleteChange = useCallback(
		(complete: boolean) => setDisabledNextButton?.(!complete),
		[setDisabledNextButton]
	);
	const onAnswers = useCallback(
		(answers: StepAnswers) => {
			if (!journeyStep) return;
			updateRegistrationData?.({
				processAnswers: { ...all, [journeyStep.id]: answers }
			});
		},
		[all, journeyStep, updateRegistrationData]
	);
	if (!journeyStep) return null;
	return (
		<JourneyCheckInStep
			step={journeyStep}
			answers={all?.[journeyStep.id] ?? emptyAnswers()}
			language={language}
			onChange={onAnswers}
			onCompleteChange={onCompleteChange}
			allAtOnce={joined}
			conditions={conditions}
		/>
	);
};

/** An info panel of the check-in: read, then go on. */
export const JourneyPanelStep: FC<StepProps> = ({ journeyStep }) => {
	const language = useStepLanguage();
	useReady(true);
	return (
		<Box
			data-cy="journey-panel-step"
			sx={{ display: 'grid', gap: 2, maxWidth: 640, mx: 'auto' }}
		>
			<Heading step={journeyStep} />
			{(journeyStep?.aspects ?? []).map((aspect) => (
				<Accordion key={aspect.id} disableGutters>
					<AccordionSummary expandIcon={<ExpandMoreRoundedIcon />}>
						<Typography sx={{ fontWeight: 600 }}>
							{textIn(aspect.title, language)}
						</Typography>
					</AccordionSummary>
					<AccordionDetails>
						<Typography sx={{ whiteSpace: 'pre-line' }}>
							{textIn(aspect.body, language)}
						</Typography>
					</AccordionDetails>
				</Accordion>
			))}
		</Box>
	);
};

/** The add-on "Alter": the age in years, stored as the session's age (ADR-040 decision 4). */
export const AgeYearsInput: FC<StepProps> = ({ journeyStep, onChange }) => {
	const { t } = useTranslation();
	const language = useStepLanguage();
	const { registrationData } = useContext(RegistrationContext);
	const stored = registrationData?.age ?? '';
	const [value, setValue] = useState(isAgeInYears(stored) ? stored : '');
	const valid = isAgeInYears(value);
	useReady(valid);
	useEffect(() => {
		onChange({ age: valid ? String(Number(value)) : undefined });
	}, [onChange, valid, value]);
	const title =
		textIn(journeyStep?.title, language) || t('registration.age.headline');
	return (
		<Box
			data-cy="registration-age-years"
			sx={{ display: 'grid', gap: 2, maxWidth: 520, mx: 'auto' }}
		>
			<Heading step={journeyStep} fallback={title} />
			<Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
				<CakeRoundedIcon
					aria-hidden
					sx={{ color: registrationMd3.primaryText }}
				/>
				<OrisoTextField
					value={value}
					onChange={(event) =>
						setValue(
							event.target.value.replace(/\D/g, '').slice(0, 3)
						)
					}
					placeholder={t('registration.ageYears.placeholder')}
					inputProps={{
						'inputMode': 'numeric',
						'aria-label': title,
						'data-cy': 'registration-age-years-input'
					}}
					sx={{ width: 120 }}
				/>
				<Typography>{t('registration.ageYears.unit')}</Typography>
			</Box>
		</Box>
	);
};

export const GenderInput: FC<StepProps> = ({ journeyStep, onChange }) => {
	const { t } = useTranslation();
	const language = useStepLanguage();
	const options = useMemo(
		() =>
			GENDERS.map((value) => ({
				value,
				label: t(`registration.gender.${value}`)
			})),
		[t]
	);
	return (
		<DemographicSelectInput
			field="gender"
			headlineKey="registration.gender.headline"
			headline={textIn(journeyStep?.title, language)}
			placeholderKey="registration.gender.dropdown"
			Icon={WcRoundedIcon}
			options={options}
			onChange={onChange}
		/>
	);
};

/** The language of the counselling (ADR-040 decision 4); "any" keeps every centre. */
export const LanguageInput: FC<StepProps> = ({ journeyStep, onChange }) => {
	const { t } = useTranslation();
	const language = useStepLanguage();
	const options = useMemo(
		() => [
			{
				value: ANY_LANGUAGE,
				label: t('registration.counsellingLanguage.any')
			},
			...COUNSELLING_LANGUAGES.map((code) => ({
				value: code,
				label: t(`languages.${code}`)
			}))
		],
		[t]
	);
	return (
		<DemographicSelectInput
			field="counsellingLanguage"
			headlineKey="registration.counsellingLanguage.headline"
			headline={textIn(journeyStep?.title, language)}
			placeholderKey="registration.counsellingLanguage.dropdown"
			Icon={TranslateRoundedIcon}
			options={options}
			onChange={onChange}
		/>
	);
};

export const StateAddonInput: FC<StepProps> = ({ journeyStep, onChange }) => {
	const language = useStepLanguage();
	return (
		<StateInput
			onChange={onChange}
			headline={textIn(journeyStep?.title, language)}
		/>
	);
};

/**
 * The postcode as a step of its own (ADR-040 decision 9). A centre chosen before it, or fixed by
 * a link, stays; a centre's own postcode never stands in for the person's.
 */
export const PostcodeStep: FC<StepProps> = ({ journeyStep, onChange }) => {
	const language = useStepLanguage();
	const { registrationData, availableSteps } =
		useContext(RegistrationContext);
	const names = (availableSteps ?? []).flatMap((step) =>
		step.members ? step.members.map((member) => member.name) : [step.name]
	);
	const keepsAgency = !(
		names.indexOf(AGENCY_STEP) > names.indexOf(POSTCODE_STEP)
	);
	return (
		<ZipcodeInput
			onChange={onChange}
			marksTyped
			headline={textIn(journeyStep?.title, language)}
			subline={textIn(journeyStep?.description, language)}
			initialValue={
				registrationData?.postcodeTyped
					? (registrationData.zipcode ?? '')
					: ''
			}
			keepsAgency={keepsAgency}
		/>
	);
};

/** The topics in the chosen language, loaded again when it changes. */
const useTopics = () => {
	const { locale } = useContext(LocaleContext);
	const [topics, setTopics] = useState<TopicsDataInterface[]>();
	useEffect(() => {
		let cancelled = false;
		// LocaleProvider writes the `lang` cookie that picks the topic language
		// in its own effect, after this one: let it run first.
		Promise.resolve()
			.then(() => (cancelled ? undefined : apiGetTopicsData()))
			.then((loaded) => {
				if (!cancelled && loaded) setTopics(loaded);
			})
			.catch(() => {
				if (!cancelled) setTopics([]);
			});
		return () => {
			cancelled = true;
		};
	}, [locale]);
	return topics;
};

const topicName = (topic: TopicsDataInterface) => topic.name.trim();

/** The add-on "Weitere Themen": every topic that fits, ticked. */
export const TopicsInput: FC<StepProps> = ({ journeyStep, onChange }) => {
	const topics = useTopics();
	const { registrationData } = useContext(RegistrationContext);
	const [ticked, setTicked] = useState<number[]>(
		registrationData?.topicIds ?? []
	);
	useReady(ticked.length > 0);
	useEffect(() => {
		onChange({ topicIds: ticked });
	}, [onChange, ticked]);
	const toggle = (id: number) =>
		setTicked((current) =>
			current.includes(id)
				? current.filter((candidate) => candidate !== id)
				: [...current, id]
		);
	return (
		<Box
			data-cy="registration-topics"
			sx={{ display: 'grid', gap: 2, maxWidth: 640, mx: 'auto' }}
		>
			<Heading step={journeyStep} />
			<FormGroup>
				{(topics ?? []).map((topic) => (
					<FormControlLabel
						key={topic.id}
						control={
							<Checkbox
								checked={ticked.includes(topic.id)}
								onChange={() => toggle(topic.id)}
							/>
						}
						label={topicName(topic)}
					/>
				))}
			</FormGroup>
		</Box>
	);
};

/**
 * "Thema wählen" after the add-on "Weitere Themen" (ADR-040 decision 1): the main topic, out of
 * the topics ticked there.
 */
export const TopicChoice: FC<StepProps> = ({ journeyStep, onChange }) => {
	const topics = useTopics();
	const { registrationData } = useContext(RegistrationContext);
	const ticked = registrationData?.topicIds;
	const offered = useMemo(
		() =>
			(topics ?? []).filter(
				(topic) => !ticked?.length || ticked.includes(topic.id)
			),
		[ticked, topics]
	);
	const [value, setValue] = useState<number | undefined>(
		registrationData?.mainTopic?.id
	);
	const chosen = offered.find((topic) => topic.id === value);
	useReady(chosen !== undefined);
	useEffect(() => {
		if (chosen) onChange({ mainTopic: chosen, mainTopicId: chosen.id });
	}, [chosen, onChange]);
	return (
		<Box
			data-cy="registration-topic-choice"
			sx={{ display: 'grid', gap: 2, maxWidth: 640, mx: 'auto' }}
		>
			<Heading step={journeyStep} />
			<RadioGroup
				value={value ?? ''}
				onChange={(event) => setValue(Number(event.target.value))}
			>
				{offered.map((topic) => (
					<FormControlLabel
						key={topic.id}
						value={topic.id}
						control={<Radio />}
						label={topicName(topic)}
					/>
				))}
			</RadioGroup>
		</Box>
	);
};
