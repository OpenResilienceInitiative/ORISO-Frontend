/**
 * FE#2974: the ended supervisions of a case in the side panel. Same organism
 * as the supervision room, without anything that writes: no composer, no
 * calls, no answers, no delete.
 */
import * as React from 'react';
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

export interface SupervisionHistoryPanelProps {
	incomplete: boolean;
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
	incomplete,
	timeline,
	headerNav,
	...panel
}: SupervisionHistoryPanelProps) => {
	const { t: translate } = useTranslation();
	const title = translate('supervision.history.title');
	return (
		<SidePanel
			{...panel}
			timelineKey="supervision-history"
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
				<InfoBanner
					data-cy="supervision-history-banner"
					title={translate('supervision.history.notice.title')}
					text={[
						translate('supervision.history.notice.text'),
						incomplete &&
							translate(
								'notifications.center.preview.loadOlderFailed'
							)
					]
						.filter(Boolean)
						.join(' ')}
				/>
			}
			timeline={
				<MessageTimeline
					{...timeline}
					keyPrefix="supervision-history-"
					renderMode="main"
					threadsEnabled={false}
				/>
			}
		/>
	);
};
