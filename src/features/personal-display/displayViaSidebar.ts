import { useRailPin } from './railPin';

/**
 * Profile preference "Anzeige in der Menüleiste" (FE#1134): whether the
 * "Anzeige" item (text size, scheme, contrast) is pinned into the navigation
 * rail — desktop rail and mobile bar alike — for counsellors and askers.
 * Source of truth is UserService `displayViaSidebar`; on by default.
 */
export const useDisplayViaSidebar = () => useRailPin('displayViaSidebar');
