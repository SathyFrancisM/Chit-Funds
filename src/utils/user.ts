export function getUserDisplayName(
  fullName: string | null | undefined,
  email?: string | null,
  companyName?: string | null,
): string {
  const name = String(fullName || '').trim();
  const normalizedName = name.toLocaleLowerCase();
  const normalizedCompany = String(companyName || '').trim().toLocaleLowerCase();

  const genericNames = new Set([
    'company owner',
    'company owner (administrator)',
    'operations staff',
    'staff user',
    'administrator',
    'user',
  ]);

  if (
    name &&
    !genericNames.has(normalizedName) &&
    (!normalizedCompany || normalizedName !== normalizedCompany)
  ) {
    return name;
  }

  const emailName = String(email || '').split('@')[0].trim();
  if (emailName) {
    return emailName
      .replace(/[._-]+/g, ' ')
      .replace(/\b\w/g, (character) => character.toUpperCase());
  }

  return 'User';
}
