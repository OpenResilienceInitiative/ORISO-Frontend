import * as React from 'react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import PauseIcon from '@mui/icons-material/Pause';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import ReplayIcon from '@mui/icons-material/Replay';
import TouchAppOutlinedIcon from '@mui/icons-material/TouchAppOutlined';
import { PhoneFrame } from './PhoneFrame';
import {
	PERSPECTIVE_SCENES,
	type PerspectiveScene,
	type PerspectiveSceneId,
	type SceneNames,
	sceneList
} from './perspectiveScenes';
import { usePreviewPlayer } from './usePreviewPlayer';
import './practicePreview.styles.scss';

export interface PerspectivePreviewProps {
	/**
	 * One scene, or several of the same perspective (e.g. video call, audio
	 * call and voice message for the supervisor); several get a switch.
	 */
	scene: PerspectiveSceneId | readonly PerspectiveSceneId[];
	/** The scene shown first when there are several. */
	initialScene?: PerspectiveSceneId;
	names: SceneNames;
	/** Off in tests and stories that step by hand. */
	autoplay?: boolean;
}

const ScenePlayer = <Id extends string>({
	scene,
	names,
	switcher,
	autoplay
}: {
	scene: PerspectiveScene<Id>;
	names: SceneNames;
	switcher: React.ReactNode;
	autoplay: boolean;
}) => {
	const { t } = useTranslation();
	const compact = scene.presentation === 'compact';
	const player = usePreviewPlayer(scene.steps, {
		autoplay: autoplay && !compact
	});
	const { Screen } = scene;
	const current = scene.steps[player.index];

	if (compact) {
		return (
			<div
				className="perspectivePreview perspectivePreview--compact"
				data-testid="practice-compact-preview"
			>
				{switcher}
				<Screen player={player} names={names} />
				<p className="perspectivePreview__note">
					{t('practice.banner.note')}
				</p>
			</div>
		);
	}

	return (
		<div className="perspectivePreview">
			<div className="perspectivePreview__device">
				<PhoneFrame
					label={t(`practice.preview.phoneOf.${scene.perspective}`)}
					hint={current.hint}
				>
					<Screen player={player} names={names} />
				</PhoneFrame>
			</div>

			<div className="perspectivePreview__panel">
				<p className="perspectivePreview__perspective">
					<span className="perspectivePreview__badge">
						{t('practice.preview.demo')}
					</span>
					{t(`practice.preview.phoneOf.${scene.perspective}`)}
				</p>

				{switcher}

				<ol className="perspectivePreview__steps">
					{scene.steps.map((step, index) => (
						<li key={step.id}>
							<button
								type="button"
								className="perspectivePreview__step"
								aria-current={
									index === player.index ? 'step' : undefined
								}
								onClick={() => {
									player.pause();
									player.goTo(step.id);
								}}
							>
								<span className="perspectivePreview__stepNumber">
									{index + 1}
								</span>
								{t(step.labelKey, names)}
							</button>
						</li>
					))}
				</ol>

				{current.tryKey && (
					<output className="perspectivePreview__try">
						<TouchAppOutlinedIcon aria-hidden="true" />
						{t(current.tryKey)}
					</output>
				)}

				<div className="perspectivePreview__controls">
					<button
						type="button"
						className="perspectivePreview__control"
						onClick={player.playing ? player.pause : player.play}
						data-testid="practice-preview-play"
					>
						{player.playing ? (
							<PauseIcon aria-hidden="true" />
						) : player.isLast ? (
							<ReplayIcon aria-hidden="true" />
						) : (
							<PlayArrowIcon aria-hidden="true" />
						)}
						{t(
							player.playing
								? 'practice.preview.pause'
								: player.isLast
									? 'practice.preview.replay'
									: 'practice.preview.play'
						)}
					</button>
					<button
						type="button"
						className="perspectivePreview__control"
						aria-pressed={player.speed === 2}
						aria-label={t('practice.preview.speed')}
						onClick={() =>
							player.setSpeed(player.speed === 1 ? 2 : 1)
						}
						data-testid="practice-preview-speed"
					>
						{player.speed}×
					</button>
				</div>

				<p className="perspectivePreview__note">
					{t('practice.preview.sampleData')}
				</p>
			</div>
		</div>
	);
};

/**
 * "Perspektive: …" (P0 Übungen): the supervision chat is a compact example.
 * Interactive scenes play inside the demo phone using props-only app views.
 */
export const PerspectivePreview = ({
	scene,
	initialScene,
	names,
	autoplay = true
}: PerspectivePreviewProps) => {
	const { t } = useTranslation();
	const scenes = sceneList(scene);
	const [active, setActive] = useState<PerspectiveSceneId>(
		initialScene && scenes.includes(initialScene) ? initialScene : scenes[0]
	);
	// A switch remounts the player and with it these buttons (the key resets
	// the scene); the chosen button takes the focus back on mount, so a
	// keyboard user stays where they were.
	const focusScene = useRef<PerspectiveSceneId | null>(null);
	// SAFETY: every entry is a scene over its own step ids; the player
	// reads ids only to compare them, so the widened form is safe.
	const definition = PERSPECTIVE_SCENES[active] as PerspectiveScene;
	const switcher =
		scenes.length > 1 ? (
			<fieldset
				className="perspectivePreview__scenes"
				aria-label={t('practice.preview.scenes')}
			>
				{scenes.map((id) => (
					<button
						key={id}
						type="button"
						className="perspectivePreview__scene"
						aria-pressed={id === active}
						ref={(button) => {
							if (button && focusScene.current === id) {
								focusScene.current = null;
								button.focus();
							}
						}}
						onClick={() => {
							focusScene.current = id;
							setActive(id);
						}}
						data-testid={`practice-preview-scene-${id}`}
					>
						{t(`practice.preview.scene.${id}`)}
					</button>
				))}
			</fieldset>
		) : null;
	return (
		<ScenePlayer
			key={active}
			scene={definition}
			names={names}
			switcher={switcher}
			autoplay={autoplay}
		/>
	);
};
