import * as React from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Stack } from '@mui/material';
import { Headline } from '../../components/headline/Headline';
import { Switch } from '../../components/Switch';
import { Text } from '../../components/text/Text';
import { useDisplayViaSidebar } from './displayViaSidebar';

/**
 * My Profile → Einstellungen → Anzeige: "Anzeige in der Menüleiste"
 * (FE#1134). Pins the "Anzeige" item into the navigation rail; on by default,
 * for counsellors and askers. Same pattern as "Live Chat über Menü Leiste
 * aktivieren": saved in the profile, rolled back when the save fails.
 */
export const DisplayViaSidebarSetting = () => {
	const { t } = useTranslation();
	const [pinned, setPinned] = useDisplayViaSidebar();
	const [failed, setFailed] = useState(false);

	return (
		<Stack spacing={1} className="displayViaSidebarSetting">
			<div className="profile__content__title">
				<Headline
					text={t('personalDisplay.viaSidebar.title')}
					semanticLevel="5"
				/>
			</div>
			<Switch
				checked={pinned}
				titleKey="personalDisplay.viaSidebar.label"
				descriptionKey="personalDisplay.viaSidebar.description"
				onChange={(next) => {
					setFailed(false);
					setPinned(next).catch(() => setFailed(true));
				}}
			/>
			{failed && (
				<div role="alert">
					<Text
						text={t('error.statusCodes.500.description')}
						type="standard"
					/>
				</div>
			)}
		</Stack>
	);
};
