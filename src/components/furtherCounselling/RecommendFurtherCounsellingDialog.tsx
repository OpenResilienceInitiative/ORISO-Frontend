import * as React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, TextField } from '@mui/material';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import './furtherCounselling.styles.scss';
import { ReactComponent as RecommendIcon } from '../../resources/img/icons/arrow-forward.svg';
import { apiGetTopicsData } from '../../api/apiGetTopicsData';
import { apiPostFurtherCounsellingRecommendation } from '../../api/apiFurtherCounselling';
import { FETCH_ERRORS } from '../../api/fetchData';
import { TopicsDataInterface } from '../../globalState/interfaces';
import {
	getRegistrationTopicDisplay,
	getRegistrationTopicIcon,
	getRegistrationTopicKey
} from '../registration/registrationDesign/registrationDesign';
import { TopicSearchField } from '../registration/topicSearch/TopicSearchField';
import { buildTopicSearchIndex } from '../registration/topicSearch/topicSearchEngine';
import { buildTopicSearchDocuments } from '../registration/topicSearch/topicSearchDocuments';
import { FURTHER_COUNSELLING_NOTE_MAX_LENGTH } from './furtherCounsellingNotices';

export interface RecommendFurtherCounsellingDialogProps {
	open: boolean;
	sessionId: number;
	/** Topic of the conversation: preselected, still changeable. */
	currentTopicId?: number;
	onClose: () => void;
	/** The backend accepted the recommendation and posted the card. */
	onSent: () => void;
}

const errorKey = (error: unknown): string => {
	const message = error instanceof Error ? error.message : '';
	if (message === FETCH_ERRORS.FORBIDDEN)
		return 'furtherCounselling.recommend.errorForbidden';
	if (message === FETCH_ERRORS.CONFLICT)
		return 'furtherCounselling.recommend.errorConflict';
	return 'furtherCounselling.recommend.error';
};

/**
 * FE#1876: the assigned counsellor picks a topic (the registration catalogue,
 * current topic included) and may add a note. The backend posts the card.
 */
export const RecommendFurtherCounsellingDialog = ({
	open,
	sessionId,
	currentTopicId,
	onClose,
	onSent
}: RecommendFurtherCounsellingDialogProps) => {
	const { t: translate, i18n } = useTranslation();
	const locale = i18n?.language;
	const [topics, setTopics] = useState<TopicsDataInterface[]>([]);
	const [topicsFailed, setTopicsFailed] = useState(false);
	const [topicId, setTopicId] = useState<number | null>(null);
	const [note, setNote] = useState('');
	const [sending, setSending] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		if (!open) return;
		let active = true;
		apiGetTopicsData()
			.then((response) => {
				if (!active) return;
				const catalogue = response ?? [];
				setTopics(catalogue);
				// A topic outside the catalogue could not be shown or sent.
				if (catalogue.some(({ id }) => id === currentTopicId)) {
					setTopicId((picked) => picked ?? currentTopicId ?? null);
				}
				setTopicsFailed(false);
			})
			.catch(() => active && setTopicsFailed(true));
		return () => {
			active = false;
		};
	}, [open, currentTopicId]);

	// Same catalogue, icons and multilingual search terms as registration.
	const search = useMemo(
		() => ({
			entries: topics.map((topic) => ({
				topicId: topic.id,
				title:
					getRegistrationTopicDisplay(topic, locale)?.title ||
					topic.name,
				icon: getRegistrationTopicIcon(topic)
			})),
			index: buildTopicSearchIndex(
				buildTopicSearchDocuments(
					topics.map((topic) => ({
						id: topic.id,
						key: getRegistrationTopicKey(topic),
						extraTitles: [
							topic.name,
							topic.titles?.long,
							topic.titles?.short
						].filter((title): title is string => Boolean(title)),
						extraDescription: topic.description
					}))
				)
			)
		}),
		[locale, topics]
	);

	const submit = () => {
		if (topicId == null || sending) return;
		setSending(true);
		setError(null);
		apiPostFurtherCounsellingRecommendation(
			sessionId,
			topicId,
			note.trim() || undefined
		)
			.then(() => {
				setSending(false);
				onSent();
			})
			.catch((failure) => {
				setSending(false);
				setError(errorKey(failure));
			});
	};

	return (
		<M3Dialog
			open={open}
			onClose={onClose}
			// Same icon as the menu row that opens this dialog.
			icon={<RecommendIcon />}
			title={translate('furtherCounselling.recommend.title')}
			description={translate('furtherCounselling.recommend.intro')}
			closeLabel={translate('app.close')}
			data-testid="recommend-further-counselling-dialog"
			className="recommendFurtherCounsellingDialog"
			actions={[
				{
					label: translate('furtherCounselling.recommend.cancel'),
					onClick: onClose
				},
				{
					label: translate('furtherCounselling.recommend.submit'),
					onClick: submit,
					primary: true,
					disabled: topicId == null || sending,
					busy: sending,
					testId: 'recommend-further-counselling-submit'
				}
			]}
		>
			<div className="recommendFurtherCounsellingDialog__fields">
				{topicsFailed && (
					<Alert severity="error">
						{translate(
							'furtherCounselling.recommend.topicsUnavailable'
						)}
					</Alert>
				)}
				<TopicSearchField
					id="recommendTopicSearch"
					label={translate('furtherCounselling.recommend.topicLabel')}
					entries={search.entries}
					index={search.index}
					value={topicId}
					onChange={setTopicId}
					data-cy="recommend-further-counselling-topic"
				/>
				<TextField
					id="recommendNote"
					label={translate('furtherCounselling.recommend.noteLabel')}
					multiline
					minRows={3}
					value={note}
					onChange={(event) =>
						setNote(
							event.target.value.slice(
								0,
								FURTHER_COUNSELLING_NOTE_MAX_LENGTH
							)
						)
					}
					inputProps={{
						maxLength: FURTHER_COUNSELLING_NOTE_MAX_LENGTH
					}}
					helperText={
						<span className="recommendFurtherCounsellingDialog__helper">
							<span>
								{translate(
									'furtherCounselling.recommend.noteHint'
								)}
							</span>
							<span aria-live="polite">
								{translate(
									'furtherCounselling.recommend.noteCounter',
									{
										count: note.length,
										max: FURTHER_COUNSELLING_NOTE_MAX_LENGTH
									}
								)}
							</span>
						</span>
					}
				/>
				{error && (
					<Alert severity="error" role="alert">
						{translate(error)}
					</Alert>
				)}
			</div>
		</M3Dialog>
	);
};
