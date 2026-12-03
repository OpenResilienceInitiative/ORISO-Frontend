import * as React from 'react';
import {
	ComponentProps,
	FC,
	SetStateAction,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState
} from 'react';
import { Box } from '@mui/material';
import {
	RegistrationContext,
	type RegistrationData
} from '../../../globalState';
import type { RegistrationStep } from '../registrationSteps';

type StepProps = ComponentProps<RegistrationStep['component']>;

type Report = (name: string, disabled: SetStateAction<boolean>) => void;

/** Takes a member's own "Weiter" state, so the screen decides alone. */
const Member = ({
	member,
	report,
	stepProps
}: {
	member: RegistrationStep;
	report: Report;
	stepProps: StepProps;
}) => {
	const context = useContext(RegistrationContext);
	const { name, component: Step, journeyStep } = member;
	const setDisabledNextButton = useCallback(
		(disabled: SetStateAction<boolean>) => report(name, disabled),
		[name, report]
	);
	const value = useMemo(
		() => ({ ...context, setDisabledNextButton }),
		[context, setDisabledNextButton]
	);
	return (
		<RegistrationContext.Provider value={value}>
			<Step {...stepProps} journeyStep={journeyStep} joined />
		</RegistrationContext.Provider>
	);
};

/**
 * Several check-in steps on one screen (ADR-040): each shown member stacked with its own heading,
 * one "Weiter", on only when every shown member is complete.
 */
export const CheckInScreen: FC<StepProps> = ({
	members = [],
	onChange,
	onNextClick,
	nextStepUrl,
	prevStepUrl
}) => {
	const { setDisabledNextButton } = useContext(RegistrationContext);
	const [complete, setComplete] = useState<Record<string, boolean>>({});
	const report = useCallback<Report>(
		(name, action) =>
			setComplete((current) => {
				const disabled =
					typeof action === 'function'
						? action(!current[name])
						: action;
				return current[name] === !disabled
					? current
					: { ...current, [name]: !disabled };
			}),
		[]
	);
	const ready = members.every((member) => complete[member.name]);
	useEffect(() => {
		setDisabledNextButton?.(!ready);
	}, [ready, setDisabledNextButton]);

	// Each member reports only its own fields; replacing the draft would drop the others'.
	const mergeChange = useCallback(
		(update: SetStateAction<Partial<RegistrationData>>) =>
			onChange((current) => ({
				...current,
				...(typeof update === 'function' ? update(current) : update)
			})),
		[onChange]
	);
	const stepProps = useMemo<StepProps>(
		() => ({
			onChange: mergeChange,
			onNextClick,
			nextStepUrl,
			prevStepUrl
		}),
		[mergeChange, onNextClick, nextStepUrl, prevStepUrl]
	);

	return (
		<Box
			data-cy="check-in-screen"
			sx={{
				display: 'grid',
				gap: 4,
				alignContent: 'start',
				maxWidth: 640,
				mx: 'auto',
				width: '100%',
				minHeight: 0,
				overflowY: 'auto',
				pb: 2
			}}
		>
			{members.map((member) => (
				<Member
					key={member.name}
					member={member}
					report={report}
					stepProps={stepProps}
				/>
			))}
		</Box>
	);
};
