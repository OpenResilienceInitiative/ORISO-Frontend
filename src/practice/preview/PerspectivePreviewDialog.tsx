import * as React from 'react';
import { useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { M3Dialog } from '../../components/m3Dialog/M3Dialog';
import { UserDataContext } from '../../globalState/context/UserDataContext';
import { counsellorDisplayName } from '../fixtures/practiceScenario';
import { PerspectivePreview } from './PerspectivePreview';
import {
	PERSPECTIVE_SCENES,
	type PerspectiveSceneId,
	type SceneNames
} from './perspectiveScenes';

export interface PerspectivePreviewDialogProps {
	open: boolean;
	/** One scene, or several of the same perspective (with a switch). */
	scene: PerspectiveSceneId | readonly PerspectiveSceneId[];
	initialScene?: PerspectiveSceneId;
	onClose: () => void;
	/** Names to show; defaults to the signed-in counsellor and the practice cast. */
	names?: Partial<SceneNames>;
	reachableOutside?: HTMLElement | null;
	autoplay?: boolean;
}

/** The demo names, with the signed-in counsellor as "you". */
export const usePracticeSceneNames = (
	override: Partial<SceneNames> = {}
): SceneNames => {
	const { t } = useTranslation();
	const userData = useContext(UserDataContext)?.userData;
	return {
		counsellor:
			(userData && counsellorDisplayName(userData)) ||
			t('practice.preview.you'),
		// Plain demo names: the phone shows sample data, not the practice cast.
		supervisor: t('practice.preview.cast.supervisor'),
		asker: t('practice.preview.cast.asker'),
		...override
	};
};

/**
 * The house dialog in its perspective variant (P0 Übungen): opened on demand
 * from a tour step or a practice card, never forced on anyone. Wide enough
 * for the phone beside the explanation; on a narrow window the two stack.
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
	const resolved = usePracticeSceneNames(names);
	// The title names the role, not a person: what matters is whose view it is.
	const first = typeof scene === 'string' ? scene : scene[0];
	const perspective = PERSPECTIVE_SCENES[first].perspective;
	return (
		<M3Dialog
			open={open}
			width={880}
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
