import type { ChitMembership, ChitScheme, CompanyMember } from '../types';

/**
 * Returns the contacts that belong to the signed-in user's authorized chit
 * schemes: authorized schemes -> chit memberships -> company members.
 *
 * The dashboard "contacts in chits" count and the Master Contact Ledger both
 * use this selector so they always describe the same underlying records.
 * Members with no membership in a visible scheme are excluded.
 */
export function getAuthorizedChitContacts(
  members: readonly CompanyMember[],
  memberships: readonly ChitMembership[],
  schemes: readonly ChitScheme[]
): CompanyMember[] {
  const authorizedSchemeIds = new Set(schemes.map((scheme) => scheme.id));
  if (authorizedSchemeIds.size === 0) return [];

  const contactIds = new Set(
    memberships
      .filter((membership) => authorizedSchemeIds.has(membership.chit_id))
      .map((membership) => membership.member_id)
  );
  if (contactIds.size === 0) return [];

  return members.filter((member) => contactIds.has(member.id));
}
