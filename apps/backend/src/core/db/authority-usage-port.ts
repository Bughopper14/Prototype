/**
 * What User Management asks the CRM before it deletes an authority: the names of the Master Approvals whose levels use it. The CRM registers the real
 * lookup at start-up (MasterApprovalsService), so the users code never names a CRM table. Without a CRM nothing uses an authority.
 */
export type AuthorityUsage = (appId: number, authorityName: string) => Promise<string[]>;

let lookup: AuthorityUsage = async () => [];

export const registerAuthorityUsage = (fn: AuthorityUsage) => {
  lookup = fn;
};

export const masterApprovalsUsingAuthority: AuthorityUsage = (appId, authorityName) => lookup(appId, authorityName);
