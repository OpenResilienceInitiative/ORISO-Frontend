import React, { useContext, useState } from 'react';
import { Headline } from '../headline/Headline';
import { Text } from '../text/Text';
import { useTranslation } from 'react-i18next';

import './profile.styles';
import { OrisoSelect } from '../form/OrisoSelect';
import { LocaleContext } from '../../globalState';
import { markLocaleChosen } from '../../globalState/provider/LocaleProvider';
import { SelectChangeEvent } from '@mui/material/Select';
import { Switch } from '../Switch';
import { useLanguageViaSidebar } from '../../features/personal-display/languageViaSidebar';

export const Locale = () => {
	const { t: translate } = useTranslation(['common', 'languages']);
	const { locale, setLocale, selectableLocales } = useContext(LocaleContext);
	// "Sprache in der Menüleiste": the rail item is optional, like "Anzeige".
	const [pinned, setPinned] = useLanguageViaSidebar();
	const [pinFailed, setPinFailed] = useState(false);

	const languageOptions = selectableLocales.map((lng) => ({
		label: translate([lng, lng], { ns: 'languages' }),
		value: lng
	}));

	const handleLanguageSelect = (event: SelectChangeEvent<string>) => {
		// An explicit pick in the profile is remembered like a switcher pick.
		markLocaleChosen(event.target.value);
		setLocale(event.target.value);
	};

	return (
		<div className="appLanguage" data-tour-target="settings-language">
			<div className="profile__content__title">
				<Headline
					text={translate('profile.appLanguage.title')}
					semanticLevel="5"
				/>
				<Text
					text={translate('profile.appLanguage.info')}
					type="standard"
					className="tertiary"
				/>
			</div>
			<OrisoSelect
				id="profileLanguageSelect"
				label={translate('profile.appLanguage.title')}
				options={languageOptions}
				value={locale}
				onChange={handleLanguageSelect}
			/>
			<Switch
				checked={pinned}
				titleKey="profile.appLanguage.viaSidebar.label"
				descriptionKey="profile.appLanguage.viaSidebar.description"
				onChange={(next) => {
					setPinFailed(false);
					setPinned(next).catch(() => setPinFailed(true));
				}}
			/>
			{pinFailed && (
				<div role="alert">
					<Text
						text={translate('error.statusCodes.500.description')}
						type="standard"
					/>
				</div>
			)}
		</div>
	);
};
