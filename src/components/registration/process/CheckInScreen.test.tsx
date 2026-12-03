// @vitest-environment oriso-jsdom
import * as React from 'react';
import { FC, useContext, useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	RegistrationContext,
	type RegistrationData
} from '../../../globalState';
import { emptyAnswers, type StepAnswers } from '../../journey/journeyModel';
import type { RegistrationStep } from '../registrationSteps';
import { CheckInScreen } from './CheckInScreen';
import { JourneyQuestionStep } from './CheckInBlocks';
import { question, questionStep } from './checkInFixtures';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { language: 'de' }
	})
}));

type StepProps = React.ComponentProps<RegistrationStep['component']>;
type Context = React.ContextType<typeof RegistrationContext>;

const Toggle: FC<StepProps & { field: 'age' | 'gender' }> = ({
	field,
	onChange
}) => {
	const { setDisabledNextButton } = useContext(RegistrationContext);
	return (
		<button
			onClick={() => {
				setDisabledNextButton?.(false);
				onChange({ [field]: field });
			}}
		>
			{field}
		</button>
	);
};

const member = (field: 'age' | 'gender'): RegistrationStep => ({
	name: field,
	component: (props) => <Toggle {...props} field={field} />
});

const Harness = ({ members }: { members: RegistrationStep[] }) => {
	const [disabled, setDisabled] = useState(true);
	const [draft, setDraft] = useState<Partial<RegistrationData>>({});
	return (
		<RegistrationContext.Provider
			value={
				{
					registrationData: {},
					setDisabledNextButton: setDisabled
				} as unknown as Context
			}
		>
			<CheckInScreen
				members={members}
				onChange={setDraft}
				onNextClick={() => undefined}
				nextStepUrl={null}
			/>
			<output data-testid="next">{disabled ? 'off' : 'on'}</output>
			<output data-testid="draft">{JSON.stringify(draft)}</output>
		</RegistrationContext.Provider>
	);
};

const next = () => screen.getByTestId('next').textContent;

afterEach(cleanup);

describe('a screen of linked check-in steps', () => {
	it('turns "Weiter" on only when every member is complete', () => {
		render(<Harness members={[member('age'), member('gender')]} />);
		expect(next()).toBe('off');
		fireEvent.click(screen.getByText('age'));
		expect(next()).toBe('off');
		fireEvent.click(screen.getByText('gender'));
		expect(next()).toBe('on');
	});

	it('keeps what each member reports', () => {
		render(<Harness members={[member('age'), member('gender')]} />);
		fireEvent.click(screen.getByText('age'));
		fireEvent.click(screen.getByText('gender'));
		expect(
			JSON.parse(screen.getByTestId('draft').textContent ?? '')
		).toEqual({ age: 'age', gender: 'gender' });
	});

	it('counts only the members still shown', () => {
		const age = member('age');
		const { rerender } = render(
			<Harness members={[age, member('gender')]} />
		);
		fireEvent.click(screen.getByText('age'));
		expect(next()).toBe('off');
		rerender(<Harness members={[age]} />);
		expect(screen.queryByText('gender')).toBeNull();
		expect(next()).toBe('on');
	});
});

describe('a question step', () => {
	const step = questionStep('q', [
		question('first'),
		question('second', { required: false })
	]);

	const QuestionHarness = ({ joined }: { joined: boolean }) => {
		const [disabled, setDisabled] = useState(true);
		const [answers, setAnswers] = useState<Record<string, StepAnswers>>({
			q: emptyAnswers()
		});
		return (
			<RegistrationContext.Provider
				value={
					{
						registrationData: { processAnswers: answers },
						updateRegistrationData: ({
							processAnswers
						}: Partial<RegistrationData>) =>
							setAnswers(processAnswers ?? {}),
						setDisabledNextButton: setDisabled
					} as unknown as Context
				}
			>
				<JourneyQuestionStep
					journeyStep={step}
					joined={joined}
					onChange={() => undefined}
					onNextClick={() => undefined}
					nextStepUrl={null}
				/>
				<output data-testid="next">{disabled ? 'off' : 'on'}</output>
			</RegistrationContext.Provider>
		);
	};

	it('alone keeps one question per screen', () => {
		render(<QuestionHarness joined={false} />);
		expect(
			document.querySelector('[data-cy="journey-question-pager"]')
		).not.toBeNull();
		expect(screen.getAllByRole('radio')).toHaveLength(2);
	});

	it('on a shared screen shows every question and waits for the required ones', () => {
		render(<QuestionHarness joined />);
		expect(
			document.querySelector('[data-cy="journey-question-pager"]')
		).toBeNull();
		expect(screen.getAllByRole('radio')).toHaveLength(4);
		expect(next()).toBe('off');
		fireEvent.click(screen.getAllByRole('radio', { name: 'A' })[1]);
		expect(next()).toBe('off');
		fireEvent.click(screen.getAllByRole('radio', { name: 'A' })[0]);
		expect(next()).toBe('on');
	});
});
