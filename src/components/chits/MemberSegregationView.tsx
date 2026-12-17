import React, { useMemo, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import {
  ChitMembership,
  ChitScheme,
  ChitShuffleWinner,
  CompanyMember,
  MemberMonthlyDueItem,
} from '../../types';
import { formatCurrency } from '../../utils/financial';
import { formatDisplayDate } from '../../utils/date';
import {
  filterMembersBySegregationSection,
  MemberSegregationSection,
} from '../../utils/memberSegregation';

interface SegregationRow {
  membership: ChitMembership;
  member?: CompanyMember;
  totalPaid: number;
  lifetimePaid: number;
  expectedMonthly: number;
  activeMonthItem?: MemberMonthlyDueItem;
  isPaid: boolean;
  isPartial: boolean;
  winner?: ChitShuffleWinner;
}

interface MemberSegregationViewProps {
  chit: ChitScheme;
  installmentNo: number;
  rows: SegregationRow[];
  onSelectInstallment: (installmentNo: number) => void;
  onReturnToEntry: () => void;
  onOpenProfile: (memberId: string) => void;
  onOpenLedger: (chitId: string, memberId: string) => void;
  onOpenRecordPayment: (
    chitId: string,
    memberId: string,
    installmentNo: number,
    mode: 'full' | 'partial'
  ) => void;
}

const sections: Array<{ id: MemberSegregationSection; label: string }> = [
  { id: 'paid', label: 'PAID' },
  { id: 'partial', label: 'PARTIALLY PAID' },
  { id: 'unpaid', label: 'UNPAID' },
  { id: 'shuffled', label: 'CHIT SHUFFLED' },
  { id: 'unshuffled', label: 'CHIT UNSHUFFLED' },
];

export const MemberSegregationView: React.FC<MemberSegregationViewProps> = ({
  chit,
  installmentNo,
  rows,
  onSelectInstallment,
  onReturnToEntry,
  onOpenProfile,
  onOpenLedger,
  onOpenRecordPayment,
}) => {
  const [activeSection, setActiveSection] = useState<MemberSegregationSection>('paid');

  const sectionRows = useMemo(() => {
    return filterMembersBySegregationSection(rows, activeSection);
  }, [activeSection, rows]);

  return (
    <section className="w-full min-w-0 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xs">
      <header className="flex flex-col gap-3 border-b border-neutral-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-neutral-500">
            Stage 2 of 2 · Completed member segregation
          </p>
          <h2 className="mt-1 text-lg font-bold text-neutral-950">{chit.name}</h2>
          <p className="mt-1 text-xs text-neutral-600">
            Categories are independent; members can appear in both a payment and a shuffle section.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex min-h-10 items-center gap-2 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-700">
            Payment month
            <select
              aria-label="Segregation payment month"
              value={installmentNo}
              onChange={(event) => onSelectInstallment(Number(event.target.value))}
              className="min-h-8 bg-transparent text-neutral-950 outline-none"
            >
              {Array.from({ length: chit.duration_months }, (_, index) => (
                <option key={index + 1} value={index + 1}>Month #{index + 1}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={onReturnToEntry}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-800 hover:bg-neutral-50"
          >
            <ArrowLeft className="h-4 w-4" />
            Edit member details
          </button>
        </div>
      </header>

      <nav
        aria-label="Member segregation categories"
        className="flex min-w-0 gap-2 overflow-x-auto border-b border-neutral-200 p-3"
      >
        {sections.map((section) => (
          <button
            key={section.id}
            type="button"
            onClick={() => setActiveSection(section.id)}
            aria-current={activeSection === section.id ? 'page' : undefined}
            className={`shrink-0 rounded-lg border px-3 py-2.5 text-[11px] font-bold transition-colors ${
              activeSection === section.id
                ? 'border-neutral-950 bg-neutral-950 text-white'
                : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50'
            }`}
          >
            {section.label}
            <span className="ml-2 rounded bg-white/15 px-1.5 py-0.5">
              {filterMembersBySegregationSection(rows, section.id).length}
            </span>
          </button>
        ))}
      </nav>

      {sectionRows.length === 0 ? (
        <div className="p-8 text-center">
          <h3 className="text-sm font-bold text-neutral-900">
            No members in {sections.find((section) => section.id === activeSection)?.label}
          </h3>
          <p className="mt-1 text-xs text-neutral-500">
            Categories are based on saved installment payments and recorded shuffle results.
          </p>
        </div>
      ) : (
        <div className="w-full min-w-0 max-h-[65vh] overflow-auto overscroll-contain touch-pan-x scroll-smooth">
          <table className="w-full min-w-[2000px] text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-neutral-200 bg-neutral-50 text-[10px] font-bold uppercase tracking-wide text-neutral-600">
              <tr>
                <th className="px-3 py-3">Member name</th>
                <th className="px-3 py-3">Member ID</th>
                <th className="px-3 py-3">Phone number</th>
                <th className="px-3 py-3">Seat number</th>
                <th className="px-3 py-3">Chit name / number</th>
                <th className="px-3 py-3 text-right">Monthly installment</th>
                <th className="px-3 py-3 text-right">Current month payable</th>
                <th className="px-3 py-3 text-right">Amount paid</th>
                <th className="px-3 py-3">Payment dates</th>
                <th className="px-3 py-3">Payment modes</th>
                <th className="px-3 py-3 text-right">Previous pending balance</th>
                <th className="px-3 py-3 text-right">Previous advance credit</th>
                <th className="px-3 py-3 text-right">Total paid (all months)</th>
                <th className="px-3 py-3 text-right">Remaining balance</th>
                <th className="px-3 py-3">Payment status</th>
                <th className="px-3 py-3">Shuffle status</th>
                <th className="px-3 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 text-neutral-800">
              {sectionRows.map((row) => {
                const member = row.member;
                const monthItem = row.activeMonthItem;
                const monthTransactions = monthItem?.transactions || [];
                const closingBalance = monthItem?.remaining_balance || 0;

                return (
                <tr key={row.membership.id} className="hover:bg-neutral-50">
                  <td className="whitespace-nowrap px-3 py-3 font-semibold text-neutral-950">
                    {row.member?.full_name || 'Unassigned'}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 font-mono text-neutral-600">
                    {row.member?.id || '—'}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 font-mono text-neutral-700">
                    {row.member?.phone || '—'}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 font-mono font-semibold">
                    #{row.membership.seat_number}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <span className="font-semibold">{chit.scheme_code}</span>
                    <span className="ml-1 text-neutral-600">{chit.name}</span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-right">{formatCurrency(row.expectedMonthly)}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-right font-semibold text-red-700">
                    {formatCurrency(monthItem?.total_adjusted_due || 0)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-right font-semibold text-green-700">
                    {formatCurrency(row.totalPaid)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    {monthTransactions.length > 0 ? (
                      <div className="space-y-1">
                        {monthTransactions.map((transaction) => (
                          <div key={transaction.id}>{formatDisplayDate(transaction.transaction_date)}</div>
                        ))}
                      </div>
                    ) : '—'}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    {monthTransactions.length > 0 ? (
                      <div className="space-y-1">
                        {monthTransactions.map((transaction) => (
                          <div key={transaction.id}>
                            {transaction.payment_method.replace('_', ' ').toUpperCase()}
                          </div>
                        ))}
                      </div>
                    ) : '—'}
                  </td>
                  <td className={`whitespace-nowrap px-3 py-3 text-right font-medium ${
                    (monthItem?.previous_balance || 0) > 0
                      ? 'text-red-700'
                      : (monthItem?.previous_balance || 0) < 0
                        ? 'text-blue-800'
                        : 'text-neutral-700'
                  }`}>
                    {formatCurrency(Math.max(0, monthItem?.previous_balance || 0))}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-right font-medium text-blue-800">
                    {formatCurrency(Math.max(0, -(monthItem?.previous_balance || 0)))}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-right font-semibold text-green-700">
                    {formatCurrency(row.lifetimePaid)}
                  </td>
                  <td className={`whitespace-nowrap px-3 py-3 text-right font-semibold ${
                    closingBalance > 0 ? 'text-red-700' : closingBalance < 0 ? 'text-blue-800' : 'text-neutral-700'
                  }`}>
                    {closingBalance > 0
                      ? `${formatCurrency(closingBalance)} Due`
                      : closingBalance < 0
                        ? `${formatCurrency(Math.abs(closingBalance))} Credit`
                        : formatCurrency(0)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
                      row.isPaid
                        ? 'bg-emerald-100 text-emerald-800'
                        : row.isPartial
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-neutral-100 text-neutral-700'
                    }`}>
                      {row.isPaid ? 'Paid' : row.isPartial ? 'Partially Paid' : 'Unpaid'}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
                      row.winner ? 'bg-amber-100 text-amber-900' : 'bg-neutral-100 text-neutral-700'
                    }`}>
                      {row.winner
                        ? `Shuffled · Month #${row.winner.month_number} · ${formatDisplayDate(row.winner.shuffled_date)}`
                        : 'Unshuffled'}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <div className="flex items-center gap-1.5">
                        {member && (
                          <>
                            <button
                              type="button"
                              onClick={() => onOpenProfile(member.id)}
                              className="rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-[10px] font-semibold text-neutral-800 hover:border-neutral-900"
                            >
                              View Details
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenLedger(chit.id, member.id)}
                              className="rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-[10px] font-semibold text-neutral-800 hover:border-neutral-900"
                            >
                              Payment History
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onOpenRecordPayment(
                                  chit.id,
                                  member.id,
                                  installmentNo,
                                  row.isPartial ? 'partial' : 'full'
                                )
                              }
                              className="rounded-md bg-neutral-900 px-2 py-1.5 text-[10px] font-semibold text-white hover:bg-neutral-700"
                            >
                              Add payment
                            </button>
                          </>
                        )}
                    </div>
                  </td>
                </tr>
              );})}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
