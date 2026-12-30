import * as React from 'react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
	apiGetCaseHandoverConsentRule,
	type CaseHandoverConsentRule
} from '../../api/apiCaseHandover';
import { apiGetAgencyById } from '../../api/apiGetAgencyId';
import type {
	AgencyDataInterface,
	TopicsDataInterface
} from '../../globalState/interfaces';
import { ReactComponent as PersonIcon } from '../../resources/img/icons/person.svg';
import { chosenAvatarOf, counsellorChoiceOf } from '../../utils/avatarChoice';
import { Button, BUTTON_TYPES } from '../button/Button';
import { publicCounsellorName } from '../session/assignedConsultantLabel';
import { DepartmentLegalSection } from '../departmentLegal/DepartmentLegalSection';
import { CounsellorAvatar } from '../message/CounsellorAvatar';
import { agencyWebsiteHref } from '../registration/agencySelection/agencyWebsiteUrl';
import { Switch } from '../Switch';
import { CaseHandoverAlwaysAskConfirmDialog } from './CaseHandoverAlwaysAskConfirmDialog';
import { CaseHandoverInfoDialog } from './CaseHandoverClientCards';
import { useStandingAccessPreference } from './useStandingAccessPreference';
import './caseHandoverClientCards.styles.scss';

export interface AcceptanceAccessNoticeProps {
	sessionId: number;
	/** The assigned counsellor; only the publishable name is ever shown. */
	counsellor?: {
		displayName?: string;
		username?: string;
		avatarKind?: string | null;
		avatarId?: string | null;
	} | null;
	agency?: { id?: number; name?: string; url?: string } | null;
	/** Older sessions carry a bare topic name, which has no legal texts. */
	topic?: { id?: number; name?: string } | string | null;
	/** #420 preview: the text stays, every control is omitted. */
	readOnly?: boolean;
	/**
	 * ORISO-Frontend#1315: the room carries the supervision notice. The
	 * consent rule covers case access only, so the card must say that it
	 * does not cover the supervisor.
	 */
	supervisionActive?: boolean;
	onSetupNotifications?: () => void;
}

const RULES = ['ASK_BEFORE_ACCESS', 'INFORM', 'ALWAYS_ASK', 'TEAM_COUNSELLING'];
const AVATAR_SIZE = 40;

/** Unknown, unavailable and "no additional access" all answer null. */
const useConsentRule = (sessionId: number) => {
	const [rule, setRule] = useState<CaseHandoverConsentRule | null>(null);
	const [version, setVersion] = useState(0);
	useEffect(() => {
		let abandoned = false;
		apiGetCaseHandoverConsentRule(sessionId).then(
			(answer) => {
				if (abandoned) return;
				setRule(
					answer?.sessionId === sessionId &&
						RULES.includes(answer.rule)
						? answer
						: null
				);
			},
			// Nothing is guessed: before the first answer the rule stays
			// empty, and a failed re-read keeps what was already shown.
			() => {}
		);
		return () => {
			abandoned = true;
		};
	}, [sessionId, version]);
	const reload = useCallback(() => setVersion((v) => v + 1), []);
	return { rule, reload };
};

/** The centre's website and the privacy text of the department concerned. */
const TeamCentreLinks = ({
	agency,
	topic
}: Pick<AcceptanceAccessNoticeProps, 'agency' | 'topic'>) => {
	const [centre, setCentre] = useState<AgencyDataInterface | null>(null);
	const agencyId = agency?.id;
	useEffect(() => {
		if (agencyId === undefined) return;
		let abandoned = false;
		void apiGetAgencyById(agencyId).then((loaded) => {
			if (!abandoned) setCentre(loaded);
		});
		return () => {
			abandoned = true;
		};
	}, [agencyId]);
	const name = centre?.name || agency?.name;
	const href = agencyWebsiteHref(centre?.url || agency?.url);
	return (
		<>
			{name && (
				<p className="messageItem__systemNotificationDescription">
					{href ? (
						<a href={href} target="_blank" rel="noreferrer">
							{name}
						</a>
					) : (
						name
					)}
				</p>
			)}
			{centre && topic instanceof Object && topic.id !== undefined && (
				<DepartmentLegalSection
					agency={centre}
					// SAFETY: DepartmentLegalSection reads only the id and name.
					topic={
						{
							id: topic.id,
							name: topic.name ?? ''
						} as TopicsDataInterface
					}
					variant="modal"
				/>
			)}
		</>
	);
};

/**
 * Body of the Carimat acceptance card for Mailberatung (FE#2400): who can read
 * the counselling. The rule is read from UserService, never derived here.
 */
