export type PeriodMode =
  | 'all'
  | 'today'
  | 'yesterday'
  | 'current_month'
  | 'previous_month'
  | 'month'
  | 'year'
  | 'months'
  | 'custom';

export interface TransactionPeriod {
  mode: PeriodMode;
  month: string;
  year: string;
  startMonth: string;
  endMonth: string;
  startDate: string;
  endDate: string;
}

export interface DateBounds {
  startDate?: string;
  endDate?: string;
  label: string;
}

export function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getDateBounds(period: TransactionPeriod, today = new Date()): DateBounds {
  const todayValue = toDateInputValue(today);
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const yesterdayValue = toDateInputValue(yesterday);
  const currentMonth = todayValue.slice(0, 7);
  const previousMonthDate = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const previousMonth = `${previousMonthDate.getFullYear()}-${String(previousMonthDate.getMonth() + 1).padStart(2, '0')}`;

  if (period.mode === 'today') return { startDate: todayValue, endDate: todayValue, label: 'Today' };
  if (period.mode === 'yesterday') return { startDate: yesterdayValue, endDate: yesterdayValue, label: 'Yesterday' };
  if (period.mode === 'current_month') {
    return { startDate: `${currentMonth}-01`, endDate: todayValue, label: currentMonth };
  }
  if (period.mode === 'previous_month') {
    const lastDay = new Date(previousMonthDate.getFullYear(), previousMonthDate.getMonth() + 1, 0).getDate();
    return { startDate: `${previousMonth}-01`, endDate: `${previousMonth}-${lastDay}`, label: previousMonth };
  }
  if (period.mode === 'month') {
    return { startDate: `${period.month}-01`, endDate: `${period.month}-31`, label: period.month };
  }
  if (period.mode === 'year') {
    return { startDate: `${period.year}-01-01`, endDate: `${period.year}-12-31`, label: period.year };
  }
  if (period.mode === 'months') {
    const startMonth = period.startMonth || currentMonth;
    const endMonth = period.endMonth || startMonth;
    const endDate = new Date(Number(endMonth.slice(0, 4)), Number(endMonth.slice(5, 7)), 0).getDate();
    return {
      startDate: `${startMonth}-01`,
      endDate: `${endMonth}-${endDate}`,
      label: `${startMonth} to ${endMonth}`,
    };
  }
  if (period.mode === 'custom') {
    return {
      startDate: period.startDate || undefined,
      endDate: period.endDate || undefined,
      label: period.startDate && period.endDate ? `${period.startDate} to ${period.endDate}` : 'Custom range',
    };
  }
  return { label: 'All time' };
}

export function isDateInBounds(date: string, bounds: DateBounds): boolean {
  if (bounds.startDate && date < bounds.startDate) return false;
  if (bounds.endDate && date > bounds.endDate) return false;
  return true;
}

export function getMonthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}
