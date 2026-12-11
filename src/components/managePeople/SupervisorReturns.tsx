import * as React from 'react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import SupervisorAccountOutlinedIcon from '@mui/icons-material/SupervisorAccountOutlined';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { useResponsive } from '../../hooks/useResponsive';
import { endpoints } from '../../resources/scripts/endpoints';
import { fetchData, FETCH_ERRORS, FETCH_METHODS } from '../../api/fetchData';
import {
	getAuthenticatedPreferenceIdentity,
	subscribeToAuthenticatedTenant
} from '../../utils/authenticatedTenant';
import { getDraftAuthSessionIdentity } from '../../services/draftAuthSession';
import './managePeople.styles.scss';

type PendingReturn = {
	id: number;
	sessionId: number;
	standInName?: string | null;
};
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
		responseHandling: [
			FETCH_ERRORS.NO_MATCH,
			FETCH_ERRORS.CATCH_ALL_EXCEPT_UNAUTHORIZED
		],
		method: FETCH_METHODS.PUT,
		bodyData: JSON.stringify({ decision })
	});
const returnScope = () => {
	const account = getAuthenticatedPreferenceIdentity();
	const login = getDraftAuthSessionIdentity();
	return account && login ? JSON.stringify([account, login]) : null;
};
function completed(scope?: string, mark = false) {
	if (!scope) return false;
	const key = 'supervision-returns-complete:' + scope;
	try {
		if (mark) window.sessionStorage.setItem(key, '1');
		return window.sessionStorage.getItem(key) === '1';
	} catch {
		return false;
	}
}

type ReturnActions = { load?: typeof read; answer?: typeof respond };
export const SupervisorReturns = ({
	userId,
	...actions
}: ReturnActions & { userId?: string }) => {
	const identity = useSyncExternalStore(
		subscribeToAuthenticatedTenant,
		returnScope
	);
	if (userId && !identity) return null;
	const scope = userId ? (identity ?? undefined) : undefined;
	return <ReturnDialog key={scope} scope={scope} {...actions} />;
};
const ReturnDialog = ({
	scope,
	load = read,
	answer = respond
}: ReturnActions & { scope?: string }) => {
	const { t } = useTranslation();
	const { untilM } = useResponsive();
	const [rows, setRows] = useState<PendingReturn[]>([]);
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	useEffect(() => {
		if (completed(scope)) return;
		let active = true;
		void load()
			.then((result) => {
				if (!active || !Array.isArray(result)) return;
				if (!result.length) completed(scope, true);
				setRows(result);
			})
			.catch(() => {
				/* Retry on the next mount. */
			});
		return () => {
			active = false;
		};
	}, [load, scope]);
	const row = rows[0];
	if (!row) return null;
	const decide = async (decision: Decision) => {
		if (busy || (scope && scope !== returnScope())) return;
		setBusy(true);
		try {
			let remaining: PendingReturn[];
			try {
				await answer(row, decision);
				remaining = rows.slice(1);
			} catch (error) {
				if (
					!(
						error instanceof Error &&
						error.message === FETCH_ERRORS.NO_MATCH
					)
				)
					throw error;
				if (scope && scope !== returnScope()) return;
				remaining = await load();
			}
			if (scope && scope !== returnScope()) return;
			if (!remaining.length) completed(scope, true);
			setRows(remaining);
			setFailed(false);
		} catch {
			setFailed(true);
		} finally {
			setBusy(false);
		}
	};
	const close = () => {
		if (!busy) {
			completed(scope, true);
			setRows([]);
		}
	};
	const copy = (suffix: string) => t('managePeople.replace.' + suffix);
	const standInName = row.standInName?.trim();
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
				#{row.sessionId} · {copy('standIn')}
				{standInName ? ` · ${standInName}` : ''}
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
