import { describe, it, expect } from 'vitest';
import {
  formatCurrency,
  normalizePhoneNumber,
  calculateMaturityDate,
  generateInstallmentSchedule,
  calculateMemberLedger,
  calculateChitCashbook,
  formatPaymentMethod,
  getDailyMotivationalQuote,
  calculateMemberMonthlyDueSchedule,
  calculateMemberTransactionBalanceSnapshots,
  calculateChitMetrics,
  getChitOutgoingRecords,
} from './financial';
import { ChitScheme, ChitMembership, CompanyMember, FinancialTransaction, ChitShuffleWinner } from '../types';

describe('Financial Utilities and Calculations', () => {
  it('formats currency correctly in Indian numbering system', () => {
    expect(formatCurrency(0)).toBe('₹0');
    expect(formatCurrency(500)).toBe('₹500');
    expect(formatCurrency(10000)).toBe('₹10,000');
    expect(formatCurrency(2500000)).toBe('₹25,00,000');
    expect(formatCurrency(-5000)).toBe('-₹5,000');
  });

  it('normalizes Indian phone numbers accurately', () => {
    expect(normalizePhoneNumber('9876543210')).toBe('9876543210');
    expect(normalizePhoneNumber('+91 98765 43210')).toBe('9876543210');
    expect(normalizePhoneNumber('09876543210')).toBe('9876543210');
    expect(normalizePhoneNumber('9876-543-210')).toBe('9876543210');
  });

  it('calculates planned maturity date with calendar-month arithmetic', () => {
    // 25 months scheme starting on April 10, 2026:
    // Month 1 is Apr 2026, Month 25 is Apr 2028 (24 calendar months later)
    const maturity = calculateMaturityDate('2026-04-10', 25, 10);
    expect(maturity).toBe('2028-04-10');

    // Clamping on 31st to February
    const febClamped = calculateMaturityDate('2026-01-31', 2, 31);
    expect(febClamped).toBe('2026-02-28'); // 2026 is non-leap
  });

  it('generates an exact installment schedule', () => {
    const schedule = generateInstallmentSchedule('2026-01-10', 12, 10, 5000, 20);
    expect(schedule.length).toBe(12);
    expect(schedule[0].installment_no).toBe(1);
    expect(schedule[0].expected_per_member).toBe(5000);
    expect(schedule[0].expected_total_pool).toBe(100000);
    expect(schedule[11].installment_no).toBe(12);
    expect(schedule[11].due_date).toBe('2026-12-10');
  });

  it('tracks cash, UPI, NEFT, and net banking balances and bank accounts', () => {
    const membersMap = new Map<string, CompanyMember>();
    membersMap.set('m1', {
      id: 'm1',
      company_id: 'c1',
      full_name: 'Rajesh Kumar',
      phone: '9876543210',
      phone_normalized: '9876543210',
      kyc_status: 'verified',
      created_at: '',
      updated_at: '',
    });

    const txs: FinancialTransaction[] = [
      {
        id: 'tx1',
        company_id: 'c1',
        chit_id: 'ch1',
        member_id: 'm1',
        transaction_type: 'collection',
        payment_method: 'cash',
        amount: 5000,
        receipt_no: 'REC-001',
        transaction_date: '2026-01-10',
        recorded_by: 'Owner',
        is_reversed: false,
        created_at: '2026-01-10T10:00:00Z',
      },
      {
        id: 'tx2',
        company_id: 'c1',
        chit_id: 'ch1',
        member_id: 'm1',
        transaction_type: 'collection',
        payment_method: 'upi',
        bank_account: 'IOB Current',
        amount: 15000,
        receipt_no: 'REC-002',
        reference_id: 'UPI984214',
        transaction_date: '2026-01-11',
        recorded_by: 'Owner',
        is_reversed: false,
        created_at: '2026-01-11T10:00:00Z',
      },
      {
        id: 'tx3',
        company_id: 'c1',
        chit_id: 'ch1',
        member_id: 'm1',
        transaction_type: 'collection',
        payment_method: 'neft',
        bank_account: 'TMB Savings',
        amount: 2000,
        receipt_no: 'REC-003',
        transaction_date: '2026-01-12',
        recorded_by: 'Owner',
        is_reversed: false,
        created_at: '2026-01-12T10:00:00Z',
      },
      {
        id: 'tx4',
        company_id: 'c1',
        chit_id: 'ch1',
        member_id: 'm1',
        transaction_type: 'collection',
        payment_method: 'net_banking',
        bank_account: 'ICICI Savings',
        amount: 1000,
        receipt_no: 'REC-004',
        transaction_date: '2026-01-13',
        recorded_by: 'Owner',
        is_reversed: false,
        created_at: '2026-01-13T10:00:00Z',
      },
    ];

    const records = calculateChitCashbook(txs, membersMap, 0, 0);
    expect(records.length).toBe(4);
    expect(records[0].cash_balance).toBe(5000);
    expect(records[0].upi_balance).toBe(0);

    expect(records[1].cash_balance).toBe(5000); // UPI does not affect cash balance
    expect(records[1].upi_balance).toBe(15000);
    expect(records[1].net_balance).toBe(20000);
    expect(records[1].bank_account).toBe('IOB Current');
    expect(records[2].upi_balance).toBe(17000);
    expect(records[2].bank_account).toBe('TMB Savings');
    expect(records[3].upi_balance).toBe(18000);
    expect(records[3].bank_account).toBe('ICICI Savings');
    expect(formatPaymentMethod('neft')).toBe('NEFT');
    expect(formatPaymentMethod('net_banking')).toBe('Net Banking');
  });

  it('orders cashbook entries by transaction date before creation time', () => {
    const txs: FinancialTransaction[] = [
      {
        id: 'later-date',
        company_id: 'c1',
        chit_id: 'ch1',
        transaction_type: 'collection',
        payment_method: 'cash',
        amount: 100,
        receipt_no: 'internal-1',
        transaction_date: '2026-01-11',
        recorded_by: 'Owner',
        is_reversed: false,
        created_at: '2026-01-10T09:00:00Z',
      },
      {
        id: 'earlier-date',
        company_id: 'c1',
        chit_id: 'ch1',
        transaction_type: 'collection',
        payment_method: 'cash',
        amount: 100,
        receipt_no: 'internal-2',
        transaction_date: '2026-01-10',
        recorded_by: 'Owner',
        is_reversed: false,
        created_at: '2026-01-11T09:00:00Z',
      },
    ];

    expect(calculateChitCashbook(txs, new Map()).map((record) => record.id)).toEqual([
      'earlier-date',
      'later-date',
    ]);
  });

  it('nullifies reversed transactions in ledger calculations', () => {
    const chit: ChitScheme = {
      id: 'ch1',
      company_id: 'c1',
      name: 'Scheme A',
      scheme_code: 'SCH-A',
      start_date: '2026-01-10',
      duration_months: 10,
      installment_frequency: 'monthly',
      monthly_installment_amount: 5000,
      total_pot_amount: 50000,
      total_seats: 10,
      due_day: 10,
      planned_maturity_date: '2026-10-10',
      currency: 'INR',
      status: 'active',
      created_at: '',
      updated_at: '',
    };

    const membership: ChitMembership = {
      id: 'mem1',
      chit_id: 'ch1',
      member_id: 'm1',
      seat_number: 1,
      expected_monthly_contribution: 5000,
      joined_date: '2026-01-10',
      is_active: true,
      created_at: '',
    };

    const member: CompanyMember = {
      id: 'm1',
      company_id: 'c1',
      full_name: 'Anita Sharma',
      phone: '9812345678',
      phone_normalized: '9812345678',
      kyc_status: 'verified',
      created_at: '',
      updated_at: '',
    };

    const transactions: FinancialTransaction[] = [
      {
        id: 'tx1',
        company_id: 'c1',
        chit_id: 'ch1',
        member_id: 'm1',
        transaction_type: 'collection',
        payment_method: 'upi',
        amount: 5000,
        receipt_no: 'REC-101',
        transaction_date: '2026-01-10',
        recorded_by: 'Owner',
        is_reversed: false,
        created_at: '2026-01-10T10:00:00Z',
      },
      {
        id: 'tx2_err',
        company_id: 'c1',
        chit_id: 'ch1',
        member_id: 'm1',
        transaction_type: 'collection',
        payment_method: 'cash',
        amount: 10000,
        receipt_no: 'REC-102',
        transaction_date: '2026-01-15',
        recorded_by: 'Staff',
        is_reversed: true, // Reversed!
        reversal_reason: 'Entered wrong member',
        created_at: '2026-01-15T10:00:00Z',
      },
    ];

    const { summary } = calculateMemberLedger(chit, membership, member, transactions);
    expect(summary.total_paid).toBe(5000); // 10000 reversed txn is excluded!
    expect(summary.outstanding_amount).toBe(45000); // 50,000 - 5,000
    expect(summary.installments_paid_count).toBe(1);
  });

  it('deterministic motivational quote changes by calendar day', () => {
    const d1 = new Date('2026-04-10T10:00:00Z');
    const d2 = new Date('2026-04-10T18:00:00Z');
    const q1 = getDailyMotivationalQuote(d1);
    const q2 = getDailyMotivationalQuote(d2);
    expect(q1.quote).toBe(q2.quote); // Same on the same calendar day
  });

  describe('Monthly Due Schedule and Carry-Forward System', () => {
    const baseChit: ChitScheme = {
      id: 'chit_cf_1',
      company_id: 'c1',
      name: 'Monthly 5K Scheme',
      scheme_code: 'CF-5K',
      start_date: '2026-01-03',
      duration_months: 6,
      installment_frequency: 'monthly',
      monthly_installment_amount: 5000,
      total_pot_amount: 30000,
      total_seats: 6,
      due_day: 3,
      planned_maturity_date: '2026-06-03',
      currency: 'INR',
      status: 'active',
      created_at: '',
      updated_at: '',
    };

    const baseMembership: ChitMembership = {
      id: 'mem_cf_1',
      chit_id: 'chit_cf_1',
      member_id: 'sub_1',
      seat_number: 1,
      expected_monthly_contribution: 5000,
      joined_date: '2026-01-03',
      is_active: true,
      created_at: '',
    };

    const makeCollection = (
      id: string,
      installmentNo: number,
      amount: number,
      overrides: Partial<FinancialTransaction> = {}
    ): FinancialTransaction => ({
      id,
      company_id: 'c1',
      chit_id: baseChit.id,
      member_id: baseMembership.member_id,
      transaction_type: 'collection',
      payment_method: 'cash',
      amount,
      receipt_no: id,
      installment_no: installmentNo,
      transaction_date: '2026-01-03',
      recorded_by: 'Owner',
      is_reversed: false,
      created_at: '2026-01-03T10:00:00Z',
      ...overrides,
    });

    it('keeps a separate installment per month and carries unpaid balances forward', () => {
      const twentyOneMonthChit = {
        ...baseChit,
        duration_months: 21,
        planned_maturity_date: '2027-09-03',
      };
      const { monthlyItems } = calculateMemberMonthlyDueSchedule(
        twentyOneMonthChit,
        baseMembership,
        []
      );

      expect(monthlyItems).toHaveLength(21);
      expect(monthlyItems.every((item) => item.original_due === 5000)).toBe(true);
      expect(monthlyItems[0]).toMatchObject({
        installment_no: 1,
        previous_balance: 0,
        total_adjusted_due: 5000,
        remaining_balance: 5000,
      });
      expect(monthlyItems[20]).toMatchObject({
        installment_no: 21,
        original_due: 5000,
        previous_balance: 100000,
        total_adjusted_due: 105000,
        amount_paid: 0,
        remaining_balance: 105000,
        status: 'Unpaid',
      });
    });

    it('reports the current month balance instead of all future installments', () => {
      const monthOne = calculateMemberMonthlyDueSchedule(
        baseChit,
        baseMembership,
        [],
        new Date('2026-01-15T12:00:00')
      );
      expect(monthOne.currentInstallmentNo).toBe(1);
      expect(monthOne.monthlyItems).toHaveLength(6);
      expect(monthOne.currentMonthOutstanding).toBe(5000);

      const monthTwo = calculateMemberMonthlyDueSchedule(
        baseChit,
        baseMembership,
        [makeCollection('short-month-one', 1, 3000)],
        new Date('2026-02-15T12:00:00')
      );
      expect(monthTwo.currentInstallmentNo).toBe(2);
      expect(monthTwo.currentMonthOutstanding).toBe(7000);
      expect(monthTwo.currentMonthAdvanceCredit).toBe(0);

      const monthTwoWithCredit = calculateMemberMonthlyDueSchedule(
        baseChit,
        baseMembership,
        [makeCollection('overpaid-month-one', 1, 6000)],
        new Date('2026-02-15T12:00:00')
      );
      expect(monthTwoWithCredit.currentMonthOutstanding).toBe(4000);
    });

    it('starts monthly dues at the membership applicable installment', () => {
      const laterMembership = { ...baseMembership, joined_installment_no: 3 };
      const schedule = calculateMemberMonthlyDueSchedule(
        baseChit,
        laterMembership,
        [makeCollection('late-join-payment', 3, 3000)],
        new Date('2026-04-15T12:00:00')
      );

      expect(schedule.monthlyItems.slice(0, 2).every((item) => item.total_adjusted_due === 0)).toBe(true);
      expect(schedule.monthlyItems[2]).toMatchObject({
        total_adjusted_due: 5000,
        amount_paid: 3000,
        remaining_balance: 2000,
      });
      expect(schedule.monthlyItems[3]).toMatchObject({
        previous_balance: 2000,
        total_adjusted_due: 7000,
        remaining_balance: 7000,
      });
      expect(schedule.currentMonthOutstanding).toBe(7000);
    });

    it('sums multiple valid payments for one month and ignores other scopes and reversed entries', () => {
      const transactions = [
        makeCollection('cash-1', 1, 1200),
        makeCollection('upi-2', 1, 800, { payment_method: 'upi' }),
        makeCollection('reversed', 1, 500, { is_reversed: true }),
        makeCollection('other-month', 2, 4000),
        makeCollection('other-member', 1, 4000, { member_id: 'other-member' }),
        makeCollection('other-chit', 1, 4000, { chit_id: 'other-chit' }),
        makeCollection('not-payment', 1, 4000, { transaction_type: 'payout' }),
      ];
      const { monthlyItems } = calculateMemberMonthlyDueSchedule(
        baseChit,
        baseMembership,
        transactions
      );

      expect(monthlyItems[0]).toMatchObject({
        total_adjusted_due: 5000,
        amount_paid: 2000,
        remaining_balance: 3000,
        status: 'Partially Paid',
      });
      expect(monthlyItems[0].transactions.map((transaction) => transaction.id)).toEqual([
        'cash-1',
        'upi-2',
      ]);
      expect(monthlyItems[1].amount_paid).toBe(4000);
    });

    it('calculates each payment row balance as of that payment, including carried credit', () => {
      const snapshots = calculateMemberTransactionBalanceSnapshots(baseChit, baseMembership, [
        makeCollection('advance-payment', 1, 6000, {
          transaction_date: '2026-01-03',
          created_at: '2026-01-03T10:00:00Z',
        }),
        makeCollection('following-partial', 2, 3000, {
          transaction_date: '2026-02-03',
          created_at: '2026-02-03T10:00:00Z',
        }),
        makeCollection('reversed-payment', 2, 1000, {
          transaction_date: '2026-02-04',
          is_reversed: true,
        }),
      ]);

      expect(snapshots.get('advance-payment')).toEqual({
        previousBalance: 0,
        remainingBalance: -1000,
      });
      expect(snapshots.get('following-partial')).toEqual({
        previousBalance: -1000,
        remainingBalance: 1000,
      });
      expect(snapshots.has('reversed-payment')).toBe(false);
    });

    it('recalculates following months after a transaction is corrected or reversed', () => {
      const originalPayment = makeCollection('correctable', 1, 6000);
      const originalSchedule = calculateMemberMonthlyDueSchedule(
        baseChit,
        baseMembership,
        [originalPayment]
      );
      expect(originalSchedule.monthlyItems[1].total_adjusted_due).toBe(4000);

      const correctedPayment = { ...originalPayment, amount: 4000 };
      const correctedSchedule = calculateMemberMonthlyDueSchedule(
        baseChit,
        baseMembership,
        [correctedPayment]
      );
      expect(correctedSchedule.monthlyItems[1].total_adjusted_due).toBe(6000);

      const reversedSchedule = calculateMemberMonthlyDueSchedule(
        baseChit,
        baseMembership,
        [{ ...correctedPayment, is_reversed: true }]
      );
      expect(reversedSchedule.monthlyItems[0].amount_paid).toBe(0);
      expect(reversedSchedule.monthlyItems[1].total_adjusted_due).toBe(10000);
    });

    it('Scenario A: carries forward unpaid dues when partial payment is made', () => {
      // Month 1 due is 5,000. Member pays 3,000.
      const txs: FinancialTransaction[] = [
        {
          id: 'tx_p1',
          company_id: 'c1',
          chit_id: 'chit_cf_1',
          member_id: 'sub_1',
          transaction_type: 'collection',
          payment_method: 'cash',
          amount: 3000,
          receipt_no: 'REC-001',
          installment_no: 1,
          transaction_date: '2026-01-03',
          recorded_by: 'Owner',
          is_reversed: false,
          created_at: '2026-01-03T10:00:00Z',
        },
      ];

      const { monthlyItems } = calculateMemberMonthlyDueSchedule(baseChit, baseMembership, txs);
      expect(monthlyItems.length).toBe(6);

      // Month 1
      const m1 = monthlyItems[0];
      expect(m1.installment_no).toBe(1);
      expect(m1.original_due).toBe(5000);
      expect(m1.previous_balance).toBe(0);
      expect(m1.total_adjusted_due).toBe(5000);
      expect(m1.amount_paid).toBe(3000);
      expect(m1.remaining_balance).toBe(2000); // 2,000 unpaid carried
      expect(m1.status).toBe('Partially Paid');

      // Month 2
      const m2 = monthlyItems[1];
      expect(m2.installment_no).toBe(2);
      expect(m2.original_due).toBe(5000);
      expect(m2.previous_balance).toBe(2000); // Carried from Month 1
      expect(m2.total_adjusted_due).toBe(7000); // 5,000 + 2,000
      expect(m2.amount_paid).toBe(0);
      expect(m2.remaining_balance).toBe(7000);
      expect(m2.status).toBe('Unpaid');
    });

    it('Scenario B: clears balance to zero on exact full payment', () => {
      const txs: FinancialTransaction[] = [
        {
          id: 'tx_full',
          company_id: 'c1',
          chit_id: 'chit_cf_1',
          member_id: 'sub_1',
          transaction_type: 'collection',
          payment_method: 'upi',
          bank_account: 'IOB Current',
          amount: 5000,
          receipt_no: 'REC-002',
          installment_no: 1,
          transaction_date: '2026-01-03',
          recorded_by: 'Owner',
          is_reversed: false,
          created_at: '2026-01-03T10:00:00Z',
        },
      ];

      const { monthlyItems } = calculateMemberMonthlyDueSchedule(baseChit, baseMembership, txs);
      const m1 = monthlyItems[0];
      expect(m1.total_adjusted_due).toBe(5000);
      expect(m1.amount_paid).toBe(5000);
      expect(m1.remaining_balance).toBe(0);
      expect(m1.status).toBe('Paid');
      expect(m1.transactions[0].payment_method).toBe('upi');
      expect(m1.transactions[0].bank_account).toBe('IOB Current');

      const m2 = monthlyItems[1];
      expect(m2.previous_balance).toBe(0);
      expect(m2.total_adjusted_due).toBe(5000);
      expect(m2.status).toBe('Unpaid');
    });

    it('Scenario C: rolls excess payment forward as credit reducing next month due', () => {
      // Month 1 due 5,000. Member pays 6,000.
      const txs: FinancialTransaction[] = [
        {
          id: 'tx_ex',
          company_id: 'c1',
          chit_id: 'chit_cf_1',
          member_id: 'sub_1',
          transaction_type: 'collection',
          payment_method: 'cash',
          amount: 6000,
          receipt_no: 'REC-003',
          installment_no: 1,
          transaction_date: '2026-01-03',
          recorded_by: 'Owner',
          is_reversed: false,
          created_at: '2026-01-03T10:00:00Z',
        },
      ];

      const { monthlyItems } = calculateMemberMonthlyDueSchedule(baseChit, baseMembership, txs);
      const m1 = monthlyItems[0];
      expect(m1.total_adjusted_due).toBe(5000);
      expect(m1.amount_paid).toBe(6000);
      expect(m1.remaining_balance).toBe(-1000); // 1,000 credit
      expect(m1.status).toBe('Paid');

      const m2 = monthlyItems[1];
      expect(m2.original_due).toBe(5000);
      expect(m2.previous_balance).toBe(-1000); // Credit
      expect(m2.total_adjusted_due).toBe(4000); // 5,000 - 1,000 credit
      expect(m2.status).toBe('Unpaid');
    });

    it('Scenario D: credit seamlessly covers multiple consecutive future months', () => {
      // Month 1 due 5,000. Member pays 16,000 lump sum.
      const txs: FinancialTransaction[] = [
        {
          id: 'tx_lump',
          company_id: 'c1',
          chit_id: 'chit_cf_1',
          member_id: 'sub_1',
          transaction_type: 'collection',
          payment_method: 'upi',
          bank_account: 'ICICI Savings',
          amount: 16000,
          receipt_no: 'REC-004',
          installment_no: 1,
          transaction_date: '2026-01-03',
          recorded_by: 'Owner',
          is_reversed: false,
          created_at: '2026-01-03T10:00:00Z',
        },
      ];

      const { monthlyItems } = calculateMemberMonthlyDueSchedule(baseChit, baseMembership, txs);

      // Month 1: 5K due, 16K paid -> 11K credit
      expect(monthlyItems[0].status).toBe('Paid');
      expect(monthlyItems[0].remaining_balance).toBe(-11000);

      // Month 2: 5K due fully absorbed by credit -> 6K credit remains
      expect(monthlyItems[1].total_adjusted_due).toBe(0);
      expect(monthlyItems[1].status).toBe('Paid');
      expect(monthlyItems[1].remaining_balance).toBe(-6000);

      // Month 3: 5K due fully absorbed by credit -> 1K credit remains
      expect(monthlyItems[2].total_adjusted_due).toBe(0);
      expect(monthlyItems[2].status).toBe('Paid');
      expect(monthlyItems[2].remaining_balance).toBe(-1000);

      // Month 4: 5K base due - 1K credit = 4K adjusted due
      expect(monthlyItems[3].original_due).toBe(5000);
      expect(monthlyItems[3].previous_balance).toBe(-1000);
      expect(monthlyItems[3].total_adjusted_due).toBe(4000);
      expect(monthlyItems[3].status).toBe('Unpaid');

      // Month 5: remaining unpaid 4K carries forward to make 9K adjusted due
      expect(monthlyItems[4].original_due).toBe(5000);
      expect(monthlyItems[4].previous_balance).toBe(4000);
      expect(monthlyItems[4].total_adjusted_due).toBe(9000);
    });

    it('ignores reversed transactions in carry-forward schedule', () => {
      const txs: FinancialTransaction[] = [
        {
          id: 'tx_rev',
          company_id: 'c1',
          chit_id: 'chit_cf_1',
          member_id: 'sub_1',
          transaction_type: 'collection',
          payment_method: 'cash',
          amount: 5000,
          receipt_no: 'REC-REV',
          installment_no: 1,
          transaction_date: '2026-01-03',
          recorded_by: 'Owner',
          is_reversed: true, // Reversed!
          created_at: '2026-01-03T10:00:00Z',
        },
      ];

      const { monthlyItems } = calculateMemberMonthlyDueSchedule(baseChit, baseMembership, txs);
      expect(monthlyItems[0].amount_paid).toBe(0);
      expect(monthlyItems[0].status).toBe('Unpaid');
      expect(monthlyItems[0].remaining_balance).toBe(5000);
    });
  });

  describe('Amount Outgoing payout history', () => {
    const makeTx = (overrides: Partial<FinancialTransaction> = {}): FinancialTransaction => ({
      id: 'pay-1',
      company_id: 'c1',
      chit_id: 'chit-1',
      transaction_type: 'payout',
      category: 'chit_shuffle',
      payment_method: 'cash',
      amount: 10000,
      receipt_no: 'REC-PAY-1',
      transaction_date: '2026-02-01',
      recorded_by: 'Owner',
      is_reversed: false,
      created_at: '2026-02-01T10:00:00Z',
      ...overrides,
    });

    const winner: ChitShuffleWinner = {
      id: 'winner-1',
      chit_id: 'chit-1',
      membership_id: 'cms-1',
      member_id: 'mem-1',
      member_name: 'Lakshmi Devi',
      member_phone: '9123456789',
      seat_number: 4,
      month_number: 2,
      shuffled_date: '2026-02-01',
      prize_amount: 10000,
      notes: 'Second round winner',
      whatsapp_status: 'pending',
      created_at: '2026-02-01T10:00:00Z',
    };

    it('includes only active qualifying payouts for the selected chit and totals visible rows', () => {
      const transactions: FinancialTransaction[] = [
        makeTx({
          reference_id: 'CHIT-SHUFFLE-chit-1-1770000000000-abc123-2-cms-1',
          receipt_no: 'REC-PAY-1',
        }),
        makeTx({
          id: 'pay-2',
          category: undefined,
          member_id: 'mem-2',
          installment_no: 3,
          amount: 2500,
          receipt_no: 'REC-PAY-2',
          transaction_date: '2026-03-01',
          created_at: '2026-03-01T10:00:00Z',
          payer_name: 'Custom Payout',
        }),
        // Excluded: never outgoing, reversed, foreign, or duplicate rows.
        makeTx({ id: 'collection', transaction_type: 'collection', amount: 5000, receipt_no: 'REC-C' }),
        makeTx({ id: 'expense', transaction_type: 'expense', amount: 1000, receipt_no: 'REC-E' }),
        makeTx({ id: 'adjustment', transaction_type: 'adjustment', amount: 500, receipt_no: 'REC-A' }),
        makeTx({ id: 'reversed', is_reversed: true, amount: 9000, receipt_no: 'REC-R' }),
        makeTx({ id: 'foreign', chit_id: 'chit-2', amount: 7000, receipt_no: 'REC-F' }),
        makeTx({
          id: 'duplicate-id',
          reference_id: 'CHIT-SHUFFLE-chit-1-1770000000000-abc123-2-cms-1',
          receipt_no: 'REC-PAY-1',
          amount: 10000,
        }),
        makeTx({
          id: 'duplicate-reference',
          reference_id: 'CHIT-SHUFFLE-chit-1-1770000000000-abc123-2-cms-1',
          receipt_no: 'REC-PAY-3',
          amount: 10000,
        }),
      ];

      const records = getChitOutgoingRecords('chit-1', transactions, {
        shuffleWinners: [winner],
        memberships: [
          {
            id: 'cms-1',
            chit_id: 'chit-1',
            member_id: 'mem-1',
            seat_number: 4,
            expected_monthly_contribution: 5000,
            joined_date: '2026-01-01',
            is_active: true,
            created_at: '2026-01-01T00:00:00Z',
          },
          {
            id: 'cms-2',
            chit_id: 'chit-1',
            member_id: 'mem-2',
            seat_number: 7,
            expected_monthly_contribution: 5000,
            joined_date: '2026-01-01',
            is_active: true,
            created_at: '2026-01-01T00:00:00Z',
          },
        ],
        members: [
          {
            id: 'mem-2',
            company_id: 'c1',
            full_name: 'Ravi Kumar',
            phone: '9876543210',
            phone_normalized: '9876543210',
            kyc_status: 'verified',
            created_at: '',
            updated_at: '',
          },
        ],
      });

      expect(records.map((record) => record.transaction.id)).toEqual(['pay-2', 'pay-1']);
      expect(records[0]).toMatchObject({
        installment_no: 3,
        member_name: 'Ravi Kumar',
        seat_number: 7,
        is_shuffle_payout: false,
      });
      expect(records[1]).toMatchObject({
        installment_no: 2,
        winner,
        member_name: 'Lakshmi Devi',
        seat_number: 4,
        is_shuffle_payout: true,
      });
      const total = records.reduce((sum, record) => sum + record.transaction.amount, 0);
      expect(total).toBe(12500);
    });

    it('keeps each monthly shuffle separate and reduces available cash through the existing cashbook', () => {
      const chit: ChitScheme = {
        id: 'chit-monthly',
        company_id: 'c1',
        name: 'Monthly Outgoing Chit',
        scheme_code: 'OUT-01',
        start_date: '2026-01-01',
        duration_months: 6,
        installment_frequency: 'monthly',
        monthly_installment_amount: 5000,
        total_pot_amount: 100000,
        total_seats: 20,
        due_day: 5,
        planned_maturity_date: '2026-06-05',
        currency: 'INR',
        status: 'active',
        created_at: '',
        updated_at: '',
      };

      const transactions: FinancialTransaction[] = [
        makeTx({
          id: 'collection-cash',
          chit_id: chit.id,
          transaction_type: 'collection',
          category: undefined,
          amount: 100000,
          receipt_no: 'REC-COLLECTION',
          transaction_date: '2026-01-05',
          created_at: '2026-01-05T10:00:00Z',
        }),
        makeTx({
          id: 'shuffle-month-1',
          chit_id: chit.id,
          installment_no: 1,
          amount: 80000,
          receipt_no: 'REC-SHUFFLE-1',
          reference_id: 'CHIT-SHUFFLE-chit-monthly-1770000000000-aaa111-1-cms-1',
          transaction_date: '2026-02-01',
          created_at: '2026-02-01T10:00:00Z',
        }),
        makeTx({
          id: 'shuffle-month-2',
          chit_id: chit.id,
          installment_no: 2,
          amount: 82000,
          receipt_no: 'REC-SHUFFLE-2',
          reference_id: 'CHIT-SHUFFLE-chit-monthly-1770000001000-bbb222-2-cms-2',
          transaction_date: '2026-03-01',
          created_at: '2026-03-01T10:00:00Z',
        }),
      ];

      const records = getChitOutgoingRecords(chit.id, transactions);
      expect(records.map((record) => record.transaction.id)).toEqual([
        'shuffle-month-2',
        'shuffle-month-1',
      ]);
      expect(records.map((record) => record.installment_no)).toEqual([2, 1]);
      expect(records.reduce((sum, record) => sum + record.transaction.amount, 0)).toBe(162000);

      const cashbook = calculateChitCashbook(transactions, new Map());
      const latestCashbook = cashbook[cashbook.length - 1];
      expect(latestCashbook.money_out).toBe(82000);
      expect(latestCashbook.cash_balance).toBe(-62000);

      const metrics = calculateChitMetrics(chit, [], transactions);
      expect(metrics.total_collected_gross).toBe(100000);
      expect(metrics.cash_collected).toBe(100000);
      expect(metrics.payouts_disbursed).toBe(162000);
      expect(metrics.net_scheme_cash_in_hand).toBe(-62000);
      expect(metrics.net_scheme_upi_balance).toBe(0);
    });

    it('isolates outgoing entries between different chits', () => {
      const transactions: FinancialTransaction[] = [
        makeTx({
          id: 'chit-a-collection',
          chit_id: 'chit-a',
          transaction_type: 'collection',
          category: undefined,
          amount: 50000,
          receipt_no: 'REC-A-C',
        }),
        makeTx({
          id: 'chit-a-payout',
          chit_id: 'chit-a',
          amount: 12000,
          receipt_no: 'REC-A-P',
          reference_id: 'CHIT-SHUFFLE-chit-a-1770000000000-aaa111-1-cms-a1',
        }),
        makeTx({
          id: 'chit-b-collection',
          chit_id: 'chit-b',
          transaction_type: 'collection',
          category: undefined,
          amount: 30000,
          receipt_no: 'REC-B-C',
        }),
        makeTx({
          id: 'chit-b-payout',
          chit_id: 'chit-b',
          amount: 7000,
          receipt_no: 'REC-B-P',
          reference_id: 'CHIT-SHUFFLE-chit-b-1770000000000-bbb222-1-cms-b1',
        }),
      ];

      const chitARecords = getChitOutgoingRecords('chit-a', transactions);
      const chitBRecords = getChitOutgoingRecords('chit-b', transactions);

      expect(chitARecords.map((record) => record.transaction.id)).toEqual(['chit-a-payout']);
      expect(chitARecords.reduce((sum, record) => sum + record.transaction.amount, 0)).toBe(12000);
      expect(chitBRecords.map((record) => record.transaction.id)).toEqual(['chit-b-payout']);
      expect(chitBRecords.reduce((sum, record) => sum + record.transaction.amount, 0)).toBe(7000);
    });

    it('resolves legacy shuffle payout metadata from its reference after winner cache is cleared', () => {
      const membership: ChitMembership = {
        id: 'cms-legacy',
        chit_id: 'chit-1',
        member_id: 'mem-legacy',
        seat_number: 6,
        expected_monthly_contribution: 5000,
        joined_date: '2026-01-01',
        is_active: true,
        created_at: '2026-01-01T00:00:00Z',
      };
      const member: CompanyMember = {
        id: 'mem-legacy',
        company_id: 'c1',
        full_name: 'Meena Kumari',
        phone: '9000000006',
        phone_normalized: '9000000006',
        kyc_status: 'verified',
        created_at: '',
        updated_at: '',
      };
      const legacyPayout = makeTx({
        id: 'legacy-payout',
        reference_id: 'CHIT-SHUFFLE-chit-1-1770000000000-abc123-4-cms-legacy',
        receipt_no: 'REC-LEGACY',
      });

      const records = getChitOutgoingRecords('chit-1', [legacyPayout], {
        memberships: [membership],
        members: [member],
      });

      expect(records).toHaveLength(1);
      expect(records[0]).toMatchObject({
        installment_no: 4,
        member_name: 'Meena Kumari',
        seat_number: 6,
        is_shuffle_payout: true,
      });
    });
  });
});
