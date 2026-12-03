import * as React from 'react';
import { useMemo, useState } from 'react';
import { Autocomplete, Avatar, InputAdornment, TextField } from '@mui/material';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import { useTranslation } from 'react-i18next';
import { TopicSearchIndex, searchTopics } from './topicSearchEngine';
import {
	RegistrationTopicSearchEntry,
	TopicSearchOptionRow
} from './RegistrationTopicSearch';

export interface TopicSearchFieldProps {
	'id': string;
	/** Already translated. */
	'label': string;
	'entries': RegistrationTopicSearchEntry[];
	'index': TopicSearchIndex;
	'value': number | null;
	'onChange': (topicId: number | null) => void;
	'disabled'?: boolean;
	'data-cy'?: string;
}

const MIN_QUERY_LENGTH = 2;

/**
 * Inline topic picker for forms (e.g. "Weitere Beratung empfehlen"): the same
 * on-device, multilingual search and suggestion rows as the registration
 * header search, but as a field that keeps its choice. Below two characters it
 * lists every topic alphabetically, so it also works without typing.
 */
export const TopicSearchField = ({
	id,
	label,
	entries,
	index,
	value,
	onChange,
	disabled,
	'data-cy': dataCy
}: TopicSearchFieldProps) => {
	const { t, i18n } = useTranslation();
	const [query, setQuery] = useState('');
	const sortLocale = i18n?.language?.split('@')[0];

	const sorted = useMemo(
		() =>
			[...entries].sort((a, b) =>
				a.title.localeCompare(b.title, sortLocale)
			),
		[entries, sortLocale]
	);
	const entryById = useMemo(
		() => new Map(entries.map((entry) => [entry.topicId, entry])),
		[entries]
	);
	const selected = value != null ? (entryById.get(value) ?? null) : null;

	const options = useMemo(() => {
		const trimmed = query.trim();
		if (
			trimmed.length < MIN_QUERY_LENGTH ||
			(selected && trimmed === selected.title)
		) {
			return sorted;
		}
		return searchTopics(index, trimmed)
			.filter(({ topicId }) => entryById.has(topicId))
			.map((result) => ({
				...entryById.get(result.topicId)!,
				...result
			}));
	}, [entryById, index, query, selected, sorted]);

	return (
		<Autocomplete<RegistrationTopicSearchEntry, false, false, false>
			id={id}
			options={options}
			value={selected}
			inputValue={query}
			disabled={disabled}
			filterOptions={(list) => list}
			getOptionLabel={(option) => option.title}
			isOptionEqualToValue={(a, b) => a.topicId === b.topicId}
			onInputChange={(_, next) => setQuery(next)}
			onChange={(_, option) => onChange(option?.topicId ?? null)}
			autoHighlight
			noOptionsText={t('registration.topic.search.noResults')}
			slotProps={{
				paper: {
					sx: {
						mt: 1,
						borderRadius: '16px',
						boxShadow: '0 8px 28px rgba(0, 0, 0, 0.16)',
						// The list sits on the dialog's own surface tone, not on
						// a bright white sheet (Frank, 2 Dec 2026).
						backgroundColor:
							'var(--m3-surface-container-high, #ece6e6)',
						backgroundImage: 'none',
						color: 'var(--m3-on-surface, #1b1b1c)'
					}
				}
			}}
			ListboxProps={{ style: { maxHeight: 320 } }}
			renderOption={({ key, ...props }, option) => (
				<TopicSearchOptionRow key={key} {...props} option={option} />
			)}
			renderInput={(params) => (
				<TextField
					{...params}
					label={label}
					placeholder={t('registration.topic.search.placeholder')}
					inputProps={{
						...params.inputProps,
						'data-cy': dataCy
					}}
					InputProps={{
						...params.InputProps,
						startAdornment: (
							<InputAdornment position="start" sx={{ ml: 0.5 }}>
								{selected?.icon ? (
									<Avatar
										src={selected.icon}
										variant="rounded"
										alt=""
										data-testid="topic-search-field-icon"
										sx={{
											width: 28,
											height: 28,
											borderRadius: '8px',
											bgcolor:
												'var(--m3-surface-container, #f1eded)'
										}}
									/>
								) : (
									<SearchRoundedIcon
										sx={{
											color: 'var(--m3-on-surface-variant)'
										}}
									/>
								)}
							</InputAdornment>
						)
					}}
				/>
			)}
		/>
	);
};
