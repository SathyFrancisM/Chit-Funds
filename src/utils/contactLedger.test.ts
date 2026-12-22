import { describe, expect, it } from 'vitest';
import type { ChitMembership, ChitScheme, CompanyMember } from '../types';
import { getAuthorizedChitContacts } from './contactLedger';

const makeMember = (id: string, name = `Member ${id}`): CompanyMember => ({
  id,
  company_id: 'company-1',
  full_name: name,
  phone: `90000000${id.slice(-2).padStart(2, '0')}`,
  phone_normalized: `90000000${id.slice(-2).padStart(2, '0')}`,
  kyc_status: 'verified',
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
});

const makeScheme = (id: string): ChitScheme => ({
  id,
  company_id: 'company-1',
  name: `Chit ${id}`,
  scheme_code: `CH-${id}`,
  start_date: '2026-01-01',
  duration_months: 10,
  installment_frequency: 'monthly',
  monthly_installment_amount: 1000,
  total_pot_amount: 10000,
  total_seats: 10,
  due_day: 5,
  planned_maturity_date: '2026-10-01',
  currency: 'INR',
  status: 'active',
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
});

const makeMembership = (id: string, chitId: string, memberId: string, isActive = true): ChitMembership => ({
  id,
  chit_id: chitId,
  member_id: memberId,
  seat_number: 1,
  expected_monthly_contribution: 1000,
  joined_date: '2026-01-01',
  is_active: isActive,
  created_at: '2026-01-01T00:00:00.000Z',
});

describe('getAuthorizedChitContacts', () => {
  it('returns only members who have a membership in an authorized scheme', () => {
    const members = [makeMember('m1'), makeMember('m2'), makeMember('m3')];
    const schemes = [makeScheme('s1')];
    const memberships = [
      makeMembership('ms1', 's1', 'm1'),
      makeMembership('ms2', 's1', 'm3', false),
    ];

    expect(getAuthorizedChitContacts(members, memberships, schemes).map((m) => m.id)).toEqual([
      'm1',
      'm3',
    ]);
  });

  it('excludes memberships that belong to another user\'s chit scheme', () => {
    const members = [makeMember('m1'), makeMember('m2')];
    const schemes = [makeScheme('s1')];
    const memberships = [
      makeMembership('ms1', 's1', 'm1'),
      makeMembership('ms2', 'other-scheme', 'm2'),
    ];

    expect(getAuthorizedChitContacts(members, memberships, schemes).map((m) => m.id)).toEqual([
      'm1',
    ]);
  });

  it('returns an empty list when the user has no authorized chits', () => {
    const members = [makeMember('m1'), makeMember('m2')];
    const memberships = [makeMembership('ms1', 's1', 'm1')];

    expect(getAuthorizedChitContacts(members, memberships, [])).toEqual([]);
  });

  it('returns an empty list when authorized chits have no memberships', () => {
    const members = [makeMember('m1')];

    expect(getAuthorizedChitContacts(members, [], [makeScheme('s1')])).toEqual([]);
  });

  it('deduplicates contacts enrolled in multiple authorized chits', () => {
    const members = [makeMember('m1')];
    const schemes = [makeScheme('s1'), makeScheme('s2')];
    const memberships = [
      makeMembership('ms1', 's1', 'm1'),
      makeMembership('ms2', 's2', 'm1'),
    ];

    expect(getAuthorizedChitContacts(members, memberships, schemes).map((m) => m.id)).toEqual([
      'm1',
    ]);
  });
});
