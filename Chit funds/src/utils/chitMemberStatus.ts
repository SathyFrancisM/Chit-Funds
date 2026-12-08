import {
  ChitMembership,
  ChitScheme,
  CompanyMember,
  FinancialTransaction,
} from '../types';
import { generateInstallmentSchedule } from './financial';

export type InstallmentPaymentStatus = 'paid' | 'unpaid' | 'partially_paid';

export interface InstallmentStatusRecord {
  membership: ChitMembership;
  member?: CompanyMember;
  installmentNo: number;
  dueDate: string;
  expectedAmount: number;
  amountReceived: number;
  remainingBalance: number;
  overpayment: number;
  overdueDays: number;
  status: InstallmentPaymentStatus;
  transactions: FinancialTransaction[];
}

export function buildInstallmentStatusRecords(
  chit: ChitScheme,
  memberships: ChitMembership[],
  members: CompanyMember[],
  transactions: FinancialTransaction[]
): InstallmentStatusRecord[] {
  const memberById = new Map(members.map((member) => [member.id, member]));
  const schedule = generateInstallmentSchedule(
    chit.start_date,
    chit.duration_months,
    chit.due_day,
    chit.monthly_installment_amount,
    chit.total_seats
  );
  const currentDate = new Date();
  const today = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}-${String(currentDate.getDate()).padStart(2, '0')}`;
  const todayUtc = Date.UTC(
    currentDate.getFullYear(),
    currentDate.getMonth(),
    currentDate.getDate()
  );
  const transactionsByMemberInstallment = new Map<string, FinancialTransaction[]>();
  const seenTransactionIds = new Set<string>();

  transactions.forEach((transaction) => {
    if (
      transaction.chit_id === chit.id &&
      transaction.transaction_type === 'collection' &&
      !transaction.is_reversed &&
      transaction.amount > 0 &&
      transaction.installment_no !== undefined &&
      !seenTransactionIds.has(transaction.id)
    ) {
      seenTransactionIds.add(transaction.id);
      const key = `${transaction.member_id || ''}:${transaction.installment_no}`;
      const installmentTransactions = transactionsByMemberInstallment.get(key) || [];
      installmentTransactions.push(transaction);
      transactionsByMemberInstallment.set(key, installmentTransactions);
    }
  });

  return memberships.flatMap((membership) => {
    const member = memberById.get(membership.member_id);
    const expectedAmount =
      membership.expected_monthly_contribution || chit.monthly_installment_amount;

    return schedule.map((installment) => {
    const installmentTransactions = [
      ...(transactionsByMemberInstallment.get(
        `${membership.member_id}:${installment.installment_no}`
      ) || []),
    ]
        .sort(
          (a, b) =>
            a.transaction_date.localeCompare(b.transaction_date) ||
            a.created_at.localeCompare(b.created_at)
        );
      const centsReceived = installmentTransactions.reduce(
        (sum, transaction) => sum + Math.round(transaction.amount * 100),
        0
      );
      const amountReceived = centsReceived / 100;
      const requiredCents = Math.round(expectedAmount * 100);
      const overdueDays =
        centsReceived < requiredCents && installment.due_date < today
          ? Math.floor(
              (todayUtc -
                Date.UTC(
                  Number(installment.due_date.slice(0, 4)),
                  Number(installment.due_date.slice(5, 7)) - 1,
                  Number(installment.due_date.slice(8, 10))
                )) /
                86_400_000
            )
          : 0;
      const status: InstallmentPaymentStatus =
        centsReceived === 0
          ? 'unpaid'
          : centsReceived >= requiredCents
            ? 'paid'
            : 'partially_paid';

      return {
        membership,
        member,
        installmentNo: installment.installment_no,
        dueDate: installment.due_date,
        expectedAmount,
        amountReceived,
        remainingBalance: Math.max(0, (requiredCents - centsReceived) / 100),
        overpayment: Math.max(0, (centsReceived - requiredCents) / 100),
        overdueDays,
        status,
        transactions: installmentTransactions,
      };
    });
  });
}
