import * as React from 'react';
import { useEffect, useRef, useState } from 'react';
import { Box, Button, IconButton, Typography } from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import { useTranslation } from 'react-i18next';
import { StepTransition } from '../transition/StepTransition';
import { StepSegments } from '../stepper/atoms/StepSegments';
import { journeyColors } from './journeyColors';
import { JourneyQuestionField } from './JourneyQuestionField';
import { JourneyRatingField } from './JourneyRatingField';
import {
	OTHER_OPTION,
	isQuestionAnswered,
	type JourneyQuestion,
	type JourneyRating,
	type JourneyStep,
	type StepAnswers
} from './journeyModel';
import {
	withShownQuestions,
	type ConditionData
} from '../registration/process/stepConditions';

/** One screen of the check-in: a question or a rating, with the hints placed before it. */
export type CheckInPage =
	| { kind: 'question'; item: JourneyQuestion; hints: JourneyQuestion[] }
	| { kind: 'rating'; item: JourneyRating; hints: JourneyQuestion[] };

/**
 * The screens of a step: one per question or rating, in order (Frank, 2026-11-20: "im Pre-Flight
 * immer eins"). A hint is not a question of its own; it travels with the question after it, or
 * with the last one when nothing follows.
 */
export const checkInPages = (step: JourneyStep): CheckInPage[] => {
	const pages: CheckInPage[] = [];
	let hints: JourneyQuestion[] = [];
	(step.questions ?? []).forEach((question) => {
		if (question.type === 'hint') {
			hints.push(question);
			return;
		}
		pages.push({ kind: 'question', item: question, hints });
		hints = [];
	});
	(step.ratings ?? []).forEach((rating) => {
		pages.push({ kind: 'rating', item: rating, hints });
		hints = [];
	});
	if (hints.length > 0 && pages.length > 0) {
		const last = pages[pages.length - 1];
		pages[pages.length - 1] = {
			...last,
			hints: [...last.hints, ...hints]
		} as CheckInPage;
	}
	return pages;
};

export const isPageAnswered = (page: CheckInPage, answers: StepAnswers) =>
	page.kind === 'question'
		? isQuestionAnswered(page.item, answers.questions[page.item.id])
		: answers.ratings[page.item.id] !== undefined;

/** A page is done when it is answered, or when it may be skipped and the person went past it. */
const pageDone = (page: CheckInPage, answers: StepAnswers) =>
	isPageAnswered(page, answers) || !page.item.required;

/** Every required question and rating of the step is answered. */
export const isStepComplete = (step: JourneyStep, answers: StepAnswers) =>
	checkInPages(step).every((page) => pageDone(page, answers));

/** One tap answers it: a choice card or a star. Everything else waits for "Weiter". */
const answersInOneTap = (page: CheckInPage) =>
	page.kind === 'rating'
		? page.item.type === 'stars'
		: page.item.type === 'single' && page.item.display !== 'dropdown';

/** How long the chosen card stays visible before the next question slides in. */
const ADVANCE_DELAY_MS = 380;
/** A horizontal swipe longer than this goes back or on. */
const SWIPE_PX = 56;

export interface JourneyQuestionPagerProps {
	step: JourneyStep;
	answers: StepAnswers;
	language: string;
	onChange: (answers: StepAnswers) => void;
	/** Every required question of the step is answered: the registration may go on. */
	onCompleteChange?: (complete: boolean) => void;
	/** Shown above the question counter: the step's kicker, title and line (they stay on top). */
	header?: React.ReactNode;
	/** What earlier steps hold: a question shows only while its condition holds. */
	conditions?: ConditionData;
}

/**
 * The check-in as questionnaire tools do it (ORISO-Frontend#2333, Frank 2026-11-20): one question
 * per screen, no scrolling. A one-tap answer moves on by itself, the next question slides in from
 * the right; "Zurück" or a swipe to the right goes back to change an answer. The step counts as
 * done — and the registration's own "Weiter" lights up — only when every required question is
 * answered.
 */
