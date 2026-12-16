import React, { useMemo, useState } from 'react';
import { Download, FileText, Search, WalletCards } from 'lucide-react';
import {
  ChitMembership,
  ChitScheme,
  CompanyMember,
  CompanyProfile,
  FinancialTransaction,
  PaymentMethod,
  isElectronicPaymentMethod,
} from '../../types';
import {
  calculateMemberMonthlyDueSchedule,
  calculateMemberTransactionBalanceSnapshots,
  formatCurrency,
  formatPaymentMethod,
} from '../../utils/financial';
import { formatDisplayDate } from '../../utils/date';
import { downloadLedgerPdf, LedgerPdfRow } from '../../utils/ledgerPdf';
import {
  getDateBounds,
  getMonthKey,
  isDateInBounds,
  PeriodMode,
  toDateInputValue,
  TransactionPeriod,
} from '../../utils/transactionPeriod';

interface LedgerViewProps {
  schemes: ChitScheme[];
  members: CompanyMember[];
  memberships: ChitMembership[];
  transactions: FinancialTransaction[];
  company: CompanyProfile;
  onOpenRecordPayment: (chitId?: string, memberId?: string) => void;
  onViewReceipt: (transaction: FinancialTransaction) => void;
  onRequestReversal: (transaction: FinancialTransaction) => void;
  onEditPayment: (transaction: FinancialTransaction) => void;
  initialMemberId?: string;
}

const initialPeriod = (): TransactionPeriod => {
  const now = new Date();
  const month = getMonthKey(now);
  return {
    mode: 'all',
    month,
    year: String(now.getFullYear()),
    startMonth: month,
    endMonth: month,
    startDate: '',
    endDate: '',
  };
};

const transactionIsIncoming = (transaction: FinancialTransaction) =>
  transaction.transaction_type === 'collection' || transaction.transaction_type === 'adjustment';
const transactionIsOutgoing = (transaction: FinancialTransaction) =>
  transaction.transaction_type === 'payout' || transaction.transaction_type === 'expense';

interface MemberTransactionBalance {
  previousBalance: number;
  remainingBalance: number;
}

