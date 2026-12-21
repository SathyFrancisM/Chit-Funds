import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Layers,
  Users,
  CreditCard,
  BookOpen,
  Calendar,
  IndianRupee,
  Plus,
  Download,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Banknote,
  Smartphone,
  Trash2,
  RotateCcw,
  Receipt,
  UserPlus,
  Search,
  Send,
  ExternalLink,
  Trophy,
  X,
} from 'lucide-react';
import {
  ChitScheme,
  ChitMembership,
  CompanyMember,
  FinancialTransaction,
  UserProfile,
  ReminderHistoryItem,
  ChitShuffleWinner,
  isElectronicPaymentMethod,
} from '../../types';
import {
  calculateChitMetrics,
  calculateChitCashbook,
  getChitOutgoingRecords,
  formatCurrency,
  generateInstallmentSchedule,
  formatOrdinalDay,
  calculateMemberMonthlyDueSchedule,
  formatPaymentMethod,
  getCurrentInstallmentNo,
} from '../../utils/financial';
import { downloadReportPdf } from '../../utils/reportPdf';
import { storageService } from '../../services/storage';
import { buildWhatsAppDirectUrl, openWhatsAppDirect } from '../../utils/whatsappTemplates';
import { useLanguage } from '../../context/LanguageContext';
import { MemberSegregationView } from './MemberSegregationView';
import { BackButton } from '../common/BackButton';
import { formatDisplayDate, formatDisplayDateTime } from '../../utils/date';

interface ChitDetailWorkspaceProps {
  chit: ChitScheme;
  onBack: () => void;
  onDeleteChit: (chitId: string) => Promise<void>;
  allMembers: CompanyMember[];
  memberships: ChitMembership[];
  transactions: FinancialTransaction[];
  currentUser: UserProfile;
  onOpenRecordPayment: (
    chitId: string,
    memberId?: string,
    installmentNo?: number,
    mode?: 'full' | 'partial'
  ) => void;
  onOpenAssignMember: (chitId: string) => void;
  onRemoveMember: (membershipId: string, reason: string) => void;
  onUnassignMember: (membershipId: string) => void | Promise<void>;
  onOpenLedger: (chitId: string, memberId: string) => void;
  onOpenProfile: (memberId: string) => void;
  onViewReceipt: (tx: FinancialTransaction) => void;
  onRequestReversal: (tx: FinancialTransaction) => void;
  onEditPayment?: (tx: FinancialTransaction) => void;
  onRecordCashbookEntry: (chitId: string) => void;
  onRefreshData?: () => void;
}

const getMemberSegregationPreferenceKey = (chitId: string, installmentNo: number) =>
  `member-segregation-complete:${chitId}:${installmentNo}`;
const getMemberRegistrationPreferenceKey = (chitId: string) =>
  `member-registration-complete:${chitId}`;

const isMemberRegistrationComplete = (chit: ChitScheme) =>
  storageService.getPreference(getMemberRegistrationPreferenceKey(chit.id), false) ||
  Array.from({ length: chit.duration_months }, (_, index) =>
    storageService.getPreference(
      getMemberSegregationPreferenceKey(chit.id, index + 1),
      false
    )
  ).some(Boolean);

