import * as React from 'react';
import { useContext, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Divider, Stack, Typography } from '@mui/material';
import { Headline } from '../headline/Headline';
import { Button, BUTTON_TYPES } from '../button/Button';
import { Switch } from '../Switch';
import { VideoCheck } from '../waitingRoom/callEntry/VideoCheck';
import { DevicePicker } from '../waitingRoom/callEntry/DevicePicker';
import { CallNotice } from '../waitingRoom/callEntry/CallNotice';
import {
	SpeakerTest,
	type SpeakerTestState
} from '../waitingRoom/callEntry/SpeakerTest';
import { useCallDeviceCheck } from '../waitingRoom/callEntry/useCallDeviceCheck';
import type { CallDeviceKind } from '../waitingRoom/callEntry/callEntryTypes';
import {
	type CallDevicePreferences,
	preferenceFieldFor,
	preferredLabel,
	useCallDevicePreferences
} from '../call/devicePreferences';

import {
	AUTHORITIES,
	hasUserAuthority,
	UserDataContext
} from '../../globalState';
import { personAvatarChoiceOf } from '../../utils/avatarChoice';
import {
	COUNSELLOR_AVATAR_FILL,
	COUNSELLOR_AVATAR_INK
} from '../../utils/avatarColours';
import { CounsellorAvatar } from '../message/CounsellorAvatar';

const KINDS: CallDeviceKind[] = ['camera', 'microphone', 'speaker'];

const quietSx = { color: 'text.secondary' } as const;

export interface CallDeviceSettingsProps {
	/** Stories and tests; the app uses the browser's own. */
	mediaDevices?: MediaDevices;
}

/**
 * Profil → Einstellungen → Kamera & Ton (ORISO-Frontend#2558 D1): the
 * counsellor's camera, microphone and speaker for calls, a preview to try
 * them, and background blur. Saved in this browser only
 * (`devicePreferences`); the pre-join check and Element Call start with it.
 *
 * The camera and microphone are asked for only when the person presses
 * "Geräte testen", never on opening the page, and released when the test
 * ends or the page is left.
 */
export const CallDeviceSettings = ({
	mediaDevices
}: CallDeviceSettingsProps) => {
	const { t } = useTranslation();
	const [preferences, update] = useCallDevicePreferences();
	const [testing, setTesting] = useState(false);
	const anythingSaved = Object.keys(preferences).length > 0;

	return (
		<Stack spacing={2} className="callDeviceSettings">
			<div className="profile__content__title">
				<Headline text={t('callDevices.title')} semanticLevel="5" />
			</div>
			<Typography variant="body2" sx={quietSx}>
				{t('callDevices.intro')}
			</Typography>

			{testing ? (
				<DeviceTest
					preferences={preferences}
					onPick={(kind, label) =>
						update({ [preferenceFieldFor(kind)]: label })
					}
					mediaDevices={mediaDevices}
					onStop={() => setTesting(false)}
				/>
			) : (
				<>
					<SavedDevices preferences={preferences} />
					<Stack spacing={1} alignItems="flex-start">
						<Button
							item={{
								type: BUTTON_TYPES.PRIMARY,
								label: t('callDevices.start')
							}}
							buttonHandle={() => setTesting(true)}
							testingAttribute="call-devices-start"
						/>
						<Typography variant="body2" sx={quietSx}>
							{t('callDevices.startHint')}
						</Typography>
					</Stack>
				</>
			)}

			<Divider />
			<Box data-testid="call-devices-blur">
				<Switch
					checked={preferences.backgroundBlur ?? false}
					onChange={(checked) => update({ backgroundBlur: checked })}
					titleKey="callDevices.blur"
					descriptionKey="callDevices.blurNote"
				/>
			</Box>

			{anythingSaved && (
				<Box>
					<Button
						item={{
							type: BUTTON_TYPES.TERTIARY,
							label: t('callDevices.reset')
						}}
						buttonHandle={() =>
							update({
								microphoneLabel: undefined,
								cameraLabel: undefined,
								speakerLabel: undefined,
								backgroundBlur: undefined
							})
						}
						testingAttribute="call-devices-reset"
					/>
				</Box>
			)}
		</Stack>
	);
};

/** Before the test: what is saved, without asking the browser for anything. */
const SavedDevices = ({
	preferences
}: {
	preferences: CallDevicePreferences;
}) => {
	const { t } = useTranslation();
	return (
		<Box
			component="dl"
			data-testid="call-devices-saved"
			sx={{
				'm': 0,
				'display': 'grid',
				'gridTemplateColumns': 'max-content minmax(0, 1fr)',
				'columnGap': 2,
				'rowGap': 0.5,
				'& dt': { fontWeight: 600 },
				'& dd': { m: 0, overflowWrap: 'anywhere' }
			}}
		>
			{KINDS.map((kind) => (
				<React.Fragment key={kind}>
					<Typography component="dt" variant="body2">
						{t(`callDevices.${kind}`)}
					</Typography>
					<Typography component="dd" variant="body2">
						{preferredLabel(preferences, kind) ??
							t('callDevices.browserDefault')}
					</Typography>
				</React.Fragment>
			))}
		</Box>
	);
};

