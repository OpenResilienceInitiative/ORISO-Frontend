import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import VideocamOutlinedIcon from '@mui/icons-material/VideocamOutlined';
import { UserDataContext } from '../../globalState';
import { ProfileCard } from './ProfileCard';
import { CallDeviceSettings } from './CallDeviceSettings';
import {
	CALL_DEVICE_PREFERENCES_KEY,
	type CallDevicePreferences,
	readCallDevicePreferences
} from '../call/devicePreferences';
import './profile.styles';
import '../app/authenticatedApp.styles.scss';

/**
 * ORISO-Frontend#2558 D1: Profil → Einstellungen → "Kamera & Ton". The
 * counsellor picks camera, microphone and speaker, tries them, and switches
 * background blur; saved in this browser only, handed to the pre-join check
 * and to Element Call (`audioInput`, `videoInput`, `audioOutput`,
 * `backgroundBlur`).
 *
 * The browser's devices are faked (a painted canvas as the camera, a silent
 * tone as the microphone), so the real hooks run without a permission prompt.
 */

/* ---------- The browser's devices, faked ---------- */

type DeviceCase = 'several' | 'one' | 'blocked' | 'noSpeakerChoice';

const SEVERAL: [MediaDeviceKind, string, string][] = [
	['videoinput', 'cam-1', 'FaceTime HD-Kamera'],
	['videoinput', 'cam-2', 'Logitech C920'],
	['audioinput', 'mic-1', 'MacBook Pro-Mikrofon'],
	['audioinput', 'mic-2', 'Jabra Evolve2 Headset'],
	['audiooutput', 'spk-1', 'MacBook Pro-Lautsprecher'],
	['audiooutput', 'spk-2', 'Jabra Evolve2 Headset']
];

const listFor = (which: DeviceCase) => {
	if (which === 'one') {
		return SEVERAL.filter(([, id]) => id.endsWith('-1'));
	}
	if (which === 'noSpeakerChoice') {
		// Safari lists no outputs: the browser picks the speaker itself.
		return SEVERAL.filter(([kind]) => kind !== 'audiooutput');
	}
	return SEVERAL;
};

const fakeMediaDevices = (which: DeviceCase) => {
	const contexts: AudioContext[] = [];
	const asked = { count: 0 };
	const mediaDevices = {
		getUserMedia: async ({ video }: MediaStreamConstraints) => {
			asked.count += 1;
			if (which === 'blocked') {
				throw new DOMException('NotAllowedError', 'NotAllowedError');
			}
			const context = new AudioContext();
			contexts.push(context);
			const own = context.createMediaStreamDestination().stream;
			if (video) {
				const canvas = document.createElement('canvas');
				canvas.width = 640;
				canvas.height = 360;
				const paint = canvas.getContext('2d')!;
				const light = paint.createRadialGradient(
					200,
					90,
					20,
					320,
					180,
					420
				);
				light.addColorStop(0, '#8a7f74');
				light.addColorStop(1, '#2b2a2e');
				paint.fillStyle = light;
				paint.fillRect(0, 0, 640, 360);
				canvas
					.captureStream()
					.getTracks()
					.forEach((track) => own.addTrack(track));
			}
			return own;
		},
		enumerateDevices: async () =>
			listFor(which).map(([kind, deviceId, label]) => ({
				kind,
				deviceId,
				label,
				groupId: deviceId
			})),
		addEventListener: () => undefined,
		removeEventListener: () => undefined
	} as unknown as MediaDevices;
	return { mediaDevices, contexts, asked };
};

const fakes = new Map<string, ReturnType<typeof fakeMediaDevices>>();

const consultant = {
	userId: 'storybook-consultant',
	userName: 'blink.fish',
	userRoles: ['consultant'],
	grantedAuthorities: ['AUTHORIZATION_CONSULTANT_DEFAULT']
};

interface StoryArgs {
	devices: DeviceCase;
	saved?: CallDevicePreferences;
}

