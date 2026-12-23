export type CurrencySymbol = '$' | '€' | '£' | '¥' | 'C$' | 'A$';

export const CURRENCY_OPTIONS: { symbol: CurrencySymbol; label: string }[] = [
  { symbol: '$', label: 'USD ($)' },
  { symbol: '€', label: 'EUR (€)' },
  { symbol: '£', label: 'GBP (£)' },
  { symbol: '¥', label: 'JPY (¥)' },
  { symbol: 'C$', label: 'CAD (C$)' },
  { symbol: 'A$', label: 'AUD (A$)' },
];

export type GroupCategory = 'Trip' | 'Dining' | 'Home' | 'Groceries' | 'Event' | 'Other';

export const GROUP_CATEGORIES: GroupCategory[] = [
  'Trip',
  'Dining',
  'Home',
  'Groceries',
  'Event',
  'Other',
];

export type DefaultTipPreset = number;
export const SETTINGS_TIP_PRESETS = [0, 10, 12, 15, 18] as const;
export const SPLIT_TIP_PRESETS = [0, 10, 12, 15, 18] as const;

export interface AvatarColorToken {
  name: string;
  bg: string;
  text: string;
  softBg: string;
  softBorder: string;
  chipBg: string;
  chipText: string;
  dot: string;
}

// 8 distinct, cheerful accent colors cycling deterministically across participants & members
export const AVATAR_PALETTE: AvatarColorToken[] = [
  {
    name: 'Emerald',
    bg: 'bg-emerald-600',
    text: 'text-white',
    softBg: 'bg-emerald-50/90 dark:bg-emerald-950/40',
    softBorder: 'border-emerald-300 dark:border-emerald-700',
    chipBg: 'bg-emerald-100 dark:bg-emerald-900/60',
    chipText: 'text-emerald-800 dark:text-emerald-200',
    dot: 'bg-emerald-500',
  },
  {
    name: 'Blue',
    bg: 'bg-blue-600',
    text: 'text-white',
    softBg: 'bg-blue-50/90 dark:bg-blue-950/40',
    softBorder: 'border-blue-300 dark:border-blue-700',
    chipBg: 'bg-blue-100 dark:bg-blue-900/60',
    chipText: 'text-blue-800 dark:text-blue-200',
    dot: 'bg-blue-500',
  },
  {
    name: 'Coral',
    bg: 'bg-[#E85D4A]',
    text: 'text-white',
    softBg: 'bg-rose-50/90 dark:bg-rose-950/40',
    softBorder: 'border-rose-300 dark:border-rose-700',
    chipBg: 'bg-rose-100 dark:bg-rose-900/60',
    chipText: 'text-rose-800 dark:text-rose-200',
    dot: 'bg-[#E85D4A]',
  },
  {
    name: 'Amber',
    bg: 'bg-amber-500',
    text: 'text-white',
    softBg: 'bg-amber-50/90 dark:bg-amber-950/40',
    softBorder: 'border-amber-300 dark:border-amber-700',
    chipBg: 'bg-amber-100 dark:bg-amber-900/60',
    chipText: 'text-amber-900 dark:text-amber-200',
    dot: 'bg-amber-500',
  },
  {
    name: 'Violet',
    bg: 'bg-violet-600',
    text: 'text-white',
    softBg: 'bg-violet-50/90 dark:bg-violet-950/40',
    softBorder: 'border-violet-300 dark:border-violet-700',
    chipBg: 'bg-violet-100 dark:bg-violet-900/60',
    chipText: 'text-violet-800 dark:text-violet-200',
    dot: 'bg-violet-500',
  },
  {
    name: 'Teal',
    bg: 'bg-teal-600',
    text: 'text-white',
    softBg: 'bg-teal-50/90 dark:bg-teal-950/40',
    softBorder: 'border-teal-300 dark:border-teal-700',
    chipBg: 'bg-teal-100 dark:bg-teal-900/60',
    chipText: 'text-teal-800 dark:text-teal-200',
    dot: 'bg-teal-500',
  },
  {
    name: 'Pink',
    bg: 'bg-pink-600',
    text: 'text-white',
    softBg: 'bg-pink-50/90 dark:bg-pink-950/40',
    softBorder: 'border-pink-300 dark:border-pink-700',
    chipBg: 'bg-pink-100 dark:bg-pink-900/60',
    chipText: 'text-pink-800 dark:text-pink-200',
    dot: 'bg-pink-500',
  },
  {
    name: 'Indigo',
    bg: 'bg-indigo-600',
    text: 'text-white',
    softBg: 'bg-indigo-50/90 dark:bg-indigo-950/40',
    softBorder: 'border-indigo-300 dark:border-indigo-700',
    chipBg: 'bg-indigo-100 dark:bg-indigo-900/60',
    chipText: 'text-indigo-800 dark:text-indigo-200',
    dot: 'bg-indigo-500',
  },
];