interface DeviceTestProps {
	preferences: CallDevicePreferences;
	onPick: (kind: CallDeviceKind, label: string) => void;
	mediaDevices?: MediaDevices;
	onStop: () => void;
}

/**
 * The running test: mounted only while it runs, so the camera and the
 * microphone are released on "Test beenden" and when the page is left
 * (`useLiveCallDevices` stops the tracks on unmount).
 */
const DeviceTest = ({
	preferences,
	onPick,
	mediaDevices,
	onStop
}: DeviceTestProps) => {
	const { t } = useTranslation();
	// The saved devices open the test; a pick afterwards is the person's.
	const [preferred] = useState(preferences);
	const device = useCallDeviceCheck('video', { mediaDevices, preferred });
	const [speakerState, setSpeakerState] = useState<SpeakerTestState>('idle');
	const { check } = device;
	const { userData } = useContext(UserDataContext);
	const isConsultant = hasUserAuthority(
		AUTHORITIES.CONSULTANT_DEFAULT,
		userData
	);
	// A counsellor sees themself as everyone in the call sees them: their
	// motif or initials on the brand pair, never a derived animal.
	const counsellorChoice = isConsultant
		? personAvatarChoiceOf(userData, true)
		: null;
	const previewAvatar = counsellorChoice
		? {
				...check.avatar,
				bg: COUNSELLOR_AVATAR_FILL,
				iconColor: COUNSELLOR_AVATAR_INK
			}
		: check.avatar;
	const counsellorFace =
		counsellorChoice && counsellorChoice.kind !== 'animal'
			? (size: number) => (
					<CounsellorAvatar
						choice={counsellorChoice}
						displayName={userData?.displayName}
						firstName={userData?.firstName}
						lastName={userData?.lastName}
						username={userData?.userName}
						size={size}
					/>
				)
			: undefined;

	const stop = (
		<Box>
			<Button
				item={{
					type: BUTTON_TYPES.SECONDARY,
					label: t('callDevices.stop')
				}}
				buttonHandle={onStop}
				testingAttribute="call-devices-stop"
			/>
		</Box>
	);

	if (check.blocker) {
		return (
			<Stack spacing={2} data-testid="call-devices-test">
				<CallNotice blocker={check.blocker} compact />
				<Stack
					direction="row"
					spacing={1}
					flexWrap="wrap"
					justifyContent="center"
					useFlexGap
				>
					<Button
						item={{
							type: BUTTON_TYPES.PRIMARY,
							label: t('callDevices.retry')
						}}
						buttonHandle={device.retry}
						testingAttribute="call-devices-retry"
					/>
					{stop}
				</Stack>
			</Stack>
		);
	}

	if (!device.settled) {
		return (
			<Stack spacing={2} data-testid="call-devices-test">
				<Typography variant="body2" component="output">
					{t('callDevices.asking')}
				</Typography>
				{stop}
			</Stack>
		);
	}

	const missing = KINDS.flatMap((kind) => {
		const label = preferredLabel(preferences, kind);
		return label &&
			check.devices[kind].length > 0 &&
			!check.devices[kind].some((d) => d.label === label)
			? [label]
			: [];
	});

	return (
		<Stack spacing={2} data-testid="call-devices-test">
			<VideoCheck
				name={check.name}
				avatar={previewAvatar}
				face={counsellorFace}
				stream={check.stream}
				cameraOn={check.cameraOn && device.cameraAvailable}
				cameraAvailable={device.cameraAvailable}
				micOn={check.micOn}
				micLevel={check.micLevel}
				onToggleCamera={check.onToggleCamera}
				onCameraRetry={check.onCameraRetry}
				onToggleMic={check.onToggleMic}
			/>
			<Stack spacing={1.5}>
				{KINDS.map((kind) => {
					const list = check.devices[kind];
					if (kind === 'speaker' && list.length === 0) {
						return (
							<Stack key={kind} spacing={0.5}>
								<Typography variant="body2" fontWeight={600}>
									{t('callDevices.speaker')}
								</Typography>
								<Typography
									variant="body2"
									sx={quietSx}
									data-testid="call-devices-speaker-browser"
								>
									{t('callDevices.speakerNotChoosable')}
								</Typography>
							</Stack>
						);
					}
					if (list.length === 0) return null;
					return (
						<Stack key={kind} spacing={0.5}>
							<Typography variant="body2" fontWeight={600}>
								{t(`callDevices.${kind}`)}
							</Typography>
							<Box sx={{ display: 'flex' }}>
								<DevicePicker
									kind={kind}
									kindLabel={t(`callDevices.${kind}`)}
									devices={list}
									selectedId={check.selection[kind]}
									onSelect={(id) => {
										check.onSelectDevice(kind, id);
										if (kind === 'speaker')
											setSpeakerState('idle');
										const label = list.find(
											(d) => d.id === id
										)?.label;
										if (label) onPick(kind, label);
									}}
								/>
							</Box>
						</Stack>
					);
				})}
			</Stack>
			{missing.map((label) => (
				<Typography key={label} variant="body2" sx={quietSx}>
					{t('callDevices.savedMissing', { label })}
				</Typography>
			))}
			<SpeakerTest
				state={speakerState}
				onChange={setSpeakerState}
				sinkId={check.selection.speaker}
			/>
			{stop}
		</Stack>
	);
};
