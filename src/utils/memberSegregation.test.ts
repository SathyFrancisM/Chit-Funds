import { describe, expect, it } from 'vitest';
import type { ChitShuffleWinner } from '../types';
import { filterMembersBySegregationSection, MemberSegregationSection } from './memberSegregation';

describe('member segregation calculations', () => {
  it('classifies paid, partial, unpaid, and shuffled status independently', () => {
    const winner: ChitShuffleWinner = {
      id: 'winner',
      chit_id: 'chit',
      membership_id: 'partial-seat',
      member_id: 'partial-member',
      member_name: 'Member',
      member_phone: '0000000000',
      seat_number: 2,
      month_number: 1,
      shuffled_date: '2026-12-03',
      whatsapp_status: 'pending',
      created_at: '2026-12-03T10:00:00.000Z',
    };
    const rows = [
      { id: 'paid-unshuffled', isPaid: true, isPartial: false },
      { id: 'partial-shuffled', isPaid: false, isPartial: true, winner },
      { id: 'unpaid-shuffled', isPaid: false, isPartial: false, winner },
    ];

    const idsFor = (section: MemberSegregationSection) =>
      filterMembersBySegregationSection(rows, section).map((row) => row.id);

    expect(idsFor('paid')).toEqual(['paid-unshuffled']);
    expect(idsFor('partial')).toEqual(['partial-shuffled']);
    expect(idsFor('unpaid')).toEqual(['unpaid-shuffled']);
    expect(idsFor('shuffled')).toEqual(['partial-shuffled', 'unpaid-shuffled']);
    expect(idsFor('unshuffled')).toEqual(['paid-unshuffled']);
  });
});
