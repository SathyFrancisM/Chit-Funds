import { describe, expect, it } from 'vitest';
import {
  ChitMembership,
  ChitScheme,
  CompanyMember,
  FinancialTransaction,
} from '../types';
import { buildInstallmentStatusRecords } from './chitMemberStatus';

const chit: ChitScheme = {
  id: 'chit-1',
  company_id: 'company-1',
  name: 'Monthly Chit',
  scheme_code: 'MC-1',
  start_date: '2026-01-01',
  duration_months: 2,
  installment_frequency: 'monthly',
  monthly_installment_amount: 1000,
  total_pot_amount: 2000,
  total_seats: 1,
  due_day: 10,
  planned_maturity_date: '2026-02-10',
  currency: 'INR',
  status: 'active',
  created_at: '2026-01-01',
  updated_at: '2026-01-01',
};

const membership: ChitMembership = {
  id: 'membership-1',
  chit_id: chit.id,
  member_id: 'member-1',
  seat_number: 1,
  expected_monthly_contribution: 1000,
  joined_date: '2026-01-01',
  is_active: true,
  created_at: '2026-01-01',
};

const member: CompanyMember = {
  id: membership.member_id,
  company_id: chit.company_id,
  full_name: 'Member One',
  phone: '9876543210',
  phone_normalized: '9876543210',
  kyc_status: 'verified',
  created_at: '2026-01-01',
  updated_at: '2026-01-01',
};

function payment(
  id: string,
  installmentNo: number,
  amount: number,
  overrides: Partial<FinancialTransaction> = {}
): FinancialTransaction {
  return {
    id,
    company_id: chit.company_id,
    chit_id: chit.id,
    member_id: member.id,
    transaction_type: 'collection',
    payment_method: 'cash',
    amount,
    receipt_no: `R-${id}`,
    installment_no: installmentNo,
    transaction_date: '2026-01-05',
    recorded_by: 'User',
    is_reversed: false,
    created_at: '2026-01-05',
    ...overrides,
  };
}

describe('buildInstallmentStatusRecords', () => {
  it('aggregates unique valid payments per installment and classifies each installment', () => {
    const firstPayment = payment('partial-1', 1, 400);
    const rows = buildInstallmentStatusRecords(chit, [membership], [member], [
      firstPayment,
      { ...firstPayment },
      payment('partial-2', 1, 600),
      payment('reversed', 2, 1000, { is_reversed: true }),
      payment('adjustment', 2, 1000, { transaction_type: 'adjustment' }),
    ]);

    expect(rows.map((row) => row.status)).toEqual(['paid', 'unpaid']);
    expect(rows[0].amountReceived).toBe(1000);
    expect(rows[0].remainingBalance).toBe(0);
    expect(rows[1].transactions).toHaveLength(0);
  });

  it('keeps overpayments paid and reports the excess separately', () => {
    const [row] = buildInstallmentStatusRecords(chit, [membership], [member], [
      payment('overpaid', 1, 1200),
    ]);

    expect(row.status).toBe('paid');
    expect(row.remainingBalance).toBe(0);
    expect(row.overpayment).toBe(200);
  });

  it('classifies multiple smaller payments as partially paid', () => {
    const [row] = buildInstallmentStatusRecords(chit, [membership], [member], [
      payment('part-1', 1, 300),
      payment('part-2', 1, 200),
    ]);

    expect(row.status).toBe('partially_paid');
    expect(row.amountReceived).toBe(500);
    expect(row.remainingBalance).toBe(500);
  });

  it('includes every chit membership as unpaid when no valid payments exist', () => {
    const secondMembership: ChitMembership = {
      ...membership,
      id: 'membership-2',
      member_id: 'member-2',
      seat_number: 2,
    };
    const secondMember: CompanyMember = {
      ...member,
      id: secondMembership.member_id,
      full_name: 'Member Two',
    };

    const rows = buildInstallmentStatusRecords(
      chit,
      [membership, secondMembership],
      [member, secondMember],
      []
    );

    expect(rows).toHaveLength(4);
    expect(rows.map((row) => row.member?.full_name)).toEqual([
      'Member One',
      'Member One',
      'Member Two',
      'Member Two',
    ]);
    expect(rows.every((row) => row.status === 'unpaid' && row.amountReceived === 0)).toBe(true);
  });
});
