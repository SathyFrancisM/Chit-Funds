import type { ChitShuffleWinner } from '../types';

export type MemberSegregationSection = 'paid' | 'partial' | 'unpaid' | 'shuffled' | 'unshuffled';

interface MemberSegregationStatus {
  isPaid: boolean;
  isPartial: boolean;
  winner?: ChitShuffleWinner;
}

export function filterMembersBySegregationSection<Row extends MemberSegregationStatus>(
  rows: readonly Row[],
  section: MemberSegregationSection
): Row[] {
  switch (section) {
    case 'paid':
      return rows.filter((row) => row.isPaid);
    case 'partial':
      return rows.filter((row) => row.isPartial);
    case 'unpaid':
      return rows.filter((row) => !row.isPaid && !row.isPartial);
    case 'shuffled':
      return rows.filter((row) => Boolean(row.winner));
    case 'unshuffled':
      return rows.filter((row) => !row.winner);
  }
}
