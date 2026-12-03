import * as React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@mui/material';
import {
	apiGetAppointmentDelegation,
	apiPutAppointmentDelegation
} from '../../../api/apiAppointmentDelegation';
import {
	Consultant,
	fetchAgencyConsultantList
} from '../../../api/apiGetAgencyConsultantList';
import type { OrisoPersonOption } from '../../form/OrisoPersonSelect';
import { AppointmentDelegationSettings } from './AppointmentDelegationSettings';
import type {
	AppointmentDelegationCentre,
	AppointmentDelegationRule,
	AppointmentDelegationValue
} from './appointmentDelegationModel';

export interface AppointmentDelegationPanelProps {
	/** The counsellor's centres (id + name), from her user data. */
	agencies: { id: number; name: string }[];
	/** The counsellor herself, left out of her own colleague lists. */
	selfId: string;
}

type Status = 'loading' | 'error' | 'ready';
type SaveState = 'idle' | 'saving' | 'saved' | 'error';

const toPerson = (consultant: Consultant): OrisoPersonOption => ({
	id: consultant.consultantId,
	name:
		consultant.displayName ||
		[consultant.firstName, consultant.lastName].filter(Boolean).join(' ') ||
		consultant.username,
	secondary: consultant.username
});

const loadCentres = (
	agencies: AppointmentDelegationPanelProps['agencies'],
	selfId: string
): Promise<AppointmentDelegationCentre[]> =>
	Promise.all(
		agencies.map(async (agency) => {
			const consultants = await fetchAgencyConsultantList(
				String(agency.id)
			);
			return {
				id: String(agency.id),
				name: agency.name,
				colleagues: (Array.isArray(consultants) ? consultants : [])
					.filter((consultant) => consultant.consultantId !== selfId)
					.map(toPerson)
			};
		})
	);

/**
 * #2712: loads the counsellor's centres, colleagues and stored rules, and
 * saves the whole value after every change. A failed save takes the change
 * back and says so; nothing pretends to have been stored.
 */
export const AppointmentDelegationPanel = ({
	agencies,
	selfId
}: AppointmentDelegationPanelProps) => {
	const { t } = useTranslation();
	const [status, setStatus] = useState<Status>('loading');
	const [saveState, setSaveState] = useState<SaveState>('idle');
	const [centres, setCentres] = useState<AppointmentDelegationCentre[]>([]);
	const [value, setValue] = useState<AppointmentDelegationValue>({});
	const [attempt, setAttempt] = useState(0);
	const saveRun = useRef(0);

	useEffect(() => {
		let cancelled = false;
		Promise.all([
			apiGetAppointmentDelegation(),
			loadCentres(agencies, selfId)
		])
			.then(([stored, loadedCentres]) => {
				if (cancelled) return;
				setValue(stored);
				setCentres(loadedCentres);
				setStatus('ready');
			})
			.catch(() => {
				if (!cancelled) setStatus('error');
			});
		return () => {
			cancelled = true;
		};
	}, [agencies, selfId, attempt]);

	const handleChange = useCallback(
		(centreId: string, rule: AppointmentDelegationRule) => {
			const previous = value;
			const next = { ...value, [centreId]: rule };
			const run = ++saveRun.current;
			setValue(next);
			setSaveState('saving');
			apiPutAppointmentDelegation(next)
				.then(() => {
					if (run === saveRun.current) setSaveState('saved');
				})
				.catch(() => {
					if (run !== saveRun.current) return;
					setValue(previous);
					setSaveState('error');
				});
		},
		[value]
	);

	if (status === 'loading') {
		return (
			<output
				className="appointmentDelegation__status"
				data-testid="appointment-delegation-loading"
			>
				{t('profile.appointmentDelegation.loading')}
			</output>
		);
	}
	if (status === 'error') {
		return (
			<div
				className="appointmentDelegation__status"
				data-testid="appointment-delegation-load-error"
			>
				<p role="alert">
					{t('profile.appointmentDelegation.loadError')}
				</p>
				<Button
					variant="outlined"
					onClick={() => {
						setStatus('loading');
						setAttempt((count) => count + 1);
					}}
				>
					{t('profile.appointmentDelegation.retry')}
				</Button>
			</div>
		);
	}
	return (
		<>
			<AppointmentDelegationSettings
				centres={centres}
				value={value}
				onChange={handleChange}
				disabled={saveState === 'saving'}
			/>
			{saveState === 'error' ? (
				<p
					className="appointmentDelegation__save appointmentDelegation__save--error"
					role="alert"
					data-testid="appointment-delegation-save-state"
				>
					{t('profile.appointmentDelegation.saveError')}
				</p>
			) : (
				<output
					className="appointmentDelegation__save"
					data-testid="appointment-delegation-save-state"
				>
					{saveState === 'saving' &&
						t('profile.appointmentDelegation.saving')}
					{saveState === 'saved' &&
						t('profile.appointmentDelegation.saved')}
				</output>
			)}
		</>
	);
};
