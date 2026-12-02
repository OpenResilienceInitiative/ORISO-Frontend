import * as React from 'react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import SupervisorAccountOutlinedIcon from '@mui/icons-material/SupervisorAccountOutlined';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { useResponsive } from '../../hooks/useResponsive';
import { endpoints } from '../../resources/scripts/endpoints';
import { fetchData, FETCH_ERRORS, FETCH_METHODS } from '../../api/fetchData';
import './managePeople.styles.scss';

type PendingReturn = { id: number; sessionId: number; standInName: string };
type Decision = 'later' | 'take_back' | 'keep_permanent';
const read = (): Promise<PendingReturn[]> =>
	fetchData({
		url: endpoints.sessionBase + '/supervision/returns',
		responseHandling: [FETCH_ERRORS.CATCH_ALL_EXCEPT_UNAUTHORIZED],
		method: FETCH_METHODS.GET
	});
const respond = (row: PendingReturn, decision: Decision): Promise<void> =>
	fetchData({
		url: `${endpoints.sessionBase}/${row.sessionId}/supervisors/${row.id}/return`,
		responseHandling: [FETCH_ERRORS.CATCH_ALL_EXCEPT_UNAUTHORIZED],
		method: FETCH_METHODS.PUT,
		bodyData: JSON.stringify({ decision })
	});
const key = 'supervision-returns-complete';
function completed(userId?: string, mark = false) {
	if (!userId) return false;
	try {
		if (mark) window.sessionStorage.setItem(key, userId);
		return window.sessionStorage.getItem(key) === userId;
	} catch {
		return false;
	}
}
export const SupervisorReturns = ({
	userId,
	load = read,
	answer = respond
}: {
	userId?: string;
	load?: typeof read;
	answer?: typeof respond;
}) => {
	const { t } = useTranslation();
	const { untilM } = useResponsive();
	const [rows, setRows] = useState<PendingReturn[]>([]);
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	useEffect(() => {
		if (completed(userId)) return;
		let active = true;
		void load()
			.then((result) => {
				if (!active || !Array.isArray(result)) return;
				if (!result.length) completed(userId, true);
				setRows(result);
			})
			.catch(() => {
				/* Retry on the next mount. */
			});
		return () => {
			active = false;
		};
	}, [load, userId]);
	const row = rows[0];
	if (!row) return null;
	const decide = async (decision: Decision) => {
		if (busy) return;
		setBusy(true);
		try {
			await answer(row, decision);
			if (rows.length === 1) completed(userId, true);
			setRows(rows.slice(1));
			setFailed(false);
		} catch {
			setFailed(true);
		} finally {
			setBusy(false);
		}
	};
	const close = () => {
		if (!busy) {
			completed(userId, true);
			setRows([]);
		}
	};
	const copy = (suffix: string) => t('managePeople.replace.' + suffix);
	return (
		<M3Dialog
			open
			bottomSheet={untilM}
			icon={<SupervisorAccountOutlinedIcon />}
			onClose={close}
			closeLabel={t('app.close')}
			title={copy('returns')}
			actions={(['later', 'take_back'] as const).map((choice) => ({
				label: copy(choice),
				primary: choice === 'take_back',
				disabled: busy,
				onClick: () => void decide(choice)
			}))}
		>
			<p>
				#{row.sessionId} · {copy('standIn')} · {row.standInName}
			</p>
			{failed && <p role="alert">{copy('failed')}</p>}
			<button
				type="button"
				className="managePeople__action"
				disabled={busy}
				onClick={() => void decide('keep_permanent')}
			>
				{copy('keep_permanent')}
			</button>
		</M3Dialog>
	);
};