export const JourneyQuestionPager = ({
	header,
	step,
	answers,
	language,
	onChange,
	onCompleteChange,
	conditions
}: JourneyQuestionPagerProps) => {
	const { t } = useTranslation();
	const pagesFor = (current: StepAnswers) =>
		checkInPages(withShownQuestions(step, current, conditions));
	const pages = pagesFor(answers);
	const [index, setIndex] = useState(0);
	const timer = useRef<number | undefined>(undefined);
	const pageCount = useRef(pages.length);
	pageCount.current = pages.length;
	const touchStart = useRef<number | undefined>(undefined);
	// A new step is a new questionnaire. Reset during render so the first paint
	// is question 1, and cancel a one-tap move still waiting from the last step.
	const [seenStepId, setSeenStepId] = useState(step.id);
	if (step.id !== seenStepId) {
		window.clearTimeout(timer.current);
		setSeenStepId(step.id);
		setIndex(0);
	}
	const page = pages[Math.min(index, pages.length - 1)];
	const complete = pages.every((candidate) => pageDone(candidate, answers));
	const isLast = index >= pages.length - 1;

	useEffect(() => onCompleteChange?.(complete), [complete, onCompleteChange]);
	useEffect(() => () => window.clearTimeout(timer.current), []);

	if (!page) return null;

	const go = (next: number) => {
		window.clearTimeout(timer.current);
		setIndex(Math.max(0, Math.min(next, pages.length - 1)));
	};
	const canGoOn = pageDone(page, answers);

	const update = (next: StepAnswers) => {
		onChange(next);
		// A one-tap answer moves on, after a moment to see what was chosen.
		// Choosing again — including "Etwas anderes", where the person is about
		// to type — cancels a move that was already waiting.
		window.clearTimeout(timer.current);
		const typing =
			page.kind === 'question' &&
			(next.questions[page.item.id]?.choices ?? []).includes(
				OTHER_OPTION
			);
		const lastAfter = index >= pagesFor(next).length - 1;
		if (
			answersInOneTap(page) &&
			!lastAfter &&
			!typing &&
			isPageAnswered(page, next)
		) {
			timer.current = window.setTimeout(
				() =>
					setIndex((current) =>
						Math.min(current + 1, pageCount.current - 1)
					),
				ADVANCE_DELAY_MS
			);
		}
	};

	return (
		<Box
			data-cy="journey-question-pager"
			onTouchStart={(event) => {
				touchStart.current = event.touches[0]?.clientX;
			}}
			onTouchEnd={(event) => {
				const start = touchStart.current;
				touchStart.current = undefined;
				if (start === undefined) return;
				const delta =
					(event.changedTouches[0]?.clientX ?? start) - start;
				if (delta > SWIPE_PX && index > 0) go(index - 1);
				if (delta < -SWIPE_PX && !isLast && canGoOn) go(index + 1);
			}}
			sx={{
				display: 'flex',
				flexDirection: 'column',
				gap: 2,
				height: '100%',
				minHeight: 0,
				overflow: 'hidden'
			}}
		>
			{header}
			<Box
				sx={{
					display: 'flex',
					alignItems: 'center',
					gap: 1,
					minHeight: 40
				}}
			>
				<IconButton
					onClick={() => go(index - 1)}
					disabled={index === 0}
					aria-label={t('journey.checkIn.back')}
					sx={{
						visibility: index === 0 ? 'hidden' : 'visible',
						ml: -1
					}}
				>
					<ArrowBackRoundedIcon />
				</IconButton>
				<Typography
					aria-live="polite"
					sx={{
						fontSize: 14,
						fontWeight: 600,
						color: journeyColors.onSurfaceVariant
					}}
				>
					{t('journey.checkIn.progress', {
						current: index + 1,
						total: pages.length
					})}
				</Typography>
				<Box sx={{ ml: 'auto' }}>
					<StepSegments total={pages.length} current={index + 1} />
				</Box>
			</Box>

			{/*
			 * The question sits in the middle of the free space; when space is tight its auto
			 * margins give way and it moves up as far as it has to (Frank, 2026-11-20: not glued
			 * to the top left above a large empty area).
			 */}
			<Box
				data-cy="journey-question-area"
				sx={{
					flex: 1,
					minHeight: 0,
					display: 'flex',
					flexDirection: 'column',
					// Last resort only: a question too long for the screen scrolls here rather than
					// being cut off. The text limits (journeyTextLimits) keep this from happening.
					overflowY: 'auto'
				}}
			>
				<Box sx={{ my: 'auto', width: '100%' }}>
					<StepTransition
						viewKey={`${step.id}:${page.item.id}`}
						order={index}
					>
						<Box sx={{ display: 'grid', gap: 2 }}>
							{page.hints.map((hint) => (
								<JourneyQuestionField
									key={hint.id}
									question={hint}
									language={language}
									onChange={() => undefined}
								/>
							))}
							{page.kind === 'question' ? (
								<JourneyQuestionField
									question={page.item}
									answer={answers.questions[page.item.id]}
									language={language}
									onChange={(answer) =>
										update({
											...answers,
											questions: {
												...answers.questions,
												[page.item.id]: answer
											}
										})
									}
								/>
							) : (
								<JourneyRatingField
									rating={page.item}
									value={answers.ratings[page.item.id]}
									language={language}
									onChange={(value) =>
										update({
											...answers,
											ratings: {
												...answers.ratings,
												[page.item.id]: value
											}
										})
									}
								/>
							)}
						</Box>
					</StepTransition>
				</Box>
			</Box>

			{!isLast &&
				(!answersInOneTap(page) || isPageAnswered(page, answers)) && (
					<Box>
						<Button
							variant="contained"
							disableElevation
							disabled={!canGoOn}
							onClick={() => go(index + 1)}
							sx={{
								'borderRadius': 100,
								'px': 3,
								'minHeight': 48,
								'textTransform': 'none',
								'fontSize': 16,
								'fontWeight': 600,
								'backgroundColor': journeyColors.primary,
								'color': journeyColors.onPrimary,
								'&:hover': {
									backgroundColor: journeyColors.primaryDark
								}
							}}
						>
							{isPageAnswered(page, answers) || page.item.required
								? t('journey.checkIn.next')
								: t('journey.checkIn.skip')}
						</Button>
					</Box>
				)}
			{!isLast &&
				answersInOneTap(page) &&
				!page.item.required &&
				!isPageAnswered(page, answers) && (
					<Box>
						<Button
							variant="text"
							onClick={() => go(index + 1)}
							sx={{
								textTransform: 'none',
								fontSize: 16,
								color: journeyColors.primary
							}}
						>
							{t('journey.checkIn.skip')}
						</Button>
					</Box>
				)}
		</Box>
	);
};

