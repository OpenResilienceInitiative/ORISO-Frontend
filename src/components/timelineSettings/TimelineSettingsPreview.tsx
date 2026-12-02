import React from 'react';
import type { TimelineSettings } from '../../utils/timelineSettings/model';

/** Rows the sketch shows; the appointment area takes its share of them. */
const ROWS = 5;
const UPCOMING_ROWS: Record<TimelineSettings['reveal'], number> = {
	none: 0,
	next: 1,
	half: 2,
	most: 4
};

const Row = ({
	kind,
	date
}: {
	kind: 'upcoming' | 'past';
	date?: TimelineSettings['pastDate'];
}) => (
	<span
		className={`timelineSettingsPreview__row timelineSettingsPreview__row--${kind}`}
	>
		<span className="timelineSettingsPreview__avatar" />
		<span className="timelineSettingsPreview__lines">
			{kind === 'past' && date === 'line' && (
				<span className="timelineSettingsPreview__dateLine" />
			)}
			<span className="timelineSettingsPreview__text" />
			<span className="timelineSettingsPreview__text timelineSettingsPreview__text--short" />
		</span>
		{kind === 'past' && date === 'corner' && (
			<span className="timelineSettingsPreview__dateCorner" />
		)}
	</span>
);

/**
 * A sketch of the conversation list for the chosen settings (#2558 follow-up,
 * Frank: "Was meinst du mit zwei Bereichen überhaupt?"). Decorative only: the
 * hint under every group says the same in words, so it is hidden from
 * screen readers.
 */
export const TimelineSettingsPreview = ({
	settings
}: {
	settings: Pick<TimelineSettings, 'scrollModel' | 'reveal' | 'pastDate'>;
}) => {
	const upcoming = UPCOMING_ROWS[settings.reveal];
	const past = ROWS - upcoming;
	const upcomingRows = Array.from({ length: upcoming }, (_, i) => (
		<Row key={`u${i}`} kind="upcoming" />
	));
	const pastRows = Array.from({ length: past }, (_, i) => (
		<Row key={`p${i}`} kind="past" date={settings.pastDate} />
	));
	return (
		<div
			className={`timelineSettingsPreview timelineSettingsPreview--${settings.scrollModel}`}
			aria-hidden="true"
			data-cy="timeline-settings-preview"
			data-scroll-model={settings.scrollModel}
			data-reveal={settings.reveal}
			data-past-date={settings.pastDate}
		>
			{settings.scrollModel === 'panes' ? (
				<>
					<span className="timelineSettingsPreview__pane timelineSettingsPreview__pane--upcoming">
						<span className="timelineSettingsPreview__grip" />
						{upcomingRows}
					</span>
					<span className="timelineSettingsPreview__pane">
						{pastRows}
					</span>
				</>
			) : (
				<span className="timelineSettingsPreview__pane">
					{upcomingRows}
					<span className="timelineSettingsPreview__now" />
					{pastRows}
				</span>
			)}
		</div>
	);
};
