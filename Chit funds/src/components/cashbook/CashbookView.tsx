import React, { useState, useMemo } from 'react';
import {
  Search,
  Download,
  Plus,
  IndianRupee,
  Banknote,
  Smartphone,
} from 'lucide-react';
import {
  ChitScheme,
  CompanyMember,
  ChitMembership,
  FinancialTransaction,
  PaymentMethod,
} from '../../types';
import { calculateChitCashbook, calculateMemberMonthlyDueSchedule, formatCurrency, formatPaymentMethod } from '../../utils/financial';
import { formatDisplayDate } from '../../utils/date';
import { getDateBounds, getMonthKey, isDateInBounds, PeriodMode, TransactionPeriod } from '../../utils/transactionPeriod';
import { downloadReportPdf } from '../../utils/reportPdf';

interface CashbookViewProps {
  schemes: ChitScheme[];
  members: CompanyMember[];
  memberships: ChitMembership[];
  transactions: FinancialTransaction[];
  onOpenAddEntry: () => void;
}

export const CashbookView: React.FC<CashbookViewProps> = ({
  schemes,
  members,
  memberships,
  transactions,
  onOpenAddEntry,
}) => {
  const [selectedChitFilter, setSelectedChitFilter] = useState<string>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | PaymentMethod>('all');
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState<TransactionPeriod>(() => {
    const month = getMonthKey(new Date());
    return { mode: 'all', month, year: String(new Date().getFullYear()), startMonth: month, endMonth: month, startDate: '', endDate: '' };
  });
  const bounds = useMemo(() => getDateBounds(period), [period]);

  const membersMap = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  // Filtered transactions for cashbook
  const allRelevantTransactions = useMemo(() => {
    return transactions.filter((t) => {
      if (selectedChitFilter !== 'all' && t.chit_id !== selectedChitFilter) return false;
      if (selectedMemberId && t.member_id !== selectedMemberId) return false;
      return true;
    });
  }, [transactions, selectedChitFilter, selectedMemberId]);

  const periodTransactions = useMemo(
    () => allRelevantTransactions.filter((transaction) =>
      isDateInBounds(transaction.transaction_date, bounds) &&
      (methodFilter === 'all' || transaction.payment_method === methodFilter)
    ),
    [allRelevantTransactions, bounds, methodFilter]
  );
  const cashbookRecords = useMemo(
    () => calculateChitCashbook(allRelevantTransactions, membersMap),
    [allRelevantTransactions, membersMap]
  );
  const transactionsById = useMemo(
    () => new Map(allRelevantTransactions.map((transaction) => [transaction.id, transaction])),
    [allRelevantTransactions]
  );

  // Filter by search text
  const searchedRecords = useMemo(() => {
    const q = search.toLowerCase();
    return cashbookRecords.filter((record) => {
      if (!isDateInBounds(record.date, bounds)) return false;
      if (methodFilter !== 'all' && record.payment_method !== methodFilter) return false;
      if (!q) return true;
      const transaction = transactionsById.get(record.id);
      const chitName = schemes.find((scheme) => scheme.id === transaction?.chit_id)?.name || '';
      return record.party_name.toLowerCase().includes(q) ||
        chitName.toLowerCase().includes(q) ||
        record.description.toLowerCase().includes(q) ||
        Boolean(record.bank_account?.toLowerCase().includes(q));
    });
  }, [cashbookRecords, search, bounds, methodFilter, transactionsById, schemes]);

  // Final balances
  const latestRecord = cashbookRecords[cashbookRecords.length - 1];
  const cashBalance = latestRecord?.cash_balance || 0;
  const upiBalance = latestRecord?.upi_balance || 0;
  const netBalance = latestRecord?.net_balance || 0;
  const activeTransactions = periodTransactions.filter((transaction) => !transaction.is_reversed);
  const isIncoming = (transaction: FinancialTransaction) =>
    transaction.transaction_type === 'collection' || transaction.transaction_type === 'adjustment';
  const isOutgoing = (transaction: FinancialTransaction) =>
    transaction.transaction_type === 'payout' || transaction.transaction_type === 'expense';
  const periodIncoming = activeTransactions
    .filter(isIncoming)
    .reduce((sum, transaction) => sum + transaction.amount, 0);
  const periodOutgoing = activeTransactions
    .filter(isOutgoing)
    .reduce((sum, transaction) => sum + transaction.amount, 0);
  const periodCashReceived = activeTransactions
    .filter((transaction) => isIncoming(transaction) && transaction.payment_method === 'cash')
    .reduce((sum, transaction) => sum + transaction.amount, 0);
  const periodCashOutgoing = activeTransactions
    .filter((transaction) => isOutgoing(transaction) && transaction.payment_method === 'cash')
    .reduce((sum, transaction) => sum + transaction.amount, 0);
  const periodUpiReceived = activeTransactions
    .filter((transaction) => isIncoming(transaction) && transaction.payment_method !== 'cash')
    .reduce((sum, transaction) => sum + transaction.amount, 0);
  const allTimeTransactions = allRelevantTransactions.filter((transaction) =>
    !transaction.is_reversed && (methodFilter === 'all' || transaction.payment_method === methodFilter)
  );
  const allTimeIncoming = allTimeTransactions
    .filter(isIncoming)
    .reduce((sum, transaction) => sum + transaction.amount, 0);
  const allTimeOutgoing = allTimeTransactions
    .filter(isOutgoing)
    .reduce((sum, transaction) => sum + transaction.amount, 0);
  const allTimeCashReceived = allTimeTransactions
    .filter((transaction) => isIncoming(transaction) && transaction.payment_method === 'cash')
    .reduce((sum, transaction) => sum + transaction.amount, 0);
  const allTimeCashOutgoing = allTimeTransactions
    .filter((transaction) => isOutgoing(transaction) && transaction.payment_method === 'cash')
    .reduce((sum, transaction) => sum + transaction.amount, 0);
  const allTimeDigitalReceived = allTimeTransactions
    .filter((transaction) => isIncoming(transaction) && transaction.payment_method !== 'cash')
    .reduce((sum, transaction) => sum + transaction.amount, 0);
  const currentMonth = getMonthKey(new Date());
  const currentMonthCashCollection = allRelevantTransactions
    .filter((transaction) =>
      !transaction.is_reversed &&
      transaction.transaction_type === 'collection' &&
      transaction.payment_method === 'cash' &&
      (methodFilter === 'all' || methodFilter === 'cash') &&
      transaction.transaction_date.slice(0, 7) === currentMonth
    )
    .reduce((sum, transaction) => sum + transaction.amount, 0);
  const currentMonthDue = memberships
    .filter((membership) =>
      membership.is_active &&
      (!selectedMemberId || membership.member_id === selectedMemberId) &&
      (selectedChitFilter === 'all' || membership.chit_id === selectedChitFilter)
    )
    .reduce((sum, membership) => {
      const scheme = schemes.find((item) => item.id === membership.chit_id);
      return scheme?.status === 'active'
        ? sum + calculateMemberMonthlyDueSchedule(scheme, membership, transactions).currentMonthOutstanding
        : sum;
    }, 0);

  const updatePeriodMode = (mode: PeriodMode) => setPeriod((current) => ({ ...current, mode }));

  const handleDownloadPdf = () => {
    const dateStr = new Date().toISOString().split('T')[0];
    downloadReportPdf({
      title: 'Company Financial Cashbook',
      subtitle: `${bounds.label} • ${selectedChitFilter === 'all' ? 'All schemes' : schemes.find((scheme) => scheme.id === selectedChitFilter)?.name || 'Selected scheme'}`,
      columns: [
        { label: 'Date', width: 0.8 },
        { label: 'Chit', width: 1.1 },
        { label: 'Counterparty', width: 1.2 },
        { label: 'Description', width: 1.5 },
        { label: 'Type', width: 0.8 },
        { label: 'Channel', width: 0.8 },
        { label: 'Bank account', width: 1 },
        { label: 'Money in (INR)', width: 0.9 },
        { label: 'Money out (INR)', width: 0.9 },
        { label: 'Cash balance (INR)', width: 0.9 },
        { label: 'UPI balance (INR)', width: 0.9 },
        { label: 'Net balance (INR)', width: 0.9 },
      ],
      rows: searchedRecords.map((record) => [
        formatDisplayDate(record.date),
        schemes.find((scheme) => scheme.id === transactionsById.get(record.id)?.chit_id)?.name || 'Unknown chit',
        record.party_name,
        record.description,
        record.entry_type,
        formatPaymentMethod(record.payment_method),
        record.bank_account || '—',
        record.money_in.toLocaleString('en-IN'),
        record.money_out.toLocaleString('en-IN'),
        record.cash_balance.toLocaleString('en-IN'),
        record.upi_balance.toLocaleString('en-IN'),
        record.net_balance.toLocaleString('en-IN'),
      ]),
      filename: `company_cashbook_${dateStr}.pdf`,
    });
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="bg-white border border-neutral-200 rounded-xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <span className="w-2 h-2 rounded-full bg-[#111111]" />
            <h1 className="text-xl sm:text-2xl font-bold text-[#111111] tracking-tight">
              Company Financial Cashbook
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-neutral-500 mt-1">
            Reconciled dual-entry journal with isolated physical cash drawers and digital bank accounts
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <button
            onClick={handleDownloadPdf}
            className="px-3.5 py-2 bg-white hover:bg-neutral-50 border border-neutral-200 text-[#111111] rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-neutral-600" />
            <span>Download PDF</span>
          </button>
          <button
            onClick={onOpenAddEntry}
            className="px-4 py-2 bg-[#111111] hover:bg-[#262626] text-white rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition-colors shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Record Movement</span>
          </button>
        </div>
      </div>

      {/* Account Balances Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <div className="bg-white border border-neutral-200 rounded-xl p-5 shadow-xs">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 mb-2">Total incoming</div>
          <div className="text-lg font-bold text-green-700">{formatCurrency(periodIncoming)}</div>
          <p className="text-[10px] text-neutral-500 mt-2">{bounds.label}</p>
        </div>
        <div className="bg-white border border-neutral-200 rounded-xl p-5 shadow-xs">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 mb-2">Total outgoing</div>
          <div className="text-lg font-bold text-red-700">{formatCurrency(periodOutgoing)}</div>
          <p className="text-[10px] text-neutral-500 mt-2">{bounds.label}</p>
        </div>
        <div className="bg-white border border-neutral-200 rounded-xl p-5 shadow-xs">
          <div className="flex items-center justify-between text-neutral-500 mb-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider">Total cash received</span>
            <Banknote className="w-4 h-4 text-[#111111]" />
          </div>
          <div className="text-lg font-bold text-green-700">
            {formatCurrency(periodCashReceived)}
          </div>
          <p className="text-[10px] text-neutral-500 mt-2">{bounds.label}</p>
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-5 shadow-xs">
          <div className="flex items-center justify-between text-neutral-500 mb-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider">Cash outgoing</span>
            <Smartphone className="w-4 h-4 text-[#111111]" />
          </div>
          <div className="text-lg font-bold text-red-700">
            {formatCurrency(periodCashOutgoing)}
          </div>
          <p className="text-[10px] text-neutral-500 mt-2">Payouts and expenses</p>
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-5 shadow-xs">
          <div className="flex items-center justify-between text-neutral-500 mb-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider">Pending due</span>
            <IndianRupee className="w-4 h-4 text-[#111111]" />
          </div>
          <div className="text-lg font-bold text-red-700">
            {formatCurrency(currentMonthDue)}
          </div>
          <p className="text-[10px] text-neutral-500 mt-2">Current installment pending</p>
        </div>
        <div className="bg-white border border-neutral-200 rounded-xl p-5 shadow-xs">
          <div className="text-[10px] font-semibold uppercase text-neutral-500 mb-2">This month's cash collection</div>
          <div className="text-lg font-bold text-green-700">{formatCurrency(currentMonthCashCollection)}</div>
          <p className="text-[10px] text-neutral-500 mt-2">{formatDisplayDate(`${currentMonth}-01`)} onward</p>
        </div>
        <div className="bg-white border border-neutral-200 rounded-xl p-5 shadow-xs">
          <div className="text-[10px] font-semibold uppercase text-neutral-500 mb-2">UPI / Bank collection</div>
          <div className="text-lg font-bold text-green-700">{formatCurrency(periodUpiReceived)}</div>
          <p className="text-[10px] text-neutral-500 mt-2">{bounds.label}</p>
        </div>
      </div>
      <section className="space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wide text-neutral-600">All-time summaries</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <div className="rounded-xl border border-neutral-200 bg-white p-4">
            <p className="text-[10px] font-semibold uppercase text-neutral-500">All-time incoming</p>
            <p className="mt-1 text-base font-bold text-green-700">{formatCurrency(allTimeIncoming)}</p>
          </div>
          <div className="rounded-xl border border-neutral-200 bg-white p-4">
            <p className="text-[10px] font-semibold uppercase text-neutral-500">All-time outgoing</p>
            <p className="mt-1 text-base font-bold text-red-700">{formatCurrency(allTimeOutgoing)}</p>
          </div>
          <div className="rounded-xl border border-neutral-200 bg-white p-4">
            <p className="text-[10px] font-semibold uppercase text-neutral-500">Cash received</p>
            <p className="mt-1 text-base font-bold text-green-700">{formatCurrency(allTimeCashReceived)}</p>
          </div>
          <div className="rounded-xl border border-neutral-200 bg-white p-4">
            <p className="text-[10px] font-semibold uppercase text-neutral-500">Cash outgoing</p>
            <p className="mt-1 text-base font-bold text-red-700">{formatCurrency(allTimeCashOutgoing)}</p>
          </div>
          <div className="rounded-xl border border-neutral-200 bg-white p-4">
            <p className="text-[10px] font-semibold uppercase text-neutral-500">UPI / Bank received</p>
            <p className="mt-1 text-base font-bold text-green-700">{formatCurrency(allTimeDigitalReceived)}</p>
          </div>
        </div>
      </section>
      <div className="rounded-xl border border-neutral-200 bg-white p-4">
        <p className="text-[10px] font-semibold uppercase text-neutral-500">Overall cash balance</p>
        <p className="mt-1 text-lg font-bold text-[#111111]">{formatCurrency(cashBalance)}</p>
        <p className="text-[10px] text-neutral-500">UPI / Bank balance: {formatCurrency(upiBalance)} · Net balance: {formatCurrency(netBalance)}</p>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white border border-neutral-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search subscriber, chit, description or bank account..."
            className="w-full h-9 pl-9 pr-3 text-xs bg-neutral-50 border border-neutral-200 rounded-lg text-[#111111] focus:ring-1 focus:ring-neutral-900 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select value={selectedMemberId} onChange={(event) => setSelectedMemberId(event.target.value)} className="text-xs bg-neutral-50 border border-neutral-200 rounded-lg px-2.5 py-1.5 text-[#111111]">
            <option value="">All members</option>
            {members.map((member) => <option key={member.id} value={member.id}>{member.full_name}</option>)}
          </select>
          {/* Scheme selector */}
          <select
            value={selectedChitFilter}
            onChange={(e) => setSelectedChitFilter(e.target.value)}
            className="text-xs bg-neutral-50 border border-neutral-200 rounded-lg px-2.5 py-1.5 text-[#111111] focus:ring-1 focus:ring-neutral-900 focus:outline-none"
          >
            <option value="all">Consolidated (All Schemes)</option>
            {schemes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.scheme_code})
              </option>
            ))}
          </select>
          <select value={period.mode} onChange={(event) => updatePeriodMode(event.target.value as PeriodMode)} className="text-xs bg-neutral-50 border border-neutral-200 rounded-lg px-2.5 py-1.5 text-[#111111]">
            <option value="all">All time</option><option value="today">Today</option><option value="yesterday">Yesterday</option>
            <option value="current_month">Current month</option><option value="previous_month">Previous month</option>
            <option value="month">Selected month</option><option value="year">Selected year</option><option value="months">Multiple months</option><option value="custom">Custom range</option>
          </select>
          {period.mode === 'month' && <input aria-label="Select month" type="month" value={period.month} onChange={(event) => setPeriod((current) => ({ ...current, month: event.target.value }))} className="text-xs border border-neutral-200 rounded-lg px-2 py-1.5 text-[#111111]" />}
          {period.mode === 'year' && <select aria-label="Select year" value={period.year} onChange={(event) => setPeriod((current) => ({ ...current, year: event.target.value }))} className="text-xs border border-neutral-200 rounded-lg px-2 py-1.5 text-[#111111]">{Array.from(new Set(transactions.map((transaction) => transaction.transaction_date.slice(0, 4)).concat(String(new Date().getFullYear())))).sort().reverse().map((year) => <option key={year} value={year}>{year}</option>)}</select>}
          {period.mode === 'months' && <><input aria-label="Start month" type="month" value={period.startMonth} onChange={(event) => setPeriod((current) => ({ ...current, startMonth: event.target.value }))} className="text-xs border border-neutral-200 rounded-lg px-2 py-1.5 text-[#111111]" /><input aria-label="End month" min={period.startMonth} type="month" value={period.endMonth} onChange={(event) => setPeriod((current) => ({ ...current, endMonth: event.target.value }))} className="text-xs border border-neutral-200 rounded-lg px-2 py-1.5 text-[#111111]" /></>}
          {period.mode === 'custom' && <><input aria-label="Start date" type="date" value={period.startDate} onChange={(event) => setPeriod((current) => ({ ...current, startDate: event.target.value }))} className="text-xs border border-neutral-200 rounded-lg px-2 py-1.5 text-[#111111]" /><input aria-label="End date" min={period.startDate} type="date" value={period.endDate} onChange={(event) => setPeriod((current) => ({ ...current, endDate: event.target.value }))} className="text-xs border border-neutral-200 rounded-lg px-2 py-1.5 text-[#111111]" /></>}

          {/* Method selector */}
          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value as 'all' | PaymentMethod)}
            className="text-xs bg-neutral-50 border border-neutral-200 rounded-lg px-2.5 py-1.5 text-[#111111] focus:ring-1 focus:ring-neutral-900 focus:outline-none"
          >
            <option value="all">All Channels (Cash & Digital)</option>
            <option value="cash">Cash Only</option>
            <option value="upi">UPI Only</option>
            <option value="neft">NEFT Only</option>
            <option value="net_banking">Net Banking Only</option>
            <option value="bank_transfer">Bank Transfer Only</option>
          </select>
        </div>
      </div>

      {/* Cashbook Ledger Table */}
      <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-600 font-semibold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Chit</th>
                <th className="px-4 py-3">Counterparty</th>
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Channel</th>
                <th className="px-4 py-3">Bank Account</th>
                <th className="px-4 py-3 text-right">Money In</th>
                <th className="px-4 py-3 text-right">Money Out</th>
                <th className="px-4 py-3 text-right">Cash Balance</th>
                <th className="px-4 py-3 text-right">UPI Balance</th>
                <th className="px-4 py-3 text-right">Net Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 text-neutral-800">
              {searchedRecords.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-8 text-center text-neutral-500">
                    No cashbook movements found matching the criteria.
                  </td>
                </tr>
              ) : (
                searchedRecords.map((r) => (
                  <tr
                    key={r.id}
                    className={`hover:bg-neutral-50/80 transition-colors ${r.is_reversed ? 'opacity-50 line-through' : ''}`}
                  >
                    <td className="px-4 py-3 text-neutral-600">{formatDisplayDate(r.date)}</td>
                    <td className="px-4 py-3 font-medium text-neutral-900">{schemes.find((scheme) => scheme.id === transactionsById.get(r.id)?.chit_id)?.name || 'Unknown chit'}</td>
                    <td className="px-4 py-3 font-semibold text-[#111111]">{r.party_name}</td>
                    <td className="px-4 py-3 text-neutral-600">{r.description}</td>
                    <td className="px-4 py-3 capitalize text-neutral-600">{r.entry_type}</td>
                    <td className="px-4 py-3 text-[10px] font-bold text-neutral-700">{formatPaymentMethod(r.payment_method)}</td>
                    <td className="px-4 py-3 text-neutral-600">{r.bank_account || '—'}</td>
                    <td className="px-4 py-3 text-right font-bold text-green-700">
                      {r.money_in > 0 ? formatCurrency(r.money_in) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-red-700">
                      {r.money_out > 0 ? formatCurrency(r.money_out) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-neutral-700">
                      {formatCurrency(r.cash_balance)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-neutral-700">
                      {formatCurrency(r.upi_balance)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-[#111111]">
                      {formatCurrency(r.net_balance)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
