/**
 * FE#2974: the ended supervisions of a case in the side panel. Same organism
 * as the supervision room, without anything that writes: no composer, no
 * calls, no answers, no delete.
 */
import * as React from 'react';
import { Button } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { PanelHeader, type PanelHeaderProps } from '../chatStage/PanelHeader';
import {
	InfoBanner,
	SidePanel,
	type SidePanelProps
} from '../chatStage/SidePanel';
import {
	MessageTimeline,
	type MessageTimelineProps
} from '../session/MessageTimeline';
import { SupervisionPeopleContext } from './SupervisionPeopleContext';
import type { SupervisionPeople } from './supervisionPeople';

export interface SupervisionHistoryPanelProps {
	/** The history could not be looked up at all. */
	failed: boolean;
	/** Older messages are missing. */
	incomplete: boolean;
	onRetry: () => void;
	/** Names and avatars of whoever wrote here, as in the live panel. */
	people: SupervisionPeople;
	timeline: Pick<
		MessageTimelineProps,
		| 'messages'
		| 'clientName'
		| 'askerMatrixUserIdFor'
		| 'isMyMessage'
		| 'handleDecryptionErrors'
		| 'handleDecryptionSuccess'
		| 'e2eeParams'
		| 'decryptionFailures'
	>;
	headerNav: Pick<
		PanelHeaderProps,
		| 'channels'
		| 'activeChannelId'
		| 'onSelectChannel'
		| 'autoFocusChannelButton'
		| 'onBack'
		| 'hideBackButton'
		| 'onClose'
	>;
	variant?: SidePanelProps['variant'];
	className?: string;
	switcher?: SidePanelProps['switcher'];
}

export const SupervisionHistoryPanel = ({
	failed,
	incomplete,
	onRetry,
	people,
	timeline,
	headerNav,
	...panel
}: SupervisionHistoryPanelProps) => {
	const { t: translate } = useTranslation();
	const title = translate('supervision.history.title');
	const problem = failed
		? translate('supervision.history.loadFailed')
		: incomplete
			? translate('notifications.center.preview.loadOlderFailed')
			: null;
	return (
		<SidePanel
			{...panel}
			timelineKey="supervision-history"
			timelineFocusable
			label={translate('chatStage.panel.region', { title })}
			data-cy="stage-panel"
			header={
				<PanelHeader
					{...headerNav}
					kind="supervision-history"
					title={title}
					name={title}
				/>
			}
			banner={
				<>
					<InfoBanner
						data-cy="supervision-history-banner"
						title={translate('supervision.history.notice.title')}
						text={translate('supervision.history.notice.text')}
					/>
					{problem && (
						<div className="infoBanner" role="alert">
							<span className="infoBanner__text">{problem}</span>
							<Button
								variant="text"
								onClick={onRetry}
								sx={{ alignSelf: 'flex-start' }}
							>
								{translate('groupChat.loadError.retry')}
							</Button>
						</div>
					)}
				</>
			}
			timeline={
				<SupervisionPeopleContext.Provider value={people}>
					<MessageTimeline
						{...timeline}
						keyPrefix="supervision-history-"
						renderMode="main"
						threadsEnabled={false}
						previewMode="read"
					/>
				</SupervisionPeopleContext.Provider>
			}
		/>
	);
};
