/** The user columns of the CRM tables (created_by, updated_by, decided_by, uploaded_by ...) hold the id of the signed-in user in the users table. */
export type UserId = number | null;

export const userId = (actor?: {portalUserId?: unknown} | null): UserId => {
  const id = Number(actor?.portalUserId);
  return Number.isInteger(id) && id > 0 ? id : null;
};
