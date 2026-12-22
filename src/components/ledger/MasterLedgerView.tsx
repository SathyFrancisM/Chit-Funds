import React, { useState, useMemo } from 'react';
import {
  Search,
  Filter,
  Download,
  Smartphone,
  Banknote,
  Building2,
  Layers,
  Phone,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Receipt,
  CheckCircle2,
  User,
  ArrowUpDown,
  FileSpreadsheet,
  Edit3,
  RotateCcw,
} from 'lucide-react';
import {
  ChitScheme,
  CompanyMember,
  ChitMembership,
  FinancialTransaction,
  UserProfile,
  PaymentMethod,
  isElectronicPaymentMethod,
} from '../../types';
import {
  calculateMemberMonthlyDueSchedule,
  formatCurrency,
  formatPaymentMethod,
} from '../../utils/financial';
import { getAuthorizedChitContacts } from '../../utils/contactLedger';
import { useLanguage } from '../../context/LanguageContext';
import { formatDisplayDate } from '../../utils/date';
import { downloadReportPdf } from '../../utils/reportPdf';
import {
  getDateBounds,
  isDateInBounds,
  PeriodMode,
  toDateInputValue,
  TransactionPeriod,
} from '../../utils/transactionPeriod';

interface MasterLedgerViewProps {
  schemes: ChitScheme[];
  members: CompanyMember[];
  memberships: ChitMembership[];
  transactions: FinancialTransaction[];
  currentUser: UserProfile;
  onOpenRecordPayment: (chitId?: string, memberId?: string) => void;
  onViewReceipt: (tx: FinancialTransaction) => void;
  onRequestReversal: (tx: FinancialTransaction) => void;
  onEditPayment?: (tx: FinancialTransaction) => void;
  onOpenMemberLedger: (memberId: string) => void;
}

const isIncomingLedgerTransaction = (transaction: FinancialTransaction) =>
  transaction.transaction_type === 'collection' || transaction.transaction_type === 'adjustment';