export type JourneyQuestionListProps = Omit<
	JourneyQuestionPagerProps,
	'header'
>;

/** All questions of a step at once, for a step that shares its screen with others (ADR-040). */
export const JourneyQuestionList = ({
	step,
	answers,
	language,
	onChange,
	onCompleteChange,
	conditions
}: JourneyQuestionListProps) => {
	const asked = withShownQuestions(step, answers, conditions);
	const complete = isStepComplete(asked, answers);
	useEffect(() => onCompleteChange?.(complete), [complete, onCompleteChange]);
	return (
		<Box data-cy="journey-question-list" sx={{ display: 'grid', gap: 3 }}>
			{(asked.questions ?? []).map((question) => (
				<JourneyQuestionField
					key={question.id}
					question={question}
					answer={answers.questions[question.id]}
					language={language}
					onChange={(answer) =>
						onChange({
							...answers,
							questions: {
								...answers.questions,
								[question.id]: answer
							}
						})
					}
				/>
			))}
			{(step.ratings ?? []).map((rating) => (
				<JourneyRatingField
					key={rating.id}
					rating={rating}
					value={answers.ratings[rating.id]}
					language={language}
					onChange={(value) =>
						onChange({
							...answers,
							ratings: { ...answers.ratings, [rating.id]: value }
						})
					}
				/>
			))}
		</Box>
	);
};