/** One card in the profile's card layout, as `ProfileCardList` renders it. */
const CardStage = ({ devices, storyId }: StoryArgs & { storyId: string }) => {
	const fake = React.useMemo(() => {
		const made = fakeMediaDevices(devices);
		fakes.set(storyId, made);
		return made;
	}, [devices, storyId]);
	React.useEffect(
		() => () => {
			fake.contexts.forEach((context) => void context.close());
		},
		[fake]
	);
	return (
		<UserDataContext.Provider
			value={
				{
					userData: consultant,
					reloadUserData: () => Promise.resolve(),
					setUserData: () => undefined
				} as never
			}
		>
			<div
				className="profile"
				style={{
					minHeight: '100vh',
					background: 'var(--m3-surface, #fdf8f8)'
				}}
			>
				<div className="profile__cards">
					<ProfileCard icon={VideocamOutlinedIcon}>
						<CallDeviceSettings mediaDevices={fake.mediaDevices} />
					</ProfileCard>
				</div>
			</div>
		</UserDataContext.Provider>
	);
};

const meta: Meta<StoryArgs> = {
	title: 'Profile/Call devices',
	parameters: { layout: 'fullscreen' },
	args: { devices: 'several' },
	beforeEach: ({ args }) => {
		localStorage.removeItem(CALL_DEVICE_PREFERENCES_KEY);
		if (args.saved) {
			localStorage.setItem(
				CALL_DEVICE_PREFERENCES_KEY,
				JSON.stringify(args.saved)
			);
		}
		return () => localStorage.removeItem(CALL_DEVICE_PREFERENCES_KEY);
	},
	render: (args, { id }) => <CardStage {...args} storyId={id} />
};
export default meta;

type Story = StoryObj<StoryArgs>;

const desktop1440 = { viewport: { value: 'desktop1440' } };
const phone390 = { viewport: { value: 'phone390' } };
const dark = { scheme: 'dark' };

const startTest = async (canvasElement: HTMLElement) => {
	const canvas = within(canvasElement);
	await userEvent.click(
		canvas.getByRole('button', { name: 'Geräte testen' })
	);
	return canvas;
};

const expectDevicesListed = async (canvasElement: HTMLElement) => {
	const canvas = await startTest(canvasElement);
	await waitFor(() =>
		expect(
			canvas.getByRole('button', {
				name: 'Mikrofon: MacBook Pro-Mikrofon'
			})
		).toBeEnabled()
	);
	return canvas;
};

/* ---------- States ---------- */

export const NoPermissionYet: Story = {
	name: 'Before the test: nothing asked yet',
	play: async ({ canvasElement, id }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole('button', { name: 'Geräte testen' })
		).toBeVisible();
		await expect(canvas.getAllByText('Standard des Browsers').length).toBe(
			3
		);
		// Opening the page never asks for the camera or the microphone.
		await expect(fakes.get(id)!.asked.count).toBe(0);
	}
};

export const SavedChoice: Story = {
	name: 'Before the test: saved devices',
	args: {
		saved: {
			cameraLabel: 'Logitech C920',
			microphoneLabel: 'Jabra Evolve2 Headset',
			speakerLabel: 'Jabra Evolve2 Headset',
			backgroundBlur: true
		}
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText('Logitech C920')).toBeVisible();
		await expect(canvas.getAllByText('Jabra Evolve2 Headset')).toHaveLength(
			2
		);
		await expect(
			canvas.getByRole('switch', { name: 'Hintergrund weichzeichnen' })
		).toBeChecked();
	}
};

export const DevicesListed: Story = {
	name: 'Test running: devices listed, pick saves',
	play: async ({ canvasElement }) => {
		const canvas = await expectDevicesListed(canvasElement);
		await expect(canvas.getByTestId('video-check')).toBeVisible();
		await expect(canvas.getByTestId('speaker-test')).toBeVisible();

		await userEvent.click(
			canvas.getByRole('button', {
				name: 'Mikrofon: MacBook Pro-Mikrofon'
			})
		);
		await userEvent.click(
			within(document.body).getByRole('menuitem', {
				name: 'Jabra Evolve2 Headset'
			})
		);
		await waitFor(() =>
			expect(readCallDevicePreferences().microphoneLabel).toBe(
				'Jabra Evolve2 Headset'
			)
		);

		await userEvent.click(
			canvas.getByRole('button', {
				name: 'Lautsprecher: MacBook Pro-Lautsprecher'
			})
		);
		await userEvent.click(
			within(document.body).getByRole('menuitem', {
				name: 'Jabra Evolve2 Headset'
			})
		);
		await waitFor(() =>
			expect(readCallDevicePreferences().speakerLabel).toBe(
				'Jabra Evolve2 Headset'
			)
		);
	}
};