export const ChitDetailWorkspace: React.FC<ChitDetailWorkspaceProps> = ({
  chit,
  onBack,
  onDeleteChit,
  allMembers,
  memberships,
  transactions,
  currentUser,
  onOpenRecordPayment,
  onOpenAssignMember,
  onRemoveMember,
  onUnassignMember,
  onOpenLedger,
  onOpenProfile,
  onViewReceipt,
  onRequestReversal,
  onEditPayment,
  onRecordCashbookEntry,
  onRefreshData,
}) => {
  const { t, getWinnerWhatsAppMessage } = useLanguage();
  const [activeTab, setActiveTab] = useState<
    'overview' | 'members' | 'collections' | 'cashbook' | 'schedule'
  >(() => {
    const savedTab = window.sessionStorage.getItem(`chit-workspace-tab:${chit.id}`);
    return savedTab === 'overview'
      || savedTab === 'members'
      || savedTab === 'collections'
      || savedTab === 'cashbook'
      || savedTab === 'schedule'
      ? savedTab
      : 'members';
  });

  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const deleteInProgressRef = useRef(false);
  const [isOutgoingModalOpen, setIsOutgoingModalOpen] = useState(false);

  useEffect(() => {
    window.sessionStorage.setItem(`chit-workspace-tab:${chit.id}`, activeTab);
  }, [activeTab, chit.id]);

  const [memberSearch, setMemberSearch] = useState('');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<'all' | 'paid' | 'partial' | 'unpaid'>('all');
  const [shuffleStatusFilter, setShuffleStatusFilter] = useState<'all' | 'shuffled' | 'unshuffled'>('all');
  const [isSegregationViewOpen, setIsSegregationViewOpen] = useState(false);
  const [selectedInstallmentNo, setSelectedInstallmentNo] = useState(() =>
    getCurrentInstallmentNo(chit)
  );
  const [isSegregationComplete, setIsSegregationComplete] = useState(() =>
    isMemberRegistrationComplete(chit)
  );
  const [isCompletingSegregation, setIsCompletingSegregation] = useState(false);
  const [removeModalMembership, setRemoveModalMembership] = useState<ChitMembership | null>(null);
  const [removeReason, setRemoveReason] = useState('');

  const [reminderHistory, setReminderHistory] = useState<ReminderHistoryItem[]>([]);

  // Chit Shuffling Winners State
  const [shuffleWinners, setShuffleWinners] = useState<ChitShuffleWinner[]>(() =>
    storageService.getShuffleWinners(chit.id)
  );
  const [shuffleModalRow, setShuffleModalRow] = useState<(typeof memberRowData)[0] | null>(null);
  const [shuffleMonthNumber, setShuffleMonthNumber] = useState<number>(1);
  const [shuffleDate, setShuffleDate] = useState<string>('');
  const [shuffleNotes, setShuffleNotes] = useState<string>('');
  const [shuffleAmount, setShuffleAmount] = useState<string>('');
  const [shuffleSuccessToast, setShuffleSuccessToast] = useState<{
    memberName: string;
    phone: string;
    directUrl: string;
    monthNumber: number;
  } | null>(null);

  const activeShuffleWinners = useMemo(
    () => shuffleWinners.filter((winner) => !winner.is_reversed),
    [shuffleWinners]
  );
  const shuffleWinnerMap = useMemo(
    () => new Map(activeShuffleWinners.map((winner) => [winner.membership_id, winner])),
    [activeShuffleWinners]
  );

  const handleOpenShuffleModal = (row: (typeof memberRowData)[0]) => {
    const existing = shuffleWinnerMap.get(row.membership.id);
    const calculatedShuffledAmount =
      chit.monthly_installment_amount * chit.total_seats;
    setShuffleModalRow(row);
    if (existing) {
      setShuffleMonthNumber(existing.month_number);
      setShuffleDate(existing.shuffled_date);
      setShuffleNotes(existing.notes || '');
      setShuffleAmount(String(existing.prize_amount ?? calculatedShuffledAmount));
    } else {
      const highestMonth = activeShuffleWinners.reduce((max, w) => Math.max(max, w.month_number), 0);
      const nextMonth = Math.min(chit.duration_months, highestMonth + 1);
      setShuffleMonthNumber(nextMonth || 1);
      setShuffleDate('');
      setShuffleNotes('');
      setShuffleAmount(String(calculatedShuffledAmount));
    }
  };

  const handleSelectInstallment = (installmentNo: number) => {
    setSelectedInstallmentNo(installmentNo);
    setIsSegregationComplete(isMemberRegistrationComplete(chit));
  };

  const handleSaveAndCompleteSegregation = async () => {
    setIsCompletingSegregation(true);
    try {
      await storageService.flush();
      storageService.setPreference(getMemberRegistrationPreferenceKey(chit.id), true);
      await storageService.flush();
      setIsSegregationComplete(true);
      setIsSegregationViewOpen(false);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Failed to save member details locally.');
    } finally {
      setIsCompletingSegregation(false);
    }
  };

  const handleReturnToMemberEntry = () => {
    setIsSegregationViewOpen(false);
  };

  // 1. Direct WhatsApp Sharing handler
  const handleDirectShareWhatsApp = (phone: string, memberName: string, roundNumber: number) => {
    const messageText = getWinnerWhatsAppMessage();
    const directUrl = buildWhatsAppDirectUrl(phone, messageText);
    openWhatsAppDirect(phone, messageText);

    setShuffleSuccessToast({
      memberName,
      phone,
      directUrl,
      monthNumber: roundNumber,
    });
  };

  const handleUndoShuffleForMembership = async (membershipId: string, memberName: string) => {
    if (window.confirm(`Undo chit shuffling winner mark for ${memberName}? You can then re-select this or another winner.`)) {
      storageService.deleteShuffleWinnerByMembership(membershipId);
      try {
        await storageService.flush();
      } catch (error) {
        window.alert(error instanceof Error ? error.message : 'Failed to save shuffle correction locally.');
        return;
      }
      setShuffleWinners(storageService.getShuffleWinners(chit.id));
      setShuffleModalRow(null);
    }
  };

  const handleUndoSeatAssignment = async (membershipId: string, memberName: string, seatNo: number) => {
    if (window.confirm(`Undo seat assignment #${seatNo} for ${memberName}? This will free the seat for another subscriber.`)) {
      try {
        await onUnassignMember(membershipId);
      } catch (err: any) {
        alert(err.message || 'Failed to unassign seat');
      }
    }
  };

  // 2. Mark / Update Shuffle Record Only (without WhatsApp)
  const handleSaveShuffleOnly = async () => {
    if (!shuffleModalRow || !shuffleModalRow.member) return;
    if (!shuffleDate) {
      window.alert('Enter the actual shuffle date before recording this selection.');
      return;
    }
    const parsedAmount = Number(shuffleAmount);
    if (!shuffleAmount.trim() || !Number.isFinite(parsedAmount)) {
      window.alert('Please enter a valid shuffled amount.');
      return;
    }
    if (parsedAmount <= 0) {
      window.alert('Shuffled amount must be greater than zero.');
      return;
    }

    const member = shuffleModalRow.member;
    const membership = shuffleModalRow.membership;
    const roundNumber = Number(shuffleMonthNumber);
    const existing = shuffleWinnerMap.get(membership.id);
    if (!window.confirm(`Confirm Chit Shuffle\n\nShuffled Amount: ${formatCurrency(parsedAmount)}\n\nThis amount will be recorded as an outgoing transaction.`)) {
      return;
    }

    storageService.markContactShuffled({
      chit_id: chit.id,
      membership_id: membership.id,
      member_id: member.id,
      member_name: member.full_name,
      member_phone: member.phone,
      seat_number: membership.seat_number,
      month_number: roundNumber,
      shuffled_date: shuffleDate,
      prize_amount: parsedAmount,
      notes: shuffleNotes.trim() || undefined,
      whatsapp_status: existing?.whatsapp_status || 'pending',
      whatsapp_sent_at: existing?.whatsapp_sent_at,
    });
    try {
      storageService.recordChitShuffle({
        chit_id: chit.id,
        member_id: member.id,
        installment_no: roundNumber,
        amount: parsedAmount,
        transaction_date: shuffleDate,
        notes: shuffleNotes.trim() || undefined,
        reference_id: `CHIT-SHUFFLE-${chit.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${roundNumber}-${membership.id}`,
      });
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Unable to record the Chit Shuffle. Please try again.');
      return;
    }

    storageService.addNotification({
      title: 'Chit Shuffling Winner Marked',
      message: `${member.full_name} (Seat #${membership.seat_number}) marked as Month #${roundNumber} winner for ${chit.name}.`,
      type: 'info',
      link: `/chits/${chit.id}`,
      chit_id: chit.id,
      chit_name: chit.name,
      member_id: member.id,
      member_name: member.full_name,
    });

    try {
      await storageService.flush();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Failed to save shuffle result locally.');
      return;
    }
    setShuffleWinners(storageService.getShuffleWinners(chit.id));
    setShuffleModalRow(null);
    onRefreshData?.();
    window.alert(`Chit Shuffle recorded successfully. ${formatCurrency(parsedAmount)} recorded as outgoing.`);

    const directUrl = buildWhatsAppDirectUrl(member.phone, getWinnerWhatsAppMessage());
    setShuffleSuccessToast({
      memberName: member.full_name,
      phone: member.phone,
      directUrl,
      monthNumber: roundNumber,
    });
  };

  // 3. Mark / Update AND Share via WhatsApp
  const handleSaveAndShareWhatsApp = async () => {
    if (!shuffleModalRow || !shuffleModalRow.member) return;
    if (!shuffleDate) {
      window.alert('Enter the actual shuffle date before recording this selection.');
      return;
    }
    const parsedAmount = Number(shuffleAmount);
    if (!shuffleAmount.trim() || !Number.isFinite(parsedAmount)) {
      window.alert('Please enter a valid shuffled amount.');
      return;
    }
    if (parsedAmount <= 0) {
      window.alert('Shuffled amount must be greater than zero.');
      return;
    }

    const member = shuffleModalRow.member;
    const membership = shuffleModalRow.membership;
    const roundNumber = Number(shuffleMonthNumber);
    const messageText = getWinnerWhatsAppMessage();
    if (!window.confirm(`Confirm Chit Shuffle\n\nShuffled Amount: ${formatCurrency(parsedAmount)}\n\nThis amount will be recorded as an outgoing transaction.`)) {
      return;
    }

    // 1. Build direct WhatsApp URL and open immediately
    const directUrl = buildWhatsAppDirectUrl(member.phone, messageText);
    openWhatsAppDirect(member.phone, messageText);

    // 2. Persist to storage engine
    storageService.markContactShuffled({
      chit_id: chit.id,
      membership_id: membership.id,
      member_id: member.id,
      member_name: member.full_name,
      member_phone: member.phone,
      seat_number: membership.seat_number,
      month_number: roundNumber,
      shuffled_date: shuffleDate,
      prize_amount: parsedAmount,
      notes: shuffleNotes.trim() || undefined,
      whatsapp_status: 'opened',
    });
    try {
      storageService.recordChitShuffle({
        chit_id: chit.id,
        member_id: member.id,
        installment_no: roundNumber,
        amount: parsedAmount,
        transaction_date: shuffleDate,
        notes: shuffleNotes.trim() || undefined,
        reference_id: `CHIT-SHUFFLE-${chit.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${roundNumber}-${membership.id}`,
      });
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Unable to record the Chit Shuffle. Please try again.');
      return;
    }

    // Opening WhatsApp only prepares a draft; it does not confirm delivery.
    storageService.addNotification({
      title: 'Chit Shuffling Winner Declared',
      message: `${member.full_name} (Seat #${membership.seat_number}) marked as Month #${roundNumber} winner for ${chit.name}. WhatsApp opened.`,
      type: 'info',
      link: `/chits/${chit.id}`,
      chit_id: chit.id,
      chit_name: chit.name,
      member_id: member.id,
      member_name: member.full_name,
    });

    try {
      await storageService.flush();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Failed to save shuffle result locally.');
      return;
    }

    setShuffleWinners(storageService.getShuffleWinners(chit.id));
    setShuffleModalRow(null);
    onRefreshData?.();
    window.alert(`Chit Shuffle recorded successfully. ${formatCurrency(parsedAmount)} recorded as outgoing.`);

    setShuffleSuccessToast({
      memberName: member.full_name,
      phone: member.phone,
      directUrl,
      monthNumber: roundNumber,
    });
  };

  const handleDeleteShuffleWinner = async (winnerId: string) => {
    if (window.confirm('Remove this chit shuffling winner record?')) {
      storageService.deleteShuffleWinner(winnerId);
      try {
        await storageService.flush();
      } catch (error) {
        window.alert(error instanceof Error ? error.message : 'Failed to save shuffle correction locally.');
        return;
      }
      setShuffleWinners(storageService.getShuffleWinners(chit.id));
    }
  };

  // Load reminder history for member status indicators.
  useEffect(() => {
    setReminderHistory(storageService.getReminderHistory());
  }, []);

  // Members map for lookup
  const membersMap = useMemo(() => new Map(allMembers.map((m) => [m.id, m])), [allMembers]);

  // Memberships for this chit
  const chitMemberships = useMemo(() => {
    return memberships.filter((m) => m.chit_id === chit.id);
  }, [memberships, chit.id]);


  // Transactions for this chit
  const chitTransactions = useMemo(() => {
    return transactions.filter((t) => t.chit_id === chit.id);
  }, [transactions, chit.id]);

  // Metrics
  const metrics = useMemo(() => {
    return calculateChitMetrics(chit, chitMemberships, chitTransactions);
  }, [chit, chitMemberships, chitTransactions]);

  // Amount Outgoing comes from this chit's active payout transactions only.
  const outgoingRecords = useMemo(
    () =>
      getChitOutgoingRecords(chit.id, chitTransactions, {
        shuffleWinners,
        memberships: chitMemberships,
        members: allMembers,
      }),
    [chit.id, chitTransactions, shuffleWinners, chitMemberships, allMembers]
  );
  const outgoingTotal = useMemo(
    () =>
      outgoingRecords.reduce(
        (sum, record) => sum + record.transaction.amount,
        0
      ),
    [outgoingRecords]
  );

  // Isolated Cashbook
  const cashbookRecords = useMemo(() => {
    return calculateChitCashbook(chitTransactions, membersMap);
  }, [chitTransactions, membersMap]);

  // Installment schedule
  const schedule = useMemo(() => {
    return generateInstallmentSchedule(
      chit.start_date,
      chit.duration_months,
      chit.due_day,
      chit.monthly_installment_amount,
      chit.total_seats
    );
  }, [chit]);

  // Member-wise table data with payment status
  const memberRowData = useMemo(() => {
    return chitMemberships.map((cms) => {
      const member = membersMap.get(cms.member_id);
      const lifetimePaid = chitTransactions
        .filter(
          (transaction) =>
            transaction.member_id === cms.member_id &&
            !transaction.is_reversed &&
            transaction.transaction_type === 'collection'
        )
        .reduce((sum, transaction) => sum + transaction.amount, 0);
      const expectedMonthly = cms.expected_monthly_contribution || chit.monthly_installment_amount;
      const monthlyData = calculateMemberMonthlyDueSchedule(chit, cms, chitTransactions);
      const hasTransactionHistory = chitTransactions.some(
        (transaction) => transaction.member_id === cms.member_id
      );
      const hasShuffleHistory = shuffleWinners.some(
        (winner) => winner.membership_id === cms.id
      );
      const activeMonthItem = monthlyData.monthlyItems.find(
        (item) => item.installment_no === selectedInstallmentNo
      );
      const totalPaid = activeMonthItem?.amount_paid || 0;
      const outstanding = Math.max(0, activeMonthItem?.remaining_balance || 0);
      const monthTransactions = activeMonthItem?.transactions || [];
      const paymentStatus = activeMonthItem?.status || 'Unpaid';
      const lastTx = [...monthTransactions].sort(
        (a, b) => b.transaction_date.localeCompare(a.transaction_date) || b.created_at.localeCompare(a.created_at)
      )[0];
      const isPaid = paymentStatus === 'Paid';
      const isPartial = paymentStatus === 'Partially Paid';
      const isUnpaid = paymentStatus === 'Unpaid';

      return {
        membership: cms,
        member,
        totalPaid,
        lifetimePaid,
        expectedMonthly,
        outstanding,
        activeMonthItem,
        isPaid,
        isPartial,
        isUnpaid,
        winner: shuffleWinnerMap.get(cms.id),
        lastPaymentDate: lastTx?.transaction_date,
        lastPaymentMethod: lastTx?.payment_method,
        lastTx,
        hasTransactionHistory,
        hasShuffleHistory,
      };
    });
  }, [chitMemberships, membersMap, chitTransactions, chit, selectedInstallmentNo, shuffleWinnerMap, shuffleWinners]);

  const activeMemberRowData = useMemo(
    () => memberRowData.filter((row) => row.membership.is_active),
    [memberRowData]
  );
  const paidMembersCount = useMemo(() => activeMemberRowData.filter((m) => m.isPaid).length, [activeMemberRowData]);
  const unpaidMembersCount = useMemo(() => activeMemberRowData.filter((m) => m.isUnpaid).length, [activeMemberRowData]);
  const partialMembersCount = useMemo(() => activeMemberRowData.filter((m) => m.isPartial).length, [activeMemberRowData]);
  const monthlyCollectionMetrics = useMemo(() => {
    const activeRows = activeMemberRowData;
    const transactionsById = new Map<string, FinancialTransaction>();
    activeRows.forEach((row) =>
      row.activeMonthItem?.transactions.forEach((transaction) =>
        transactionsById.set(transaction.id, transaction)
      )
    );
    const monthlyTransactions = [...transactionsById.values()];

    return {
      totalMembers: activeRows.length,
      paidMembers: activeRows.filter((row) => row.isPaid).length,
      unpaidMembers: activeRows.filter((row) => row.isUnpaid).length,
      partialMembers: activeRows.filter((row) => row.isPartial).length,
      expectedCollection: activeRows.reduce(
        (sum, row) => sum + (row.activeMonthItem?.total_adjusted_due || 0),
        0
      ),
      actualCollection: monthlyTransactions.reduce((sum, transaction) => sum + transaction.amount, 0),
      pendingAmount: activeRows.reduce((sum, row) => sum + Math.max(0, row.activeMonthItem?.remaining_balance || 0), 0),
      advanceCredit: activeRows.reduce((sum, row) => sum + Math.max(0, -(row.activeMonthItem?.remaining_balance || 0)), 0),
      cashCollection: monthlyTransactions
        .filter((transaction) => transaction.payment_method === 'cash')
        .reduce((sum, transaction) => sum + transaction.amount, 0),
      upiCollection: monthlyTransactions
        .filter((transaction) => isElectronicPaymentMethod(transaction.payment_method))
        .reduce((sum, transaction) => sum + transaction.amount, 0),
    };
  }, [activeMemberRowData]);

  const filteredMemberRows = useMemo(() => {
    return activeMemberRowData.filter((row) => {
      const query = memberSearch.toLowerCase().trim();
      const name = (row.member?.full_name || '').toLowerCase();
      const phone = (row.member?.phone || '').toLowerCase();
      if (query && !name.includes(query) && !phone.includes(query)) return false;
      if (paymentStatusFilter === 'paid' && !row.isPaid) return false;
      if (paymentStatusFilter === 'partial' && !row.isPartial) return false;
      if (paymentStatusFilter === 'unpaid' && !row.isUnpaid) return false;
      if (shuffleStatusFilter === 'shuffled' && !row.winner) return false;
      if (shuffleStatusFilter === 'unshuffled' && row.winner) return false;
      return true;
    });
  }, [activeMemberRowData, memberSearch, paymentStatusFilter, shuffleStatusFilter]);

  // Lookup map for latest reminder sent to a member
  const latestReminderMap = useMemo(() => {
    const map = new Map<string, ReminderHistoryItem>();
    reminderHistory.forEach((item) => {
      if (!map.has(item.recipientMemberId)) {
        map.set(item.recipientMemberId, item);
      }
    });
    return map;
  }, [reminderHistory]);

  const handleConfirmRemove = () => {

    if (removeModalMembership && removeReason.trim()) {
      onRemoveMember(removeModalMembership.id, removeReason.trim());
      setRemoveModalMembership(null);
      setRemoveReason('');
    }
  };

  const downloadCashbookPdf = () => {
    const dateStr = new Date().toISOString().split('T')[0];
    downloadReportPdf({
      title: `Chit Cashbook — ${chit.name}`,
      subtitle: `Scheme code: ${chit.scheme_code}`,
      columns: [
        { label: 'Date', width: 0.8 },
        { label: 'Party', width: 1.2 },
        { label: 'Type', width: 0.8 },
        { label: 'Method', width: 0.8 },
        { label: 'Money in (INR)', width: 0.9 },
        { label: 'Money out (INR)', width: 0.9 },
        { label: 'Cash balance (INR)', width: 0.9 },
        { label: 'UPI balance (INR)', width: 0.9 },
        { label: 'Net balance (INR)', width: 0.9 },
      ],
      rows: cashbookRecords.map((record) => [
        formatDisplayDate(record.date),
        record.party_name,
        record.entry_type,
        formatPaymentMethod(record.payment_method),
        record.money_in.toLocaleString('en-IN'),
        record.money_out.toLocaleString('en-IN'),
        record.cash_balance.toLocaleString('en-IN'),
        record.upi_balance.toLocaleString('en-IN'),
        record.net_balance.toLocaleString('en-IN'),
      ]),
      filename: `cashbook_${chit.scheme_code}_${dateStr}.pdf`,
    });
  };

  return (
    <div className="w-full min-w-0 max-w-7xl mx-auto space-y-6">
      {/* Top Banner & Header */}
      <div className="bg-white border border-neutral-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start space-x-3">
            <BackButton onClick={onBack} className="mt-0.5 shrink-0" />
            <div>
              <div className="flex items-center space-x-2">
                <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-neutral-200 text-neutral-800">
                  {chit.scheme_code}
                </span>
                <span className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded ${
                  chit.status === 'active' ? 'bg-[#111111] text-white' : 'bg-neutral-200 text-neutral-800'
                }`}>
                  {chit.status}
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold text-[#111111] mt-1 tracking-tight">
                {chit.name}
              </h1>
              <p className="text-xs text-neutral-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                <span>Started {formatDisplayDate(chit.start_date)} • Maturity {formatDisplayDate(chit.planned_maturity_date)} • {chit.duration_months} Months • Due on {formatOrdinalDay(chit.due_day)}</span>
                {chit.shuffling_date && (
                  <span className="font-semibold text-neutral-900 bg-neutral-200/80 px-2 py-0.5 rounded text-[11px]">
                    Shuffling: {formatDisplayDate(chit.shuffling_date)}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => onOpenAssignMember(chit.id)}
              className="px-3.5 py-2 bg-white hover:bg-neutral-50 border border-neutral-200 text-[#111111] rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5 text-neutral-600" />
              <span>Add Subscriber</span>
            </button>
            <button
              onClick={() => onOpenRecordPayment(chit.id)}
              className="px-4 py-2 bg-[#111111] hover:bg-[#262626] text-white rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition-colors shadow-sm"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>Record Payment</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDeleteError('');
                setIsDeleteModalOpen(true);
              }}
              className="px-3.5 py-2 border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Chit</span>
            </button>
          </div>
        </div>

        {isDeleteModalOpen && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-neutral-900/60 backdrop-blur-xs">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-chit-title"
              className="w-full max-w-md rounded-xl border border-neutral-200 bg-white p-5 shadow-2xl sm:p-6"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-700">
                  <Trash2 className="h-5 w-5" />
                </div>
                <div>
                  <h2 id="delete-chit-title" className="text-lg font-bold text-neutral-950">
                    Delete "{chit.name}"?
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-neutral-600">
                    Are you sure you want to delete this chit? This action will remove the chit and its associated data. This cannot be undone.
                  </p>
                </div>
              </div>

              {deleteError && (
                <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {deleteError}
                </div>
              )}

              <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => {
                    setDeleteError('');
                    setIsDeleteModalOpen(false);
                  }}
                  className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={async () => {
                    if (deleteInProgressRef.current) return;
                    deleteInProgressRef.current = true;
                    setIsDeleting(true);
                    setDeleteError('');
                    try {
                      await onDeleteChit(chit.id);
                      setIsDeleteModalOpen(false);
                    } catch (error) {
                      setDeleteError(
                        error instanceof Error
                          ? error.message
                          : 'Failed to delete the chit. Please try again.'
                      );
                    } finally {
                      deleteInProgressRef.current = false;
                      setIsDeleting(false);
                    }
                  }}
                  className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                >
                  {isDeleting ? 'Deleting...' : 'Delete Chit'}
                </button>
              </div>
            </div>
          </div>
        )}

        {isOutgoingModalOpen && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-neutral-900/60 backdrop-blur-xs">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="amount-outgoing-title"
              className="flex max-h-[88vh] w-full max-w-5xl flex-col rounded-xl border border-neutral-200 bg-white shadow-2xl"
            >
              <div className="flex items-start justify-between gap-4 border-b border-neutral-200 p-5">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-700">
                    <IndianRupee className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 id="amount-outgoing-title" className="text-lg font-bold text-[#111111]">
                      Amount Outgoing
                    </h2>
                    <p className="mt-1 text-xs text-neutral-500">
                      {chit.name} · {chit.scheme_code} · Payout history from this chit only
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOutgoingModalOpen(false)}
                  className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
                  aria-label="Close amount outgoing history"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-100 bg-red-50/60 px-4 py-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-red-700">
                      Total Outgoing
                    </p>
                    <p className="text-2xl font-bold text-red-700">{formatCurrency(outgoingTotal)}</p>
                  </div>
                  <p className="text-xs font-medium text-neutral-600">
                    {outgoingRecords.length} payout record{outgoingRecords.length === 1 ? '' : 's'}
                  </p>
                </div>

                {outgoingRecords.length === 0 ? (
                  <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-6 text-center text-xs text-neutral-500">
                    No outgoing payouts recorded for this chit yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-neutral-200">
                    <table className="w-full min-w-[900px] text-left text-xs">
                      <thead className="border-b border-neutral-200 bg-neutral-50 text-[10px] font-semibold uppercase tracking-wider text-neutral-600">
                        <tr>
                          <th className="px-3 py-2.5">Installment</th>
                          <th className="px-3 py-2.5">Winner / Member</th>
                          <th className="px-3 py-2.5">Shuffle / Winner Info</th>
                          <th className="px-3 py-2.5">Payout Date</th>
                          <th className="px-3 py-2.5">Receipt / Transaction</th>
                          <th className="px-3 py-2.5 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-100 text-neutral-800">
                        {outgoingRecords.map((record) => {
                          const {
                            transaction,
                            winner,
                            installment_no,
                            member_name,
                            seat_number,
                            is_shuffle_payout,
                          } = record;
                          return (
                            <tr key={transaction.id} className="align-top hover:bg-neutral-50/80">
                              <td className="whitespace-nowrap px-3 py-3 font-bold text-[#111111]">
                                {installment_no ? `Month #${installment_no}` : '—'}
                              </td>
                              <td className="px-3 py-3">
                                <span className="block font-semibold text-[#111111]">{member_name}</span>
                                {seat_number ? (
                                  <span className="font-mono text-[10px] text-neutral-500">
                                    Seat #{seat_number}
                                  </span>
                                ) : null}
                              </td>
                              <td className="px-3 py-3 text-neutral-600">
                                <span
                                  className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                                    is_shuffle_payout
                                      ? 'border-amber-200 bg-amber-100 text-amber-800'
                                      : 'border-neutral-200 bg-neutral-100 text-neutral-700'
                                  }`}
                                >
                                  {is_shuffle_payout ? 'Chit Shuffle' : 'Payout'}
                                </span>
                                {winner ? (
                                  <span className="mt-1 block text-[10px] text-neutral-500">
                                    Winner Round #{winner.month_number}
                                    {winner.notes ? ` · ${winner.notes}` : ''}
                                  </span>
                                ) : transaction.collector_notes ? (
                                  <span className="mt-1 block text-[10px] text-neutral-500">
                                    {transaction.collector_notes}
                                  </span>
                                ) : null}
                              </td>
                              <td className="whitespace-nowrap px-3 py-3 text-neutral-600">
                                {formatDisplayDate(transaction.transaction_date)}
                              </td>
                              <td className="px-3 py-3 text-[10px] text-neutral-600">
                                <span className="block font-mono text-neutral-700">
                                  Receipt: {transaction.receipt_no}
                                </span>
                                {transaction.reference_id && (
                                  <span className="mt-0.5 block break-all font-mono text-neutral-500">
                                    Ref: {transaction.reference_id}
                                  </span>
                                )}
                                <span className="mt-0.5 block">
                                  {formatPaymentMethod(transaction.payment_method)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setIsOutgoingModalOpen(false);
                                    onViewReceipt(transaction);
                                  }}
                                  className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-blue-700 hover:underline"
                                >
                                  <Receipt className="h-3 w-3" />
                                  View Receipt
                                </button>
                              </td>
                              <td className="whitespace-nowrap px-3 py-3 text-right font-bold text-red-700">
                                {formatCurrency(transaction.amount)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot className="border-t border-neutral-200 bg-neutral-50">
                        <tr>
                          <td colSpan={5} className="px-3 py-3 text-right text-xs font-bold text-[#111111]">
                            Total Outgoing
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-right text-sm font-bold text-red-700">
                            {formatCurrency(outgoingTotal)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 5 Tabs Navigation */}
        <div className="flex w-full min-w-0 items-center space-x-1 mt-6 border-b border-neutral-200 overflow-x-auto text-xs font-semibold">
          {[
            { id: 'overview', label: 'Overview', icon: Layers },
            { id: 'members', label: `Members (${chitMemberships.filter((m) => m.is_active).length}/${chit.total_seats})`, icon: Users },
            { id: 'collections', label: `Collections (${chitTransactions.filter((t) => !t.is_reversed && t.transaction_type === 'collection').length})`, icon: CreditCard },
            { id: 'cashbook', label: 'Cashbook', icon: BookOpen },
            { id: 'schedule', label: 'Schedule & Maturity', icon: Calendar },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center space-x-2 px-4 py-2.5 border-b-2 whitespace-nowrap transition-colors ${
                  isActive
                    ? 'border-[#111111] text-[#111111] font-bold'
                    : 'border-transparent text-neutral-500 hover:text-neutral-900 hover:border-neutral-300'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Key Metrics Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-white border border-neutral-200 rounded-xl p-5 shadow-xs">
              <span className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wider block">
                Total Chit Pool
              </span>
              <span className="text-2xl font-bold text-[#111111] mt-1 block">
                {formatCurrency(metrics.total_expected_pool)}
              </span>
              <span className="text-[11px] text-neutral-500 mt-1 block">
                {chit.total_seats} seats × {formatCurrency(chit.monthly_installment_amount)}/mo
              </span>
            </div>

            <div className="bg-white border border-neutral-200 rounded-xl p-5 shadow-xs">
              <span className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wider block">
                Actual Collections Received
              </span>
              <span className="text-2xl font-bold text-[#111111] mt-1 block">
                {formatCurrency(metrics.total_collected_gross)}
              </span>
              <div className="flex items-center space-x-2 mt-1 text-[11px] text-neutral-600">
                <span>Cash: {formatCurrency(metrics.cash_collected)}</span>
                <span>•</span>
                <span>UPI: {formatCurrency(metrics.upi_collected)}</span>
              </div>
            </div>

            <div className="bg-white border border-neutral-200 rounded-xl p-5 shadow-xs">
              <span className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wider block">
                Current Month Pending
              </span>
              <span className="text-2xl font-bold text-[#111111] mt-1 block">
                {formatCurrency(monthlyCollectionMetrics.pendingAmount)}
              </span>
              <span className="text-[11px] text-neutral-500 mt-1 block">
                Month #{selectedInstallmentNo}, including carried balance
              </span>
            </div>

            <button
              type="button"
              onClick={() => setIsOutgoingModalOpen(true)}
              className="bg-white border border-neutral-200 rounded-xl p-5 shadow-xs text-left transition-colors hover:border-red-300 hover:bg-red-50/30 cursor-pointer focus:outline-none focus:ring-2 focus:ring-red-500/30"
              title="View outgoing payout history"
            >
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wider block">
                  Amount Outgoing
                </span>
                <Receipt className="w-3.5 h-3.5 text-red-500" />
              </span>
              <span className="text-2xl font-bold text-red-700 mt-1 block">
                {formatCurrency(outgoingTotal)}
              </span>
              <span className="text-[11px] text-neutral-500 mt-1 block">
                {outgoingRecords.length} payout{outgoingRecords.length === 1 ? '' : 's'} · Click to view history
              </span>
            </button>

            <div className="bg-white border border-neutral-200 rounded-xl p-5 shadow-xs">
              <span className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wider block">
                Scheme Progress
              </span>
              <span className="text-2xl font-bold text-[#111111] mt-1 block">
                Month {metrics.months_elapsed} / {chit.duration_months}
              </span>
              <span className="text-[11px] text-neutral-500 mt-1 block">
                {metrics.months_remaining} months to planned maturity
              </span>
            </div>
          </div>

          {/* Collection Progress Bar */}
          <div className="bg-white border border-neutral-200 rounded-xl p-5">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-bold text-[#111111]">Overall Collection Milestone</span>
              <span className="text-neutral-500">
                {((metrics.total_collected_gross / (metrics.total_expected_pool || 1)) * 100).toFixed(1)}% collected
              </span>
            </div>
            <div className="w-full bg-neutral-100 rounded-full h-3 overflow-hidden">
              <div
                className="bg-[#111111] h-3 rounded-full transition-all duration-500"
                style={{
                  width: `${Math.min(100, (metrics.total_collected_gross / (metrics.total_expected_pool || 1)) * 100)}%`,
                }}
              />
            </div>
          </div>

          {/* Scheme Information & Rules Box */}
          <div className="bg-white border border-neutral-200 rounded-xl p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-700 mb-2">
                Scheme Rules & Agreement Terms
              </h3>
              <p className="text-xs text-neutral-600 whitespace-pre-line bg-neutral-50 p-3 rounded-lg border border-neutral-200">
                {chit.scheme_rules || 'Standard cooperative rules under Chit Funds Act 1982. Reverse auctions held monthly.'}
              </p>
            </div>
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-700 mb-2">
                Foreman Notes & Operating Guidelines
              </h3>
              <p className="text-xs text-neutral-600 whitespace-pre-line bg-neutral-50 p-3 rounded-lg border border-neutral-200">
                {chit.notes || 'Foreman commission payable upon successful monthly auction payout.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MEMBERS */}
      {activeTab === 'members' && isSegregationViewOpen && (
        <MemberSegregationView
          chit={chit}
          installmentNo={selectedInstallmentNo}
          rows={activeMemberRowData}
          onSelectInstallment={handleSelectInstallment}
          onReturnToEntry={handleReturnToMemberEntry}
          onOpenProfile={onOpenProfile}
          onOpenLedger={onOpenLedger}
          onOpenRecordPayment={(chitId, memberId, installmentNo, mode) =>
            onOpenRecordPayment(chitId, memberId, installmentNo, mode)
          }
        />
      )}
      {activeTab === 'members' && !isSegregationViewOpen && (
        <div className="w-full min-w-0 rounded-xl border border-neutral-200 bg-white shadow-xs">
          {/* Header & Filter Controls */}
          <div className="p-4 border-b border-neutral-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-neutral-500">
                  {isSegregationComplete ? 'Member register · Payment tracking' : 'Stage 1 of 2 · Member details'}
                </p>
                <h2 className="text-sm font-bold text-[#111111]">
                  All Members ({chitMemberships.length})
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  {chit.name} · {chitMemberships.filter((membership) => membership.is_active).length} of {chit.total_seats} seats active
                </p>
              </div>
              <div className="flex items-center space-x-2">
                {isSegregationComplete && (
                  <button
                    type="button"
                    onClick={() => setIsSegregationViewOpen(true)}
                    className="px-3 py-1.5 bg-neutral-900 text-white text-xs font-semibold rounded-lg hover:bg-neutral-700"
                  >
                    View Segregation
                  </button>
                )}
                <button
                  onClick={() => onOpenAssignMember(chit.id)}
                  className="px-3 py-1.5 bg-white border border-neutral-300 hover:border-neutral-900 text-[#111111] text-xs font-semibold rounded-lg flex items-center space-x-1 transition-colors cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Add Subscriber</span>
                </button>
              </div>
            </div>

            {/* Month selector, independent status filters, and member search */}
            <div className="flex flex-col gap-2.5 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="member-installment" className="text-xs font-semibold text-neutral-700">
                  Payment month
                </label>
                <select
                  id="member-installment"
                  value={selectedInstallmentNo}
                  onChange={(event) => handleSelectInstallment(Number(event.target.value))}
                  className="min-h-10 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-900 focus:border-neutral-900 focus:outline-none"
                >
                  {Array.from({ length: chit.duration_months }, (_, index) => (
                    <option key={index + 1} value={index + 1}>Month #{index + 1}</option>
                  ))}
                </select>
                <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
                  <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-neutral-700">Paid {paidMembersCount}</span>
                  <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-900">Partial {partialMembersCount}</span>
                  <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-neutral-700">Unpaid {unpaidMembersCount}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  id="payment-status-filter"
                  value={paymentStatusFilter}
                  onChange={(event) => setPaymentStatusFilter(event.target.value as typeof paymentStatusFilter)}
                  aria-label="Filter by payment status"
                  className="min-h-10 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-900"
                >
                  <option value="all">All payments ({activeMemberRowData.length})</option>
                  <option value="paid">Paid ({paidMembersCount})</option>
                  <option value="partial">Partially paid ({partialMembersCount})</option>
                  <option value="unpaid">Unpaid ({unpaidMembersCount})</option>
                </select>
                <select
                  id="chit-status-filter"
                  value={shuffleStatusFilter}
                  onChange={(event) => setShuffleStatusFilter(event.target.value as typeof shuffleStatusFilter)}
                  aria-label="Filter by chit shuffle status"
                  className="min-h-10 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-900"
                >
                  <option value="all">All chit statuses ({activeMemberRowData.length})</option>
                  <option value="shuffled">
                    Chit shuffled ({activeMemberRowData.filter((row) => row.winner).length})
                  </option>
                  <option value="unshuffled">
                    Chit unshuffled ({activeMemberRowData.filter((row) => !row.winner).length})
                  </option>
                </select>
              </div>

              <label className="relative w-full sm:max-w-xs">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-neutral-400" />
                <input
                  type="text"
                  placeholder="Search contact by name or phone..."
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-neutral-300 rounded-lg text-[#111111] focus:ring-1 focus:ring-neutral-900 focus:outline-none"
                  aria-label="Search members by name or phone"
                />
              </label>
            </div>

          </div>

          <div
            aria-label={`Monthly collection summary for month ${selectedInstallmentNo}`}
            className="grid grid-cols-2 gap-2 border-b border-neutral-200 bg-neutral-50/60 p-3 sm:grid-cols-3 lg:grid-cols-5 2xl:grid-cols-10"
          >
            {[
              { label: 'Total Members', value: String(monthlyCollectionMetrics.totalMembers) },
              { label: 'Paid', value: String(monthlyCollectionMetrics.paidMembers) },
              { label: 'Unpaid', value: String(monthlyCollectionMetrics.unpaidMembers) },
              { label: 'Partially Paid', value: String(monthlyCollectionMetrics.partialMembers) },
              { label: 'Expected Payable', value: formatCurrency(monthlyCollectionMetrics.expectedCollection) },
              { label: 'Actual Collection', value: formatCurrency(monthlyCollectionMetrics.actualCollection) },
              { label: 'Pending Amount', value: formatCurrency(monthlyCollectionMetrics.pendingAmount) },
              { label: 'Advance Credit', value: formatCurrency(monthlyCollectionMetrics.advanceCredit) },
              { label: 'Cash Collection', value: formatCurrency(monthlyCollectionMetrics.cashCollection) },
              { label: 'Digital Collection', value: formatCurrency(monthlyCollectionMetrics.upiCollection) },
            ].map((metric) => (
              <div key={metric.label} className="min-w-0 rounded-lg border border-neutral-200 bg-white p-2.5">
                <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-neutral-500">
                  {metric.label}
                </p>
                <p className="mt-1 truncate text-sm font-bold text-neutral-950">{metric.value}</p>
              </div>
            ))}
          </div>

          {/* Chit Shuffling Winner Success Toast */}
            {shuffleSuccessToast && (
              <div className="p-3.5 bg-emerald-50 border border-emerald-300 rounded-xl flex items-center justify-between gap-3 text-xs text-emerald-950 shadow-xs">
                <div className="flex items-center space-x-2.5">
                  <div className="p-1.5 bg-emerald-600 text-white rounded-lg">
                    <Trophy className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="font-bold">
                      Month #{shuffleSuccessToast.monthNumber} Winner Declared:
                    </span>{' '}
                    <span>
                      {shuffleSuccessToast.memberName} ({shuffleSuccessToast.phone}) marked as Chit Shuffled!
                    </span>
                  </div>
                </div>
                <div className="flex items-center space-x-2 shrink-0">
                  <a
                    href={shuffleSuccessToast.directUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-bold flex items-center space-x-1 shadow-2xs cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open WhatsApp</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setShuffleSuccessToast(null)}
                    className="p-1 hover:bg-emerald-200/60 rounded text-emerald-800 cursor-pointer text-xs"
                    title="Dismiss"
                  >
                    ✕
                  </button>
                </div>
              </div>
            )}

          <div className="member-table-container w-full min-w-0 overflow-x-auto overflow-y-visible">
            <table className="w-full min-w-[1500px] text-left text-xs">
              <thead className="sticky top-0 z-10 bg-neutral-50 border-b border-neutral-200 text-neutral-600 font-semibold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="px-4 py-3">Seat #</th>
                  <th className="px-4 py-3">Subscriber</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3 text-right">Monthly Due</th>
                  <th className="px-4 py-3 text-center">Payment Status</th>
                  <th className="px-4 py-3 text-right">Total Paid</th>
                  <th className="px-4 py-3 text-right">Outstanding</th>
                  <th className="px-4 py-3 text-center">Chit Standing</th>
                  <th className="px-4 py-3 text-center">Chit Shuffled</th>
                  <th className="px-4 py-3 text-center">Reminder Status</th>
                  <th className="px-4 py-3 text-center">Chit Shuffle Action</th>
                  <th className="px-4 py-3 text-right">Payment Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-neutral-800">
                {filteredMemberRows.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="px-4 py-8 text-center text-xs text-neutral-500">
                      No enrolled members match your filter.
                    </td>
                  </tr>
                ) : (
                  filteredMemberRows.map(
                    (row) => {
                      const {
                        membership,
                        member,
                        totalPaid,
                        expectedMonthly,
                        outstanding,
                        lastTx,
                      } = row;
                      const latestReminder = member ? latestReminderMap.get(member.id) : undefined;

                      return (
                        <tr key={membership.id} className="hover:bg-neutral-50/80 transition-colors">
                          <td className="px-4 py-3 font-mono font-bold text-neutral-900">
                            #{membership.seat_number}
                          </td>
                          <td className="px-4 py-3 font-semibold text-[#111111]">
                            {member?.full_name || 'Unassigned'}
                          </td>
                          <td className="px-4 py-3 font-mono text-neutral-600">
                            {member?.phone || '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-medium text-red-700">
                            {formatCurrency(expectedMonthly)}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <div className="flex flex-col items-center gap-1.5">
                              {row.isPaid ? (
                                <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-neutral-900 text-white shadow-xs">
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                                  <span>Paid ({formatCurrency(totalPaid)})</span>
                                </span>
                              ) : row.isPartial ? (
                                <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300 shadow-2xs">
                                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                                  <span>Partially Paid</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-neutral-100 text-neutral-800 border border-neutral-300">
                                  <Clock className="w-3.5 h-3.5 text-neutral-500" />
                                  <span>Unpaid</span>
                                </span>
                              )}
                              {member && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenRecordPayment(
                                      chit.id,
                                      member.id,
                                      selectedInstallmentNo,
                                      row.isPartial ? 'partial' : 'full'
                                    )
                                  }
                                  className="rounded-md border border-neutral-300 bg-white px-2 py-1 text-[10px] font-semibold text-neutral-800 hover:border-neutral-900 hover:bg-neutral-50"
                                  title={`Record a payment for month ${selectedInstallmentNo}`}
                                >
                                  + Record payment
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-bold text-green-700">
                            {formatCurrency(totalPaid)}
                          </td>
                          <td className="px-4 py-3 text-right font-medium text-red-700">
                            {formatCurrency(outstanding)}
                          </td>

                          <td className="px-4 py-3 text-center">
                            <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold ${
                              membership.is_active
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-neutral-100 text-neutral-600'
                            }`}>
                              {membership.is_active ? 'Active' : 'Inactive'}
                            </span>
                          </td>

                          {/* CHIT SHUFFLED STATUS COLUMN */}
                          <td className="px-4 py-3 text-center">
                            {(() => {
                              const winner = shuffleWinnerMap.get(membership.id);
                              if (winner) {
                                return (
                                  <div className="flex flex-col items-center">
                                    <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300 shadow-2xs">
                                      <Trophy className="w-3 h-3 text-amber-600 shrink-0" />
                                      <span>Shuffled · Month #{winner.month_number}</span>
                                    </span>
                                    <span className="text-[10px] text-neutral-500 mt-0.5">
                                      {formatDisplayDate(winner.shuffled_date)}
                                    </span>
                                  </div>
                                );
                              }
                              return (
                                <span className="text-[11px] text-neutral-400 font-medium">
                                  Unshuffled
                                </span>
                              );
                            })()}
                          </td>

                          {/* REMINDER COLUMN */}
                          <td className="px-4 py-3 text-center" onClick={(e) => e.stopPropagation()}>
                            <div className="flex flex-col items-center justify-center space-y-1">
                              {latestReminder ? (
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                    latestReminder.status === 'delivered'
                                      ? 'bg-emerald-700 text-white'
                                      : latestReminder.status === 'accepted'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : latestReminder.status === 'failed'
                                      ? 'bg-rose-100 text-rose-800'
                                      : latestReminder.status === 'manual_opened'
                                      ? 'bg-neutral-100 text-neutral-700'
                                      : 'bg-neutral-100 text-neutral-600'
                                  }`}
                                  title={`Last reminder: ${latestReminder.status} at ${formatDisplayDateTime(latestReminder.sentAt)}`}
                                >
                                  {latestReminder.status === 'manual_opened'
                                    ? 'Opened'
                                    : latestReminder.status}
                                </span>
                              ) : (
                                <span className="text-[10px] text-neutral-400">Not Sent</span>
                              )}

                            </div>
                          </td>

                          <td className="px-4 py-3 text-center">
                              {/* Chit Shuffle & WhatsApp Sharing Buttons near Payment Mark Button */}
                              {(() => {
                                const winner = shuffleWinnerMap.get(membership.id);
                                return winner ? (
                                  <div className="flex items-center space-x-1">
                                    <button
                                      type="button"
                                      onClick={() => handleOpenShuffleModal(row)}
                                      className="px-2 py-1.5 rounded-lg text-xs font-bold flex items-center space-x-1 bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 shadow-2xs transition-colors cursor-pointer"
                                      title={`Marked as Month #${winner.month_number} Winner (Click to view/update mark)`}
                                    >
                                      <Trophy className="w-3.5 h-3.5 text-amber-600" />
                                      <span>{t('shuffled', 'Shuffled')} (#{winner.month_number})</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        member &&
                                        handleDirectShareWhatsApp(
                                          member.phone,
                                          member.full_name,
                                          winner.month_number
                                        )
                                      }
                                      className="px-2 py-1.5 rounded-lg text-xs font-bold flex items-center space-x-1 bg-emerald-700 hover:bg-emerald-800 text-white shadow-2xs transition-colors cursor-pointer"
                                      title="Open a winner notification draft in WhatsApp"
                                    >
                                      <Send className="w-3 h-3" />
                                      <span>Open WhatsApp</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => member && handleUndoShuffleForMembership(membership.id, member.full_name)}
                                      className="p-1.5 rounded-lg text-rose-700 hover:bg-rose-50 border border-rose-300 text-xs font-bold transition-colors cursor-pointer"
                                      title="Undo winner mark if marked mistakenly"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenShuffleModal(row)}
                                    className="px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center space-x-1 bg-amber-500 hover:bg-amber-600 text-white shadow-xs transition-colors cursor-pointer"
                                    title="Mark this contact as Chit Shuffling Winner"
                                  >
                                    <Trophy className="w-3.5 h-3.5" />
                                    <span>{t('chit_shuffle', 'Chit Shuffle')}</span>
                                  </button>
                                );
                              })()}

                          </td>

                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end space-x-1.5">
                              {lastTx && (
                                <button
                                  type="button"
                                  onClick={() => onViewReceipt(lastTx)}
                                  className="px-2 py-1 text-xs text-neutral-600 hover:text-neutral-900 underline cursor-pointer"
                                  title="View official receipt"
                                >
                                  {t('receipt', 'Receipt')}
                                </button>
                              )}

                              {/* Undo / Edit Mistaken Payment Buttons */}
                              {lastTx && !lastTx.is_reversed && currentUser.role === 'owner' && onEditPayment && (
                                <button
                                  type="button"
                                  onClick={() => onEditPayment(lastTx)}
                                  className="px-2 py-1 text-xs font-bold text-blue-700 hover:bg-blue-50 border border-blue-200 rounded-md transition-colors cursor-pointer"
                                  title="Edit or redo this payment if entered mistakenly"
                                >
                                  {t('edit', 'Edit')}
                                </button>
                              )}
                              {lastTx && !lastTx.is_reversed && currentUser.role === 'owner' && (
                                <button
                                  type="button"
                                  onClick={() => onRequestReversal(lastTx)}
                                  className="px-2 py-1 text-xs font-bold text-rose-700 hover:bg-rose-50 border border-rose-200 rounded-md transition-colors cursor-pointer"
                                  title="Undo this payment if marked mistakenly"
                                >
                                  {t('undo', 'Undo')}
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => member && onOpenProfile(member.id)}
                                className="px-2.5 py-1 text-xs font-semibold bg-white border border-neutral-300 hover:border-neutral-900 rounded-md text-[#111111] transition-colors cursor-pointer"
                                title="Open member profile"
                              >
                                Profile
                              </button>
                              <button
                                type="button"
                                onClick={() => member && onOpenLedger(chit.id, member.id)}
                                className="px-2.5 py-1 text-xs font-semibold bg-white border border-neutral-300 hover:border-neutral-900 rounded-md text-[#111111] transition-colors cursor-pointer"
                                title="Open member ledger for this chit"
                              >
                                {t('ledger', 'Ledger')}
                              </button>

                              {membership.is_active && (
                                <div className="flex items-center space-x-0.5">
                                  {!row.hasTransactionHistory && !row.hasShuffleHistory && (
                                    <button
                                      type="button"
                                      onClick={() => handleUndoSeatAssignment(membership.id, member?.full_name || 'Member', membership.seat_number)}
                                      className="p-1 rounded text-neutral-400 hover:text-rose-600 hover:bg-neutral-100 cursor-pointer"
                                      title="Undo mistaken seat assignment"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5 text-neutral-500 hover:text-rose-600" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setRemoveModalMembership(membership)}
                                    className="p-1 rounded text-neutral-400 hover:text-neutral-900 hover:bg-neutral-100 cursor-pointer"
                                    title="Remove seat from chit"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    }
                  )
                )}
              </tbody>
            </table>
          </div>

          {/* Below table: Monthly Chit Shuffling Winners Register */}
          <div className="border-t border-neutral-200 bg-neutral-50/50 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center space-x-2">
                <div className="p-1.5 bg-amber-500 text-white rounded-lg shadow-2xs">
                  <Trophy className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#111111]">
                    Monthly Chit Shuffling
                  </h3>
                  <p className="text-xs text-neutral-500">
                    {activeShuffleWinners.filter((winner) =>
                      chitMemberships.some(
                        (membership) =>
                          membership.id === winner.membership_id &&
                          membership.is_active &&
                          membersMap.has(membership.member_id)
                      )
                    ).length} of {chitMemberships.filter((membership) => membership.is_active && membersMap.has(membership.member_id)).length} eligible members shuffled
                  </p>
                </div>
              </div>
            </div>

            {activeShuffleWinners.length === 0 ? (
              <div className="bg-white rounded-xl border border-neutral-200 p-6 text-center text-xs text-neutral-500">
                No shuffle results recorded yet. Use a member&apos;s Chit Shuffle action to record an actual winner and date.
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-neutral-200 shadow-2xs">
                <div className="overflow-x-auto overscroll-x-contain touch-pan-x scroll-smooth">
                <table className="w-full min-w-[900px] text-left text-xs">
                  <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-600 font-semibold uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="px-4 py-2.5">Round</th>
                      <th className="px-4 py-2.5">Winner Contact</th>
                      <th className="px-4 py-2.5">Mobile Number</th>
                      <th className="px-4 py-2.5">Seat #</th>
                      <th className="px-4 py-2.5">Shuffled Date</th>
                      <th className="px-4 py-2.5">WhatsApp Notification</th>
                      <th className="px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 text-neutral-800">
                    {activeShuffleWinners.map((winner) => (
                      <tr key={winner.id} className="hover:bg-neutral-50/80 transition-colors">
                        <td className="px-4 py-2.5 font-bold text-amber-900">
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-[10px] font-bold">
                            Month #{winner.month_number}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-bold text-[#111111]">
                          {winner.member_name}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-neutral-600">
                          {winner.member_phone}
                        </td>
                        <td className="px-4 py-2.5 font-mono font-semibold">
                          #{winner.seat_number}
                        </td>
                        <td className="px-4 py-2.5 text-neutral-600">
                          {formatDisplayDate(winner.shuffled_date)}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[10px] font-bold bg-neutral-100 text-neutral-700 border border-neutral-200">
                            {winner.whatsapp_status === 'delivered'
                              ? 'Delivered'
                              : winner.whatsapp_status === 'opened'
                                ? 'WhatsApp opened'
                                : winner.whatsapp_status === 'pending'
                                  ? 'Not sent'
                                  : 'Delivery unconfirmed'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right space-x-2">
                          <button
                            type="button"
                            onClick={() => {
                              openWhatsAppDirect(
                                winner.member_phone,
                                getWinnerWhatsAppMessage()
                              );
                            }}
                            className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-md inline-flex items-center space-x-1 shadow-2xs cursor-pointer"
                            title="Open WhatsApp with winner message"
                          >
                            <Send className="w-3 h-3" />
                            <span>Open WhatsApp</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteShuffleWinner(winner.id)}
                            className="px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-50 border border-rose-200 rounded-md inline-flex items-center space-x-1 cursor-pointer transition-colors"
                            title="Undo and remove this winner mark"
                          >
                            <RotateCcw className="w-3 h-3 text-rose-600" />
                            <span>{t('undo', 'Undo')}</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </div>
            )}
          </div>
          <footer className="flex flex-col gap-3 border-t border-neutral-200 bg-neutral-50/70 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <p className="text-xs text-neutral-600">
              {isSegregationComplete
                ? 'Registration is complete. Payment marking remains available above for every member.'
                : 'Payment and shuffle statuses come from saved local records. Partially paid members remain separate.'}
            </p>
            {!isSegregationComplete && (
              <button
                type="button"
                onClick={() => void handleSaveAndCompleteSegregation()}
                disabled={isCompletingSegregation}
                className="min-h-11 shrink-0 rounded-lg bg-emerald-700 px-5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
              >
                {isCompletingSegregation ? 'SAVING…' : 'SAVE & COMPLETE'}
              </button>
            )}
          </footer>
        </div>
      )}


      {/* TAB 3: COLLECTIONS */}
      {activeTab === 'collections' && (
        <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden shadow-xs">
          <div className="p-4 border-b border-neutral-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#111111]">
              Collections Register for {chit.scheme_code}
            </h2>
            <button
              onClick={() => onOpenRecordPayment(chit.id)}
              className="px-3 py-1.5 bg-[#111111] hover:bg-[#262626] text-white text-xs font-semibold rounded-lg flex items-center space-x-1"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>Record Payment</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-600 font-semibold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="px-4 py-3">Chit</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Subscriber</th>
                  <th className="px-4 py-3">Inst #</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-center">Payment details</th>
                  <th className="px-4 py-3 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-neutral-800">
                {chitTransactions.filter((t) => t.transaction_type === 'collection').map((tx) => {
                  const member = tx.member_id ? membersMap.get(tx.member_id) : undefined;
                  const isCash = tx.payment_method === 'cash';
                  return (
                    <tr
                      key={tx.id}
                      className={`hover:bg-neutral-50/80 transition-colors ${tx.is_reversed ? 'bg-neutral-100/50 opacity-60' : ''}`}
                    >
                      <td className="px-4 py-3 font-medium text-neutral-900">
                        {chit.name}
                        {tx.is_reversed && (
                          <span className="ml-1 text-[9px] uppercase px-1 py-0.2 bg-neutral-200 rounded font-bold">
                            Reversed
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-neutral-600">{formatDisplayDate(tx.transaction_date)}</td>
                      <td className="px-4 py-3 font-semibold text-[#111111]">
                        {member?.full_name || tx.payer_name}
                      </td>
                      <td className="px-4 py-3 text-neutral-600">Month {tx.installment_no || '—'}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center space-x-1 px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                          isCash ? 'bg-neutral-200 text-neutral-800' : 'bg-neutral-900 text-white'
                        }`}>
                          {isCash ? <Banknote className="w-3 h-3" /> : <Smartphone className="w-3 h-3" />}
                          <span>{formatPaymentMethod(tx.payment_method)}</span>
                        </span>
                        {isElectronicPaymentMethod(tx.payment_method) && tx.bank_account && (
                          <span className="text-[10px] text-neutral-600 font-mono block mt-0.5 font-medium">
                            {tx.bank_account}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-neutral-500 text-[11px] max-w-xs truncate">
                        {tx.collector_notes || tx.transaction_type}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-green-700">
                        {formatCurrency(tx.amount)}
                      </td>
                      <td className="px-4 py-3 text-center space-x-1.5 whitespace-nowrap">
                        <button
                          onClick={() => onViewReceipt(tx)}
                          className="p-1 rounded hover:bg-neutral-200 text-neutral-700 cursor-pointer"
                          title="Print / View Receipt"
                        >
                          <Receipt className="w-3.5 h-3.5 inline" />
                        </button>
                        {!tx.is_reversed && currentUser.role === 'owner' && onEditPayment && (
                          <button
                            onClick={() => onEditPayment(tx)}
                            className="px-2 py-0.5 rounded text-[10px] font-bold text-blue-700 hover:bg-blue-50 border border-blue-200 cursor-pointer"
                            title="Edit / Redo payment details"
                          >
                            {t('edit', 'Edit')}
                          </button>
                        )}
                        {!tx.is_reversed && currentUser.role === 'owner' && (
                          <button
                            onClick={() => onRequestReversal(tx)}
                            className="px-2 py-0.5 rounded text-[10px] font-bold text-rose-700 hover:bg-rose-50 border border-rose-200 cursor-pointer"
                            title="Undo / Reverse this payment"
                          >
                            {t('undo', 'Undo')}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: CHIT-SPECIFIC CASHBOOK */}
      {activeTab === 'cashbook' && (
        <div className="space-y-4">
          {/* Cashbook Header & Accounts Summary */}
          <div className="bg-white border border-neutral-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-[#111111]">
                Chit Isolated Cashbook — {chit.scheme_code}
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Strict segregation: Cash on hand does not mix with digital UPI accounts
              </p>
            </div>

            <div className="flex items-center space-x-2">
              <button
                onClick={downloadCashbookPdf}
                className="px-3 py-1.5 bg-white hover:bg-neutral-50 border border-neutral-300 text-[#111111] rounded-lg text-xs font-semibold flex items-center space-x-1"
              >
                <Download className="w-3.5 h-3.5 text-neutral-600" />
                <span>Download PDF</span>
              </button>
              <button
                onClick={() => onRecordCashbookEntry(chit.id)}
                className="px-3.5 py-1.5 bg-[#111111] hover:bg-[#262626] text-white rounded-lg text-xs font-semibold flex items-center space-x-1 shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Record Payout / Expense</span>
              </button>
            </div>
          </div>

          {/* Running balances summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-neutral-200 rounded-xl p-4">
              <div className="flex items-center space-x-2 text-neutral-500 text-xs font-semibold">
                <Banknote className="w-4 h-4 text-[#111111]" />
                <span>Physical Cash on Hand</span>
              </div>
              <span className="text-xl font-bold text-[#111111] mt-1 block">
                {formatCurrency(metrics.net_scheme_cash_in_hand)}
              </span>
              <span className="text-[10px] text-neutral-500">Available after payouts &amp; expenses</span>
            </div>

            <div className="bg-white border border-neutral-200 rounded-xl p-4">
              <div className="flex items-center space-x-2 text-neutral-500 text-xs font-semibold">
                <Smartphone className="w-4 h-4 text-[#111111]" />
                <span>UPI / Bank Ledger Balance</span>
              </div>
              <span className="text-xl font-bold text-[#111111] mt-1 block">
                {formatCurrency(metrics.net_scheme_upi_balance)}
              </span>
              <span className="text-[10px] text-neutral-500">Available after bank payouts &amp; expenses</span>
            </div>

            <div className="bg-white border border-neutral-200 rounded-xl p-4">
              <div className="flex items-center space-x-2 text-neutral-500 text-xs font-semibold">
                <IndianRupee className="w-4 h-4 text-[#111111]" />
                <span>Net Scheme Balance</span>
              </div>
              <span className="text-xl font-bold text-[#111111] mt-1 block">
                {formatCurrency(metrics.net_scheme_cash_in_hand + metrics.net_scheme_upi_balance)}
              </span>
              <span className="text-[10px] text-neutral-500">Consolidated available liquidity</span>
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
                    <th className="px-4 py-3">Entry Type</th>
                    <th className="px-4 py-3">Method</th>
                    <th className="px-4 py-3 text-right">Money In</th>
                    <th className="px-4 py-3 text-right">Money Out</th>
                    <th className="px-4 py-3 text-right">Cash Bal</th>
                    <th className="px-4 py-3 text-right">UPI Bal</th>
                    <th className="px-4 py-3 text-right">Net Bal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-neutral-800">
                  {cashbookRecords.map((r) => (
                    <tr
                      key={r.id}
                      className={`hover:bg-neutral-50/80 transition-colors ${r.is_reversed ? 'opacity-50' : ''}`}
                    >
                      <td className="px-4 py-3 text-neutral-600">{formatDisplayDate(r.date)}</td>
                      <td className="px-4 py-3 font-medium text-neutral-800">{chit.name}</td>
                      <td className="px-4 py-3 font-semibold text-[#111111]">{r.party_name}</td>
                      <td className="px-4 py-3 uppercase text-[10px] font-bold text-neutral-700">{r.entry_type}</td>
                      <td className="px-4 py-3 text-[10px] font-medium text-neutral-600">{formatPaymentMethod(r.payment_method)}</td>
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
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: SCHEDULE AND MATURITY */}
      {activeTab === 'schedule' && (
        <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden shadow-xs">
          <div className="p-4 border-b border-neutral-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-[#111111]">
                Monthly Installment Schedule & Maturity Timeline
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Calendar-month arithmetic schedule ending on {formatDisplayDate(chit.planned_maturity_date)}
              </p>
            </div>
            <span className="px-2.5 py-1 bg-neutral-100 text-neutral-800 rounded-md text-xs font-semibold">
              Due on {formatOrdinalDay(chit.due_day)} of every month
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-600 font-semibold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="px-4 py-3">Installment #</th>
                  <th className="px-4 py-3">Due Date</th>
                  <th className="px-4 py-3 text-right">Per Member</th>
                  <th className="px-4 py-3 text-right">Expected Pool</th>
                  <th className="px-4 py-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-neutral-800">
                {schedule.map((inst) => (
                  <tr key={inst.id} className="hover:bg-neutral-50/80 transition-colors">
                    <td className="px-4 py-3 font-semibold text-[#111111]">
                      Month {inst.installment_no}
                    </td>
                    <td className="px-4 py-3 font-mono text-neutral-600">
                      {formatDisplayDate(inst.due_date)}
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-neutral-800">
                      {formatCurrency(inst.expected_per_member)}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-[#111111]">
                      {formatCurrency(inst.expected_total_pool)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        inst.status === 'overdue'
                          ? 'bg-neutral-200 text-neutral-800'
                          : inst.status === 'due'
                          ? 'bg-neutral-900 text-white'
                          : 'bg-neutral-100 text-neutral-600'
                      }`}>
                        {inst.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Remove Member Confirmation Modal */}
      {removeModalMembership && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-xl border border-neutral-200 p-6 max-w-md w-full shadow-2xl">
            <h3 className="text-base font-bold text-[#111111]">
              Remove Seat #{removeModalMembership.seat_number} from Chit
            </h3>
            <p className="text-xs text-neutral-600 mt-2">
              This removes the member from the active chit roster. Their member profile and all past transactions, ledgers, and cashbook records remain available in history.
            </p>
            <div className="mt-4">
              <label className="block text-xs font-semibold text-[#111111] mb-1">
                Reason for Removal *
              </label>
              <textarea
                rows={2}
                required
                value={removeReason}
                onChange={(e) => setRemoveReason(e.target.value)}
                placeholder="e.g. Subscriber requested premature exit; surrendered seat"
                className="w-full text-xs bg-white border border-neutral-300 rounded-lg p-2 text-[#111111] focus:ring-1 focus:ring-neutral-900 focus:outline-none"
              />
            </div>
            <div className="mt-4 flex justify-end space-x-2">
              <button
                onClick={() => setRemoveModalMembership(null)}
                className="px-3.5 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                disabled={!removeReason.trim()}
                onClick={handleConfirmRemove}
                className="px-4 py-1.5 text-xs font-semibold bg-[#111111] hover:bg-[#262626] disabled:bg-neutral-300 text-white rounded-lg"
              >
                Remove from Chit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Chit Shuffle Winner Modal */}
      {shuffleModalRow && shuffleModalRow.member && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-xl border border-neutral-200 p-6 max-w-lg w-full shadow-2xl space-y-4">
            <div className="flex items-center space-x-3 pb-3 border-b border-neutral-200">
              <div className="p-2.5 bg-amber-500 text-white rounded-xl shadow-xs">
                <Trophy className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#111111]">
                  Mark Chit Shuffling Winner
                </h3>
                <p className="text-xs text-neutral-500">
                  {shuffleModalRow.member.full_name} • Seat #{shuffleModalRow.membership.seat_number} • {chit.name}
                </p>
              </div>
            </div>

            <div className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Shuffling Round / Month *
                  </label>
                  <select
                    value={shuffleMonthNumber}
                    onChange={(e) => setShuffleMonthNumber(Number(e.target.value))}
                    className="w-full text-xs font-semibold bg-white border border-neutral-300 rounded-lg px-3 py-2 text-[#111111] focus:ring-1 focus:ring-neutral-900 focus:outline-none"
                  >
                    {Array.from({ length: chit.duration_months }, (_, i) => i + 1).map((m) => (
                      <option key={m} value={m}>
                        Month #{m}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Shuffled Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={shuffleDate}
                    onChange={(e) => setShuffleDate(e.target.value)}
                    className="w-full text-xs bg-white border border-neutral-300 rounded-lg px-3 py-2 text-[#111111] focus:ring-1 focus:ring-neutral-900 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Shuffled Amount *
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  inputMode="decimal"
                  value={shuffleAmount}
                  onChange={(event) => setShuffleAmount(event.target.value)}
                  placeholder="50000"
                  className="w-full text-xs bg-white border border-neutral-300 rounded-lg px-3 py-2 text-[#111111] focus:ring-1 focus:ring-neutral-900 focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-neutral-500">
                  Pre-calculated from this chit&apos;s monthly installment × total seats. You can adjust it for the actual auction payout.
                </p>
              </div>

              {/* WhatsApp Message Preview Box */}
              <div className="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-2">
                <div className="flex items-center space-x-2 text-emerald-800 font-bold text-xs">
                  <Smartphone className="w-4 h-4 text-emerald-600" />
                  <span>WhatsApp message draft:</span>
                </div>
                <div className="p-3 bg-white rounded-lg border border-emerald-200 font-sans text-xs text-neutral-800 leading-relaxed shadow-2xs font-medium">
                  "{getWinnerWhatsAppMessage()}"
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-emerald-200/60">
                  <p className="text-[11px] text-emerald-800">
                    Recipient Mobile: <span className="font-mono font-bold text-emerald-950">{shuffleModalRow.member.phone}</span>
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      const msg = getWinnerWhatsAppMessage();
                      openWhatsAppDirect(shuffleModalRow.member!.phone, msg);
                    }}
                    className="px-2.5 py-1 text-[11px] font-bold bg-emerald-700 hover:bg-emerald-800 text-white rounded-md flex items-center space-x-1 shadow-2xs transition-colors cursor-pointer"
                    title="Open WhatsApp Web or App directly with winner message"
                  >
                    <Send className="w-3 h-3" />
                    <span>Open WhatsApp Draft</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Modal Action Buttons: Separate Mark & WhatsApp Sharing */}
            <div className="pt-3 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100">
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => setShuffleModalRow(null)}
                  className="px-3.5 py-2 text-xs font-semibold text-neutral-600 hover:bg-neutral-100 rounded-lg transition-colors cursor-pointer"
                >
                  {t('cancel', 'Cancel')}
                </button>
                {shuffleWinnerMap.has(shuffleModalRow.membership.id) && (
                  <button
                    type="button"
                    onClick={() => handleUndoShuffleForMembership(shuffleModalRow.membership.id, shuffleModalRow.member!.full_name)}
                    className="px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 border border-rose-300 rounded-lg flex items-center space-x-1.5 transition-colors cursor-pointer"
                    title="Undo this winner mark if marked mistakenly"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-rose-600" />
                    <span>{t('undo_remove_mark', 'Undo / Remove Winner Mark')}</span>
                  </button>
                )}
              </div>

              <div className="flex items-center space-x-2">
                {/* 1. SEPARATE BUTTON: Mark / Update Record Only */}
                <button
                  type="button"
                  onClick={handleSaveShuffleOnly}
                  className="px-3.5 py-2 text-xs font-bold bg-white border border-neutral-300 hover:border-neutral-900 text-neutral-900 rounded-lg flex items-center space-x-1.5 transition-colors shadow-2xs cursor-pointer"
                  title="Mark or update this member as winner in the register without opening WhatsApp"
                >
                  <Trophy className="w-3.5 h-3.5 text-amber-500" />
                  <span>
                    {shuffleWinnerMap.has(shuffleModalRow.membership.id)
                      ? t('update_mark_only', 'Update Mark Only')
                      : t('mark_as_shuffled', 'Mark as Shuffled')}
                  </span>
                </button>

                {/* 2. SEPARATE BUTTON: WhatsApp Sharing */}
                <button
                  type="button"
                  onClick={handleSaveAndShareWhatsApp}
                  className="px-4 py-2 text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg flex items-center space-x-1.5 transition-colors shadow-sm cursor-pointer"
                  title="Mark as winner and immediately share the winner notification via WhatsApp"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Save & Open WhatsApp</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

