import {SetMetadata} from '@nestjs/common';

export const IS_PUBLIC = 'isPublic';

/** Marks a route (or a whole controller) as reachable without a session cookie. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const IS_PORTAL = 'isPortal';

/**
 * Marks a route (or a whole controller) as portal level: a signed-in user may use it without a CRM role
 * (session check, app gallery, user management). Every other route is a CRM route and needs a CRM role.
 */
export const PortalRoute = () => SetMetadata(IS_PORTAL, true);
