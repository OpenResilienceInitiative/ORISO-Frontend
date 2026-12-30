import { useRailPin } from './railPin';

/**
 * Profile preference "Sprache in der Menüleiste": whether the language switch
 * is pinned into the navigation rail, for counsellors and askers. Like
 * "Anzeige in der Menüleiste" it is on by default; unpinned, the language is
 * chosen in My Profile → Anzeige → Sprache. Source of truth is UserService
 * `languageViaSidebar`.
 */
export const useLanguageViaSidebar = () => useRailPin('languageViaSidebar');
