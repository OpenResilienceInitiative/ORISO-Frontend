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
	scene: PerspectiveSceneId;
	onClose: () => void;
	/** Names to show; defaults to the signed-in counsellor and the practice cast. */
	names?: Partial<SceneNames>;
	reachableOutside?: HTMLElement | null;
	autoplay?: boolean;
}

/** The practice names, with the signed-in counsellor as "you". */
export const usePracticeSceneNames = (
	override: Partial<SceneNames> = {}
): SceneNames => {
	const { t } = useTranslation();
	const userData = useContext(UserDataContext)?.userData;
	return {
		counsellor:
			(userData && counsellorDisplayName(userData)) ||
			t('practice.preview.you'),
		supervisor: t('practiceScript.cast.supervisor'),
		asker: t('practiceScript.cast.asker'),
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
	onClose,
	names,
	reachableOutside,
	autoplay
}: PerspectivePreviewDialogProps) => {
	const { t } = useTranslation();
	const resolved = usePracticeSceneNames(names);
	const owner = resolved[PERSPECTIVE_SCENES[scene].perspective];
	return (
		<M3Dialog
			open={open}
			width={880}
			title={t('practice.preview.title', { name: owner })}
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
					names={resolved}
					autoplay={autoplay}
				/>
			)}
		</M3Dialog>
	);
};