export const MasterLedgerView: React.FC<MasterLedgerViewProps> = ({
  schemes,
  members,
  memberships,
  transactions,
  currentUser,
  onOpenRecordPayment,
  onViewReceipt,
  onRequestReversal,
  onEditPayment,
  onOpenMemberLedger,
}) => {
  const { language } = useLanguage();
  // Filters & State
  const [search, setSearch] = useState('');
  const [selectedChitFilter, setSelectedChitFilter] = useState<string>('all');
  const [selectedMethodFilter, setSelectedMethodFilter] = useState<'all' | PaymentMethod>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'with_chits' | 'with_balance'>('all');
  const [viewMode, setViewMode] = useState<'contacts' | 'transactions'>('contacts');
  const [selectedSummary, setSelectedSummary] = useState<'subscribers' | 'cash' | 'digital' | 'received' | 'due' | null>(null);
  const [todayDate] = useState(() => toDateInputValue(new Date()));
  const [period, setPeriod] = useState<TransactionPeriod>(() => {
    const month = todayDate.slice(0, 7);
    return {
      mode: 'current_month',
      month,
      year: todayDate.slice(0, 4),
      startMonth: month,
      endMonth: month,
      startDate: `${month}-01`,
      endDate: todayDate,
    };
  });
  const [expandedMemberIds, setExpandedMemberIds] = useState<Set<string>>(new Set());
  const [memberTabMap, setMemberTabMap] = useState<Record<string, 'by_chit' | 'all_txs'>>({});

  // Maps for rapid lookup
  const schemesMap = useMemo(() => new Map(schemes.map((s) => [s.id, s])), [schemes]);
  const membersMap = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  // Valid collections
  const validCollections = useMemo(() => {
    return transactions.filter(
      (t) => (t.transaction_type === 'collection' || t.transaction_type === 'adjustment')
    );
  }, [transactions]);
  const bounds = useMemo(() => getDateBounds(period), [period]);
  const periodEndDate = bounds.endDate || todayDate;
  const selectedPeriodEndMonth = periodEndDate.slice(0, 7);
  const selectedMonthDate = useMemo(() => {
    const [year, month] = selectedPeriodEndMonth.split('-').map(Number);
    return new Date(year, month - 1, 15);
  }, [selectedPeriodEndMonth]);
  const selectedPeriodTransactions = useMemo(
    () => transactions.filter((transaction) => isDateInBounds(transaction.transaction_date, bounds)),
    [transactions, bounds]
  );

  // Contacts scoped to the user's authorized chits (same dataset as the dashboard count)
  const authorizedContacts = useMemo(
    () => getAuthorizedChitContacts(members, memberships, schemes),
    [members, memberships, schemes]
  );

  // Aggregate Contact Ledgers
  const contactLedgers = useMemo(() => {
    return authorizedContacts.map((member) => {
      // Find all memberships for this member within authorized chits
      const memberMemberships = memberships.filter(
        (m) => m.member_id === member.id && schemesMap.has(m.chit_id)
      );
      
      // Breakdown by chit
      const chitBreakdowns = memberMemberships.map((membership) => {
        const chit = schemesMap.get(membership.chit_id);
        const chitTxs = validCollections
          .filter((t) => t.chit_id === membership.chit_id && t.member_id === member.id)
          .sort((a, b) => new Date(b.transaction_date).getTime() - new Date(a.transaction_date).getTime());

        const monthlyInstallment = membership.expected_monthly_contribution || chit?.monthly_installment_amount || 0;
        const collectionsThroughPeriodEnd = chitTxs.filter((transaction) => transaction.transaction_date <= periodEndDate);
        const monthlyDueData =
          chit?.status === 'active' && membership.is_active
            ? calculateMemberMonthlyDueSchedule(chit, membership, collectionsThroughPeriodEnd, selectedMonthDate)
            : undefined;
        const currentMonthDue = monthlyDueData
          ? monthlyDueData.monthlyItems[monthlyDueData.currentInstallmentNo - 1]
          : undefined;
        const currentMonthPayable = currentMonthDue?.total_adjusted_due || 0;
        const currentMonthPaid = currentMonthDue?.amount_paid || 0;
        const outstanding = monthlyDueData?.currentMonthOutstanding || 0;

        return {
          membership,
          chit,
          transactions: chitTxs,
          monthlyInstallment,
          currentMonthPayable,
          currentMonthPaid,
          outstanding,
          currentMonthDue,
          previousBalance: currentMonthDue?.previous_balance || 0,
          advanceCredit: monthlyDueData?.currentMonthAdvanceCredit || 0,
        };
      });

      // All transactions for this member across all their chits
      const allMemberTxs = validCollections
        .filter((t) => t.member_id === member.id)
        .sort((a, b) => new Date(b.transaction_date).getTime() - new Date(a.transaction_date).getTime());

      const totalPaidOverall = allMemberTxs
        .filter((t) => !t.is_reversed)
        .reduce((sum, t) => sum + t.amount, 0);

      const totalCashOverall = allMemberTxs
        .filter((t) => !t.is_reversed && t.payment_method === 'cash')
        .reduce((sum, t) => sum + t.amount, 0);

      const totalUpiOverall = allMemberTxs
        .filter((t) => !t.is_reversed && isElectronicPaymentMethod(t.payment_method))
        .reduce((sum, t) => sum + t.amount, 0);

      const currentMonthDueOverall = chitBreakdowns.reduce((sum, c) => sum + c.outstanding, 0);

      return {
        member,
        memberships: memberMemberships,
        chitBreakdowns,
        allTransactions: allMemberTxs,
        totalPaidOverall,
        totalCashOverall,
        totalUpiOverall,
        currentMonthDueOverall,
        chitsCount: memberMemberships.length,
      };
    });
  }, [authorizedContacts, memberships, schemesMap, validCollections, selectedMonthDate, periodEndDate]);

  const selectedSummaryTransactions = useMemo(
    () => selectedPeriodTransactions.filter((transaction) =>
      !transaction.is_reversed &&
      (selectedChitFilter === 'all' || transaction.chit_id === selectedChitFilter) &&
      (selectedMethodFilter === 'all' || transaction.payment_method === selectedMethodFilter)
    ),
    [selectedPeriodTransactions, selectedChitFilter, selectedMethodFilter]
  );

  // Overall Global Statistics
  const overallStats = useMemo(() => {
    let totalCollected = 0;
    let totalCash = 0;
    let totalUpi = 0;
    let totalOutgoing = 0;
    let totalOutstanding = 0;
    let totalSeatsEnrolled = 0;

    selectedSummaryTransactions.forEach((transaction) => {
      if (transaction.transaction_type === 'collection' || transaction.transaction_type === 'adjustment') {
        totalCollected += transaction.amount;
        if (transaction.payment_method === 'cash') totalCash += transaction.amount;
        else totalUpi += transaction.amount;
      } else if (transaction.transaction_type === 'payout' || transaction.transaction_type === 'expense') {
        totalOutgoing += transaction.amount;
      }
    });
    contactLedgers.forEach((cl) => {
      const selectedBreakdowns = cl.chitBreakdowns.filter(
        (breakdown) => selectedChitFilter === 'all' || breakdown.chit?.id === selectedChitFilter
      );
      totalOutstanding += selectedBreakdowns.reduce((sum, breakdown) => sum + breakdown.outstanding, 0);
      totalSeatsEnrolled += selectedBreakdowns.filter((breakdown) => breakdown.membership.is_active).length;
    });

    const activeContactsCount = contactLedgers.filter((cl) =>
      cl.chitBreakdowns.some((breakdown) =>
        breakdown.membership.is_active &&
        (selectedChitFilter === 'all' || breakdown.chit?.id === selectedChitFilter)
      )
    ).length;

    return {
      activeContactsCount,
      totalSeatsEnrolled,
      totalCollected,
      totalCash,
      totalUpi,
      totalOutgoing,
      currentMonthDue: totalOutstanding,
    };
  }, [contactLedgers, selectedSummaryTransactions, selectedChitFilter]);

  // Filtered Contacts for Contact Ledger View
  const filteredContacts = useMemo(() => {
    return contactLedgers.filter((cl) => {
      const selectedMemberships = cl.memberships.filter(
        (membership) => selectedChitFilter === 'all' || membership.chit_id === selectedChitFilter
      );
      const selectedBreakdowns = cl.chitBreakdowns.filter(
        (breakdown) => selectedChitFilter === 'all' || breakdown.chit?.id === selectedChitFilter
      );
      const selectedDue = selectedBreakdowns.reduce((sum, breakdown) => sum + breakdown.outstanding, 0);

      // Status filter
      if (statusFilter === 'with_chits' && selectedMemberships.length === 0) return false;
      if (statusFilter === 'with_balance' && selectedDue <= 0) return false;

      if (selectedSummary === 'subscribers' && !selectedMemberships.some((membership) => membership.is_active)) return false;
      if (selectedSummary === 'due' && selectedDue <= 0) return false;
      if (selectedSummary === 'cash' && !selectedSummaryTransactions.some(
        (transaction) => transaction.member_id === cl.member.id && transaction.payment_method === 'cash' && isIncomingLedgerTransaction(transaction)
      )) return false;
      if (selectedSummary === 'digital' && !selectedSummaryTransactions.some(
        (transaction) => transaction.member_id === cl.member.id && isElectronicPaymentMethod(transaction.payment_method) && isIncomingLedgerTransaction(transaction)
      )) return false;
      if (selectedSummary === 'received' && !selectedSummaryTransactions.some(
        (transaction) => transaction.member_id === cl.member.id && (transaction.transaction_type === 'collection' || transaction.transaction_type === 'adjustment')
      )) return false;

      // Chit Scheme Filter
      if (selectedChitFilter !== 'all' && selectedMemberships.length === 0) return false;

      // Method filter
      if (
        selectedMethodFilter !== 'all' &&
        (selectedSummary === null || selectedSummary === 'cash' || selectedSummary === 'digital' || selectedSummary === 'received')
      ) {
        const hasMethodTx = selectedSummaryTransactions.some(
          (transaction) => transaction.member_id === cl.member.id
        );
        if (!hasMethodTx) return false;
      }

      // Search Query
      if (search.trim()) {
        const q = search.toLowerCase();
        const nameMatch = cl.member.full_name.toLowerCase().includes(q);
        const phoneMatch = cl.member.phone.includes(q) || (cl.member.phone_normalized && cl.member.phone_normalized.includes(q));
        const chitMatch = cl.chitBreakdowns.some(
          (cb) => cb.chit?.name.toLowerCase().includes(q) || cb.chit?.scheme_code.toLowerCase().includes(q)
        );
        if (!nameMatch && !phoneMatch && !chitMatch) return false;
      }

      return true;
    });
  }, [contactLedgers, statusFilter, selectedChitFilter, selectedMethodFilter, search, selectedSummary, selectedSummaryTransactions]);

  const summaryRows = useMemo(() => filteredContacts.flatMap((contact) =>
    contact.chitBreakdowns.flatMap((breakdown) => {
      const { membership, chit } = breakdown;
      if (!chit || (selectedChitFilter !== 'all' && chit.id !== selectedChitFilter)) return [];
      if (selectedSummary === 'subscribers' && !membership.is_active) return [];
      const chitMonthTransactions = selectedSummaryTransactions.filter(
        (transaction) => transaction.member_id === contact.member.id && transaction.chit_id === chit.id
      );
      if (selectedSummary === 'cash' && !chitMonthTransactions.some((transaction) => transaction.payment_method === 'cash' && isIncomingLedgerTransaction(transaction))) return [];
      if (selectedSummary === 'digital' && !chitMonthTransactions.some((transaction) => isElectronicPaymentMethod(transaction.payment_method) && isIncomingLedgerTransaction(transaction))) return [];
      if (selectedSummary === 'received' && !chitMonthTransactions.some((transaction) => transaction.transaction_type === 'collection' || transaction.transaction_type === 'adjustment')) return [];
      if (selectedSummary === 'due' && breakdown.outstanding <= 0) return [];
      const selectedTransactions = selectedSummary === 'cash'
        ? chitMonthTransactions.filter((transaction) => transaction.payment_method === 'cash' && isIncomingLedgerTransaction(transaction))
        : selectedSummary === 'digital'
          ? chitMonthTransactions.filter((transaction) => isElectronicPaymentMethod(transaction.payment_method) && isIncomingLedgerTransaction(transaction))
          : chitMonthTransactions.filter(isIncomingLedgerTransaction);
      const receivedTransactions = selectedTransactions.filter(
        (transaction) => transaction.transaction_type === 'collection' || transaction.transaction_type === 'adjustment'
      );
      return [{
        contact,
        breakdown,
        paymentMode: Array.from(new Set(selectedTransactions.map((transaction) => formatPaymentMethod(transaction.payment_method)))).join(', ') || '—',
        paymentDetails: receivedTransactions.map((transaction) => ({
          date: formatDisplayDate(transaction.transaction_date),
          amount: transaction.amount,
        })),
        amountReceived: receivedTransactions.reduce((sum, transaction) => sum + transaction.amount, 0),
      }];
    })
  ), [filteredContacts, selectedChitFilter, selectedSummary, selectedSummaryTransactions]);

  // Master Flat Transactions List for Table Register View
  const filteredFlatTransactions = useMemo(() => {
    return validCollections
      .filter((tx) => {
        if (!isDateInBounds(tx.transaction_date, bounds)) return false;
        if (selectedChitFilter !== 'all' && tx.chit_id !== selectedChitFilter) return false;
        if (selectedMethodFilter !== 'all' && tx.payment_method !== selectedMethodFilter) return false;
        if (selectedSummary === 'cash' && tx.payment_method !== 'cash') return false;
        if (selectedSummary === 'digital' && !isElectronicPaymentMethod(tx.payment_method)) return false;
        if (selectedSummary === 'received' && tx.transaction_type !== 'collection' && tx.transaction_type !== 'adjustment') return false;
        if (selectedSummary === 'due') return false;
        
        if (search.trim()) {
          const q = search.toLowerCase();
          const member = tx.member_id ? membersMap.get(tx.member_id) : undefined;
          const chit = schemesMap.get(tx.chit_id);
          const memberName = (member?.full_name || tx.payer_name || '').toLowerCase();
          const phone = member?.phone || '';
          const notes = (tx.collector_notes || '').toLowerCase();
          const chitCode = (chit?.scheme_code || '').toLowerCase();
          const chitName = (chit?.name || '').toLowerCase();

          if (
            !memberName.includes(q) &&
            !phone.includes(q) &&
            !notes.includes(q) &&
            !chitCode.includes(q) &&
            !chitName.includes(q)
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => new Date(b.transaction_date).getTime() - new Date(a.transaction_date).getTime());
  }, [validCollections, selectedChitFilter, selectedMethodFilter, search, membersMap, schemesMap, bounds, selectedSummary]);

  // Toggle single member expand
  const toggleExpandMember = (memberId: string) => {
    setExpandedMemberIds((prev) => {
      const next = new Set(prev);
      if (next.has(memberId)) {
        next.delete(memberId);
      } else {
        next.add(memberId);
      }
      return next;
    });
  };

  // Expand / Collapse all
  const toggleAllContacts = () => {
    if (expandedMemberIds.size === filteredContacts.length) {
      setExpandedMemberIds(new Set());
    } else {
      setExpandedMemberIds(new Set(filteredContacts.map((c) => c.member.id)));
    }
  };

  const handleDownloadPdf = () => {
    const dateStr = new Date().toISOString().split('T')[0];
    const rows = filteredFlatTransactions.map((tx) => {
      const member = tx.member_id ? membersMap.get(tx.member_id) : undefined;
      const chit = schemesMap.get(tx.chit_id);

      return [
        formatDisplayDate(tx.transaction_date),
        member?.full_name || tx.payer_name || 'Anonymous',
        member?.phone || 'N/A',
        chit ? `${chit.name} (${chit.scheme_code})` : 'N/A',
        tx.installment_no ? `Inst #${tx.installment_no}` : 'General',
        formatPaymentMethod(tx.payment_method),
        tx.bank_account || 'N/A',
        tx.amount.toLocaleString('en-IN'),
        tx.collector_notes || 'Monthly installment contribution',
        tx.recorded_by || 'Staff',
        tx.is_reversed ? 'REVERSED' : 'VERIFIED',
      ];
    });

    downloadReportPdf({
      title: 'Master Contact Ledger',
      subtitle: `${bounds.label} • ${selectedChitFilter === 'all' ? 'All schemes' : schemesMap.get(selectedChitFilter)?.name || 'Selected scheme'}`,
      columns: [
        { label: 'Date', width: 0.8 },
        { label: 'Subscriber', width: 1.1 },
        { label: 'Mobile', width: 0.9 },
        { label: 'Chit scheme', width: 1.2 },
        { label: 'Installment', width: 0.8 },
        { label: 'Payment mode', width: 0.8 },
        { label: 'Bank account', width: 0.9 },
        { label: 'Amount (INR)', width: 0.8 },
        { label: 'Description', width: 1.3 },
        { label: 'Recorded by', width: 0.8 },
        { label: 'Status', width: 0.7 },
      ],
      rows,
      filename: `chitflow_master_ledger_${dateStr}.pdf`,
    });
  };

  // Helper renderer for transaction method badge
  const renderMethodBadge = (method: PaymentMethod, bankAccount?: string) => {
    if (method === 'cash') {
      return (
        <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
          <Banknote className="w-3 h-3 text-emerald-600" />
          <span>Cash</span>
        </span>
      );
    }
    return (
      <div className="inline-flex flex-col">
        <span
          className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-blue-50 text-blue-800 border border-blue-200"
        >
          {method === 'upi' ? (
            <Smartphone className="w-3 h-3 text-blue-600" />
          ) : (
            <Building2 className="w-3 h-3 text-blue-600" />
          )}
          <span>{formatPaymentMethod(method)}</span>
        </span>
        {bankAccount && (
          <span className="text-[10px] text-neutral-600 font-mono font-medium mt-0.5">
            {bankAccount}
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* 1. Header & Actions */}
      <div className="bg-white border border-neutral-200 rounded-xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#111111]" />
            <h1 className="text-xl sm:text-2xl font-bold text-[#111111] tracking-tight">
              Master Contact Ledger
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-neutral-500 mt-1">
            Unified contact-centric ledger • Multi-chit payment breakdown • Verified transaction modes and payments
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            onClick={handleDownloadPdf}
            className="px-3.5 py-2 bg-white border border-neutral-300 hover:border-neutral-900 text-neutral-800 rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition-colors shadow-xs"
          >
            <Download className="w-3.5 h-3.5 text-neutral-600" />
            <span>Download PDF</span>
          </button>

          <button
            onClick={() => onOpenRecordPayment()}
            className="px-4 py-2 bg-[#111111] hover:bg-[#262626] text-white rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition-colors shadow-sm"
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>Record Payment</span>
          </button>
        </div>
      </div>

      {/* 2. Interactive Summary Columns */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {([
          { id: 'subscribers', label: 'Subscribers', value: String(overallStats.activeContactsCount), detail: `${overallStats.totalSeatsEnrolled} seats`, tone: 'text-[#111111]' },
          { id: 'cash', label: 'Cash Mode', value: formatCurrency(overallStats.totalCash), detail: bounds.label, tone: 'text-green-700' },
          { id: 'digital', label: 'UPI / Bank Mode', value: formatCurrency(overallStats.totalUpi), detail: bounds.label, tone: 'text-green-700' },
          { id: 'received', label: 'Total Received', value: formatCurrency(overallStats.totalCollected), detail: bounds.label, tone: 'text-green-700' },
          { id: 'due', label: 'Current Month Due', value: formatCurrency(overallStats.currentMonthDue), detail: `Due through ${formatDisplayDate(periodEndDate)}`, tone: 'text-red-700' },
        ] as const).map((card) => (
          <button
            key={card.id}
            type="button"
            aria-pressed={selectedSummary === card.id}
            onClick={() => {
              setSelectedSummary(card.id);
              setViewMode('contacts');
              setExpandedMemberIds(new Set());
            }}
            className={`rounded-xl border p-4 text-left shadow-xs transition-colors hover:border-neutral-400 ${
              selectedSummary === card.id ? 'border-neutral-900 bg-neutral-50' : 'border-neutral-200 bg-white'
            }`}
          >
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-neutral-600">{card.label}</span>
            <span className={`mt-2 block text-lg font-bold ${card.tone}`}>{card.value}</span>
            <span className="mt-1 block text-[10px] text-neutral-500">{card.detail}</span>
          </button>
        ))}
      </div>

      {/* 3. Search & Interactive Filter Controls */}
      <div className="bg-white border border-neutral-200 rounded-xl p-4 space-y-3.5 no-print">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search member name, phone or chit..."
              className="w-full text-xs bg-neutral-50 border border-neutral-200 rounded-lg pl-9 pr-4 py-2 text-[#111111] focus:ring-1 focus:ring-neutral-900 focus:outline-none"
            />
          </div>

          {/* View Mode Switcher */}
          <div className="flex items-center bg-neutral-100 p-0.5 rounded-lg border border-neutral-200 text-xs self-start md:self-auto">
            <button
              onClick={() => setViewMode('contacts')}
              className={`px-3 py-1.5 rounded-md font-semibold transition-colors flex items-center space-x-1.5 ${
                viewMode === 'contacts'
                  ? 'bg-white text-[#111111] shadow-xs'
                  : 'text-neutral-600 hover:text-[#111111]'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>Contact-Wise Ledger</span>
            </button>
            <button
              onClick={() => setViewMode('transactions')}
              className={`px-3 py-1.5 rounded-md font-semibold transition-colors flex items-center space-x-1.5 ${
                viewMode === 'transactions'
                  ? 'bg-white text-[#111111] shadow-xs'
                  : 'text-neutral-600 hover:text-[#111111]'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>All Transactions Register</span>
            </button>
          </div>
        </div>

        {/* Filters Row */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-neutral-100 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center space-x-1.5 text-neutral-500 font-medium mr-1">
              <Filter className="w-3.5 h-3.5" />
              <span>Filter:</span>
            </div>

            <label className="text-[11px] font-semibold text-neutral-600">
              Reporting period
              <select
                value={period.mode}
                onChange={(event) => {
                  setPeriod((current) => ({ ...current, mode: event.target.value as PeriodMode }));
                  setExpandedMemberIds(new Set());
                }}
                className="ml-2 rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1.5 text-xs text-[#111111]"
              >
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
              <label className="text-[11px] font-semibold text-neutral-600">
                Month
                <input
                  type="month"
                  value={period.month}
                  onChange={(event) => setPeriod((current) => ({ ...current, month: event.target.value }))}
                  className="ml-2 rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1.5 text-xs text-[#111111]"
                />
              </label>
            )}
            {period.mode === 'year' && (
              <label className="text-[11px] font-semibold text-neutral-600">
                Year
                <select
                  value={period.year}
                  onChange={(event) => setPeriod((current) => ({ ...current, year: event.target.value }))}
                  className="ml-2 rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1.5 text-xs text-[#111111]"
                >
                  {Array.from(new Set([
                    ...transactions.map((transaction) => transaction.transaction_date.slice(0, 4)),
                    todayDate.slice(0, 4),
                  ])).sort().reverse().map((year) => <option key={year} value={year}>{year}</option>)}
                </select>
              </label>
            )}
            {period.mode === 'months' && (
              <>
                <label className="text-[11px] font-semibold text-neutral-600">
                  From month
                  <input
                    type="month"
                    value={period.startMonth}
                    onChange={(event) => setPeriod((current) => ({
                      ...current,
                      startMonth: event.target.value,
                      endMonth: current.endMonth < event.target.value ? event.target.value : current.endMonth,
                    }))}
                    className="ml-2 rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1.5 text-xs text-[#111111]"
                  />
                </label>
                <label className="text-[11px] font-semibold text-neutral-600">
                  To month
                  <input
                    type="month"
                    value={period.endMonth}
                    min={period.startMonth}
                    onChange={(event) => setPeriod((current) => ({ ...current, endMonth: event.target.value }))}
                    className="ml-2 rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1.5 text-xs text-[#111111]"
                  />
                </label>
              </>
            )}
            {period.mode === 'custom' && (
              <>
                <label className="text-[11px] font-semibold text-neutral-600">
                  From
                  <input
                    type="date"
                    value={period.startDate}
                    onChange={(event) => setPeriod((current) => ({
                      ...current,
                      startDate: event.target.value,
                      endDate: current.endDate && current.endDate < event.target.value ? event.target.value : current.endDate,
                    }))}
                    className="ml-2 rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1.5 text-xs text-[#111111]"
                  />
                </label>
                <label className="text-[11px] font-semibold text-neutral-600">
                  To
                  <input
                    type="date"
                    value={period.endDate}
                    min={period.startDate}
                    onChange={(event) => setPeriod((current) => ({ ...current, endDate: event.target.value }))}
                    className="ml-2 rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1.5 text-xs text-[#111111]"
                  />
                </label>
              </>
            )}

            {/* Scheme Filter */}
            <select
              value={selectedChitFilter}
              onChange={(e) => setSelectedChitFilter(e.target.value)}
              className="text-xs bg-neutral-50 border border-neutral-200 rounded-lg px-2.5 py-1.5 text-[#111111] focus:ring-1 focus:ring-neutral-900 focus:outline-none"
            >
              <option value="all">All Chit Schemes</option>
              {schemes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.scheme_code})
                </option>
              ))}
            </select>

            {/* Payment Method Filter */}
            <select
              value={selectedMethodFilter}
              onChange={(e) => setSelectedMethodFilter(e.target.value as any)}
              className="text-xs bg-neutral-50 border border-neutral-200 rounded-lg px-2.5 py-1.5 text-[#111111] focus:ring-1 focus:ring-neutral-900 focus:outline-none"
            >
              <option value="all">All Transaction Modes</option>
              <option value="cash">💵 Cash Payments Only</option>
              <option value="upi">📱 UPI Payments Only</option>
              <option value="neft">🏦 NEFT Payments Only</option>
              <option value="net_banking">💻 Net Banking Payments Only</option>
              <option value="bank_transfer">🏦 Bank Transfers Only</option>
            </select>

            {/* Contact Status Filter */}
            {viewMode === 'contacts' && (
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="text-xs bg-neutral-50 border border-neutral-200 rounded-lg px-2.5 py-1.5 text-[#111111] focus:ring-1 focus:ring-neutral-900 focus:outline-none"
              >
                <option value="all">All Contacts</option>
                <option value="with_chits">Enrolled in Active Chits</option>
                <option value="with_balance">Pending Due Balance</option>
              </select>
            )}
          </div>

          {/* Quick Expand Toggle (Contact view only) */}
          {viewMode === 'contacts' && filteredContacts.length > 0 && (
            <button
              onClick={toggleAllContacts}
              className="text-[11px] font-semibold text-neutral-600 hover:text-[#111111] flex items-center space-x-1"
            >
              <span>{expandedMemberIds.size === filteredContacts.length ? 'Collapse All' : 'Expand All'}</span>
              <ArrowUpDown className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {selectedSummary !== null && viewMode === 'contacts' && (
        <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
          <div className="border-b border-neutral-200 p-4">
            <h2 className="text-sm font-bold text-[#111111]">
              {selectedSummary === 'subscribers' ? 'Subscribers' : selectedSummary === 'cash' ? 'Cash Mode' : selectedSummary === 'digital' ? 'UPI / Bank Mode' : selectedSummary === 'received' ? 'Total Received' : 'Current Month Due'} · {bounds.label}
            </h2>
          </div>
          <table className="w-full min-w-[1200px] text-left text-xs">
            <thead className="bg-neutral-50 text-[10px] uppercase text-neutral-600">
              <tr>
                <th className="px-3 py-3">Member</th><th className="px-3 py-3">Member ID</th><th className="px-3 py-3">Chit</th><th className="px-3 py-3">Contact number</th><th className="px-3 py-3 text-right">Monthly installment</th><th className="px-3 py-3 text-right">Total payable</th><th className="px-3 py-3 text-right">Amount received</th><th className="px-3 py-3">Payment date / amount</th><th className="px-3 py-3">Payment mode</th><th className="px-3 py-3 text-right">Previous balance</th><th className="px-3 py-3 text-right">Advance credit</th><th className="px-3 py-3 text-right">Current month due</th><th className="px-3 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {summaryRows.length === 0 ? (
                <tr><td colSpan={13} className="p-8 text-center text-neutral-500">No member records match this summary and month.</td></tr>
              ) : summaryRows.map(({ contact, breakdown, paymentMode, paymentDetails, amountReceived }) => (
                <tr key={`${contact.member.id}-${breakdown.membership.id}`}>
                  <td className="px-3 py-3">
                    <button onClick={() => onOpenMemberLedger(contact.member.id)} className="font-semibold text-[#111111] underline">{contact.member.full_name}</button>
                  </td>
                  <td className="px-3 py-3 font-mono">{contact.member.id}</td>
                  <td className="px-3 py-3">{breakdown.chit?.name || '—'}</td>
                  <td className="px-3 py-3">{contact.member.phone}</td>
                  <td className="px-3 py-3 text-right">{formatCurrency(breakdown.monthlyInstallment)}</td>
                  <td className="px-3 py-3 text-right font-semibold text-red-700">{formatCurrency(breakdown.currentMonthPayable)}</td>
                  <td className="px-3 py-3 text-right font-semibold text-green-700">{formatCurrency(amountReceived)}</td>
                  <td className="px-3 py-3">
                    {paymentDetails.length > 0 ? (
                      <div className="space-y-1">
                        {paymentDetails.map((payment, index) => (
                          <div key={`${payment.date}-${index}`} className="whitespace-nowrap">
                            {payment.date} · {formatCurrency(payment.amount)}
                          </div>
                        ))}
                      </div>
                    ) : '—'}
                  </td>
                  <td className="px-3 py-3">{paymentMode}</td>
                  <td className={`px-3 py-3 text-right font-semibold ${breakdown.previousBalance > 0 ? 'text-red-700' : breakdown.previousBalance < 0 ? 'text-blue-800' : 'text-neutral-600'}`}>{formatCurrency(breakdown.previousBalance)}</td>
                  <td className="px-3 py-3 text-right font-semibold text-blue-800">{formatCurrency(breakdown.advanceCredit)}</td>
                  <td className="px-3 py-3 text-right font-semibold text-red-700">{formatCurrency(breakdown.outstanding)}</td>
                  <td className="px-3 py-3">{breakdown.currentMonthDue?.status || (breakdown.membership.is_active ? 'No installment' : 'Inactive')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 4. VIEW MODE A: Contact-Centric Ledger List */}
      {viewMode === 'contacts' && (
        <div className="space-y-4">
          {filteredContacts.length === 0 ? (
            <div className="bg-white border border-neutral-200 rounded-xl p-12 text-center">
              <User className="w-8 h-8 text-neutral-400 mx-auto mb-2" />
              <h3 className="text-sm font-bold text-[#111111]">No Contact Ledgers Found</h3>
              <p className="text-xs text-neutral-500 mt-1">
                No subscriber matches your current search or filter criteria.
              </p>
            </div>
          ) : (
            filteredContacts.map((contactItem) => {
              const { member, chitBreakdowns, allTransactions: contactTxs } = contactItem;
              const isExpanded = expandedMemberIds.has(member.id);
              const activeSubTab = memberTabMap[member.id] || 'by_chit';

              return (
                <div
                  key={member.id}
                  className="bg-white border border-neutral-200 rounded-xl overflow-hidden shadow-xs hover:border-neutral-300 transition-all"
                >
                  {/* Contact Summary Header Bar */}
                  <div
                    onClick={() => toggleExpandMember(member.id)}
                    className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer hover:bg-neutral-50/60 transition-colors"
                  >
                    {/* Left: Contact Info & Chit Badges */}
                    <div className="flex items-start space-x-3.5">
                      <div className="w-10 h-10 rounded-full bg-[#111111] text-white flex items-center justify-center font-bold text-sm shrink-0">
                        {member.full_name.charAt(0)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-bold text-[#111111] truncate">
                            {member.full_name}
                          </h2>
                          <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[11px] font-mono bg-neutral-100 text-neutral-700 border border-neutral-200">
                            <Phone className="w-2.5 h-2.5 text-neutral-500" />
                            <span>{member.phone}</span>
                          </span>
                          {member.kyc_status === 'verified' && (
                            <span className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <CheckCircle2 className="w-2.5 h-2.5" />
                              <span>KYC</span>
                            </span>
                          )}
                        </div>

                        {/* List of enrolled chits */}
                        <div className="flex flex-wrap items-center gap-1.5 mt-2">
                          {chitBreakdowns.length === 0 ? (
                            <span className="text-[11px] text-neutral-400 italic">
                              No chit schemes enrolled yet
                            </span>
                          ) : (
                            chitBreakdowns.map((cb) => (
                              <span
                                key={cb.membership.id}
                                className="px-2 py-0.5 rounded text-[10px] font-semibold bg-neutral-100 text-neutral-800 border border-neutral-200/80 flex items-center space-x-1"
                              >
                                <Layers className="w-2.5 h-2.5 text-neutral-500" />
                                <span>{cb.chit?.scheme_code || 'Chit'} • Seat #{cb.membership.seat_number}</span>
                              </span>
                            ))
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Right: Aggregated Totals & Toggle */}
                    <div className="flex items-center justify-between md:justify-end space-x-4 sm:space-x-6 border-t md:border-t-0 pt-3 md:pt-0 border-neutral-100">
                      <div>
                        <span className="text-[10px] font-semibold uppercase text-neutral-500 block">
                          Total Paid
                        </span>
                        <span className="text-sm sm:text-base font-bold text-emerald-700">
                          {formatCurrency(contactItem.totalPaidOverall)}
                        </span>
                        <div className="flex items-center space-x-2 text-[10px] text-neutral-500 mt-0.5">
                          <span>Cash: {formatCurrency(contactItem.totalCashOverall)}</span>
                          <span>•</span>
                          <span>UPI: {formatCurrency(contactItem.totalUpiOverall)}</span>
                        </div>
                      </div>

                      <div className="text-right">
                        <span className="text-[10px] font-semibold uppercase text-neutral-500 block">
                          Due Balance
                        </span>
                        <span className="text-sm sm:text-base font-bold text-neutral-900">
                          {formatCurrency(contactItem.currentMonthDueOverall)}
                        </span>
                        <span className="text-[10px] text-neutral-500 block mt-0.5">
                          {contactItem.chitsCount} {contactItem.chitsCount === 1 ? 'Chit Scheme' : 'Chit Schemes'}
                        </span>
                      </div>

                      <div className="p-1.5 rounded-lg bg-neutral-100 text-neutral-600 hover:text-neutral-900">
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Expanded Detailed Breakdown */}
                  {isExpanded && (
                    <div className="border-t border-neutral-200 bg-neutral-50/40 p-4 sm:p-6 space-y-5">
                      {/* Sub-Tabs: By Chit vs All Combined Transactions */}
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-3">
                        <div className="flex items-center space-x-2">
                          <button
                            onClick={() =>
                              setMemberTabMap((prev) => ({ ...prev, [member.id]: 'by_chit' }))
                            }
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                              activeSubTab === 'by_chit'
                                ? 'bg-[#111111] text-white'
                                : 'bg-white border border-neutral-200 text-neutral-700 hover:bg-neutral-100'
                            }`}
                          >
                            Scheme Breakdown ({chitBreakdowns.length})
                          </button>
                          <button
                            onClick={() =>
                              setMemberTabMap((prev) => ({ ...prev, [member.id]: 'all_txs' }))
                            }
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                              activeSubTab === 'all_txs'
                                ? 'bg-[#111111] text-white'
                                : 'bg-white border border-neutral-200 text-neutral-700 hover:bg-neutral-100'
                            }`}
                          >
                            Combined Payment History ({contactTxs.length})
                          </button>
                        </div>

                        {/* Quick Action for this Contact */}
                        <div className="flex items-center space-x-2">
                          <button
                            onClick={() => onOpenRecordPayment(undefined, member.id)}
                            className="px-3 py-1.5 bg-white border border-neutral-300 hover:border-neutral-900 text-neutral-900 rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition-colors shadow-xs"
                          >
                            <CreditCard className="w-3.5 h-3.5 text-neutral-600" />
                            <span>Collect from {member.full_name.split(' ')[0]}</span>
                          </button>
                        </div>
                      </div>

                      {/* Sub-Tab 1: By Chit Scheme */}
                      {activeSubTab === 'by_chit' && (
                        <div className="space-y-4">
                          {chitBreakdowns.length === 0 ? (
                            <div className="bg-white p-6 rounded-lg border border-neutral-200 text-center text-xs text-neutral-500">
                              This contact is not currently enrolled in any chit schemes.
                            </div>
                          ) : (
                            chitBreakdowns.map((cb) => {
                              const chit = cb.chit;
                              if (!chit) return null;

                              return (
                                <div
                                  key={cb.membership.id}
                                  className="bg-white rounded-xl border border-neutral-200 overflow-hidden"
                                >
                                  {/* Chit Scheme Card Header */}
                                  <div className="p-4 bg-neutral-50/70 border-b border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div>
                                      <div className="flex items-center space-x-2">
                                        <span className="px-2 py-0.5 text-[10px] font-bold uppercase rounded bg-neutral-900 text-white">
                                          {chit.scheme_code}
                                        </span>
                                        <h3 className="font-bold text-sm text-[#111111]">
                                          {chit.name}
                                        </h3>
                                        <span className="text-xs text-neutral-500 font-medium">
                                          • Seat #{cb.membership.seat_number}
                                        </span>
                                      </div>
                                      <p className="text-[11px] text-neutral-500 mt-0.5">
                                        Monthly: {formatCurrency(cb.monthlyInstallment)} • Duration: {chit.duration_months} Months • Started: {formatDisplayDate(chit.start_date)}
                                      </p>
                                    </div>

                                    {/* Chit Specific Ledger Totals */}
                                    <div className="flex items-center space-x-4 text-right">
                                      <div>
                                        <span className="text-[10px] text-neutral-500 block uppercase font-medium">
                                          Paid This Month
                                        </span>
                                        <span className="text-xs font-bold text-emerald-700">
                                          {formatCurrency(cb.currentMonthPaid)}
                                        </span>
                                      </div>
                                      <div>
                                        <span className="text-[10px] text-neutral-500 block uppercase font-medium">
                                          This Month Due
                                        </span>
                                        <span className="text-xs font-semibold text-neutral-700">
                                          {formatCurrency(cb.currentMonthPayable)}
                                        </span>
                                      </div>
                                      <div>
                                        <span className="text-[10px] text-neutral-500 block uppercase font-medium">
                                          Pending This Month
                                        </span>
                                        <span className="text-xs font-bold text-neutral-900">
                                          {formatCurrency(cb.outstanding)}
                                        </span>
                                      </div>
                                      <button
                                        onClick={() => onOpenRecordPayment(chit.id, member.id)}
                                        className="px-2.5 py-1 text-[11px] font-semibold bg-[#111111] hover:bg-[#262626] text-white rounded-md flex items-center space-x-1"
                                      >
                                        <CreditCard className="w-3 h-3" />
                                        <span>Pay</span>
                                      </button>
                                    </div>
                                  </div>

                                  {/* Table of all payments for this specific chit */}
                                  {cb.transactions.length === 0 ? (
                                    <div className="p-6 text-center text-neutral-400 text-xs">
                                      No payments recorded for this chit scheme yet.
                                    </div>
                                  ) : (
                                    <div className="overflow-x-auto">
                                      <table className="w-full text-left text-xs">
                                        <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-600 font-semibold uppercase tracking-wider text-[10px]">
                                          <tr>
                                            <th className="px-3.5 py-2.5">Chit</th>
                                            <th className="px-3.5 py-2.5">Date</th>
                                            <th className="px-3.5 py-2.5">Installment</th>
                                            <th className="px-3.5 py-2.5">Transaction Mode</th>
                                            <th className="px-3.5 py-2.5 text-right">Amount</th>
                                            <th className="px-3.5 py-2.5 text-center">Payment details</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-neutral-100 text-neutral-800">
                                          {cb.transactions.map((tx) => (
                                            <tr
                                              key={tx.id}
                                              className={`hover:bg-neutral-50/80 transition-colors ${
                                                tx.is_reversed ? 'bg-neutral-100/60 opacity-60' : ''
                                              }`}
                                            >
                                              <td className="px-3.5 py-2.5 font-medium text-neutral-900">
                                                {chit.name}
                                                {tx.is_reversed && (
                                                  <span className="ml-1 text-[9px] uppercase px-1 py-0.2 rounded bg-neutral-200 text-neutral-700">
                                                    Rev
                                                  </span>
                                                )}
                                              </td>
                                              <td className="px-3.5 py-2.5 text-neutral-600">
                                                {formatDisplayDate(tx.transaction_date)}
                                              </td>
                                              <td className="px-3.5 py-2.5">
                                                <span className="font-semibold text-neutral-900">
                                                  {tx.installment_no ? `Inst #${tx.installment_no}` : 'General'}
                                                </span>
                                              </td>
                                              <td className="px-3.5 py-2.5">
                                                {renderMethodBadge(tx.payment_method, tx.bank_account)}
                                              </td>
                                              <td className="px-3.5 py-2.5 text-right font-bold text-green-700">
                                                {formatCurrency(tx.amount)}
                                              </td>
                                              <td className="px-3.5 py-2.5 text-center whitespace-nowrap">
                                                <div className="flex items-center justify-center space-x-1">
                                                  <button
                                                    onClick={() => onViewReceipt(tx)}
                                                    className="p-1 hover:bg-neutral-100 text-neutral-600 hover:text-[#111111] rounded transition-colors cursor-pointer"
                                                    title={language === 'ta' ? 'பணம் செலுத்திய விவரங்கள்' : 'View payment details'}
                                                  >
                                                    <Receipt className="w-3.5 h-3.5" />
                                                  </button>
                                                  {currentUser.role === 'owner' && onEditPayment && !tx.is_reversed && (
                                                    <button
                                                      onClick={() => onEditPayment(tx)}
                                                      className="p-1 hover:bg-neutral-100 text-neutral-600 hover:text-[#111111] rounded transition-colors cursor-pointer"
                                                      title={language === 'ta' ? 'பரிவர்த்தனையை திருத்து' : 'Edit Payment'}
                                                    >
                                                      <Edit3 className="w-3.5 h-3.5" />
                                                    </button>
                                                  )}
                                                  {currentUser.role === 'owner' && !tx.is_reversed && (
                                                    <button
                                                      onClick={() => onRequestReversal(tx)}
                                                      className="p-1 hover:bg-rose-50 text-rose-600 rounded transition-colors cursor-pointer"
                                                      title={language === 'ta' ? 'பரிவர்த்தனையை செயல்தவிர்' : 'Undo Payment'}
                                                    >
                                                      <RotateCcw className="w-3.5 h-3.5" />
                                                    </button>
                                                  )}
                                                </div>
                                              </td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}

                      {/* Sub-Tab 2: Combined Chronological Payment History */}
                      {activeSubTab === 'all_txs' && (
                        <div className="bg-white rounded-xl border border-neutral-200 overflow-hidden">
                          {contactTxs.length === 0 ? (
                            <div className="p-8 text-center text-neutral-400 text-xs">
                              No payment transactions recorded for this subscriber across any scheme.
                            </div>
                          ) : (
                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-xs">
                                <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-600 font-semibold uppercase tracking-wider text-[10px]">
                                  <tr>
                                    <th className="px-3.5 py-2.5">Date</th>
                                    <th className="px-3.5 py-2.5">Chit</th>
                                    <th className="px-3.5 py-2.5">Installment</th>
                                    <th className="px-3.5 py-2.5">Transaction Mode</th>
                                    <th className="px-3.5 py-2.5 text-right">Amount</th>
                                    <th className="px-3.5 py-2.5 text-center">Payment details</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-neutral-100 text-neutral-800">
                                  {contactTxs.map((tx) => {
                                    const chit = schemesMap.get(tx.chit_id);
                                    return (
                                      <tr
                                        key={tx.id}
                                        className={`hover:bg-neutral-50/80 transition-colors ${
                                          tx.is_reversed ? 'bg-neutral-100/60 opacity-60' : ''
                                        }`}
                                      >
                                        <td className="px-3.5 py-2.5 text-neutral-600">
                                          {formatDisplayDate(tx.transaction_date)}
                                        </td>
                                        <td className="px-3.5 py-2.5">
                                          {chit ? (
                                            <div className="flex items-center space-x-1.5">
                                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-neutral-200 text-neutral-800">
                                                {chit.scheme_code}
                                              </span>
                                              <span className="font-medium text-neutral-900 truncate max-w-[140px]">
                                                {chit.name}
                                              </span>
                                            </div>
                                          ) : (
                                            <span className="text-neutral-400">Scheme N/A</span>
                                          )}
                                        </td>
                                        <td className="px-3.5 py-2.5 font-semibold text-neutral-900">
                                          {tx.installment_no ? `Inst #${tx.installment_no}` : 'General'}
                                        </td>
                                        <td className="px-3.5 py-2.5">
                                          {renderMethodBadge(tx.payment_method, tx.bank_account)}
                                        </td>
                                        <td className="px-3.5 py-2.5 text-right font-bold text-green-700">
                                          {formatCurrency(tx.amount)}
                                        </td>
                                        <td className="px-3.5 py-2.5 text-center whitespace-nowrap">
                                                <div className="flex items-center justify-center space-x-1">
                                                  <button
                                                    onClick={() => onViewReceipt(tx)}
                                                    className="p-1 hover:bg-neutral-100 text-neutral-600 hover:text-[#111111] rounded transition-colors cursor-pointer"
                                                    title={language === 'ta' ? 'பணம் செலுத்திய விவரங்கள்' : 'View payment details'}
                                                  >
                                                    <Receipt className="w-3.5 h-3.5" />
                                                  </button>
                                                  {currentUser.role === 'owner' && onEditPayment && !tx.is_reversed && (
                                                    <button
                                                      onClick={() => onEditPayment(tx)}
                                                      className="p-1 hover:bg-neutral-100 text-neutral-600 hover:text-[#111111] rounded transition-colors cursor-pointer"
                                                      title={language === 'ta' ? 'பரிவர்த்தனையை திருத்து' : 'Edit Payment'}
                                                    >
                                                      <Edit3 className="w-3.5 h-3.5" />
                                                    </button>
                                                  )}
                                                  {currentUser.role === 'owner' && !tx.is_reversed && (
                                                    <button
                                                      onClick={() => onRequestReversal(tx)}
                                                      className="p-1 hover:bg-rose-50 text-rose-600 rounded transition-colors cursor-pointer"
                                                      title={language === 'ta' ? 'பரிவர்த்தனையை செயல்தவிர்' : 'Undo Payment'}
                                                    >
                                                      <RotateCcw className="w-3.5 h-3.5" />
                                                    </button>
                                                  )}
                                                </div>
                                              </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* 5. VIEW MODE B: All-Transactions Master Table Register */}
      {selectedSummary !== null && viewMode === 'transactions' && (
        <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden shadow-xs">
          <div className="p-4 sm:p-5 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#111111]">
                Master Financial Payment Register
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Showing {filteredFlatTransactions.length} receipts • Complete transaction modes and chit descriptions
              </p>
            </div>
            <div className="text-xs font-semibold text-neutral-700 bg-neutral-100 px-3 py-1.5 rounded-lg">
              Filtered Total: <span className="font-bold text-[#111111]">{formatCurrency(
                filteredFlatTransactions
                  .filter((t) => !t.is_reversed)
                  .reduce((sum, t) => sum + t.amount, 0)
              )}</span>
            </div>
          </div>

          {filteredFlatTransactions.length === 0 ? (
            <div className="p-12 text-center text-neutral-400 text-xs">
              No transactions match your current search or filter criteria.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-600 font-semibold uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Subscriber & Contact</th>
                    <th className="px-4 py-3">Chit Name</th>
                    <th className="px-4 py-3">Installment</th>
                    <th className="px-4 py-3">Transaction Mode</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-center">Payment details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-neutral-800">
                  {filteredFlatTransactions.map((tx) => {
                    const member = tx.member_id ? membersMap.get(tx.member_id) : undefined;
                    const chit = schemesMap.get(tx.chit_id);

                    return (
                      <tr
                        key={tx.id}
                        className={`hover:bg-neutral-50/80 transition-colors ${
                          tx.is_reversed ? 'bg-neutral-100/60 opacity-60' : ''
                        }`}
                      >
                        <td className="px-4 py-3 text-neutral-600 whitespace-nowrap">
                          {formatDisplayDate(tx.transaction_date)}
                        </td>
                        <td className="px-4 py-3">
                          {member ? (
                            <div>
                              <span className="font-bold text-neutral-900 block truncate max-w-[160px]">
                                {member.full_name}
                              </span>
                              <span className="text-[11px] font-mono text-neutral-500 flex items-center space-x-1">
                                <Phone className="w-2.5 h-2.5" />
                                <span>{member.phone}</span>
                              </span>
                            </div>
                          ) : (
                            <span className="text-neutral-700 font-medium">{tx.payer_name || 'N/A'}</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {chit ? (
                            <div>
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-neutral-200 text-neutral-800 mr-1.5">
                                {chit.scheme_code}
                              </span>
                              <span className="font-medium text-neutral-900">
                                {chit.name}
                              </span>
                            </div>
                          ) : (
                            <span className="text-neutral-400">Scheme N/A</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-semibold text-neutral-900">
                          {tx.category === 'chit_shuffle'
                            ? 'Chit Shuffle'
                            : tx.installment_no
                              ? `Inst #${tx.installment_no}`
                              : 'General'}
                        </td>
                        <td className="px-4 py-3">
                          {renderMethodBadge(tx.payment_method, tx.bank_account)}
                        </td>
                        <td className={`px-4 py-3 text-right font-bold whitespace-nowrap ${isIncomingLedgerTransaction(tx) ? 'text-green-700' : 'text-red-700'}`}>
                          {isIncomingLedgerTransaction(tx) ? '+' : '-'}{formatCurrency(tx.amount)}
                        </td>
                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center space-x-1">
                            <button
                              onClick={() => onViewReceipt(tx)}
                              className="p-1.5 hover:bg-neutral-100 text-neutral-600 hover:text-[#111111] rounded-lg transition-colors"
                              title={language === 'ta' ? 'பணம் செலுத்திய விவரங்கள்' : 'View payment details'}
                            >
                              <Receipt className="w-4 h-4" />
                            </button>
                            {currentUser.role === 'owner' && onEditPayment && !tx.is_reversed && (
                              <button
                                onClick={() => onEditPayment(tx)}
                                className="p-1.5 hover:bg-neutral-100 text-neutral-600 hover:text-[#111111] rounded-lg transition-colors"
                                title={language === 'ta' ? 'பரிவர்த்தனையை திருத்து' : 'Edit Payment'}
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                            )}
                            {currentUser.role === 'owner' && !tx.is_reversed && (
                              <button
                                onClick={() => onRequestReversal(tx)}
                                className="p-1.5 hover:bg-rose-50 text-rose-600 rounded-lg transition-colors"
                                title={language === 'ta' ? 'பரிவர்த்தனையை செயல்தவிர்' : 'Undo Payment'}
                              >
                                <RotateCcw className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
