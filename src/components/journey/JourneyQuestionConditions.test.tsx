// @vitest-environment oriso-jsdom
import * as React from 'react';
import { useState } from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	JourneyQuestionList,
	JourneyQuestionPager
} from './JourneyQuestionPager';
import { emptyAnswers, type StepAnswers } from './journeyModel';
import {
	question,
	questionStep
} from '../registration/process/checkInFixtures';
import type { ConditionData } from '../registration/process/stepConditions';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, vars?: { current?: number; total?: number }) =>
			vars?.current === undefined
				? key
				: `${key} ${vars.current}/${vars.total}`
	})
}));

const chosen = (stepId: string, questionId: string, optionId: string) => ({
	match: 'all' as const,
	rules: [
		{ kind: 'answer' as const, stepId, questionId, optionIds: [optionId] }
	]
});

const step = questionStep('reason', [
	question('who', { label: { de: 'Wer?' } }),
	question('relation', {
		label: { de: 'Beziehung?' },
		when: chosen('reason', 'who', 'who-b')
	})
]);

const Harness = ({
	list = false,
	conditions,
	onComplete
}: {
	list?: boolean;
	conditions?: ConditionData;
	onComplete: (complete: boolean) => void;
}) => {
	const [answers, setAnswers] = useState<StepAnswers>(emptyAnswers);
	const Component = list ? JourneyQuestionList : JourneyQuestionPager;
	return (
		<Component
			step={step}
			answers={answers}
			language="de"
			onChange={setAnswers}
			onCompleteChange={onComplete}
			conditions={conditions}
		/>
	);
};

const progress = () =>
	screen.getByText(/journey\.checkIn\.progress/).textContent;

afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

describe('question conditions in the pager', () => {
	it('counts only shown questions and asks a hidden required one never', () => {
		const onComplete = vi.fn();
		render(<Harness onComplete={onComplete} />);
		expect(progress()).toBe('journey.checkIn.progress 1/1');
		fireEvent.click(screen.getByRole('radio', { name: 'A' }));
		expect(progress()).toBe('journey.checkIn.progress 1/1');
		expect(onComplete).toHaveBeenLastCalledWith(true);
	});

	it('adds a question live and moves on to it', () => {
		vi.useFakeTimers();
		const onComplete = vi.fn();
		render(<Harness onComplete={onComplete} />);
		fireEvent.click(screen.getByRole('radio', { name: 'B' }));
		expect(progress()).toBe('journey.checkIn.progress 1/2');
		expect(onComplete).toHaveBeenLastCalledWith(false);
		act(() => {
			vi.advanceTimersByTime(380);
		});
		expect(progress()).toBe('journey.checkIn.progress 2/2');
		expect(screen.getByText('Beziehung?')).toBeTruthy();
	});

	it('reads what earlier steps hold', () => {
		const ownStep = questionStep('own', [
			question('q', { when: chosen('earlier', 'x', 'x-a') })
		]);
		const conditions = {
			answers: {
				earlier: { questions: { x: { choices: ['x-a'] } }, ratings: {} }
			}
		};
		const { rerender } = render(
			<JourneyQuestionPager
				step={ownStep}
				answers={emptyAnswers()}
				language="de"
				onChange={() => undefined}
				conditions={conditions}
			/>
		);
		expect(progress()).toBe('journey.checkIn.progress 1/1');
		rerender(
			<JourneyQuestionPager
				step={ownStep}
				answers={emptyAnswers()}
				language="de"
				onChange={() => undefined}
				conditions={{}}
			/>
		);
		expect(
			document.querySelector('[data-cy="journey-question-pager"]')
		).toBeNull();
	});
});

describe('question conditions on a joined screen', () => {
	it('shows a question live and requires it only while shown', () => {
		const onComplete = vi.fn();
		render(<Harness list onComplete={onComplete} />);
		expect(screen.queryByText('Beziehung?')).toBeNull();
		fireEvent.click(screen.getByRole('radio', { name: 'A' }));
		expect(onComplete).toHaveBeenLastCalledWith(true);
		fireEvent.click(screen.getByRole('radio', { name: 'B' }));
		expect(screen.getByText('Beziehung?')).toBeTruthy();
		expect(onComplete).toHaveBeenLastCalledWith(false);
	});
});
