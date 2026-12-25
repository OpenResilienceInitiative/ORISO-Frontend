import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Button } from '@mui/material';
import { OptionStepper } from '../../optionStepper/OptionStepper';
import {
	callBackChoices,
	callBackTime,
	DECLINE_REPLY_CODES,
	DeclineReply,
	stepCallBack
} from './declineReply';

export interface DeclineReplyPickerProps {
	/** `null`: no quick reply goes along. */
	value: DeclineReply | null;
	onChange: (reply: DeclineReply | null) => void;
	/** Fixed clock (Storybook, tests). */
	nowMs?: number;
}

const replySx = {
	'justifyContent': 'flex-start',
	'textAlign': 'start',
	'textTransform': 'none',
	'fontSize': 14,
	'fontWeight': 500,
	'lineHeight': '20px',
	'letterSpacing': '0.1px',
	'minHeight': 40,
	'px': 2,
	'borderRadius': '20px',
	'color': 'var(--m3-on-surface, #1b1b1c)',
	'borderColor': 'var(--m3-outline-variant, #c4c7c8)',
	'backgroundColor': 'var(--m3-surface-container-lowest, #ffffff)',
	'&:hover': {
		borderColor: 'var(--m3-outline-variant, #c4c7c8)',
		backgroundColor: 'var(--m3-surface-container, #f0edee)'
	},
	'&:focus-visible': {
		outline: '2px solid var(--oriso-primary-text, #a5000a)',
		outlineOffset: 2
	},
	'&[aria-pressed="true"]': {
		color: 'var(--m3-on-secondary-container, #fbf4d3)',
		borderColor: 'transparent',
		backgroundColor: 'var(--m3-secondary-container, #646d78)'
	}
} as const;

/**
 * "Schnellantwort" (FE#2584): three ready-made sentences, one at a time, and
 * under the chosen one a time to talk instead. Presentational; the decline
 * button of the call card or knock notice around it sends the choice.
 */
export const DeclineReplyPicker = ({
	value,
	onChange,
	nowMs
}: DeclineReplyPickerProps) => {
	const { t, i18n } = useTranslation();
	/* One clock for as long as the area is open: the list and the steps must
	   not move under the counsellor. */
	const [openedAt] = React.useState(() => Date.now());
	const now = nowMs ?? openedAt;
	const choices = React.useMemo(() => callBackChoices(now), [now]);

	return (
		<Box
			component="fieldset"
			aria-label={t('calls.declineReply.label')}
			data-testid="decline-reply-picker"
			sx={{
				display: 'flex',
				flexDirection: 'column',
				gap: 1,
				m: 0,
				p: 0,
				border: 0,
				minWidth: 0,
				width: '100%',
				textAlign: 'start'
			}}
		>
			{DECLINE_REPLY_CODES.map((code) => {
				const chosen = value?.code === code;
				return (
					<Button
						key={code}
						variant="outlined"
						aria-pressed={chosen}
						/* Pressed again: declining stays plain. The time stays
						   when only the sentence changes. */
						onClick={() =>
							onChange(
								chosen
									? null
									: {
											code,
											callBackAt:
												value?.callBackAt ?? null
										}
							)
						}
						sx={replySx}
						data-testid={`decline-reply-${code}`}
					>
						{t(`calls.declineReply.${code}`)}
					</Button>
				);
			})}
			{value && (
				<OptionStepper<number | null>
					label={t('calls.declineReply.callBack')}
					value={value.callBackAt}
					options={choices}
					format={(at) =>
						at === null
							? t('calls.declineReply.noTime')
							: callBackTime(at, i18n?.language, now)
					}
					step={(at, direction) => stepCallBack(at, direction, now)}
					lessLabel={t('calls.declineReply.earlier')}
					moreLabel={t('calls.declineReply.later')}
					onChange={(callBackAt) =>
						onChange({ ...value, callBackAt })
					}
					fieldTestId="decline-reply-time"
					aboveCalls
				/>
			)}
		</Box>
	);
};
