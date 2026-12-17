import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock3,
  ExternalLink,
  Search,
  Trophy,
  UserRound,
} from 'lucide-react';
import {
  ChitMembership,
  ChitScheme,
  ChitShuffleWinner,
  CompanyMember,
  FinancialTransaction,
} from '../../types';
import {
  buildInstallmentStatusRecords,
  InstallmentPaymentStatus,
  InstallmentStatusRecord,
} from '../../utils/chitMemberStatus';
import { formatCurrency } from '../../utils/financial';
import { formatDisplayDate } from '../../utils/date';

type StatusSection = 'all' | 'paid' | 'unpaid' | 'partial' | 'shuffled' | 'unshuffled';
type SortField = 'member_order' | 'name' | 'amount' | 'date' | 'contact';
type PaymentEntryMode = 'full' | 'partial';

interface ChitMemberStatusSectionsProps {
  chit: ChitScheme;
  memberships: ChitMembership[];
  members: CompanyMember[];
  transactions: FinancialTransaction[];
  shuffleWinners: ChitShuffleWinner[];
  onOpenProfile: (memberId: string) => void;
  onOpenLedger: (chitId: string, memberId: string) => void;
  onViewReceipt: (transaction: FinancialTransaction) => void;
  onOpenRecordPayment: (
    chitId: string,
    memberId: string,
    installmentNo: number,
    mode: PaymentEntryMode
  ) => void;
  onMarkShuffled: (membershipId: string) => void;
  onMarkUnshuffled: (membershipId: string) => void;
}

interface ShuffleMemberRow {
  membership: ChitMembership;
  member?: CompanyMember;
  winner?: ChitShuffleWinner;
  payments: InstallmentStatusRecord[];
  returnTransactions: FinancialTransaction[];
  outstanding: number;
}

type DisplayRecord = InstallmentStatusRecord | ShuffleMemberRow;

const PAGE_SIZE = 25;

const statusLabels: Record<StatusSection, string> = {
  all: 'ALL MEMBERS',
  paid: 'PAID',
  unpaid: 'UNPAID',
  partial: 'PARTIALLY PAID',
  shuffled: 'CHIT SHUFFLED',
  unshuffled: 'CHIT UNSHUFFLED',
};

const paymentStatusLabel: Record<InstallmentPaymentStatus, string> = {
  paid: 'Paid',
  unpaid: 'Unpaid',
  partially_paid: 'Partially paid',
};

const isInstallmentRecord = (record: DisplayRecord): record is InstallmentStatusRecord =>
  'installmentNo' in record;

function getMember(record: DisplayRecord): CompanyMember | undefined {
  return record.member;
}

function getAmount(record: DisplayRecord): number {
  return isInstallmentRecord(record)
    ? record.amountReceived
    : record.winner
      ? record.returnTransactions.reduce((sum, transaction) => sum + transaction.amount, 0)
      : record.outstanding;
}

function getDate(record: DisplayRecord): string {
  if (isInstallmentRecord(record)) {
    return record.transactions[record.transactions.length - 1]?.transaction_date || record.dueDate;
  }
  return record.winner?.shuffled_date || '';
}