export function getAvatarColor(colorIndex: number): AvatarColorToken {
  const safeIdx = Math.abs(Math.floor(colorIndex || 0)) % AVATAR_PALETTE.length;
  return AVATAR_PALETTE[safeIdx];
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  darkMode: boolean;
  billDisplayName: string;
  defaultCurrency: CurrencySymbol;
  defaultTipPercent: DefaultTipPreset;
  eTransferEmail: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SplitParticipant {
  id: string;
  name: string;
  colorIndex: number;
  linkedMemberId: string;
}

export interface ReceiptItem {
  id: string;
  name: string;
  quantity: number;
  unitPriceCents: number;
  claimedBy: string[];
}

export interface ReceiptSplit {
  id: string;
  ownerUid: string;
  title: string;
  currency: CurrencySymbol;
  status: 'open' | 'settled';
  settledParticipantIds?: string[];
  participants: SplitParticipant[];
  items: ReceiptItem[];
  taxCents: number;
  tipCents: number;
  feesCents?: number;
  tipPercent: number; // -1 for manual dollar tip, 0..100 (up to 2 decimals) for percentage
  paidById: string;
  totalCents: number;
  groupId: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface GroupMember {
  id: string;
  name: string;
  uid: string; // empty string for manual non-account member
  colorIndex: number;
  eTransferEmail?: string;
}

export interface ExpenseGroup {
  id: string;
  name: string;
  category: GroupCategory;
  currency: CurrencySymbol;
  ownerUid: string;
  memberUids: string[];
  members: GroupMember[];
  inviteCode: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type ExpenseSplitMode = 'equal' | 'exact' | 'percent' | 'itemized' | 'settlement';

export interface GroupExpense {
  id: string;
  groupId: string;
  description: string;
  amountCents: number;
  paidByMemberId: string;
  isSettlement: boolean;
  splitMode: ExpenseSplitMode;
  shares: Record<string, number>;
  createdByUid: string;
  linkedSplitId: string;
  createdAtMs: number;
}

export interface PersonSplitBreakdown {
  participant: SplitParticipant;
  itemCount: number;
  itemsSubtotalCents: number;
  taxCents: number;
  tipCents: number;
  feesCents: number;
  totalCents: number;
  isPayer: boolean;
}

export interface SplitCalculationResult {
  itemsSubtotalCents: number;
  assignedSubtotalCents: number;
  unassignedCount: number;
  unassignedCents: number;
  taxCents: number;
  tipCents: number;
  feesCents: number;
  grandTotalCents: number;
  perPerson: PersonSplitBreakdown[];
}

export interface MemberBalance {
  member: GroupMember;
  netCents: number; // positive = gets back, negative = owes, 0 = settled
}

export interface SettlementTransfer {
  from: GroupMember;
  to: GroupMember;
  amountCents: number;
}

export type AppRoute =
  | { view: 'home' }
  | { view: 'groups' }
  | {
      view: 'group-detail';
      groupId: string;
      highlightExpenseId?: string;
      highlightSplitId?: string;
      fromHome?: boolean;
    }
  | {
      view: 'quick-split';
      splitId?: string;
      autoScan?: boolean;
      preselectedGroupId?: string;
      initialEntryMode?: 'itemized' | 'quick';
      initialViewMode?: 'view' | 'edit';
      editingGroupExpense?: GroupExpense;
    }
  | { view: 'settings' };

export type MainNavTab = 'home' | 'groups' | 'settings';

export function getActiveMainTab(route: AppRoute): MainNavTab {
  if (
    route.view === 'groups' ||
    route.view === 'group-detail' ||
    (route.view === 'quick-split' && Boolean(route.preselectedGroupId))
  ) {
    return 'groups';
  }
  if (route.view === 'settings') {
    return 'settings';
  }
  return 'home';
}