export const AcceptanceAccessNotice = ({
	sessionId,
	counsellor,
	agency,
	topic,
	readOnly = false,
	supervisionActive = false,
	onSetupNotifications
}: AcceptanceAccessNoticeProps) => {
	const { t } = useTranslation();
	const { rule, reload } = useConsentRule(sessionId);
	const { preference, saving, error, save, load } =
		useStandingAccessPreference(sessionId);
	const [confirming, setConfirming] = useState(false);
	const [infoOpen, setInfoOpen] = useState(false);

	// The direct switch belongs wherever somebody may read without asking.
	const switchable =
		!readOnly &&
		(rule?.rule === 'INFORM' ||
			rule?.rule === 'ALWAYS_ASK' ||
			(rule?.rule === 'ASK_BEFORE_ACCESS' &&
				rule.someAccessWithoutAsking));
	useEffect(() => {
		if (switchable) void load();
	}, [switchable, load]);

	const store = async (alwaysAsk: boolean) => {
		try {
			await save(alwaysAsk);
		} catch {
			return; // The hook reports it; the shown rule stays as it was.
		}
		reload();
	};

	const alwaysAsk = preference
		? preference.alwaysAskBeforeAdditionalAccess
		: rule?.rule === 'ALWAYS_ASK';
	let ruleKey: string | null = null;
	if (rule?.rule === 'TEAM_COUNSELLING') ruleKey = 'team';
	else if (rule && alwaysAsk) ruleKey = 'alwaysAsk';
	else if (rule?.rule === 'INFORM') ruleKey = 'inform';
	else if (rule?.rule === 'ASK_BEFORE_ACCESS') ruleKey = 'askBeforeAccess';

	const publicName = publicCounsellorName(counsellor);
	const choice = counsellorChoiceOf(chosenAvatarOf(counsellor));

	return (
		<>
			{rule && (
				<p className="messageItem__systemNotificationDescription">
					<strong>{t('caseHandover.acceptedAccess.subtitle')}</strong>
				</p>
			)}
			<div className="caseHandoverAccess__counsellor">
				{publicName || choice.kind === 'motif' ? (
					<CounsellorAvatar
						choice={choice}
						displayName={publicName}
						size={AVATAR_SIZE}
					/>
				) : (
					<PersonIcon
						className="caseHandoverAccess__fallback"
						data-testid="acceptance-counsellor-fallback"
						aria-hidden
						focusable="false"
					/>
				)}
				<span>
					{publicName || t('caseHandover.accepted.advisorFallback')}
				</span>
			</div>
			{ruleKey && (
				<output className="messageItem__systemNotificationDescription caseHandoverAccess__rule">
					{t(`caseHandover.acceptedAccess.${ruleKey}`)}
				</output>
			)}
			{ruleKey === 'askBeforeAccess' && rule.someAccessWithoutAsking && (
				<p className="messageItem__systemNotificationDescription">
					{t('caseHandover.acceptedAccess.exceptions')}
				</p>
			)}
			{supervisionActive && (
				<p className="messageItem__systemNotificationDescription">
					{t('caseHandover.acceptedAccess.supervision')}
				</p>
			)}
			{ruleKey === 'team' && (
				<TeamCentreLinks agency={agency} topic={topic} />
			)}
			{switchable && preference && (
				<div className="caseHandoverMessage__optOutSwitch">
					<span aria-hidden="true">
						{t('caseHandover.acceptedAccess.withoutAsking')}
					</span>
					<Switch
						aria-label={t(
							'caseHandover.acceptedAccess.withoutAsking'
						)}
						checked={!preference.alwaysAskBeforeAdditionalAccess}
						disabled={saving}
						onChange={(allowed: boolean) => {
							if (allowed) void store(false);
							else setConfirming(true);
						}}
					/>
				</div>
			)}
			{switchable && error && (
				<p role="alert">
					{t('caseHandover.standingPreference.saveFailed')}
				</p>
			)}
			{rule && !readOnly && (
				<Button
					className="caseHandoverInformational__more"
					ariaHasPopup="dialog"
					item={{
						type: BUTTON_TYPES.LINK_INLINE,
						label: t('caseHandover.consent.info.more')
					}}
					buttonHandle={() => setInfoOpen(true)}
				/>
			)}
			<CaseHandoverAlwaysAskConfirmDialog
				open={confirming}
				onCancel={() => setConfirming(false)}
				onConfirm={() => {
					setConfirming(false);
					void store(true);
				}}
			/>
			<CaseHandoverInfoDialog
				open={infoOpen}
				onClose={() => setInfoOpen(false)}
				onSetupNotifications={onSetupNotifications}
			/>
		</>
	);
};
