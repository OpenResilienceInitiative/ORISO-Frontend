import * as React from 'react';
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
	type SceneNames
} from './perspectiveScenes';
import { usePreviewPlayer } from './usePreviewPlayer';
import './practicePreview.styles.scss';

export interface PerspectivePreviewProps {
	scene: PerspectiveSceneId;
	names: SceneNames;
	/** Off in tests and stories that step by hand. */
	autoplay?: boolean;
}

const ScenePlayer = <Id extends string>({
	scene,
	names,
	ownerName,
	autoplay
}: {
	scene: PerspectiveScene<Id>;
	names: SceneNames;
	ownerName: string;
	autoplay: boolean;
}) => {
	const { t } = useTranslation();
	const player = usePreviewPlayer(scene.steps, { autoplay });
	const { Screen } = scene;
	const current = scene.steps[player.index];

	return (
		<div className="perspectivePreview">
			<div className="perspectivePreview__device">
				<PhoneFrame
					label={t('practice.preview.phoneOf', { name: ownerName })}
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
					{t(`practice.preview.perspective.${scene.perspective}`, {
						name: ownerName
					})}
				</p>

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
					<p className="perspectivePreview__try" role="status">
						<TouchAppOutlinedIcon aria-hidden="true" />
						{t(current.tryKey)}
					</p>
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
 * "So sieht es die andere Seite" (P0 Übungen): a demo phone on the left, the
 * perspective, the steps and the player on the right. The phone holds the
 * app's real, props-only views with invented data: no service, no call
 * manager, no Matrix client, no request. Tap around freely; the step's demo
 * button is marked.
 */
export const PerspectivePreview = ({
	scene,
	names,
	autoplay = true
}: PerspectivePreviewProps) => {
	const definition = PERSPECTIVE_SCENES[scene] as PerspectiveScene;
	return (
		<ScenePlayer
			key={scene}
			scene={definition}
			names={names}
			ownerName={names[definition.perspective]}
			autoplay={autoplay}
		/>
	);
};