export const LedgerView: React.FC<LedgerViewProps> = ({
  schemes,
  members,
  memberships,
  transactions,
  company,
  onOpenRecordPayment,
  onViewReceipt,
  onRequestReversal,
  onEditPayment,
  initialMemberId,
}) => {
  const [view, setView] = useState<'chits' | 'transactions' | 'member'>(initialMemberId ? 'member' : 'chits');
  const [selectedChitId, setSelectedChitId] = useState('all');
  const [selectedMemberId, setSelectedMemberId] = useState(initialMemberId || '');
  const [transactionType, setTransactionType] = useState('all');
  const [paymentMode, setPaymentMode] = useState<'all' | PaymentMethod>('all');
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState<TransactionPeriod>(initialPeriod);

  const bounds = useMemo(() => getDateBounds(period), [period]);
  const membersById = useMemo(() => new Map(members.map((member) => [member.id, member])), [members]);
  const schemesById = useMemo(() => new Map(schemes.map((scheme) => [scheme.id, scheme])), [schemes]);

  const periodTransactions = useMemo(
    () => transactions.filter((transaction) => isDateInBounds(transaction.transaction_date, bounds)),
    [transactions, bounds]
  );
  const filteredTransactions = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return periodTransactions
      .filter((transaction) => {
        if (selectedChitId !== 'all' && transaction.chit_id !== selectedChitId) return false;
        if (selectedMemberId && transaction.member_id !== selectedMemberId) return false;
        if (transactionType !== 'all' && transaction.transaction_type !== transactionType) return false;
        if (paymentMode !== 'all' && transaction.payment_method !== paymentMode) return false;
        if (query) {
          const member = transaction.member_id ? membersById.get(transaction.member_id) : undefined;
          const chit = schemesById.get(transaction.chit_id);
          const searchable = [
            member?.full_name,
            member?.id,
            member?.phone,
            transaction.payer_name,
            transaction.collector_notes,
            chit?.name,
            chit?.scheme_code,
          ].join(' ').toLocaleLowerCase();
          if (!searchable.includes(query)) return false;
        }
        return true;
      })
      .sort((a, b) => a.transaction_date.localeCompare(b.transaction_date) || a.created_at.localeCompare(b.created_at));
  }, [
    periodTransactions,
    selectedChitId,
    selectedMemberId,
    transactionType,
    paymentMode,
    search,
    membersById,
    schemesById,
  ]);

  const selectedDate = useMemo(() => {
    const value = bounds.endDate || toDateInputValue(new Date());
    const [year, month] = value.split('-').map(Number);
    return new Date(year, month - 1, 15);
  }, [bounds.endDate]);

  const chitSummaries = useMemo(() => schemes.map((scheme) => {
    const chitTransactions = filteredTransactions.filter((transaction) => transaction.chit_id === scheme.id);
    const activeMemberships = memberships.filter((membership) => membership.chit_id === scheme.id && membership.is_active);
    const installmentNo = Math.max(1, Math.min(
      scheme.duration_months,
      (selectedDate.getFullYear() - Number(scheme.start_date.slice(0, 4))) * 12 +
        selectedDate.getMonth() + 1 - Number(scheme.start_date.slice(5, 7)) + 1
    ));
    const dues = activeMemberships.reduce(
      (totals, membership) => {
        if (scheme.status !== 'active') return totals;
        const schedule = calculateMemberMonthlyDueSchedule(scheme, membership, transactions, selectedDate);
        const monthItem = schedule.monthlyItems[installmentNo - 1];
        totals.currentMonthDue += monthItem?.total_adjusted_due || 0;
        totals.overallPending += schedule.currentMonthOutstanding;
        totals.advance += schedule.currentMonthAdvanceCredit;
        return totals;
      },
      { currentMonthDue: 0, overallPending: 0, advance: 0 }
    );
    const incoming = chitTransactions
      .filter((transaction) => !transaction.is_reversed && transactionIsIncoming(transaction))
      .reduce((sum, transaction) => sum + transaction.amount, 0);
    const outgoing = chitTransactions
      .filter((transaction) => !transaction.is_reversed && transactionIsOutgoing(transaction))
      .reduce((sum, transaction) => sum + transaction.amount, 0);
    const currentMonthCollection = chitTransactions
      .filter((transaction) =>
        !transaction.is_reversed &&
        transaction.transaction_type === 'collection' &&
        transaction.installment_no === installmentNo
      )
      .reduce((sum, transaction) => sum + transaction.amount, 0);
    const received = chitTransactions
      .filter((transaction) => !transaction.is_reversed && transaction.transaction_type === 'collection')
      .reduce((sum, transaction) => sum + transaction.amount, 0);
    const allTimeTransactions = transactions.filter(
      (transaction) => transaction.chit_id === scheme.id && !transaction.is_reversed
    );
    const allTimeIncoming = allTimeTransactions
      .filter(transactionIsIncoming)
      .reduce((sum, transaction) => sum + transaction.amount, 0);
    const allTimeOutgoing = allTimeTransactions
      .filter(transactionIsOutgoing)
      .reduce((sum, transaction) => sum + transaction.amount, 0);
    const allTimeReceived = allTimeTransactions
      .filter((transaction) => transaction.transaction_type === 'collection')
      .reduce((sum, transaction) => sum + transaction.amount, 0);
    return {
      scheme,
      activeMemberships,
      incoming,
      outgoing,
      received,
      currentMonthCollection,
      currentMonthDue: dues.currentMonthDue,
      pending: dues.overallPending,
      advance: dues.advance,
      available: incoming - outgoing,
      allTimeIncoming,
      allTimeOutgoing,
      allTimeReceived,
      allTimeAvailable: allTimeIncoming - allTimeOutgoing,
    };
  }), [schemes, memberships, filteredTransactions, transactions, selectedDate]);

  const selectedMember = membersById.get(selectedMemberId);
  const memberMemberships = useMemo(
    () => memberships.filter((membership) => membership.member_id === selectedMemberId),
    [memberships, selectedMemberId]
  );
  const memberDueSummary = useMemo(() => memberMemberships.reduce(
    (summary, membership) => {
      const scheme = schemesById.get(membership.chit_id);
      if (!scheme) return summary;
      const schedule = calculateMemberMonthlyDueSchedule(scheme, membership, transactions, selectedDate);
      if (membership.is_active && scheme.status === 'active') {
        summary.pending += schedule.currentMonthOutstanding;
      }
      summary.advance += schedule.currentMonthAdvanceCredit;
      return summary;
    },
    { pending: 0, advance: 0 }
  ), [memberMemberships, schemesById, transactions, selectedDate]);
  const filteredDueSummary = useMemo(
    () => memberships.reduce(
      (summary, membership) => {
        if (!membership.is_active) return summary;
        if (selectedMemberId && membership.member_id !== selectedMemberId) return summary;
        if (selectedChitId !== 'all' && membership.chit_id !== selectedChitId) return summary;
        const scheme = schemesById.get(membership.chit_id);
        if (!scheme || scheme.status !== 'active') return summary;
        const schedule = calculateMemberMonthlyDueSchedule(scheme, membership, transactions, selectedDate);
        summary.pending += schedule.currentMonthOutstanding;
        summary.advance += schedule.currentMonthAdvanceCredit;
        return summary;
      },
      { pending: 0, advance: 0 }
    ),
    [memberships, selectedMemberId, selectedChitId, schemesById, transactions, selectedDate]
  );
  const memberTransactionBalances = useMemo(() => {
    const balances = new Map<string, MemberTransactionBalance>();
    if (!selectedMemberId) return balances;

    memberships
      .filter((membership) => membership.member_id === selectedMemberId)
      .forEach((membership) => {
        const scheme = schemesById.get(membership.chit_id);
        if (!scheme) return;
        calculateMemberTransactionBalanceSnapshots(scheme, membership, transactions).forEach((balance, transactionId) => {
          balances.set(transactionId, balance);
        });
    });

    return balances;
  }, [selectedMemberId, transactions, memberships, schemesById]);

  const activeTransactions = filteredTransactions.filter((transaction) => !transaction.is_reversed);
  const totals = useMemo(() => ({
    incoming: activeTransactions.filter(transactionIsIncoming).reduce((sum, transaction) => sum + transaction.amount, 0),
    outgoing: activeTransactions.filter(transactionIsOutgoing).reduce((sum, transaction) => sum + transaction.amount, 0),
  }), [activeTransactions]);

  const makePdfRows = (rows: FinancialTransaction[]): LedgerPdfRow[] => rows.map((transaction) => ({
    date: transaction.transaction_date,
    member: transaction.member_id
      ? membersById.get(transaction.member_id)?.full_name || transaction.payer_name || 'Unknown member'
      : transaction.payer_name || '—',
    chit: schemesById.get(transaction.chit_id)?.name || 'Unknown chit',
    type: transaction.transaction_type,
    incoming: !transaction.is_reversed && transactionIsIncoming(transaction) ? transaction.amount : 0,
    outgoing: !transaction.is_reversed && transactionIsOutgoing(transaction) ? transaction.amount : 0,
    method: formatPaymentMethod(transaction.payment_method),
    status: transaction.is_reversed ? 'Reversed' : 'Recorded',
  }));

  const exportPdf = (title: string, rows: FinancialTransaction[], subject: string, pending = 0, advance = 0) => {
    const validRows = rows.filter((transaction) => !transaction.is_reversed);
    const incoming = validRows.filter(transactionIsIncoming).reduce((sum, transaction) => sum + transaction.amount, 0);
    const outgoing = validRows.filter(transactionIsOutgoing).reduce((sum, transaction) => sum + transaction.amount, 0);
    downloadLedgerPdf(company.name, title, subject, bounds.label, makePdfRows(rows), {
      incoming,
      outgoing,
      pending,
      advance,
      closingBalance: incoming - outgoing,
    });
  };

  const updatePeriodMode = (mode: PeriodMode) => setPeriod((current) => ({ ...current, mode }));
  const showChitHistory = (chitId: string) => {
    setView('transactions');
    setSelectedChitId(chitId);
    setSelectedMemberId('');
    setTransactionType('all');
    setPaymentMode('all');
    setSearch('');
    setPeriod((current) => ({ ...current, mode: 'all' }));
  };
  return (
    <div className="mx-auto max-w-7xl space-y-5 pb-10">
      <header className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-[#111111]">
            <WalletCards className="h-5 w-5" /> Ledger
          </h1>
          <p className="mt-1 text-xs text-neutral-600">One transaction record shared across chit, member and cashbook views.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => exportPdf('Complete incoming and outgoing ledger', filteredTransactions, 'All filtered chits', filteredDueSummary.pending, filteredDueSummary.advance)} className="inline-flex items-center gap-2 rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50">
            <Download className="h-3.5 w-3.5" /> Download filtered PDF
          </button>
          <button onClick={() => onOpenRecordPayment(selectedChitId === 'all' ? undefined : selectedChitId, selectedMemberId || undefined)} className="rounded-lg bg-[#111111] px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-800">
            Record payment
          </button>
        </div>
      </header>

      <nav className="flex flex-wrap gap-2" aria-label="Ledger views">
        {([
          ['chits', 'All Chits Ledger'],
          ['transactions', 'Transaction History'],
          ['member', 'Individual Member Ledger'],
        ] as const).map(([id, label]) => (
          <button key={id} onClick={() => {
            setView(id);
            if (id === 'chits') {
              setSelectedChitId('all');
              setSelectedMemberId('');
            }
          }} className={`rounded-lg px-3 py-2 text-xs font-semibold ${view === id ? 'bg-[#111111] text-white' : 'border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50'}`}>
            {label}
          </button>
        ))}
      </nav>

      <section className="space-y-3 rounded-xl border border-neutral-200 bg-white p-4">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-[11px] font-semibold text-neutral-600">
            Period
            <select value={period.mode} onChange={(event) => updatePeriodMode(event.target.value as PeriodMode)} className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-2 text-xs text-[#111111]">
              <option value="all">All time</option>
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="current_month">Current month</option>
              <option value="previous_month">Previous month</option>
              <option value="month">Selected month</option>
              <option value="months">Multiple months</option>
              <option value="year">Selected year</option>
              <option value="custom">Custom date range</option>
            </select>
          </label>
          {period.mode === 'month' && (
            <label className="text-[11px] font-semibold text-neutral-600">Month
              <input type="month" value={period.month} onChange={(event) => setPeriod((current) => ({ ...current, month: event.target.value }))} className="mt-1 w-full rounded-lg border border-neutral-300 px-2.5 py-2 text-xs text-[#111111]" />
            </label>
          )}
          {period.mode === 'year' && (
            <label className="text-[11px] font-semibold text-neutral-600">Year
              <select value={period.year} onChange={(event) => setPeriod((current) => ({ ...current, year: event.target.value }))} className="mt-1 w-full rounded-lg border border-neutral-300 px-2.5 py-2 text-xs text-[#111111]">
                {Array.from(new Set([
                  ...transactions.map((transaction) => transaction.transaction_date.slice(0, 4)),
                  String(new Date().getFullYear()),
                ])).sort().reverse().map((year) => <option key={year} value={year}>{year}</option>)}
              </select>
            </label>
          )}
          {period.mode === 'months' && (
            <>
              <label className="text-[11px] font-semibold text-neutral-600">Start month
                <input type="month" value={period.startMonth} onChange={(event) => setPeriod((current) => ({ ...current, startMonth: event.target.value }))} className="mt-1 w-full rounded-lg border border-neutral-300 px-2.5 py-2 text-xs text-[#111111]" />
              </label>
              <label className="text-[11px] font-semibold text-neutral-600">End month
                <input type="month" value={period.endMonth} min={period.startMonth} onChange={(event) => setPeriod((current) => ({ ...current, endMonth: event.target.value }))} className="mt-1 w-full rounded-lg border border-neutral-300 px-2.5 py-2 text-xs text-[#111111]" />
              </label>
            </>
          )}
          {period.mode === 'custom' && (
            <>
              <label className="text-[11px] font-semibold text-neutral-600">From
                <input type="date" value={period.startDate} onChange={(event) => setPeriod((current) => ({ ...current, startDate: event.target.value }))} className="mt-1 w-full rounded-lg border border-neutral-300 px-2.5 py-2 text-xs text-[#111111]" />
              </label>
              <label className="text-[11px] font-semibold text-neutral-600">To
                <input type="date" value={period.endDate} min={period.startDate} onChange={(event) => setPeriod((current) => ({ ...current, endDate: event.target.value }))} className="mt-1 w-full rounded-lg border border-neutral-300 px-2.5 py-2 text-xs text-[#111111]" />
              </label>
            </>
          )}
          <label className="text-[11px] font-semibold text-neutral-600">
            Chit
            <select value={selectedChitId} onChange={(event) => setSelectedChitId(event.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-2 text-xs text-[#111111]">
              <option value="all">All chits</option>
              {schemes.map((scheme) => <option key={scheme.id} value={scheme.id}>{scheme.name}</option>)}
            </select>
          </label>
          <label className="text-[11px] font-semibold text-neutral-600">
            Member
            <select value={selectedMemberId} onChange={(event) => setSelectedMemberId(event.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-2 text-xs text-[#111111]">
              <option value="">All members</option>
              {members.map((member) => <option key={member.id} value={member.id}>{member.full_name}</option>)}
            </select>
          </label>
          <label className="text-[11px] font-semibold text-neutral-600">
            Transaction type
            <select value={transactionType} onChange={(event) => setTransactionType(event.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-2 text-xs text-[#111111]">
              <option value="all">All types</option>
              <option value="collection">Collection</option>
              <option value="payout">Payout</option>
              <option value="expense">Expense</option>
              <option value="adjustment">Adjustment</option>
              <option value="reversal">Reversal</option>
            </select>
          </label>
          <label className="text-[11px] font-semibold text-neutral-600">
            Payment mode
            <select value={paymentMode} onChange={(event) => setPaymentMode(event.target.value as 'all' | PaymentMethod)} className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-2 text-xs text-[#111111]">
              <option value="all">All modes</option>
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="bank_transfer">Bank transfer</option>
              <option value="neft">NEFT</option>
              <option value="net_banking">Net banking</option>
            </select>
          </label>
        </div>
        <div className="relative max-w-lg">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-neutral-400" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search subscriber, phone, chit or description" className="w-full rounded-lg border border-neutral-300 bg-white py-2 pl-9 pr-3 text-xs text-[#111111]" />
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <SummaryCard label="Incoming" amount={totals.incoming} color="green" />
        <SummaryCard label="Outgoing" amount={totals.outgoing} color="red" />
        <SummaryCard label="Net balance" amount={totals.incoming - totals.outgoing} color="dark" />
        <SummaryCard label="Reporting period" text={bounds.label} color="dark" />
      </div>

      {view === 'chits' && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#111111]">Independent chit summaries</h2>
            {selectedChitId !== 'all' && (
              <button onClick={() => exportPdf('Individual chit ledger', filteredTransactions.filter((transaction) => transaction.chit_id === selectedChitId), schemesById.get(selectedChitId)?.name || 'Selected chit', chitSummaries.find((item) => item.scheme.id === selectedChitId)?.pending || 0)} className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold text-neutral-800">
                <FileText className="h-3.5 w-3.5" /> Download chit PDF
              </button>
            )}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {chitSummaries.filter((summary) => selectedChitId === 'all' || summary.scheme.id === selectedChitId).map((summary) => (
              <article key={summary.scheme.id} className="rounded-xl border border-neutral-200 bg-white p-4 shadow-xs">
                <button onClick={() => setSelectedChitId(summary.scheme.id)} className="text-left">
                  <h3 className="font-bold text-[#111111]">{summary.scheme.name}</h3>
                  <p className="mt-0.5 text-[11px] text-neutral-600">{summary.scheme.scheme_code} · {summary.activeMemberships.length} subscribers · budget {formatCurrency(summary.scheme.total_pot_amount)}</p>
                </button>
                <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-neutral-100 pt-3 text-xs sm:grid-cols-3">
                  <Metric label="Monthly installment" value={formatCurrency(summary.scheme.monthly_installment_amount)} />
                  <Metric label="Period incoming" value={formatCurrency(summary.incoming)} tone="green" />
                  <Metric label="Period outgoing" value={formatCurrency(summary.outgoing)} tone="red" />
                  <Metric label="Received in period" value={formatCurrency(summary.received)} tone="green" />
                  <Metric label="Selected month collected" value={formatCurrency(summary.currentMonthCollection)} tone="green" />
                  <Metric label="Selected month payable" value={formatCurrency(summary.currentMonthDue)} tone="red" />
                  <Metric label="Overall pending" value={formatCurrency(summary.pending)} tone="red" />
                  <Metric label="Advance credit" value={formatCurrency(summary.advance)} tone="blue" />
                  <Metric label="Available balance" value={formatCurrency(summary.available)} />
                </div>
                <div className="mt-3 rounded-lg border border-neutral-100 bg-neutral-50/70 p-3">
                  <h4 className="text-[10px] font-bold uppercase tracking-wide text-neutral-600">All-time totals</h4>
                  <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                    <Metric label="Incoming" value={formatCurrency(summary.allTimeIncoming)} tone="green" />
                    <Metric label="Outgoing" value={formatCurrency(summary.allTimeOutgoing)} tone="red" />
                    <Metric label="Received from subscribers" value={formatCurrency(summary.allTimeReceived)} tone="green" />
                    <Metric label="Available balance" value={formatCurrency(summary.allTimeAvailable)} />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => showChitHistory(summary.scheme.id)}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 px-3 py-2 text-[11px] font-semibold text-neutral-800 hover:bg-neutral-50"
                >
                  <FileText className="h-3.5 w-3.5" /> View all history
                </button>
                <button onClick={() => exportPdf('Individual chit ledger', filteredTransactions.filter((transaction) => transaction.chit_id === summary.scheme.id), summary.scheme.name, summary.pending)} className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-semibold text-neutral-700 underline">
                  <Download className="h-3 w-3" /> Export this chit
                </button>
              </article>
            ))}
          </div>
          {selectedChitId !== 'all' && <TransactionTable rows={filteredTransactions.filter((transaction) => transaction.chit_id === selectedChitId)} membersById={membersById} schemesById={schemesById} onViewReceipt={onViewReceipt} onEditPayment={onEditPayment} onRequestReversal={onRequestReversal} />}
        </section>
      )}

      {view === 'transactions' && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#111111]">Complete transaction history ({filteredTransactions.length})</h2>
            <button onClick={() => exportPdf('Transaction history', filteredTransactions, 'All filtered records', filteredDueSummary.pending, filteredDueSummary.advance)} className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold text-neutral-800">
              <Download className="h-3.5 w-3.5" /> Export PDF
            </button>
          </div>
          <TransactionTable rows={filteredTransactions} membersById={membersById} schemesById={schemesById} onViewReceipt={onViewReceipt} onEditPayment={onEditPayment} onRequestReversal={onRequestReversal} />
        </section>
      )}

      {view === 'member' && (
        <section className="space-y-3">
          {!selectedMember ? (
            <div className="rounded-xl border border-dashed border-neutral-300 bg-white p-8 text-center text-sm text-neutral-600">Select a member in the filters above to view their transactions across every chit.</div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-white p-4">
                <div>
                  <h2 className="font-bold text-[#111111]">{selectedMember.full_name}</h2>
                  <p className="text-[11px] text-neutral-600">Member ID: {selectedMember.id} · {selectedMember.phone} · {memberMemberships.length} chit memberships</p>
                  <p className="mt-1 text-[11px] text-neutral-600">Pending: <span className="font-bold text-red-700">{formatCurrency(memberDueSummary.pending)}</span> · Advance credit: <span className="font-bold text-blue-800">{formatCurrency(memberDueSummary.advance)}</span></p>
                </div>
                <button onClick={() => exportPdf('Individual member ledger', filteredTransactions.filter((transaction) => transaction.member_id === selectedMemberId), selectedMember.full_name, memberDueSummary.pending, memberDueSummary.advance)} className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold text-neutral-800">
                  <Download className="h-3.5 w-3.5" /> Download member PDF
                </button>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {memberMemberships.map((membership) => {
                  const scheme = schemesById.get(membership.chit_id);
                  if (!scheme) return null;
                  const schedule = calculateMemberMonthlyDueSchedule(scheme, membership, transactions, selectedDate);
                  return (
                    <div key={membership.id} className="rounded-lg border border-neutral-200 bg-white p-3 text-xs">
                      <p className="font-semibold text-[#111111]">{scheme.name}</p>
                      <p className="mt-1 text-neutral-600">Monthly installment: {formatCurrency(membership.expected_monthly_contribution)}</p>
                      <p className="mt-1 text-red-700">Current pending: {formatCurrency(membership.is_active ? schedule.currentMonthOutstanding : 0)}</p>
                      <p className="mt-1 text-blue-800">Advance credit: {formatCurrency(schedule.currentMonthAdvanceCredit)}</p>
                      <button onClick={() => onOpenRecordPayment(scheme.id, selectedMemberId)} className="mt-2 text-[11px] font-semibold underline">Record payment</button>
                    </div>
                  );
                })}
              </div>
              <TransactionTable rows={filteredTransactions.filter((transaction) => transaction.member_id === selectedMemberId)} membersById={membersById} schemesById={schemesById} balanceByTransactionId={memberTransactionBalances} onViewReceipt={onViewReceipt} onEditPayment={onEditPayment} onRequestReversal={onRequestReversal} />
            </>
          )}
        </section>
      )}
      <p className="text-[10px] text-neutral-500">Date format: DD/MM/YYYY. Historical records remain in storage; reversed entries remain visible and are excluded from active totals.</p>
    </div>
  );
};

const SummaryCard: React.FC<{ label: string; amount?: number; text?: string; color: 'green' | 'red' | 'dark' }> = ({ label, amount, text, color }) => (
  <div className="rounded-xl border border-neutral-200 bg-white p-3">
    <p className="text-[10px] font-semibold uppercase text-neutral-600">{label}</p>
    <p className={`mt-1 text-sm font-bold ${color === 'green' ? 'text-green-700' : color === 'red' ? 'text-red-700' : 'text-[#111111]'}`}>
      {text ?? formatCurrency(amount)}
    </p>
  </div>
);

const Metric: React.FC<{ label: string; value: string; tone?: 'green' | 'red' | 'blue' }> = ({ label, value, tone }) => (
  <div>
    <p className="text-[10px] text-neutral-500">{label}</p>
    <p className={`mt-0.5 font-semibold ${tone === 'green' ? 'text-green-700' : tone === 'red' ? 'text-red-700' : tone === 'blue' ? 'text-blue-800' : 'text-neutral-900'}`}>{value}</p>
  </div>
);

const TransactionTable: React.FC<{
  rows: FinancialTransaction[];
  membersById: Map<string, CompanyMember>;
  schemesById: Map<string, ChitScheme>;
  balanceByTransactionId?: ReadonlyMap<string, MemberTransactionBalance>;
  onViewReceipt: (transaction: FinancialTransaction) => void;
  onEditPayment: (transaction: FinancialTransaction) => void;
  onRequestReversal: (transaction: FinancialTransaction) => void;
}> = ({ rows, membersById, schemesById, balanceByTransactionId, onViewReceipt, onEditPayment, onRequestReversal }) => (
  <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
    <table className={`w-full ${balanceByTransactionId ? 'min-w-[1450px]' : 'min-w-[900px]'} text-left text-xs`}>
      <thead className="bg-neutral-50 text-[10px] uppercase text-neutral-600">
        <tr>
          <th className="px-3 py-3">Date</th><th className="px-3 py-3">Member / Party</th><th className="px-3 py-3">Chit</th><th className="px-3 py-3">Description / Type</th><th className="px-3 py-3 text-right">Incoming</th><th className="px-3 py-3 text-right">Outgoing</th>
          {balanceByTransactionId && (
            <>
              <th className="px-3 py-3 text-right">Previous balance</th>
              <th className="px-3 py-3 text-right">Advance credit</th>
              <th className="px-3 py-3 text-right">Remaining due</th>
            </>
          )}
          <th className="px-3 py-3">Mode</th><th className="px-3 py-3">Status</th><th className="px-3 py-3">Actions</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-neutral-100">
        {rows.length === 0 ? <tr><td colSpan={balanceByTransactionId ? 12 : 9} className="p-8 text-center text-neutral-500">No transactions match the selected filters.</td></tr> : rows.map((transaction) => {
          const incoming = !transaction.is_reversed && transactionIsIncoming(transaction);
          const outgoing = !transaction.is_reversed && transactionIsOutgoing(transaction);
          const balance = balanceByTransactionId?.get(transaction.id);
          return (
            <tr key={transaction.id} className={transaction.is_reversed ? 'bg-neutral-50 text-neutral-500' : ''}>
              <td className="whitespace-nowrap px-3 py-3">{formatDisplayDate(transaction.transaction_date)}</td>
              <td className="px-3 py-3 font-medium text-neutral-900">{transaction.member_id ? membersById.get(transaction.member_id)?.full_name || transaction.payer_name : transaction.payer_name || '—'}</td>
              <td className="px-3 py-3">{schemesById.get(transaction.chit_id)?.name || 'Unknown chit'}</td>
              <td className="px-3 py-3 capitalize">
                {transaction.category === 'chit_shuffle'
                  ? 'Chit Shuffle'
                  : transaction.collector_notes || transaction.transaction_type}
              </td>
              <td className={`px-3 py-3 text-right font-semibold ${incoming ? 'text-green-700' : 'text-neutral-400'}`}>{incoming ? `+${formatCurrency(transaction.amount)}` : '—'}</td>
              <td className={`px-3 py-3 text-right font-semibold ${outgoing ? 'text-red-700' : 'text-neutral-400'}`}>{outgoing ? `-${formatCurrency(transaction.amount)}` : '—'}</td>
              {balanceByTransactionId && (
                <>
                  <td className={`whitespace-nowrap px-3 py-3 text-right font-semibold ${balance && balance.previousBalance > 0 ? 'text-red-700' : balance && balance.previousBalance < 0 ? 'text-blue-800' : 'text-neutral-500'}`}>
                    {balance
                      ? balance.previousBalance > 0
                        ? `${formatCurrency(balance.previousBalance)} due`
                        : balance.previousBalance < 0
                          ? `${formatCurrency(Math.abs(balance.previousBalance))} credit`
                          : formatCurrency(0)
                      : '—'}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-right font-semibold text-blue-800">
                    {balance ? formatCurrency(Math.max(0, -balance.remainingBalance)) : '—'}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-right font-semibold text-red-700">
                    {balance ? formatCurrency(Math.max(0, balance.remainingBalance)) : '—'}
                  </td>
                </>
              )}
              <td className="px-3 py-3">{formatPaymentMethod(transaction.payment_method)}{isElectronicPaymentMethod(transaction.payment_method) && transaction.bank_account ? ` · ${transaction.bank_account}` : ''}</td>
              <td className={`px-3 py-3 font-semibold ${transaction.is_reversed ? 'text-red-700' : 'text-green-700'}`}>{transaction.is_reversed ? 'Reversed' : 'Recorded'}</td>
              <td className="whitespace-nowrap px-3 py-3">
                {!transaction.is_reversed && transaction.transaction_type === 'collection' && <button onClick={() => onViewReceipt(transaction)} className="mr-2 font-semibold underline">Payment PDF</button>}
                {!transaction.is_reversed && transaction.transaction_type === 'collection' && <button onClick={() => onEditPayment(transaction)} className="mr-2 font-semibold text-blue-700 underline">Edit</button>}
                {!transaction.is_reversed && <button onClick={() => onRequestReversal(transaction)} className="font-semibold text-red-700 underline">Reverse</button>}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);
