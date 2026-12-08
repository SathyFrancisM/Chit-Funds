export const CHIT_DURATION_MONTHS = 21;
export const MAX_CHIT_MEMBERS = 20;

export function assertChitConfiguration(
  durationMonths: number,
  totalSeats: number,
  memberCount = 0
): void {
  if (durationMonths !== CHIT_DURATION_MONTHS) {
    throw new Error(`Chit duration must be fixed at ${CHIT_DURATION_MONTHS} months.`);
  }
  if (totalSeats !== MAX_CHIT_MEMBERS) {
    throw new Error(`A chit must have a capacity of ${MAX_CHIT_MEMBERS} members.`);
  }
  if (memberCount > MAX_CHIT_MEMBERS) {
    throw new Error(`A chit cannot have more than ${MAX_CHIT_MEMBERS} members.`);
  }
}