export const ChitMemberStatusSections: React.FC<ChitMemberStatusSectionsProps> = ({
  chit,
  memberships,
  members,
  transactions,
  shuffleWinners,
  onOpenProfile,
  onOpenLedger,
  onViewReceipt,
  onOpenRecordPayment,
  onMarkShuffled,
  onMarkUnshuffled,
}) => {
  const [activeSection, setActiveSection] = useState<StatusSection>('all');
  const [search, setSearch] = useState('');
  const [installmentFilter, setInstallmentFilter] = useState('');
  const [paymentDateFilter, setPaymentDateFilter] = useState('');
  const [dueDateFilter, setDueDateFilter] = useState('');
  const [sortField, setSortField] = useState<SortField>('member_order');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(0);

  const installmentRows = useMemo(
    () => buildInstallmentStatusRecords(chit, memberships, members, transactions),
    [chit, memberships, members, transactions]
  );
  const winnersByMembership = useMemo(
    () => {
      const latestWinners = new Map<string, ChitShuffleWinner>();
      [...shuffleWinners]
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .forEach((winner) => {
          if (!winner.is_reversed && !latestWinners.has(winner.membership_id)) {
            latestWinners.set(winner.membership_id, winner);
          }
        });
      return latestWinners;
    },
    [shuffleWinners]
  );
  const memberById = useMemo(
    () => new Map(members.map((member) => [member.id, member])),
    [members]
  );
  const membershipOrder = useMemo(
    () => new Map(memberships.map((membership, index) => [membership.id, index])),
    [memberships]
  );
  const shuffleRows = useMemo<ShuffleMemberRow[]>(() => {
    const paymentsByMembership = new Map<string, InstallmentStatusRecord[]>();
    installmentRows.forEach((row) => {
      const membershipPayments = paymentsByMembership.get(row.membership.id) || [];
      membershipPayments.push(row);
      paymentsByMembership.set(row.membership.id, membershipPayments);
    });
    const returnsByMember = new Map<string, FinancialTransaction[]>();
    const seenPayoutIds = new Set<string>();
    transactions.forEach((transaction) => {
      if (
        transaction.chit_id !== chit.id ||
        transaction.transaction_type !== 'payout' ||
        transaction.is_reversed ||
        !transaction.member_id ||
        seenPayoutIds.has(transaction.id)
      ) {
        return;
      }
      seenPayoutIds.add(transaction.id);
      const memberReturns = returnsByMember.get(transaction.member_id) || [];
      memberReturns.push(transaction);
      returnsByMember.set(transaction.member_id, memberReturns);
    });

    return memberships.map((membership) => ({
      membership,
      member: memberById.get(membership.member_id),
      winner: winnersByMembership.get(membership.id),
      payments: paymentsByMembership.get(membership.id) || [],
      returnTransactions: (returnsByMember.get(membership.member_id) || [])
        .sort((a, b) => a.transaction_date.localeCompare(b.transaction_date)),
      outstanding: (paymentsByMembership.get(membership.id) || []).reduce(
        (sum, row) => sum + row.remainingBalance,
        0
      ),
    }));
  }, [chit.id, installmentRows, memberById, memberships, transactions, winnersByMembership]);

  const sectionRows = useMemo(() => {
    if (activeSection === 'all') {
      const selectedInstallment = Number(installmentFilter) || 1;
      return installmentRows.filter((row) => row.installmentNo === selectedInstallment);
    }
    if (activeSection === 'paid' || activeSection === 'unpaid' || activeSection === 'partial') {
      const wantedStatus: InstallmentPaymentStatus =
        activeSection === 'partial' ? 'partially_paid' : activeSection;
      return installmentRows.filter((row) => row.status === wantedStatus);
    }
    return shuffleRows.filter((row) =>
      activeSection === 'shuffled' ? Boolean(row.winner) : !row.winner
    );
  }, [activeSection, installmentFilter, installmentRows, shuffleRows]);

  const filteredRows = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return sectionRows
      .filter((row) => {
        const member = getMember(row);
        if (
          query &&
          ![member?.full_name, member?.id, member?.phone]
            .some((value) => value?.toLocaleLowerCase().includes(query))
        ) {
          return false;
        }

        if (installmentFilter) {
          const number = Number(installmentFilter);
          if (isInstallmentRecord(row) && row.installmentNo !== number) return false;
          if (!isInstallmentRecord(row)) {
            if (activeSection === 'shuffled' && row.winner?.month_number !== number) return false;
            if (
              activeSection === 'unshuffled' &&
              !row.payments.some((payment) => payment.installmentNo === number)
            ) {
              return false;
            }
          }
        }

        if (paymentDateFilter) {
          const dates = isInstallmentRecord(row)
            ? row.transactions.map((transaction) => transaction.transaction_date)
            : [row.winner?.shuffled_date || ''];
          if (!dates.includes(paymentDateFilter)) return false;
        }

        if (dueDateFilter) {
          if (isInstallmentRecord(row) && row.dueDate !== dueDateFilter) return false;
          if (
            !isInstallmentRecord(row) &&
            !row.payments.some((payment) => payment.dueDate === dueDateFilter)
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        let comparison = 0;
        if (sortField === 'member_order') {
          comparison = (membershipOrder.get(a.membership.id) ?? 0) -
            (membershipOrder.get(b.membership.id) ?? 0);
        } else if (sortField === 'name') {
          comparison = (getMember(a)?.full_name || '').localeCompare(getMember(b)?.full_name || '');
        } else if (sortField === 'contact') {
          comparison = (getMember(a)?.id || '').localeCompare(getMember(b)?.id || '');
        } else if (sortField === 'date') {
          comparison = getDate(a).localeCompare(getDate(b));
        } else {
          comparison = getAmount(a) - getAmount(b);
        }
        return sortDirection === 'asc' ? comparison : -comparison;
      });
  }, [
    activeSection,
    dueDateFilter,
    installmentFilter,
    membershipOrder,
    paymentDateFilter,
    search,
    sectionRows,
    sortDirection,
    sortField,
  ]);

  const isPaymentSection =
    activeSection === 'all' ||
    activeSection === 'paid' || activeSection === 'unpaid' || activeSection === 'partial';
  const paymentSectionRows = sectionRows.filter(isInstallmentRecord);
  const shuffleSectionRows = sectionRows.filter(
    (record): record is ShuffleMemberRow => !isInstallmentRecord(record)
  );
  const expectedTotal = paymentSectionRows.reduce((sum, row) => sum + row.expectedAmount, 0);
  const receivedTotal = paymentSectionRows.reduce((sum, row) => sum + row.amountReceived, 0);
  const outstandingTotal = paymentSectionRows.reduce((sum, row) => sum + row.remainingBalance, 0);
  const shuffledReturnTotal = shuffleSectionRows.reduce(
    (sum, row) =>
      sum +
      row.returnTransactions.reduce(
        (transactionTotal, transaction) => transactionTotal + transaction.amount,
        0
      ),
    0
  );
  const pageCount = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const visibleRows = filteredRows.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const summaryReceived =
    isPaymentSection
      ? formatCurrency(receivedTotal)
      : activeSection === 'shuffled'
        ? formatCurrency(shuffledReturnTotal)
        : '—';
  const summaryLastLabel =
    isPaymentSection || activeSection === 'unshuffled'
      ? 'Outstanding'
      : activeSection === 'shuffled'
        ? 'Return receipts'
        : 'Outstanding';
  const summaryLastValue =
    isPaymentSection
      ? formatCurrency(outstandingTotal)
      : activeSection === 'unshuffled'
        ? formatCurrency(shuffleSectionRows.reduce((sum, row) => sum + row.outstanding, 0))
        : activeSection === 'shuffled'
          ? String(shuffleSectionRows.reduce((sum, row) => sum + row.returnTransactions.length, 0))
          : formatCurrency(0);

  const changeSection = (section: StatusSection) => {
    setActiveSection(section);
    setPage(0);
  };

  const openMemberProfile = (member?: CompanyMember) => {
    if (member) onOpenProfile(member.id);
  };

  const openLedger = (member?: CompanyMember) => {
    if (member) onOpenLedger(chit.id, member.id);
  };

  const renderMemberActions = (member?: CompanyMember) => (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={() => openMemberProfile(member)}
        disabled={!member}
        className="inline-flex items-center gap-1 rounded-md border border-neutral-300 px-2.5 py-1.5 text-[11px] font-semibold text-neutral-800 hover:border-neutral-900 disabled:opacity-40"
      >
        <UserRound className="h-3.5 w-3.5" />
        Profile
      </button>
      <button
        type="button"
        onClick={() => openLedger(member)}
        disabled={!member}
        className="inline-flex items-center gap-1 rounded-md border border-neutral-300 px-2.5 py-1.5 text-[11px] font-semibold text-neutral-800 hover:border-neutral-900 disabled:opacity-40"
      >
        <BookOpen className="h-3.5 w-3.5" />
        Ledger
      </button>
    </div>
  );

  const renderPaymentAndShuffleActions = (row: InstallmentStatusRecord) => {
    const winner = winnersByMembership.get(row.membership.id);
    return (
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onOpenRecordPayment(chit.id, row.membership.member_id, row.installmentNo, 'full')}
          disabled={!row.member || row.remainingBalance <= 0}
          className="rounded-md border border-neutral-300 px-2.5 py-1.5 text-[11px] font-semibold text-neutral-800 hover:border-neutral-900 disabled:opacity-40"
        >
          Record full payment
        </button>
        <button
          type="button"
          onClick={() => onOpenRecordPayment(chit.id, row.membership.member_id, row.installmentNo, 'partial')}
          disabled={!row.member || row.remainingBalance <= 0}
          className="rounded-md border border-neutral-300 px-2.5 py-1.5 text-[11px] font-semibold text-neutral-800 hover:border-neutral-900 disabled:opacity-40"
        >
          Record partial payment
        </button>
        {winner ? (
          <button
            type="button"
            onClick={() => onMarkUnshuffled(row.membership.id)}
            className="rounded-md border border-neutral-300 px-2.5 py-1.5 text-[11px] font-semibold text-neutral-800 hover:border-neutral-900"
          >
            Mark unshuffled
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onMarkShuffled(row.membership.id)}
            disabled={!row.member}
            className="rounded-md border border-neutral-300 px-2.5 py-1.5 text-[11px] font-semibold text-neutral-800 hover:border-neutral-900 disabled:opacity-40"
          >
            Mark shuffled
          </button>
        )}
      </div>
    );
  };

  const renderPaymentDetails = (row: InstallmentStatusRecord) => (
    <div className="space-y-1">
      {row.transactions.length === 0 ? (
        <span className="text-neutral-500">No valid payment recorded</span>
      ) : (
        row.transactions.map((transaction) => (
          <div
            key={transaction.id}
            className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]"
          >
            <span>{formatDisplayDate(transaction.transaction_date)}</span>
            <span className="capitalize">{transaction.payment_method.replace('_', ' ')}</span>
            <button
              type="button"
              onClick={() => onViewReceipt(transaction)}
              className="inline-flex items-center gap-1 font-semibold text-neutral-900 underline underline-offset-2"
            >
              <ExternalLink className="h-3 w-3" />
              Payment details
            </button>
          </div>
        ))
      )}
    </div>
  );

  const renderInstallmentDesktopRow = (row: InstallmentStatusRecord, index: number) => (
    <tr key={`${row.membership.id}-${row.installmentNo}`} className="border-t border-neutral-100 align-top">
      <td className="px-3 py-3">{currentPage * PAGE_SIZE + index + 1}</td>
      <td className="px-3 py-3 font-semibold">{row.member?.full_name || 'Unassigned'}</td>
      <td className="px-3 py-3 font-mono text-[11px]">{row.member?.id || '—'}</td>
      <td className="px-3 py-3">{row.member?.phone || '—'}</td>
      <td className="px-3 py-3 font-mono text-[11px]">{chit.id}</td>
      <td className="px-3 py-3">#{row.installmentNo}</td>
      <td className="px-3 py-3">{formatCurrency(row.expectedAmount)}</td>
      <td className="px-3 py-3">{formatCurrency(row.amountReceived)}</td>
      <td className="px-3 py-3">{formatCurrency(row.remainingBalance)}</td>
      <td className="px-3 py-3">{formatDisplayDate(row.dueDate)}</td>
      <td className="px-3 py-3">{row.overdueDays > 0 ? `${row.overdueDays} days overdue` : '—'}</td>
      <td className="px-3 py-3">{renderPaymentDetails(row)}</td>
      <td className="px-3 py-3">
        <span className="rounded-full bg-neutral-100 px-2 py-1 text-[10px] font-bold">
          {paymentStatusLabel[row.status]}
        </span>
        {row.overpayment > 0 && (
          <span className="mt-1 block text-[10px] font-semibold text-amber-800">
            Overpayment review: {formatCurrency(row.overpayment)}
          </span>
        )}
      </td>
      <td className="px-3 py-3">{renderMemberActions(row.member)}</td>
      <td className="px-3 py-3">{renderPaymentAndShuffleActions(row)}</td>
    </tr>
  );

  const renderInstallmentCard = (row: InstallmentStatusRecord) => (
    <article
      key={`${row.membership.id}-${row.installmentNo}`}
      className="rounded-xl border border-neutral-200 bg-white p-4 shadow-xs"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-bold text-neutral-950">{row.member?.full_name || 'Unassigned'}</p>
          <p className="mt-1 break-all font-mono text-[11px] text-neutral-600">
            Contact ID: {row.member?.id || '—'}
          </p>
          <p className="mt-0.5 text-xs text-neutral-600">{row.member?.phone || '—'}</p>
        </div>
        <span className="shrink-0 rounded-full bg-neutral-100 px-2 py-1 text-[10px] font-bold">
          {paymentStatusLabel[row.status]}
        </span>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
        <div><dt className="text-neutral-500">Installment / Chit ID</dt><dd className="mt-0.5 break-all font-semibold">#{row.installmentNo} · {chit.id}</dd></div>
        <div><dt className="text-neutral-500">Due date</dt><dd className="mt-0.5 font-semibold">{formatDisplayDate(row.dueDate)}{row.overdueDays > 0 ? ` · ${row.overdueDays} days overdue` : ''}</dd></div>
        <div><dt className="text-neutral-500">Expected</dt><dd className="mt-0.5 font-semibold">{formatCurrency(row.expectedAmount)}</dd></div>
        <div><dt className="text-neutral-500">Received</dt><dd className="mt-0.5 font-semibold">{formatCurrency(row.amountReceived)}</dd></div>
        <div><dt className="text-neutral-500">Remaining</dt><dd className="mt-0.5 font-semibold">{formatCurrency(row.remainingBalance)}</dd></div>
        {row.overpayment > 0 && <div><dt className="text-amber-800">Overpayment review</dt><dd className="mt-0.5 font-semibold text-amber-900">{formatCurrency(row.overpayment)}</dd></div>}
      </dl>
      <div className="mt-3 border-t border-neutral-100 pt-3 text-xs">
        <p className="mb-1 font-semibold text-neutral-700">Payment dates, methods and receipts</p>
        {renderPaymentDetails(row)}
      </div>
      <div className="mt-3">{renderMemberActions(row.member)}</div>
      <div className="mt-3 border-t border-neutral-100 pt-3">{renderPaymentAndShuffleActions(row)}</div>
    </article>
  );

  const renderShuffleDesktopRow = (row: ShuffleMemberRow, index: number) => (
    <tr key={row.membership.id} className="border-t border-neutral-100 align-top">
      <td className="px-3 py-3">{currentPage * PAGE_SIZE + index + 1}</td>
      <td className="px-3 py-3 font-semibold">{row.member?.full_name || 'Unassigned'}</td>
      <td className="px-3 py-3 font-mono text-[11px]">{row.member?.id || '—'}</td>
      <td className="px-3 py-3">{row.member?.phone || '—'}</td>
      <td className="px-3 py-3 font-mono text-[11px]">{chit.id}</td>
      <td className="px-3 py-3">
        {row.winner ? `Selected · Month #${row.winner.month_number}` : 'Not Yet Shuffled'}
      </td>
      <td className="px-3 py-3">{row.winner?.shuffled_date ? formatDisplayDate(row.winner.shuffled_date) : 'Not Recorded'}</td>
      <td className="px-3 py-3">
        {row.winner ? row.winner.notes || 'Not Recorded' : 'Not Yet Shuffled'}
        {row.winner?.prize_amount !== undefined && (
          <div className="mt-1">Recorded selection amount: {formatCurrency(row.winner.prize_amount)}</div>
        )}
      </td>
      <td className="px-3 py-3">
        {row.returnTransactions.length > 0 ? (
          <div className="space-y-1">
            {formatCurrency(row.returnTransactions.reduce((sum, transaction) => sum + transaction.amount, 0))}
            {row.returnTransactions.map((transaction) => (
              <div key={transaction.id} className="text-[11px]">
                {formatDisplayDate(transaction.transaction_date)} · {chit.name}{' '}
                <button
                  type="button"
                  onClick={() => onViewReceipt(transaction)}
                  className="font-semibold underline underline-offset-2"
                >
                  Payment details
                </button>
              </div>
            ))}
          </div>
        ) : row.winner?.prize_amount !== undefined ? (
          formatCurrency(row.winner.prize_amount)
        ) : (
          'Not Recorded'
        )}
      </td>
      {activeSection === 'unshuffled' && (
        <td className="px-3 py-3">
          <div>Pending shuffle</div>
          <div className="mt-1">Outstanding: {formatCurrency(row.outstanding)}</div>
          <div className="mt-1 text-[11px]">
            {row.payments.filter((payment) => payment.status === 'paid').length} paid ·{' '}
            {row.payments.filter((payment) => payment.status === 'partially_paid').length} partial ·{' '}
            {row.payments.filter((payment) => payment.status === 'unpaid').length} unpaid installments
          </div>
        </td>
      )}
      <td className="px-3 py-3">{renderMemberActions(row.member)}</td>
      <td className="px-3 py-3">
        {row.winner ? (
          <button
            type="button"
            onClick={() => onMarkUnshuffled(row.membership.id)}
            className="rounded-md border border-neutral-300 px-2.5 py-1.5 text-[11px] font-semibold"
          >
            Mark unshuffled
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onMarkShuffled(row.membership.id)}
            disabled={!row.member}
            className="rounded-md border border-neutral-300 px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-40"
          >
            Mark shuffled
          </button>
        )}
      </td>
    </tr>
  );

  const renderShuffleCard = (row: ShuffleMemberRow, index: number) => (
    <article key={row.membership.id} className="rounded-xl border border-neutral-200 bg-white p-4 shadow-xs">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-bold text-neutral-950">{row.member?.full_name || 'Unassigned'}</p>
          <p className="mt-1 break-all font-mono text-[11px] text-neutral-600">Contact ID: {row.member?.id || '—'}</p>
          <p className="mt-0.5 text-xs text-neutral-600">{row.member?.phone || '—'}</p>
        </div>
        <span className="shrink-0 rounded-full bg-neutral-100 px-2 py-1 text-[10px] font-bold">
          {row.winner ? `Shuffled · #${row.winner.month_number}` : 'Not Yet Shuffled'}
        </span>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
        <div><dt className="text-neutral-500">Chit ID</dt><dd className="mt-0.5 break-all font-mono">{chit.id}</dd></div>
        <div><dt className="text-neutral-500">Actual shuffle date</dt><dd className="mt-0.5 font-semibold">{row.winner?.shuffled_date ? formatDisplayDate(row.winner.shuffled_date) : 'Not Yet Shuffled'}</dd></div>
        {!row.winner && <div><dt className="text-neutral-500">Pending status</dt><dd className="mt-0.5 font-semibold">Pending shuffle</dd></div>}
        <div className="col-span-2"><dt className="text-neutral-500">Recorded selection details</dt><dd className="mt-0.5 font-semibold">{row.winner?.notes || 'Not Recorded'}</dd></div>
        <div><dt className="text-neutral-500">Outstanding</dt><dd className="mt-0.5 font-semibold">{formatCurrency(row.outstanding)}</dd></div>
        <div><dt className="text-neutral-500">Payment status</dt><dd className="mt-0.5 font-semibold">{row.payments.filter((payment) => payment.status === 'paid').length} paid · {row.payments.filter((payment) => payment.status === 'partially_paid').length} partial · {row.payments.filter((payment) => payment.status === 'unpaid').length} unpaid</dd></div>
        <div className="col-span-2"><dt className="text-neutral-500">Return / distribution history</dt><dd className="mt-0.5">
          {row.returnTransactions.length > 0 ? row.returnTransactions.map((transaction) => (
            <div key={transaction.id} className="py-1">
              {formatDisplayDate(transaction.transaction_date)} · {formatCurrency(transaction.amount)} · {chit.name}{' '}
              <button type="button" onClick={() => onViewReceipt(transaction)} className="font-semibold underline underline-offset-2">Payment details</button>
            </div>
          )) : row.winner?.prize_amount !== undefined ? `Recorded selection amount: ${formatCurrency(row.winner.prize_amount)}` : 'Not Recorded'}
        </dd></div>
      </dl>
      <div className="mt-3">{renderMemberActions(row.member)}</div>
      <div className="mt-3 border-t border-neutral-100 pt-3">
        {row.winner ? (
          <button
            type="button"
            onClick={() => onMarkUnshuffled(row.membership.id)}
            className="rounded-md border border-neutral-300 px-2.5 py-1.5 text-[11px] font-semibold"
          >
            Mark unshuffled
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onMarkShuffled(row.membership.id)}
            disabled={!row.member}
            className="rounded-md border border-neutral-300 px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-40"
          >
            Mark shuffled
          </button>
        )}
      </div>
      <span className="sr-only">Record {currentPage * PAGE_SIZE + index + 1}</span>
    </article>
  );

  const sortOptions: Array<{ value: SortField; label: string }> = [
    { value: 'member_order', label: 'Existing member order' },
    { value: 'name', label: 'Member name' },
    { value: 'amount', label: 'Amount' },
    { value: 'date', label: 'Date' },
    { value: 'contact', label: 'Contact ID' },
  ];

  return (
    <section
      data-mobile-scroll="true"
      className="max-h-[calc(100dvh-5rem)] overflow-y-auto md:max-h-[65vh] md:overflow-y-auto rounded-xl border border-neutral-200 bg-white shadow-xs touch-pan-y overscroll-contain"
    >
      <header className="border-b border-neutral-200 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-neutral-950">Member payment and shuffle records</h2>
            <p className="mt-1 text-xs text-neutral-600">
              Payment status is calculated per installment from unreversed collection receipts. Shuffle status is tracked independently.
            </p>
          </div>
          <span className="rounded-md bg-neutral-100 px-2 py-1 font-mono text-[11px] text-neutral-700">
            Chit ID: {chit.id}
          </span>
        </div>
        <nav aria-label="Member status sections" className="mt-4 flex gap-2 overflow-x-auto pb-1">
          {(['all', 'paid', 'unpaid', 'partial', 'shuffled', 'unshuffled'] as StatusSection[]).map((section) => (
            <button
              key={section}
              type="button"
              onClick={() => changeSection(section)}
              aria-current={activeSection === section ? 'page' : undefined}
              className={`shrink-0 rounded-lg border px-3 py-2 text-[11px] font-bold transition-colors ${
                activeSection === section
                  ? 'border-neutral-950 bg-neutral-950 text-white'
                  : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50'
              }`}
            >
              {section === 'paid' && <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" />}
              {section === 'unpaid' && <Clock3 className="mr-1 inline h-3.5 w-3.5" />}
              {section === 'shuffled' && <Trophy className="mr-1 inline h-3.5 w-3.5" />}
              {section === 'unshuffled' && <CalendarDays className="mr-1 inline h-3.5 w-3.5" />}
              {statusLabels[section]}
              <span className="ml-1 rounded bg-white/15 px-1.5 py-0.5">
                {section === 'all'
                  ? memberships.length
                  : section === 'paid'
                  ? installmentRows.filter((row) => row.status === 'paid').length
                  : section === 'unpaid'
                    ? installmentRows.filter((row) => row.status === 'unpaid').length
                    : section === 'partial'
                      ? installmentRows.filter((row) => row.status === 'partially_paid').length
                      : section === 'shuffled'
                        ? shuffleRows.filter((row) => row.winner).length
                        : shuffleRows.filter((row) => !row.winner).length}
              </span>
            </button>
          ))}
        </nav>
      </header>

      <div className="grid grid-cols-2 gap-3 border-b border-neutral-200 bg-neutral-50/60 p-4 sm:grid-cols-4">
        <div>
          <p className="text-[10px] font-bold uppercase text-neutral-500">Records</p>
          <p className="mt-1 text-lg font-bold">{sectionRows.length}</p>
        </div>
        <div>
          <p className="text-[10px] font-bold uppercase text-neutral-500">Expected</p>
          <p className="mt-1 text-sm font-bold">{isPaymentSection ? formatCurrency(expectedTotal) : '—'}</p>
        </div>
        <div>
          <p className="text-[10px] font-bold uppercase text-neutral-500">
            {activeSection === 'shuffled' ? 'Distributed / returned' : 'Received'}
          </p>
          <p className="mt-1 text-sm font-bold">{summaryReceived}</p>
        </div>
        <div>
          <p className="text-[10px] font-bold uppercase text-neutral-500">{summaryLastLabel}</p>
          <p className="mt-1 text-sm font-bold">{summaryLastValue}</p>
        </div>
      </div>

      <div className="space-y-3 border-b border-neutral-200 p-4">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-6">
          <label className="relative sm:col-span-2">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-neutral-400" />
            <input
              value={search}
              onChange={(event) => { setSearch(event.target.value); setPage(0); }}
              placeholder="Search name, Contact ID, or phone"
              className="w-full rounded-lg border border-neutral-300 py-2 pl-9 pr-3 text-xs text-neutral-900 focus:border-neutral-900 focus:outline-none"
            />
          </label>
          <select
            value={installmentFilter}
            onChange={(event) => { setInstallmentFilter(event.target.value); setPage(0); }}
            className="rounded-lg border border-neutral-300 bg-white px-2.5 py-2 text-xs"
            aria-label="Filter by installment number"
          >
            <option value="">{activeSection === 'all' ? 'Installment #1 (default)' : 'All installments'}</option>
            {Array.from({ length: chit.duration_months }, (_, index) => (
              <option key={index + 1} value={index + 1}>Installment #{index + 1}</option>
            ))}
          </select>
          <label className="flex items-center gap-2 rounded-lg border border-neutral-300 px-2.5 py-1.5 text-[10px] text-neutral-600">
            Payment / shuffle date
            <input
              type="date"
              value={paymentDateFilter}
              onChange={(event) => { setPaymentDateFilter(event.target.value); setPage(0); }}
              className="min-w-0 flex-1 text-xs text-neutral-900"
              aria-label="Filter by payment or shuffle date"
            />
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-neutral-300 px-2.5 py-1.5 text-[10px] text-neutral-600">
            Due date
            <input
              type="date"
              value={dueDateFilter}
              onChange={(event) => { setDueDateFilter(event.target.value); setPage(0); }}
              className="min-w-0 flex-1 text-xs text-neutral-900"
              aria-label="Filter by due date"
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            <label htmlFor="status-sort" className="font-semibold text-neutral-700">Sort by</label>
            <select
              id="status-sort"
              value={sortField}
              onChange={(event) => { setSortField(event.target.value as SortField); setPage(0); }}
              className="rounded-md border border-neutral-300 bg-white px-2 py-1.5"
            >
              {sortOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
            <button
              type="button"
              onClick={() => setSortDirection((direction) => direction === 'asc' ? 'desc' : 'asc')}
              className="rounded-md border border-neutral-300 px-2.5 py-1.5 font-semibold"
            >
              {sortDirection === 'asc' ? 'Ascending' : 'Descending'}
            </button>
          </div>
          <p className="text-[11px] text-neutral-500">Showing {filteredRows.length ? currentPage * PAGE_SIZE + 1 : 0}–{Math.min((currentPage + 1) * PAGE_SIZE, filteredRows.length)} of {filteredRows.length}</p>
        </div>
      </div>

      {visibleRows.length === 0 ? (
        <div className="p-10 text-center">
          <p className="text-sm font-semibold text-neutral-800">No records in this section</p>
          <p className="mt-1 text-xs text-neutral-500">Try changing or clearing the filters.</p>
        </div>
      ) : (
        <>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[1250px] text-left text-xs">
              <thead className="bg-neutral-50 text-[10px] font-bold uppercase tracking-wide text-neutral-600">
                <tr>
                  {activeSection === 'shuffled' || activeSection === 'unshuffled' ? (
                    <>
                      <th className="px-3 py-3">S.No.</th><th className="px-3 py-3">Member name</th><th className="px-3 py-3">Contact ID</th><th className="px-3 py-3">Phone</th><th className="px-3 py-3">Chit ID</th><th className="px-3 py-3">Shuffle status</th><th className="px-3 py-3">Actual date</th><th className="px-3 py-3">Selection details</th><th className="px-3 py-3">Return / distribution</th>
                      {activeSection === 'unshuffled' && <th className="px-3 py-3">Pending / payment status</th>}
                      <th className="px-3 py-3">Open</th><th className="px-3 py-3">Actions</th>
                    </>
                  ) : (
                    <>
                      <th className="px-3 py-3">S.No.</th><th className="px-3 py-3">Member name</th><th className="px-3 py-3">Contact ID</th><th className="px-3 py-3">Phone</th><th className="px-3 py-3">Chit ID</th><th className="px-3 py-3">Installment</th><th className="px-3 py-3">Expected</th><th className="px-3 py-3">Paid</th><th className="px-3 py-3">Balance</th><th className="px-3 py-3">Due date</th><th className="px-3 py-3">Overdue</th><th className="px-3 py-3">Payment dates / method / receipts</th><th className="px-3 py-3">Payment status</th><th className="px-3 py-3">Open</th><th className="px-3 py-3">Actions</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row, index) =>
                  isInstallmentRecord(row)
                    ? renderInstallmentDesktopRow(row, index)
                    : renderShuffleDesktopRow(row, index)
                )}
              </tbody>
            </table>
          </div>
          <div className="space-y-3 p-3 md:hidden">
            {visibleRows.map((row, index) =>
              isInstallmentRecord(row)
                ? renderInstallmentCard(row)
                : renderShuffleCard(row, index)
            )}
          </div>
        </>
      )}

      {pageCount > 1 && (
        <footer className="flex items-center justify-between border-t border-neutral-200 px-4 py-3">
          <button
            type="button"
            disabled={currentPage === 0}
            onClick={() => setPage(Math.max(0, currentPage - 1))}
            className="rounded-md border border-neutral-300 px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
          >
            Previous
          </button>
          <span className="text-xs text-neutral-600">Page {currentPage + 1} of {pageCount}</span>
          <button
            type="button"
            disabled={currentPage + 1 >= pageCount}
            onClick={() => setPage(Math.min(pageCount - 1, currentPage + 1))}
            className="rounded-md border border-neutral-300 px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
          >
            Next
          </button>
        </footer>
      )}
    </section>
  );
};
