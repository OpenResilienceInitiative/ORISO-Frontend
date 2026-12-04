import * as React from 'react';
import { Box, Typography } from '@mui/material';
import {
	registrationScreenIntroSx,
	registrationScreenKickerSx,
	registrationScreenTitleSx
} from '../registration/registrationDesign/registrationDesign';
import {
	JourneyQuestionList,
	JourneyQuestionPager
} from './JourneyQuestionPager';
import { textIn, type JourneyStep, type StepAnswers } from './journeyModel';
import type { ConditionData } from '../registration/process/stepConditions';
import { TEXT_LINES, clampLines } from './journeyTextLimits';

export interface JourneyCheckInStepProps {
	step: JourneyStep;
	answers: StepAnswers;
	language: string;
	onChange: (answers: StepAnswers) => void;
	/** Every required question is answered: the registration's "Weiter" may light up. */
	onCompleteChange?: (complete: boolean) => void;
	/** Small line above the title, e.g. "Schritt 3 von 6" or the topic. */
	kicker?: string;
	/** Every question at once instead of one per screen: the step shares its screen. */
	allAtOnce?: boolean;
	/** What earlier steps hold, for the conditions of the questions. */
	conditions?: ConditionData;
}

/**
 * A question step of a journey's check-in, in the registration's own look: kicker, title, the
 * editor's line below, then one question per screen (ORISO-Frontend#2333, Frank 2026-11-20: no
 * scrolling in the check-in). Same building block wherever it stands in the order.
 */
export const JourneyCheckInStep = ({
	step,
	answers,
	language,
	onChange,
	onCompleteChange,
	kicker,
	allAtOnce = false,
	conditions
}: JourneyCheckInStepProps) => {
	const title = textIn(step.title, language);
	const description = textIn(step.description, language);
	const header = (
		<Box sx={{ display: 'grid', gap: 1 }}>
			{kicker && (
				<Typography sx={registrationScreenKickerSx}>
					{kicker}
				</Typography>
			)}
			<Typography
				component="h1"
				title={title}
				sx={{
					...registrationScreenTitleSx,
					...clampLines(TEXT_LINES.stepTitle)
				}}
			>
				{title}
			</Typography>
			{description && (
				<Typography
					title={description}
					sx={{
						...registrationScreenIntroSx,
						...clampLines(TEXT_LINES.stepDescription)
					}}
				>
					{description}
				</Typography>
			)}
		</Box>
	);
	return (
		<Box
			data-cy="journey-check-in-step"
			sx={{
				height: allAtOnce ? undefined : '100%',
				maxWidth: 640,
				mx: 'auto',
				width: '100%'
			}}
		>
			{allAtOnce ? (
				<Box sx={{ display: 'grid', gap: 2 }}>
					{header}
					<JourneyQuestionList
						step={step}
						answers={answers}
						language={language}
						onChange={onChange}
						onCompleteChange={onCompleteChange}
						conditions={conditions}
					/>
				</Box>
			) : (
				<JourneyQuestionPager
					step={step}
					answers={answers}
					language={language}
					onChange={onChange}
					onCompleteChange={onCompleteChange}
					conditions={conditions}
					header={header}
				/>
			)}
		</Box>
	);
};