export const OpensOnSavedDevices: Story = {
	name: 'Test running: opens on the saved devices',
	args: {
		saved: {
			microphoneLabel: 'Jabra Evolve2 Headset',
			cameraLabel: 'Logitech C920'
		}
	},
	play: async ({ canvasElement }) => {
		const canvas = await startTest(canvasElement);
		await waitFor(() =>
			expect(
				canvas.getByRole('button', {
					name: 'Mikrofon: Jabra Evolve2 Headset'
				})
			).toBeVisible()
		);
		await expect(
			canvas.getByRole('button', { name: 'Kamera: Logitech C920' })
		).toBeVisible();
	}
};

export const StopReleasesDevices: Story = {
	name: 'Test ended: back to the summary',
	play: async ({ canvasElement }) => {
		const canvas = await expectDevicesListed(canvasElement);
		await userEvent.click(
			canvas.getByRole('button', { name: 'Test beenden' })
		);
		await expect(canvas.queryByTestId('video-check')).toBeNull();
		await expect(
			canvas.getByRole('button', { name: 'Geräte testen' })
		).toBeVisible();
	}
};

export const PermissionBlocked: Story = {
	name: 'Camera and microphone blocked',
	args: { devices: 'blocked' },
	play: async ({ canvasElement }) => {
		const canvas = await startTest(canvasElement);
		await waitFor(() =>
			expect(canvas.getByTestId('call-notice')).toHaveAttribute(
				'data-blocker',
				'permissionDenied'
			)
		);
		await expect(
			canvas.getByRole('button', { name: 'Erneut prüfen' })
		).toBeVisible();
	}
};

export const OneDeviceEach: Story = {
	name: 'Only one device each',
	args: { devices: 'one' },
	play: async ({ canvasElement }) => {
		const canvas = await startTest(canvasElement);
		await waitFor(() =>
			expect(
				canvas.getByRole('button', {
					name: 'Mikrofon: MacBook Pro-Mikrofon'
				})
			).toBeDisabled()
		);
		await expect(
			canvas.getByRole('button', { name: 'Kamera: FaceTime HD-Kamera' })
		).toBeDisabled();
	}
};

export const NoSpeakerChoice: Story = {
	name: 'Browser without speaker choice (Safari)',
	args: { devices: 'noSpeakerChoice' },
	play: async ({ canvasElement }) => {
		const canvas = await startTest(canvasElement);
		await waitFor(() =>
			expect(
				canvas.getByTestId('call-devices-speaker-browser')
			).toBeVisible()
		);
		await expect(canvas.queryByTestId('device-picker-speaker')).toBeNull();
		await expect(canvas.getByTestId('speaker-test')).toBeVisible();
	}
};

export const BlurAndReset: Story = {
	name: 'Blur on, then reset',
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const blur = canvas.getByRole('switch', {
			name: 'Hintergrund weichzeichnen'
		});
		await expect(blur).not.toBeChecked();
		await userEvent.click(blur);
		await waitFor(() =>
			expect(readCallDevicePreferences().backgroundBlur).toBe(true)
		);
		await userEvent.click(
			canvas.getByRole('button', { name: 'Auswahl zurücksetzen' })
		);
		await waitFor(() => expect(readCallDevicePreferences()).toEqual({}));
		await expect(blur).not.toBeChecked();
	}
};

/* ---------- Viewports and schemes (test running, devices listed) ---------- */

export const Desktop1440: Story = {
	name: 'Desktop 1440, light',
	globals: desktop1440,
	play: async ({ canvasElement }) => {
		await expectDevicesListed(canvasElement);
	}
};

export const Desktop1440Dark: Story = {
	name: 'Desktop 1440, dark',
	globals: { ...desktop1440, ...dark },
	play: async ({ canvasElement }) => {
		await expectDevicesListed(canvasElement);
	}
};

export const Phone390: Story = {
	name: 'Phone 390, light',
	globals: phone390,
	play: async ({ canvasElement }) => {
		await expectDevicesListed(canvasElement);
	}
};

export const Phone390Dark: Story = {
	name: 'Phone 390, dark',
	globals: { ...phone390, ...dark },
	play: async ({ canvasElement }) => {
		await expectDevicesListed(canvasElement);
	}
};

export const Phone390BeforeTest: Story = {
	name: 'Phone 390, before the test',
	globals: phone390
};
