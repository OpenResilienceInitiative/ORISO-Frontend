import * as React from 'react';
import { useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { M3Dialog } from '../../components/m3Dialog/M3Dialog';
import { UserDataContext } from '../../globalState/context/UserDataContext';
import { counsellorDisplayName } from '../fixtures/practiceScenario';
import { PerspectivePreview } from './PerspectivePreview';
import {
	PERSPECTIVE_SCENES,
	type Perspective,
	type PerspectiveSceneId,
	type SceneNames,
	sceneList
} from './perspectiveScenes';

export interface PerspectivePreviewDialogProps {
	open: boolean;
	/** One scene, or several of the same perspective (with a switch). */
	scene: PerspectiveSceneId | readonly PerspectiveSceneId[];
	initialScene?: PerspectiveSceneId;
	onClose: () => void;
	/** Names to show. Supervision defaults to a fictional cast. */
	names?: Partial<SceneNames>;
	reachableOutside?: HTMLElement | null;
	autoplay?: boolean;
}

export const usePracticeSceneNames = (
	perspective: Perspective,
	override: Partial<SceneNames> = {}
): SceneNames => {
	const { t } = useTranslation();
	const userData = useContext(UserDataContext)?.userData;
	return {
		counsellor:
			perspective === 'supervisor'
				? t('practice.preview.cast.counsellor')
				: (userData && counsellorDisplayName(userData)) ||
					t('practice.preview.you'),
		supervisor: t('practice.preview.cast.supervisor'),
		asker: t('practice.preview.cast.asker'),
		...override
	};
};

/**
 * The house dialog for an optional look at the other person's perspective.
 */
export const PerspectivePreviewDialog = ({
	open,
	scene,
	initialScene,
	onClose,
	names,
	reachableOutside,
	autoplay
}: PerspectivePreviewDialogProps) => {
	const { t } = useTranslation();
	const scenes = sceneList(scene);
	const definition = PERSPECTIVE_SCENES[scenes[0]];
	const { perspective } = definition;
	const resolved = usePracticeSceneNames(perspective, names);
	const compact =
		scenes.length === 1 &&
		'presentation' in definition &&
		definition.presentation === 'compact';
	return (
		<M3Dialog
			open={open}
			width={compact ? undefined : 880}
			title={t(`practice.preview.heading.${perspective}`)}
			closeLabel={t('app.close')}
			onClose={onClose}
			reachableOutside={reachableOutside}
			actions={[
				{
					label: t('practice.preview.close'),
					onClick: onClose,
					primary: true,
					testId: 'perspective-preview-close'
				}
			]}
			data-testid="perspective-preview-dialog"
		>
			{open && (
				<PerspectivePreview
					scene={scene}
					initialScene={initialScene}
					names={resolved}
					autoplay={autoplay}
				/>
			)}
		</M3Dialog>
	);
};
