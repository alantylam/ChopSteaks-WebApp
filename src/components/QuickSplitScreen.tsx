import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  Circle,
  Edit3,
  Loader2,
  Plus,
  Save,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  CURRENCY_OPTIONS,
  getAvatarColor,
  SPLIT_TIP_PRESETS,
  type CurrencySymbol,
  type ExpenseGroup,
  type GroupExpense,
  type ReceiptItem,
  type ReceiptSplit,
  type SplitParticipant,
  type UserProfile,
} from '../types/chopsteaks';
import {
  buildItemizedGroupShares,
  buildQuickGroupExpenseShares,
  centsToInputString,
  computeExactAllocation,
  computePercentAllocation,
  computeSplitBreakdown,
  computeSplitSettlementSummary,
  deriveQuickExpenseEditState,
  formatCents,
  formatSplitShareText,
  formatTipPercent,
  generateId,
  hashToColorIndex,
  isCurrentUserParticipant,
  normalizeTipPercent,
  parseCurrencyToCents,
  parseTipPercentInput,
  resolveGroupMemberPayerId,
  sanitizeSettledParticipantIds,
  splitEvenly,
  toggleParticipantSettlement,
} from '../lib/math';
import { scanReceiptImage } from '../lib/receiptScanner';
import {
  addGroupExpense,
  deleteGroupExpense,
  deleteReceiptSplit,
  saveReceiptSplit,
  updateGroupExpense,
  updateSplitSettlement,
} from '../lib/firestoreService';
import { AvatarBadge } from './AvatarBadge';
import { APPLE_SPRING, AppleModal } from './MotionPrimitives';

interface QuickSplitScreenProps {
  profile: UserProfile;
  existingSplit?: ReceiptSplit;
  editingGroupExpense?: GroupExpense;
  groups: ExpenseGroup[];
  autoScan?: boolean;
  preselectedGroupId?: string;
  initialEntryMode?: 'itemized' | 'quick';
  initialViewMode?: 'view' | 'edit';
  onBack: () => void;
  onSaved: (splitId: string, postedGroupId?: string) => void;
  onDeleted?: (deletedTitle: string, groupId?: string) => void;
  onToast: (message: string) => void;
}

export function QuickSplitScreen({
  profile,
  existingSplit,
  editingGroupExpense,
  groups,
  autoScan,
  preselectedGroupId,
  initialEntryMode,
  initialViewMode,
  onBack,
  onSaved,
  onDeleted,
  onToast,
}: QuickSplitScreenProps) {
  const isEditingGroupExpense = Boolean(editingGroupExpense);
  const isEditing = Boolean(existingSplit || editingGroupExpense);
  const canDelete = Boolean(
    editingGroupExpense || (existingSplit && existingSplit.ownerUid === profile.uid),
  );
  const [viewMode, setViewMode] = useState<'view' | 'edit'>(
    () => initialViewMode ?? (existingSplit && !editingGroupExpense ? 'view' : 'edit'),
  );

  // Initialize from existing split, preselected group, or user defaults
  const initialGroup = useMemo(() => {
    const gid = existingSplit?.groupId || editingGroupExpense?.groupId || preselectedGroupId || '';
    return groups.find((g) => g.id === gid) || null;
  }, [existingSplit?.groupId, editingGroupExpense?.groupId, preselectedGroupId, groups]);

  const initialQuickEdit = useMemo(() => {
    if (!editingGroupExpense || existingSplit || !initialGroup) return null;
    return deriveQuickExpenseEditState(editingGroupExpense, initialGroup.members);
  }, [editingGroupExpense, existingSplit, initialGroup]);

  const [title, setTitle] = useState(
    existingSplit?.title || editingGroupExpense?.description || '',
  );
  const [currency, setCurrency] = useState<CurrencySymbol>(
    existingSplit?.currency || initialGroup?.currency || profile.defaultCurrency || '$',
  );
  const [splitStatus, setSplitStatus] = useState<'open' | 'settled'>(
    existingSplit?.status || 'open',
  );
  const [settledParticipantIds, setSettledParticipantIds] = useState<string[]>(
    () => existingSplit?.settledParticipantIds || [],
  );
  const [updatingSettlementId, setUpdatingSettlementId] = useState<string | null>(null);

  const [participants, setParticipants] = useState<SplitParticipant[]>(() => {
    if (existingSplit && existingSplit.participants.length > 0) {
      return existingSplit.participants;
    }
    if (initialGroup && initialGroup.members.length > 0) {
      return initialGroup.members.slice(0, 20).map((m) => ({
        id: m.id,
        name: m.name,
        colorIndex: m.colorIndex,
        linkedMemberId: m.id,
      }));
    }
    const myId = `u_${profile.uid.slice(0, 14)}`;
    return [
      {
        id: myId,
        name: profile.billDisplayName || profile.displayName.split(' ')[0] || 'Me',
        colorIndex: hashToColorIndex(profile.uid),
        linkedMemberId: '',
      },
      {
        id: generateId('p'),
        name: 'Friend 1',
        colorIndex: (hashToColorIndex(profile.uid) + 1) % 8,
        linkedMemberId: '',
      },
    ];
  });

  const [items, setItems] = useState<ReceiptItem[]>(existingSplit?.items || []);
  const [taxInput, setTaxInput] = useState(
    existingSplit ? centsToInputString(existingSplit.taxCents) : '',
  );
  const [feesInput, setFeesInput] = useState(
    existingSplit?.feesCents ? centsToInputString(existingSplit.feesCents) : '',
  );
  const initialTipPercent = existingSplit
    ? existingSplit.tipPercent
    : normalizeTipPercent(profile.defaultTipPercent);
  const [tipPercent, setTipPercent] = useState<number>(initialTipPercent);
  const [customTipInput, setCustomTipInput] = useState<string>(() => {
    if (
      initialTipPercent >= 0 &&
      !(SPLIT_TIP_PRESETS as readonly number[]).includes(initialTipPercent)
    ) {
      return formatTipPercent(initialTipPercent);
    }
    return '';
  });
  const [manualTipInput, setManualTipInput] = useState(
    existingSplit && existingSplit.tipPercent === -1
      ? centsToInputString(existingSplit.tipCents)
      : '',
  );
  const parsedCustomTip = useMemo(() => parseTipPercentInput(customTipInput), [customTipInput]);
  const isCustomTipInvalid = parsedCustomTip.status === 'invalid';

  const [paidById, setPaidById] = useState<string>(() => {
    if (existingSplit?.paidById) return existingSplit.paidById;
    if (editingGroupExpense?.paidByMemberId) return editingGroupExpense.paidByMemberId;
    if (initialGroup) {
      const me = initialGroup.members.find((m) => m.uid === profile.uid);
      if (me) return me.id;
      return initialGroup.members[0]?.id || '';
    }
    return `u_${profile.uid.slice(0, 14)}`;
  });

  const [selectedGroupId, setSelectedGroupId] = useState<string>(
    existingSplit?.groupId || editingGroupExpense?.groupId || preselectedGroupId || '',
  );

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) || null,
    [groups, selectedGroupId],
  );

  const [entryMode, setEntryMode] = useState<'itemized' | 'quick'>(() => {
    if (existingSplit) return 'itemized';
    if (editingGroupExpense && initialGroup) return 'quick';
    return initialEntryMode === 'quick' && !isEditing && Boolean(initialGroup)
      ? 'quick'
      : 'itemized';
  });
  const [quickAmountInput, setQuickAmountInput] = useState(() =>
    editingGroupExpense && !existingSplit
      ? centsToInputString(editingGroupExpense.amountCents)
      : '',
  );
  const [quickSplitMode, setQuickSplitMode] = useState<'equal' | 'exact' | 'percent'>(
    () => initialQuickEdit?.splitMode ?? 'equal',
  );
  const [quickIncludedIds, setQuickIncludedIds] = useState<string[]>(() =>
    initialQuickEdit?.includedIds ?? (initialGroup ? initialGroup.members.map((m) => m.id) : []),
  );
  const [quickExactInputs, setQuickExactInputs] = useState<Record<string, string>>(
    () => initialQuickEdit?.exactInputs ?? {},
  );
  const [quickPercentInputs, setQuickPercentInputs] = useState<Record<string, string>>(() => {
    if (initialQuickEdit) return initialQuickEdit.percentInputs;
    const initPct: Record<string, string> = {};
    if (initialGroup && initialGroup.members.length > 0) {
      const evenPct = (100 / initialGroup.members.length).toFixed(1);
      initialGroup.members.forEach((m) => {
        initPct[m.id] = evenPct;
      });
    }
    return initPct;
  });

  // Active claiming chip: 'everyone' or participant.id
  const [activeClaimer, setActiveClaimer] = useState<string>('everyone');

  // Add person inline input
  const [addingPerson, setAddingPerson] = useState(false);
  const [newPersonName, setNewPersonName] = useState('');

  // Quick-add line item form
  const [newItemName, setNewItemName] = useState('');
  const [newItemPrice, setNewItemPrice] = useState('');
  const [newItemQty, setNewItemQty] = useState('1');

  // Inline edit item state
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editItemName, setEditItemName] = useState('');
  const [editItemPrice, setEditItemPrice] = useState('');
  const [editItemQty, setEditItemQty] = useState('1');

  // Scanner state
  const [scanning, setScanning] = useState(false);
  const [scanSuccess, setScanSuccess] = useState<string | null>(null);
  const [scanWarning, setScanWarning] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const uploadInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const scanSectionRef = useRef<HTMLDivElement>(null);
  const autoScanTriggeredRef = useRef(false);

  useEffect(() => {
    if (autoScan && !autoScanTriggeredRef.current) {
      autoScanTriggeredRef.current = true;
      scanSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [autoScan]);

  // Derived cents
  const itemsSubtotalCents = useMemo(
    () =>
      items.reduce(
        (sum, it) => sum + Math.round(it.unitPriceCents * Math.max(1, it.quantity)),
        0,
      ),
    [items],
  );

  const taxCents = useMemo(() => parseCurrencyToCents(taxInput), [taxInput]);
  const feesCents = useMemo(() => parseCurrencyToCents(feesInput), [feesInput]);

  // Auto-recalculate tip when a preset percentage is active
  const tipCents = useMemo(() => {
    if (tipPercent >= 0) {
      return Math.round((itemsSubtotalCents * tipPercent) / 100);
    }
    return parseCurrencyToCents(manualTipInput);
  }, [tipPercent, itemsSubtotalCents, manualTipInput]);

  useEffect(() => {
    if (viewMode === 'view' && existingSplit) {
      setSplitStatus(existingSplit.status);
      setSettledParticipantIds(existingSplit.settledParticipantIds || []);
    }
  }, [viewMode, existingSplit?.id, existingSplit?.status, existingSplit?.settledParticipantIds]);

  const calc = useMemo(
    () =>
      computeSplitBreakdown({
        participants,
        items,
        taxCents,
        tipCents,
        feesCents,
        paidById,
      }),
    [participants, items, taxCents, tipCents, feesCents, paidById],
  );

  const settlementSummary = useMemo(
    () =>
      computeSplitSettlementSummary({
        participants,
        paidById,
        status: splitStatus,
        settledParticipantIds,
        calc,
      }),
    [participants, paidById, splitStatus, settledParticipantIds, calc],
  );

  const personTotalsMap = useMemo(() => {
    const map = new Map<string, number>();
    calc.perPerson.forEach((row) => map.set(row.participant.id, row.totalCents));
    return map;
  }, [calc.perPerson]);

  // Handle selecting a Post-to-Group option on new bills
  const handleSelectPostGroup = (groupId: string) => {
    setSelectedGroupId(groupId);
    setSaveError(null);
    if (!groupId) {
      setEntryMode('itemized');
      setQuickIncludedIds([]);
      setQuickExactInputs({});
      setQuickPercentInputs({});
      return;
    }
    const grp = groups.find((g) => g.id === groupId);
    if (!grp) return;
    setCurrency(grp.currency);
    const imported: SplitParticipant[] = grp.members.slice(0, 20).map((m) => ({
      id: m.id,
      name: m.name,
      colorIndex: m.colorIndex,
      linkedMemberId: m.id,
    }));
    setParticipants(imported);
    const me = grp.members.find((m) => m.uid === profile.uid);
    setPaidById(me?.id || imported[0]?.id || '');
    setActiveClaimer('everyone');
    // Sync Quick Total state for the newly selected group
    const allIds = grp.members.map((m) => m.id);
    setQuickIncludedIds(allIds);
    setQuickExactInputs({});
    const evenPct = allIds.length > 0 ? (100 / allIds.length).toFixed(1) : '0';
    const initPct: Record<string, string> = {};
    allIds.forEach((id) => {
      initPct[id] = evenPct;
    });
    setQuickPercentInputs(initPct);
    // Clear stale participant IDs from existing item claims
    const validIds = new Set(imported.map((p) => p.id));
    setItems((prev) =>
      prev.map((it) => ({
        ...it,
        claimedBy: it.claimedBy.filter((pid) => validIds.has(pid)),
      })),
    );
    onToast(`Imported ${imported.length} members from ${grp.name}`);
  };

  // Receipt scanning handler
  const handleReceiptFile = async (file: File | null | undefined) => {
    if (!file) return;
    setScanError(null);
    setScanWarning(null);
    setScanSuccess(null);
    setScanning(true);
    try {
      const result = await scanReceiptImage(file);
      if (result.merchant && !title.trim()) {
        setTitle(result.merchant);
      }
      if (!selectedGroupId) {
        setCurrency(result.currency);
      }
      const scannedItems: ReceiptItem[] = result.items.map((it) => ({
        id: generateId('itm'),
        name: it.name,
        quantity: it.quantity,
        unitPriceCents: it.unitPriceCents,
        claimedBy: [],
      }));
      const scannedFeesCents = result.feesCents ?? 0;
      setItems((prev) => [...prev, ...scannedItems]);
      if (result.taxCents > 0) {
        setTaxInput(centsToInputString(result.taxCents));
      }
      if (scannedFeesCents > 0) {
        setFeesInput(centsToInputString(scannedFeesCents));
      }
      if (result.tipCents > 0) {
        setTipPercent(-1);
        setCustomTipInput('');
        setManualTipInput(centsToInputString(result.tipCents));
      }
      const notes: string[] = [];
      if ((result.discountTotalCents ?? 0) > 0) {
        notes.push(`${formatCents(result.discountTotalCents ?? 0, result.currency)} in discounts`);
      }
      if (scannedFeesCents > 0) {
        notes.push(`${formatCents(scannedFeesCents, result.currency)} in fees`);
      }
      const noteSuffix = notes.length > 0 ? ` (incl. ${notes.join(', ')})` : '';
      setScanSuccess(
        `Scanned ${result.items.length} item${result.items.length === 1 ? '' : 's'} from ${result.merchant}${noteSuffix}. Tap a person below, then tap items to claim.`,
      );
      if (result.warning) {
        setScanWarning(result.warning);
      }
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Failed to scan receipt.');
    } finally {
      setScanning(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleReceiptFile(file);
    }
  };

  // Participant management
  const handleAddPerson = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newPersonName.trim();
    if (!cleaned) return;
    if (participants.length >= 20) {
      onToast('Up to 20 people can join a receipt split.');
      return;
    }
    const next: SplitParticipant = {
      id: generateId('p'),
      name: cleaned.slice(0, 60),
      colorIndex: (participants.length + hashToColorIndex(cleaned)) % 8,
      linkedMemberId: '',
    };
    setParticipants((prev) => [...prev, next]);
    setActiveClaimer(next.id);
    setNewPersonName('');
    setAddingPerson(false);
  };

  const handleRemovePerson = (pid: string) => {
    const target = participants.find((p) => p.id === pid);
    if (target && isCurrentUserParticipant(target, profile.uid, selectedGroup?.members)) {
      onToast("You can't remove yourself from a split.");
      return;
    }
    if (participants.length <= 1) {
      onToast('At least one person is required.');
      return;
    }
    const nextList = participants.filter((p) => p.id !== pid);
    setParticipants(nextList);
    setItems((prev) =>
      prev.map((it) => ({
        ...it,
        claimedBy: it.claimedBy.filter((c) => c !== pid),
      })),
    );
    if (activeClaimer === pid) setActiveClaimer('everyone');
    if (paidById === pid) setPaidById(nextList[0]?.id || '');
  };

  const handleSplitAllEvenly = () => {
    if (items.length === 0) return;
    const allIds = participants.map((p) => p.id);
    setItems((prev) => prev.map((it) => ({ ...it, claimedBy: allIds })));
    onToast('All items split evenly across everyone.');
  };

  // 1-Tap item claiming toggle
  const handleToggleItemClaim = (itemId: string) => {
    if (editingItemId === itemId) return;
    const allIds = participants.map((p) => p.id);
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        if (activeClaimer === 'everyone') {
          const isAllClaimed =
            allIds.length > 0 && allIds.every((id) => it.claimedBy.includes(id));
          return { ...it, claimedBy: isAllClaimed ? [] : allIds };
        }
        const exists = it.claimedBy.includes(activeClaimer);
        return {
          ...it,
          claimedBy: exists
            ? it.claimedBy.filter((c) => c !== activeClaimer)
            : [...it.claimedBy, activeClaimer],
        };
      }),
    );
  };

  // Line item add / edit / delete
  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = newItemName.trim();
    const priceCents = parseCurrencyToCents(newItemPrice);
    const qty = Math.max(1, Math.min(99, Math.round(Number(newItemQty) || 1)));
    if (!cleanedName || priceCents <= 0) return;

    const initialClaim =
      activeClaimer === 'everyone'
        ? []
        : participants.some((p) => p.id === activeClaimer)
          ? [activeClaimer]
          : [];

    const created: ReceiptItem = {
      id: generateId('itm'),
      name: cleanedName.slice(0, 100),
      quantity: qty,
      unitPriceCents: priceCents,
      claimedBy: initialClaim,
    };
    setItems((prev) => [...prev, created]);
    setNewItemName('');
    setNewItemPrice('');
    setNewItemQty('1');
  };

  const startEditItem = (item: ReceiptItem) => {
    setEditingItemId(item.id);
    setEditItemName(item.name);
    setEditItemPrice(centsToInputString(item.unitPriceCents));
    setEditItemQty(String(item.quantity));
  };

  const saveEditItem = (itemId: string) => {
    const cleaned = editItemName.trim();
    const priceCents = parseCurrencyToCents(editItemPrice);
    const qty = Math.max(1, Math.min(99, Math.round(Number(editItemQty) || 1)));
    if (!cleaned || priceCents <= 0) return;
    setItems((prev) =>
      prev.map((it) =>
        it.id === itemId
          ? { ...it, name: cleaned.slice(0, 100), unitPriceCents: priceCents, quantity: qty }
          : it,
      ),
    );
    setEditingItemId(null);
  };

  const deleteItem = (itemId: string) => {
    setItems((prev) => prev.filter((it) => it.id !== itemId));
    if (editingItemId === itemId) setEditingItemId(null);
  };

  // Share breakdown
  const handleShareBreakdown = async () => {
    const payerParticipant = participants.find((p) => p.id === paidById);
    const activeGroup = selectedGroupId
      ? groups.find((g) => g.id === selectedGroupId)
      : undefined;
    const linkedMember =
      activeGroup && payerParticipant?.linkedMemberId
        ? activeGroup.members.find((m) => m.id === payerParticipant.linkedMemberId)
        : undefined;
    const payerETransferEmail =
      linkedMember?.eTransferEmail?.trim() ||
      (payerParticipant?.id === 'me' || linkedMember?.uid === profile.uid
        ? profile.eTransferEmail?.trim() || ''
        : '');

    const text = formatSplitShareText(
      { title: title.trim() || 'Receipt Split', currency, paidById },
      calc,
      { payerETransferEmail },
    );
    try {
      if (navigator.share) {
        await navigator.share({ title: title.trim() || 'ChopSteaks Split', text });
        return;
      }
    } catch {
      // User canceled or share unsupported -> fallback to clipboard
    }
    try {
      await navigator.clipboard.writeText(text);
      onToast('Breakdown copied to clipboard.');
    } catch {
      onToast('Could not copy automatically.');
    }
  };

  // Reset edit draft back to persisted existingSplit when cancelling from Edit to View
  const resetDraftToExistingSplit = () => {
    if (!existingSplit) return;
    setTitle(existingSplit.title || '');
    setCurrency(existingSplit.currency || profile.defaultCurrency || '$');
    setSplitStatus(existingSplit.status);
    setSettledParticipantIds(existingSplit.settledParticipantIds || []);
    setParticipants(existingSplit.participants);
    setItems(existingSplit.items);
    setTaxInput(centsToInputString(existingSplit.taxCents));
    setFeesInput(existingSplit.feesCents ? centsToInputString(existingSplit.feesCents) : '');
    setTipPercent(existingSplit.tipPercent);
    if (
      existingSplit.tipPercent >= 0 &&
      !(SPLIT_TIP_PRESETS as readonly number[]).includes(existingSplit.tipPercent)
    ) {
      setCustomTipInput(formatTipPercent(existingSplit.tipPercent));
    } else {
      setCustomTipInput('');
    }
    setManualTipInput(
      existingSplit.tipPercent === -1 ? centsToInputString(existingSplit.tipCents) : '',
    );
    setPaidById(existingSplit.paidById);
    setSelectedGroupId(existingSplit.groupId || '');
    setEditingItemId(null);
    setAddingPerson(false);
    setNewPersonName('');
    setSaveError(null);
  };

  // Toggle individual participant settlement (standalone Quick Splits only)
  const handleTogglePersonSettled = async (participantId: string) => {
    if (!existingSplit || selectedGroupId || updatingSettlementId) return;
    const participant = participants.find((p) => p.id === participantId);
    if (!participant || participantId === paidById) return;

    const prevIds = settledParticipantIds;
    const prevStatus = splitStatus;
    const { settledParticipantIds: nextIds, status: nextStatus } = toggleParticipantSettlement({
      participantId,
      currentSettledIds: settlementSummary.settledIds,
      owingIds: settlementSummary.owingIds,
      paidById,
    });
    const markedSettled = nextIds.includes(participantId);

    setSettledParticipantIds(nextIds);
    setSplitStatus(nextStatus);
    setUpdatingSettlementId(participantId);
    try {
      await updateSplitSettlement(existingSplit.id, nextIds, nextStatus);
      if (nextStatus === 'settled' && prevStatus === 'open') {
        onToast('All participants settled!');
      } else {
        onToast(
          markedSettled
            ? `Marked ${participant.name} as settled.`
            : `Marked ${participant.name} as unpaid.`,
        );
      }
    } catch (err) {
      setSettledParticipantIds(prevIds);
      setSplitStatus(prevStatus);
      onToast(err instanceof Error ? err.message : 'Could not update settlement status.');
    } finally {
      setUpdatingSettlementId(null);
    }
  };

  const handleToggleAllSettled = async () => {
    if (!existingSplit || selectedGroupId || updatingSettlementId) return;
    const prevIds = settledParticipantIds;
    const prevStatus = splitStatus;
    const nextAllSettled = !settlementSummary.allSettled;
    const nextIds = nextAllSettled ? settlementSummary.owingIds : [];
    const nextStatus: 'open' | 'settled' = nextAllSettled ? 'settled' : 'open';

    setSettledParticipantIds(nextIds);
    setSplitStatus(nextStatus);
    setUpdatingSettlementId('all');
    try {
      await updateSplitSettlement(existingSplit.id, nextIds, nextStatus);
      onToast(
        nextAllSettled
          ? `Marked "${title.trim() || existingSplit.title}" as settled.`
          : `Reopened "${title.trim() || existingSplit.title}".`,
      );
    } catch (err) {
      setSettledParticipantIds(prevIds);
      setSplitStatus(prevStatus);
      onToast(err instanceof Error ? err.message : 'Could not update settlement status.');
    } finally {
      setUpdatingSettlementId(null);
    }
  };

  // Save Split (and optionally log itemized breakdown to Group Ledger on new bills)
  const handleSave = async () => {
    setSaveError(null);
    if (items.length === 0) {
      setSaveError('Add at least one item before saving this split.');
      return;
    }
    if (isCustomTipInvalid) {
      setSaveError('Enter a valid custom tip percentage between 0% and 100%.');
      return;
    }
    if (isEditingGroupExpense && selectedGroupId && calc.grandTotalCents <= 0) {
      setSaveError('Total must be greater than zero to update the group expense.');
      return;
    }
    setSaving(true);
    try {
      const safeTitle = title.trim() || 'Quick Split';
      const cleanedSettledIds = sanitizeSettledParticipantIds(
        settledParticipantIds,
        participants,
        paidById,
      );
      const cleanedSettledSet = new Set(cleanedSettledIds);
      const owingIds = calc.perPerson
        .filter((r) => !r.isPayer && r.totalCents > 0)
        .map((r) => r.participant.id);
      const nextStatus: 'open' | 'settled' =
        !selectedGroupId && owingIds.length > 0
          ? owingIds.every((id) => cleanedSettledSet.has(id))
            ? 'settled'
            : 'open'
          : splitStatus;

      const splitId = await saveReceiptSplit({
        uid: existingSplit?.ownerUid || profile.uid,
        existingSplitId: existingSplit?.id,
        title: safeTitle,
        currency,
        status: nextStatus,
        settledParticipantIds: cleanedSettledIds,
        participants,
        items,
        taxCents,
        tipCents,
        feesCents,
        tipPercent,
        paidById,
        totalCents: calc.grandTotalCents,
        groupId: selectedGroupId,
      });

      // If posting a new split or editing a group-linked split, sync to the group ledger
      let postedGroupId: string | undefined;
      if (editingGroupExpense && selectedGroupId) {
        const targetGroup = groups.find((g) => g.id === selectedGroupId);
        if (targetGroup) {
          const { payerMemberId, shares } = buildItemizedGroupShares({
            calc,
            participants,
            paidById,
            groupMembers: targetGroup.members,
            currentUid: profile.uid,
          });
          if (payerMemberId) {
            await updateGroupExpense({
              groupId: targetGroup.id,
              expenseId: editingGroupExpense.id,
              description: `${safeTitle} (Itemized Receipt)`,
              amountCents: calc.grandTotalCents,
              paidByMemberId: payerMemberId,
              splitMode: 'itemized',
              shares,
            });
            postedGroupId = targetGroup.id;
          }
        }
      } else if (!isEditing && selectedGroupId && calc.grandTotalCents > 0) {
        const targetGroup = groups.find((g) => g.id === selectedGroupId);
        if (targetGroup) {
          const { payerMemberId, shares } = buildItemizedGroupShares({
            calc,
            participants,
            paidById,
            groupMembers: targetGroup.members,
            currentUid: profile.uid,
          });

          if (payerMemberId) {
            await addGroupExpense({
              groupId: targetGroup.id,
              description: `${safeTitle} (Itemized Receipt)`,
              amountCents: calc.grandTotalCents,
              paidByMemberId: payerMemberId,
              isSettlement: false,
              splitMode: 'itemized',
              shares,
              createdByUid: profile.uid,
              linkedSplitId: splitId,
            });
            postedGroupId = targetGroup.id;
          }
        }
      }

      onSaved(splitId, postedGroupId);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save split right now.');
    } finally {
      setSaving(false);
    }
  };

  // Live Quick Total calculations (for non-itemized group expenses)
  const quickTotalCents = useMemo(() => parseCurrencyToCents(quickAmountInput), [quickAmountInput]);

  const quickEqualSharePreview = useMemo(() => {
    const map: Record<string, number> = {};
    if (!selectedGroup || quickTotalCents <= 0) return map;
    const validIds = new Set(selectedGroup.members.map((m) => m.id));
    const validIncluded = quickIncludedIds.filter((id) => validIds.has(id));
    if (validIncluded.length === 0) return map;
    const shares = splitEvenly(quickTotalCents, validIncluded.length);
    validIncluded.forEach((id, idx) => {
      map[id] = shares[idx];
    });
    return map;
  }, [selectedGroup, quickIncludedIds, quickTotalCents]);

  const quickExactAllocation = useMemo(
    () =>
      selectedGroup
        ? computeExactAllocation(selectedGroup.members, quickExactInputs, quickTotalCents)
        : { map: {}, sum: 0, remaining: 0 },
    [selectedGroup, quickExactInputs, quickTotalCents],
  );

  const quickPercentAllocation = useMemo(
    () =>
      selectedGroup
        ? computePercentAllocation(selectedGroup.members, quickPercentInputs, quickTotalCents)
        : { map: {}, pctSum: 0, remainingPct: 100 },
    [selectedGroup, quickPercentInputs, quickTotalCents],
  );

  const quickResolvedPayerId = useMemo(
    () =>
      selectedGroup
        ? resolveGroupMemberPayerId({
            paidById,
            participants,
            groupMembers: selectedGroup.members,
            currentUid: profile.uid,
          })
        : '',
    [selectedGroup, paidById, participants, profile.uid],
  );

  const handleSaveQuickExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    if (!selectedGroup) return;

    if (!title.trim()) {
      setSaveError('Please enter an expense description.');
      return;
    }

    const result = buildQuickGroupExpenseShares({
      mode: quickSplitMode,
      totalCents: quickTotalCents,
      currency: selectedGroup.currency,
      members: selectedGroup.members,
      includedIds: quickIncludedIds,
      exactInputs: quickExactInputs,
      percentInputs: quickPercentInputs,
    });
    if (!result.ok) {
      setSaveError(result.error);
      return;
    }

    setSaving(true);
    try {
      if (editingGroupExpense) {
        await updateGroupExpense({
          groupId: selectedGroup.id,
          expenseId: editingGroupExpense.id,
          description: title.trim(),
          amountCents: quickTotalCents,
          paidByMemberId: quickResolvedPayerId || selectedGroup.members[0]?.id || '',
          splitMode: quickSplitMode,
          shares: result.shares,
        });
      } else {
        await addGroupExpense({
          groupId: selectedGroup.id,
          description: title.trim(),
          amountCents: quickTotalCents,
          paidByMemberId: quickResolvedPayerId || selectedGroup.members[0]?.id || '',
          isSettlement: false,
          splitMode: quickSplitMode,
          shares: result.shares,
          createdByUid: profile.uid,
        });
      }
      onSaved('', selectedGroup.id);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save expense.');
    } finally {
      setSaving(false);
    }
  };

  const isQuickMode = entryMode === 'quick' && Boolean(selectedGroup) && !existingSplit;

  const deleteTargetTitle =
    title.trim() ||
    existingSplit?.title ||
    editingGroupExpense?.description ||
    (isEditingGroupExpense ? 'this expense' : 'this split');

  const handleConfirmDelete = async () => {
    if (!canDelete || deleting) return;
    setDeleting(true);
    setSaveError(null);
    try {
      if (editingGroupExpense) {
        await deleteGroupExpense(editingGroupExpense.groupId, editingGroupExpense.id);
        if (existingSplit && existingSplit.ownerUid === profile.uid) {
          await deleteReceiptSplit(existingSplit.id);
        }
      } else if (existingSplit) {
        await deleteReceiptSplit(existingSplit.id);
      }
      setConfirmDeleteOpen(false);
      if (onDeleted) {
        onDeleted(deleteTargetTitle, editingGroupExpense?.groupId || preselectedGroupId);
      } else {
        onToast(`Deleted "${deleteTargetTitle}".`);
        onBack();
      }
    } catch (err) {
      setConfirmDeleteOpen(false);
      const message =
        err instanceof Error
          ? err.message
          : isEditingGroupExpense
            ? 'Could not delete group expense.'
            : 'Could not delete split.';
      setSaveError(message);
      onToast(message);
    } finally {
      setDeleting(false);
    }
  };

  const activeParticipantObj = participants.find((p) => p.id === activeClaimer) || null;
  const activeColorToken = activeParticipantObj
    ? getAvatarColor(activeParticipantObj.colorIndex)
    : null;

  const isGroupLinkedSplit = Boolean(selectedGroupId);
  const payerName =
    participants.find((p) => p.id === paidById)?.name || participants[0]?.name || 'Someone';
  const progressPercent =
    settlementSummary.owingCount > 0
      ? Math.round((settlementSummary.settledCount / settlementSummary.owingCount) * 100)
      : settlementSummary.allSettled
        ? 100
        : 0;

  if (viewMode === 'view' && existingSplit) {
    return (
      <div className="space-y-5 pb-28 md:pb-14">
        {/* View Mode Header */}
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="Go back"
              className="w-10 h-10 rounded-full cupertino-card inline-flex items-center justify-center text-[#1C1917] dark:text-[#F5F5F4] hover:border-[#1C1917]/20 dark:hover:border-white/20 transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-xl sm:text-2xl font-bold text-[#1C1917] dark:text-[#F5F5F4] truncate">
                {title.trim() || 'Receipt Split'}
              </h1>
              <p className="text-xs text-[#78716C] dark:text-[#A8A29E] truncate">
                {isGroupLinkedSplit
                  ? `Group Split${selectedGroup ? ` · ${selectedGroup.name}` : ''} · ${items.length} item${items.length === 1 ? '' : 's'}`
                  : `Quick Split · ${items.length} item${items.length === 1 ? '' : 's'} · Paid by ${payerName}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => setViewMode('edit')}
              aria-label="Edit split"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full cupertino-card text-xs font-semibold text-[#1C1917] dark:text-[#F5F5F4] hover:border-[#1C1917]/20 dark:hover:border-white/20 transition-colors cursor-pointer shrink-0 min-h-[40px]"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit
            </motion.button>

            {canDelete && (
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                disabled={saving || deleting}
                aria-label="Delete receipt split"
                title="Delete Split"
                className="w-10 h-10 rounded-full cupertino-card inline-flex items-center justify-center text-[#78716C] dark:text-[#A8A29E] hover:text-[#D96B52] dark:hover:text-[#F09A84] hover:border-[#D96B52]/30 disabled:opacity-50 transition-colors cursor-pointer shrink-0"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}

            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={handleShareBreakdown}
              disabled={items.length === 0}
              aria-label="Share split breakdown"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full cupertino-card text-xs font-semibold text-[#1C1917] dark:text-[#F5F5F4] hover:border-[#1C1917]/20 dark:hover:border-white/20 disabled:opacity-50 transition-colors cursor-pointer shrink-0 min-h-[40px]"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Share</span>
            </motion.button>
          </div>
        </header>

        {/* Settlement Summary Card (standalone Quick Splits only) */}
        {!isGroupLinkedSplit && (
          <section className="cupertino-card rounded-[26px] p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                      settlementSummary.allSettled
                        ? 'bg-[#E9F1EC] dark:bg-emerald-950/70 text-[#2D7A5E] dark:text-emerald-300'
                        : 'bg-[#FDF1EC] dark:bg-[#D96B52]/20 text-[#B8543B] dark:text-[#F09A84]'
                    }`}
                  >
                    {settlementSummary.allSettled ? 'Settled' : 'Pending'}
                  </span>
                  <span className="text-xs font-medium text-[#78716C] dark:text-[#A8A29E] font-money">
                    {settlementSummary.owingCount === 0
                      ? 'No balances to settle'
                      : settlementSummary.allSettled
                        ? 'Everyone settled'
                        : `${settlementSummary.settledCount} of ${settlementSummary.owingCount} settled`}
                  </span>
                </div>
                {settlementSummary.remainingCents > 0 && (
                  <p className="text-xs font-medium text-[#57534E] dark:text-[#D6D3CD] font-money">
                    Remaining: {formatCents(settlementSummary.remainingCents, currency)}
                  </p>
                )}
              </div>

              <div className="text-right shrink-0">
                <span className="block text-[11px] font-medium text-[#78716C] dark:text-[#A8A29E]">
                  Receipt Total
                </span>
                <span className="font-money text-2xl font-bold text-[#1C1917] dark:text-[#FAF9F6]">
                  {formatCents(calc.grandTotalCents, currency)}
                </span>
              </div>
            </div>

            {settlementSummary.owingCount > 0 && (
              <>
                <div className="h-2 rounded-full bg-[#EFECE6] dark:bg-[#2A2723] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#2D7A5E] dark:bg-emerald-500 transition-all duration-300"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={Boolean(updatingSettlementId)}
                    onClick={handleToggleAllSettled}
                    className="text-xs font-semibold text-[#B8543B] dark:text-[#F09A84] hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    {updatingSettlementId === 'all'
                      ? 'Updating...'
                      : settlementSummary.allSettled
                        ? 'Reopen split'
                        : 'Mark all settled'}
                  </button>
                </div>
              </>
            )}
          </section>
        )}

        {/* Per-Person Settlement / Breakdown Card */}
        <section className="cupertino-card rounded-[26px] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#1C1917]/[0.06] dark:border-white/[0.07]">
            <div>
              <h2 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F5F4]">
                Per-Person Settlement
              </h2>
              <p className="text-xs text-[#78716C] dark:text-[#A8A29E]">
                {isGroupLinkedSplit
                  ? 'Settlement for group splits is managed in the group ledger.'
                  : 'Tap each person once they have paid their share.'}
              </p>
            </div>
            {isGroupLinkedSplit && (
              <div className="text-right shrink-0">
                <span className="block text-[11px] font-medium text-[#78716C] dark:text-[#A8A29E]">
                  Receipt Total
                </span>
                <span className="font-money text-lg font-bold text-[#1C1917] dark:text-[#FAF9F6]">
                  {formatCents(calc.grandTotalCents, currency)}
                </span>
              </div>
            )}
          </div>

          <div className="space-y-3">
            {calc.perPerson.map((row) => {
              const isPersonSettled = settlementSummary.settledSet.has(row.participant.id);
              const isUpdatingThis = updatingSettlementId === row.participant.id;
              return (
                <div
                  key={row.participant.id}
                  className="flex items-center justify-between gap-3 py-1"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <AvatarBadge
                      name={row.participant.name}
                      colorIndex={row.participant.colorIndex}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-[#1C1917] dark:text-[#F5F5F4] truncate">
                          {row.participant.name}
                        </span>
                        {row.isPayer && (
                          <span className="px-2 py-0.5 rounded-full bg-[#E9F1EC] dark:bg-emerald-950/70 text-[#2D7A5E] dark:text-emerald-300 text-[10px] font-bold">
                            Paid
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#78716C] dark:text-[#A8A29E] font-money">
                        {row.itemCount} item{row.itemCount === 1 ? '' : 's'} · tax{' '}
                        {formatCents(row.taxCents, currency)} · tip{' '}
                        {formatCents(row.tipCents, currency)}
                        {calc.feesCents > 0 ? ` · fees ${formatCents(row.feesCents, currency)}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="font-money text-base font-bold text-[#1C1917] dark:text-[#F5F5F4]">
                      {formatCents(row.totalCents, currency)}
                    </span>

                    {!isGroupLinkedSplit && !row.isPayer && (
                      row.totalCents === 0 ? (
                        <span className="px-2.5 py-1 rounded-full bg-[#F1EFEA] dark:bg-[#2A2723] text-[#78716C] dark:text-[#A8A29E] text-[11px] font-semibold">
                          No balance
                        </span>
                      ) : (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.95 }}
                          disabled={Boolean(updatingSettlementId)}
                          aria-pressed={isPersonSettled}
                          aria-label={`Mark ${row.participant.name} as ${isPersonSettled ? 'unpaid' : 'settled'}`}
                          onClick={() => handleTogglePersonSettled(row.participant.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-60 min-h-[34px] ${
                            isPersonSettled
                              ? 'bg-[#E9F1EC] dark:bg-emerald-950/60 border-[#2D7A5E]/30 dark:border-emerald-700 text-[#2D7A5E] dark:text-emerald-300 hover:bg-[#DCEAE2] dark:hover:bg-emerald-950/80'
                              : 'bg-[#FAF9F6] dark:bg-[#141311] border-[#1C1917]/15 dark:border-white/15 text-[#57534E] dark:text-[#D6D3CD] hover:border-[#D96B52]/40 hover:text-[#B8543B] dark:hover:text-[#F09A84]'
                          }`}
                        >
                          {isUpdatingThis ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : isPersonSettled ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <Circle className="w-3.5 h-3.5" />
                          )}
                          <span>{isPersonSettled ? 'Settled' : 'Mark Paid'}</span>
                        </motion.button>
                      )
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Read-Only Receipt Items & Totals Card */}
        <section className="cupertino-card rounded-[24px] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F5F4]">
              Receipt Items ({items.length})
            </h2>
            <span className="font-money text-xs font-semibold text-[#78716C] dark:text-[#A8A29E]">
              Subtotal {formatCents(calc.itemsSubtotalCents, currency)}
            </span>
          </div>

          {items.length === 0 ? (
            <p className="text-sm text-[#78716C] dark:text-[#A8A29E]">
              No items recorded on this split.
            </p>
          ) : (
            <div className="space-y-2">
              {items.map((item) => {
                const lineTotalCents = item.unitPriceCents * Math.max(1, item.quantity);
                return (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-[#1C1917]/[0.07] dark:border-white/[0.07] bg-[#FAF9F6] dark:bg-[#141311]/70 px-3.5 py-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-sm text-[#1C1917] dark:text-[#F5F5F4] truncate">
                            {item.name}
                          </span>
                          {item.quantity > 1 && (
                            <span className="font-money text-xs text-[#78716C] dark:text-[#A8A29E] shrink-0">
                              ×{item.quantity} ({formatCents(item.unitPriceCents, currency)})
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          {item.claimedBy.length === 0 ? (
                            <span className="text-[11px] font-medium text-[#A67128] dark:text-amber-300">
                              Unassigned
                            </span>
                          ) : (
                            item.claimedBy.map((pid) => {
                              const person = participants.find((p) => p.id === pid);
                              if (!person) return null;
                              const tok = getAvatarColor(person.colorIndex);
                              return (
                                <span
                                  key={pid}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${tok.chipBg} ${tok.chipText}`}
                                >
                                  <span className={`w-1.5 h-1.5 rounded-full ${tok.dot}`} />
                                  {person.name}
                                </span>
                              );
                            })
                          )}
                        </div>
                      </div>
                      <span className="font-money text-sm font-bold text-[#1C1917] dark:text-[#F5F5F4] shrink-0">
                        {formatCents(lineTotalCents, currency)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Totals Summary */}
          <div className="pt-3 border-t border-[#1C1917]/[0.06] dark:border-white/[0.07] space-y-1.5 text-xs font-money">
            <div className="flex justify-between text-[#78716C] dark:text-[#A8A29E]">
              <span>Subtotal</span>
              <span>{formatCents(calc.itemsSubtotalCents, currency)}</span>
            </div>
            <div className="flex justify-between text-[#78716C] dark:text-[#A8A29E]">
              <span>Tax</span>
              <span>{formatCents(calc.taxCents, currency)}</span>
            </div>
            {calc.feesCents > 0 && (
              <div className="flex justify-between text-[#78716C] dark:text-[#A8A29E]">
                <span>Fees</span>
                <span>{formatCents(calc.feesCents, currency)}</span>
              </div>
            )}
            <div className="flex justify-between text-[#78716C] dark:text-[#A8A29E]">
              <span>Tip{tipPercent >= 0 ? ` (${formatTipPercent(tipPercent)}%)` : ''}</span>
              <span>{formatCents(calc.tipCents, currency)}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-[#1C1917]/[0.06] dark:border-white/[0.07] text-sm font-bold text-[#1C1917] dark:text-[#F5F5F4]">
              <span>Total</span>
              <span>{formatCents(calc.grandTotalCents, currency)}</span>
            </div>
          </div>
        </section>

        {/* Bottom Action Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={handleShareBreakdown}
            disabled={items.length === 0}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-[#F1EFEA] hover:bg-[#E7E3DC] dark:bg-[#2A2723] dark:hover:bg-[#34302B] text-[#1C1917] dark:text-[#F5F5F4] text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer min-h-[48px]"
          >
            <Share2 className="w-4 h-4" />
            Share Breakdown
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={() => setViewMode('edit')}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-[#1C1917] hover:bg-[#292524] dark:bg-[#F5F5F4] dark:hover:bg-white text-[#FAF9F6] dark:text-[#141311] text-sm font-semibold shadow-sm transition-colors cursor-pointer min-h-[48px]"
          >
            <Edit3 className="w-4 h-4" />
            Edit Split
          </motion.button>
        </div>

        {/* Delete Split Confirmation Modal */}
        <AppleModal
          open={confirmDeleteOpen}
          onClose={() => {
            if (!deleting) setConfirmDeleteOpen(false);
          }}
          maxWidthClass="sm:max-w-sm"
        >
          <h2 className="font-display text-lg font-bold text-[#1C1917] dark:text-[#F5F5F4]">
            Delete &ldquo;{deleteTargetTitle}&rdquo;?
          </h2>
          <p className="text-sm text-[#78716C] dark:text-[#A8A29E] mt-2 leading-relaxed">
            This permanently removes this receipt split from your history.
          </p>
          <div className="grid grid-cols-2 gap-2.5 mt-6">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setConfirmDeleteOpen(false)}
              className="py-2.5 rounded-full bg-[#F1EFEA] hover:bg-[#E7E3DC] dark:bg-[#2A2723] dark:hover:bg-[#34302B] text-sm font-semibold text-[#1C1917] dark:text-[#F5F5F4] transition-colors disabled:opacity-60 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleConfirmDelete}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-full bg-[#D96B52] hover:bg-[#C65A42] text-white text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
            >
              {deleting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{deleting ? 'Deleting...' : 'Delete'}</span>
            </button>
          </div>
        </AppleModal>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-28 md:pb-14">
      {/* Header */}
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              if (existingSplit && !editingGroupExpense) {
                resetDraftToExistingSplit();
                setViewMode('view');
              } else {
                onBack();
              }
            }}
            aria-label="Go back"
            className="w-10 h-10 rounded-full cupertino-card inline-flex items-center justify-center text-[#1C1917] dark:text-[#F5F5F4] hover:border-[#1C1917]/20 dark:hover:border-white/20 transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#1C1917] dark:text-[#F5F5F4] truncate">
              {isEditingGroupExpense
                ? 'Edit Group Expense'
                : isEditing
                  ? 'Edit Receipt Split'
                  : preselectedGroupId
                    ? 'Add Group Expense'
                    : 'Quick Split'}
            </h1>
            <p className="text-xs text-[#78716C] dark:text-[#A8A29E] truncate">
              {selectedGroup && preselectedGroupId
                ? `${selectedGroup.name} · ${selectedGroup.currency}`
                : 'Exact cent math · Proportional tax & tip'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canDelete && (
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              disabled={saving || deleting}
              aria-label={isEditingGroupExpense ? 'Delete group expense' : 'Delete receipt split'}
              title={isEditingGroupExpense ? 'Delete Expense' : 'Delete Split'}
              className="w-10 h-10 rounded-full cupertino-card inline-flex items-center justify-center text-[#78716C] dark:text-[#A8A29E] hover:text-[#D96B52] dark:hover:text-[#F09A84] hover:border-[#D96B52]/30 disabled:opacity-50 transition-colors cursor-pointer shrink-0"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}

          {!isQuickMode && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={handleShareBreakdown}
              disabled={items.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full cupertino-card text-xs font-semibold text-[#1C1917] dark:text-[#F5F5F4] hover:border-[#1C1917]/20 dark:hover:border-white/20 disabled:opacity-50 transition-colors cursor-pointer shrink-0 min-h-[40px]"
            >
              <Share2 className="w-4 h-4" />
              Share
            </motion.button>
          )}
        </div>
      </header>

      {/* Top-level Entry Mode Switcher (when adding a group expense) */}
      {!isEditing && selectedGroup && (
        <div
          className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[#EFECE6] dark:bg-[#25221E]"
          role="tablist"
          aria-label="Expense entry mode"
        >
          {(
            [
              { id: 'itemized' as const, label: 'Itemized / Receipt' },
              { id: 'quick' as const, label: 'Quick Total' },
            ] as const
          ).map((mode) => {
            const active = entryMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setEntryMode(mode.id);
                  setSaveError(null);
                }}
                className={`relative py-2.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'text-[#1C1917] dark:text-[#F5F5F4]'
                    : 'text-[#78716C] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#F5F5F4]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="quick-split-entry-mode"
                    transition={APPLE_SPRING}
                    className="absolute inset-0 rounded-full bg-[#FFFFFF] dark:bg-[#322E29] shadow-sm"
                  />
                )}
                <span className="relative z-10">{mode.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Merchant, Currency, Paid By & Optional Post to Group */}
      <section className="cupertino-card rounded-[24px] p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_116px] gap-3">
          <div>
            <label
              htmlFor="split-title"
              className="block text-xs font-semibold text-[#57534E] dark:text-[#A8A29E] mb-1.5"
            >
              {isQuickMode ? 'Description' : 'Merchant or Bill Title'}
            </label>
            <input
              id="split-title"
              type="text"
              value={title}
              maxLength={isQuickMode ? 140 : 120}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                isQuickMode ? 'e.g., Airbnb Cabin, Gas, Dinner' : 'e.g., Bistro Verde Dinner'
              }
              className="w-full rounded-2xl bg-[#FAF9F6] dark:bg-[#141311] border border-[#1C1917]/10 dark:border-white/10 px-4 py-2.5 text-base sm:text-sm text-[#1C1917] dark:text-[#F5F5F4] focus:outline-none focus:ring-2 focus:ring-[#1C1917]/20 dark:focus:ring-white/25"
            />
          </div>

          <div>
            <label
              htmlFor="split-currency"
              className="block text-xs font-semibold text-[#57534E] dark:text-[#A8A29E] mb-1.5"
            >
              Currency
            </label>
            <select
              id="split-currency"
              value={currency}
              disabled={Boolean(selectedGroupId)}
              onChange={(e) => setCurrency(e.target.value as CurrencySymbol)}
              className="w-full rounded-2xl bg-[#FAF9F6] dark:bg-[#141311] border border-[#1C1917]/10 dark:border-white/10 px-3 py-2.5 text-base sm:text-sm font-medium text-[#1C1917] dark:text-[#F5F5F4] focus:outline-none focus:ring-2 focus:ring-[#1C1917]/20 dark:focus:ring-white/25 disabled:opacity-60"
            >
              {CURRENCY_OPTIONS.map((c) => (
                <option key={c.symbol} value={c.symbol}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="split-paid-by"
              className="block text-xs font-semibold text-[#57534E] dark:text-[#A8A29E] mb-1.5"
            >
              Paid by
            </label>
            <select
              id="split-paid-by"
              value={isQuickMode ? quickResolvedPayerId : paidById}
              onChange={(e) => setPaidById(e.target.value)}
              className="w-full rounded-2xl bg-[#FAF9F6] dark:bg-[#141311] border border-[#1C1917]/10 dark:border-white/10 px-4 py-2.5 text-base sm:text-sm text-[#1C1917] dark:text-[#F5F5F4] focus:outline-none focus:ring-2 focus:ring-[#1C1917]/20 dark:focus:ring-white/25"
            >
              {isQuickMode && selectedGroup
                ? selectedGroup.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))
                : participants.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
            </select>
          </div>

          {!isEditing && (
            <div>
              <label
                htmlFor="split-group-link"
                className="block text-xs font-semibold text-[#57534E] dark:text-[#A8A29E] mb-1.5"
              >
                Post to Group (optional)
              </label>
              <select
                id="split-group-link"
                value={selectedGroupId}
                onChange={(e) => handleSelectPostGroup(e.target.value)}
                className="w-full rounded-2xl bg-[#FAF9F6] dark:bg-[#141311] border border-[#1C1917]/10 dark:border-white/10 px-4 py-2.5 text-base sm:text-sm text-[#1C1917] dark:text-[#F5F5F4] focus:outline-none focus:ring-2 focus:ring-[#1C1917]/20 dark:focus:ring-white/25"
              >
                <option value="">Personal Split (no group)</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.members.length} members)
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </section>

      {isQuickMode && selectedGroup ? (
        <section className="cupertino-card rounded-[24px] p-5">
          <form onSubmit={handleSaveQuickExpense} className="space-y-4">
            <div>
              <label
                htmlFor="quick-exp-amount"
                className="block text-xs font-semibold text-[#57534E] dark:text-[#A8A29E] mb-1.5"
              >
                Total Amount ({selectedGroup.currency})
              </label>
              <input
                id="quick-exp-amount"
                type="text"
                inputMode="decimal"
                value={quickAmountInput}
                onChange={(e) => setQuickAmountInput(e.target.value)}
                placeholder="0.00"
                className="font-money w-full rounded-2xl bg-[#FAF9F6] dark:bg-[#141311] border border-[#1C1917]/10 dark:border-white/10 px-4 py-2.5 text-base sm:text-sm text-[#1C1917] dark:text-[#F5F5F4] focus:outline-none focus:ring-2 focus:ring-[#1C1917]/20 dark:focus:ring-white/25"
              />
            </div>

            {/* Split Mode Segmented Picker */}
            <div>
              <span className="block text-xs font-semibold text-[#57534E] dark:text-[#A8A29E] mb-1.5">
                Split Mode
              </span>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-[#EFECE6] dark:bg-[#25221E]">
                {(['equal', 'exact', 'percent'] as const).map((mode) => {
                  const active = quickSplitMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        setQuickSplitMode(mode);
                        setSaveError(null);
                      }}
                      className={`relative py-2 rounded-full text-xs font-semibold capitalize transition-colors cursor-pointer ${
                        active
                          ? 'text-[#1C1917] dark:text-[#F5F5F4]'
                          : 'text-[#78716C] dark:text-[#A8A29E]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="quick-group-split-mode"
                          transition={APPLE_SPRING}
                          className="absolute inset-0 rounded-full bg-[#FFFFFF] dark:bg-[#322E29] shadow-sm"
                        />
                      )}
                      <span className="relative z-10">{mode}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Mode Content */}
            {quickSplitMode === 'equal' && (
              <div className="space-y-2.5">
                <div className="rounded-2xl px-3.5 py-2 min-h-[36px] text-xs font-medium flex items-center justify-between bg-[#F6F4EF] dark:bg-white/[0.05] text-[#78716C] dark:text-[#A8A29E]">
                  <span>Tap members to include</span>
                  <span>
                    {quickIncludedIds.length} of {selectedGroup.members.length} selected
                  </span>
                </div>
                <div className="space-y-2">
                  {selectedGroup.members.map((m) => {
                    const checked = quickIncludedIds.includes(m.id);
                    const share = quickEqualSharePreview[m.id] ?? 0;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          setQuickIncludedIds((prev) =>
                            prev.includes(m.id)
                              ? prev.filter((id) => id !== m.id)
                              : [...prev, m.id],
                          )
                        }
                        className={`w-full flex items-center justify-between gap-3 px-3.5 py-2 min-h-[58px] rounded-2xl border transition-colors cursor-pointer ${
                          checked
                            ? 'bg-[#E9F1EC]/75 dark:bg-emerald-950/35 border-[#2D7A5E]/30 dark:border-emerald-800/70'
                            : 'bg-[#FAF9F6] dark:bg-[#141311]/60 border-[#1C1917]/[0.07] dark:border-white/[0.06] opacity-60'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <AvatarBadge name={m.name} colorIndex={m.colorIndex} size="xs" />
                          <span className="text-sm font-medium text-[#1C1917] dark:text-[#F5F5F4] truncate">
                            {m.name}
                          </span>
                        </div>
                        <span className="font-money text-xs font-bold text-[#1C1917] dark:text-[#F5F5F4]">
                          {checked ? formatCents(share, selectedGroup.currency) : '—'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {quickSplitMode === 'exact' && (
              <div className="space-y-2.5">
                <div
                  className={`rounded-2xl px-3.5 py-2 min-h-[36px] text-xs font-semibold flex items-center justify-between ${
                    quickExactAllocation.remaining === 0 && quickTotalCents > 0
                      ? 'bg-[#E9F1EC] dark:bg-emerald-950/50 text-[#2D7A5E] dark:text-emerald-300'
                      : 'bg-[#F6EFE2] dark:bg-amber-950/40 text-[#A67128] dark:text-amber-200'
                  }`}
                >
                  <span>
                    {quickExactAllocation.remaining === 0 && quickTotalCents > 0
                      ? 'Exact match!'
                      : quickExactAllocation.remaining >= 0
                        ? 'Remaining to allocate'
                        : 'Over allocated'}
                  </span>
                  <span className="font-money">
                    {formatCents(Math.abs(quickExactAllocation.remaining), selectedGroup.currency)}
                  </span>
                </div>

                <div className="space-y-2">
                  {selectedGroup.members.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 min-h-[58px] rounded-2xl bg-[#FAF9F6] dark:bg-[#141311] border border-[#1C1917]/[0.08] dark:border-white/[0.08]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AvatarBadge name={m.name} colorIndex={m.colorIndex} size="xs" />
                        <span className="text-sm font-medium text-[#1C1917] dark:text-[#F5F5F4] truncate">
                          {m.name}
                        </span>
                      </div>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={quickExactInputs[m.id] || ''}
                        onChange={(e) =>
                          setQuickExactInputs((prev) => ({ ...prev, [m.id]: e.target.value }))
                        }
                        placeholder="0.00"
                        className="font-money w-28 text-right rounded-xl bg-[#FFFFFF] dark:bg-[#1D1B18] border border-[#1C1917]/10 dark:border-white/10 px-2.5 py-1.5 text-base sm:text-sm text-[#1C1917] dark:text-[#F5F5F4]"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {quickSplitMode === 'percent' && (
              <div className="space-y-2.5">
                <div
                  className={`rounded-2xl px-3.5 py-2 min-h-[36px] text-xs font-semibold flex items-center justify-between ${
                    Math.abs(quickPercentAllocation.pctSum - 100) <= 0.05
                      ? 'bg-[#E9F1EC] dark:bg-emerald-950/50 text-[#2D7A5E] dark:text-emerald-300'
                      : 'bg-[#F6EFE2] dark:bg-amber-950/40 text-[#A67128] dark:text-amber-200'
                  }`}
                >
                  <span>Total percentage</span>
                  <span className="font-money">
                    {quickPercentAllocation.pctSum.toFixed(1)}% / 100%
                  </span>
                </div>

                <div className="space-y-2">
                  {selectedGroup.members.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 min-h-[58px] rounded-2xl bg-[#FAF9F6] dark:bg-[#141311] border border-[#1C1917]/[0.08] dark:border-white/[0.08]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AvatarBadge name={m.name} colorIndex={m.colorIndex} size="xs" />
                        <div className="min-w-0">
                          <span className="block text-sm font-medium text-[#1C1917] dark:text-[#F5F5F4] truncate">
                            {m.name}
                          </span>
                          <span className="block font-money text-[11px] text-[#78716C] dark:text-[#A8A29E]">
                            {formatCents(
                              quickPercentAllocation.map[m.id] ?? 0,
                              selectedGroup.currency,
                            )}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={quickPercentInputs[m.id] || ''}
                          onChange={(e) =>
                            setQuickPercentInputs((prev) => ({ ...prev, [m.id]: e.target.value }))
                          }
                          placeholder="0"
                          className="font-money w-20 text-right rounded-xl bg-[#FFFFFF] dark:bg-[#1D1B18] border border-[#1C1917]/10 dark:border-white/10 px-2.5 py-1.5 text-base sm:text-sm text-[#1C1917] dark:text-[#F5F5F4]"
                        />
                        <span className="text-xs font-semibold text-[#78716C] dark:text-[#A8A29E]">
                          %
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {saveError && (
              <div className="rounded-2xl bg-[#FDF1EC] dark:bg-[#D96B52]/15 border border-[#D96B52]/30 px-3.5 py-2.5 text-xs text-[#B8543B] dark:text-[#F09A84]">
                {saveError}
              </div>
            )}

            <motion.button
              type="submit"
              whileTap={{ scale: 0.97 }}
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-[#1C1917] hover:bg-[#292524] dark:bg-[#F5F5F4] dark:hover:bg-white text-[#FAF9F6] dark:text-[#141311] text-sm font-semibold shadow-sm transition-colors disabled:opacity-60 cursor-pointer min-h-[48px]"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>
                {saving
                  ? isEditingGroupExpense
                    ? 'Saving...'
                    : 'Adding...'
                  : isEditingGroupExpense
                    ? 'Save Changes'
                    : 'Add to Group Ledger'}
              </span>
            </motion.button>
          </form>
        </section>
      ) : (
        <>
          {/* AI Receipt Scanner Dropzone */}
      <section
        ref={scanSectionRef}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`relative overflow-hidden rounded-[26px] border border-dashed p-5 transition-all ${
          isDragging
            ? 'border-[#D96B52] bg-[#FDF1EC]/80 dark:bg-[#D96B52]/15'
            : 'border-[#1C1917]/15 dark:border-white/15 cupertino-card'
        }`}
      >
        <input
          ref={uploadInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            void handleReceiptFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            void handleReceiptFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />

        {scanning ? (
          <div className="relative flex flex-col items-center justify-center py-6 text-center overflow-hidden">
            {/* Animated scan beam */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-transparent via-[#D96B52]/20 to-transparent animate-scan-beam"
            />
            <div className="w-12 h-12 rounded-full bg-[#F8EAE3] dark:bg-[#D96B52]/20 text-[#B8543B] dark:text-[#F09A84] flex items-center justify-center mb-3">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
            <p className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F5F4]">
              Scanning receipt with AI Vision...
            </p>
            <p className="text-xs text-[#78716C] dark:text-[#A8A29E] mt-1">
              Extracting merchant, line items, tax, and tip
            </p>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <span className="w-11 h-11 rounded-full bg-[#F8EAE3] dark:bg-[#D96B52]/20 text-[#B8543B] dark:text-[#F09A84] flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" />
              </span>
              <div>
                <h2 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F5F4]">
                  AI Receipt Scanner
                </h2>
                <p className="text-xs text-[#78716C] dark:text-[#A8A29E] mt-0.5">
                  Drag &amp; drop a receipt photo, upload an image, or snap with your camera.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#1C1917] hover:bg-[#292524] dark:bg-[#F5F5F4] dark:hover:bg-white text-[#FAF9F6] dark:text-[#141311] text-xs font-semibold transition-colors cursor-pointer min-h-[42px]"
              >
                <Camera className="w-4 h-4" />
                Camera
              </motion.button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => uploadInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#F1EFEA] hover:bg-[#E7E3DC] dark:bg-[#2A2723] dark:hover:bg-[#34302B] text-[#1C1917] dark:text-[#F5F5F4] text-xs font-semibold transition-colors cursor-pointer min-h-[42px]"
              >
                <Upload className="w-4 h-4" />
                Upload
              </motion.button>
            </div>
          </div>
        )}

        {scanSuccess && (
          <div className="mt-4 flex items-start justify-between gap-3 rounded-2xl bg-[#E9F1EC] dark:bg-emerald-950/50 border border-[#2D7A5E]/25 dark:border-emerald-800/70 px-3.5 py-2.5 text-xs text-[#2D7A5E] dark:text-emerald-200">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{scanSuccess}</span>
            </div>
            <button
              type="button"
              onClick={() => setScanSuccess(null)}
              aria-label="Dismiss success banner"
              className="hover:opacity-75 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {scanWarning && (
          <div className="mt-4 flex items-start justify-between gap-3 rounded-2xl bg-[#F6EFE2] dark:bg-amber-950/50 border border-amber-500/25 px-3.5 py-2.5 text-xs text-[#A67128] dark:text-amber-200">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{scanWarning}</span>
            </div>
            <button
              type="button"
              onClick={() => setScanWarning(null)}
              aria-label="Dismiss warning banner"
              className="hover:opacity-75 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {scanError && (
          <div className="mt-4 flex items-start justify-between gap-3 rounded-2xl bg-[#FDF1EC] dark:bg-[#D96B52]/15 border border-[#D96B52]/30 px-3.5 py-2.5 text-xs text-[#B8543B] dark:text-[#F09A84]">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{scanError}</span>
            </div>
            <button
              type="button"
              onClick={() => setScanError(null)}
              aria-label="Dismiss error banner"
              className="hover:opacity-75 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </section>

      {/* 1-Tap Claiming Participant Chip Bar */}
      <section className="cupertino-card rounded-[24px] p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h2 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F5F4]">
              1-Tap Claiming
            </h2>
            <p className="text-xs text-[#78716C] dark:text-[#A8A29E]">
              Select a person, then tap receipt items below to assign them.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSplitAllEvenly}
            disabled={items.length === 0}
            className="text-xs font-semibold text-[#B8543B] dark:text-[#F09A84] hover:underline disabled:opacity-40 cursor-pointer"
          >
            Split all evenly
          </button>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-1.5 px-1.5 -my-1 py-1.5">
          {/* Everyone chip */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => setActiveClaimer('everyone')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-semibold border transition-all shrink-0 cursor-pointer min-h-[40px] ${
              activeClaimer === 'everyone'
                ? 'bg-[#1C1917] dark:bg-[#F5F5F4] text-[#FAF9F6] dark:text-[#141311] border-[#1C1917] dark:border-[#F5F5F4] shadow-sm'
                : 'bg-[#FAF9F6] dark:bg-[#141311] text-[#57534E] dark:text-[#D6D3CD] border-[#1C1917]/10 dark:border-white/10 hover:bg-[#F1EFEA]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Everyone</span>
          </motion.button>

          {participants.map((p) => {
            const token = getAvatarColor(p.colorIndex);
            const selected = activeClaimer === p.id;
            const liveTotal = personTotalsMap.get(p.id) ?? 0;
            const isSelf = isCurrentUserParticipant(p, profile.uid, selectedGroup?.members);

            return (
              <div
                key={p.id}
                className={`inline-flex items-center gap-1.5 pl-1.5 pr-2.5 py-1 rounded-full border transition-all shrink-0 min-h-[40px] ${
                  selected
                    ? `${token.softBg} ${token.softBorder} ring-2 ring-offset-1 ring-offset-white ring-[#1C1917]/15 dark:ring-white/20 dark:ring-offset-[#1D1B18]`
                    : 'bg-[#FAF9F6] dark:bg-[#141311] border-[#1C1917]/10 dark:border-white/10 hover:border-[#1C1917]/25'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveClaimer(p.id)}
                  className="inline-flex items-center gap-2 text-left cursor-pointer"
                >
                  <AvatarBadge name={p.name} colorIndex={p.colorIndex} size="xs" />
                  <span className="text-xs font-semibold text-[#1C1917] dark:text-[#F5F5F4] whitespace-nowrap">
                    {p.name}
                  </span>
                  <span className="font-money text-[11px] font-semibold text-[#78716C] dark:text-[#A8A29E]">
                    {formatCents(liveTotal, currency)}
                  </span>
                </button>

                {selected && participants.length > 1 && !isSelf && (
                  <button
                    type="button"
                    aria-label={`Remove ${p.name}`}
                    onClick={() => handleRemovePerson(p.id)}
                    className="w-5 h-5 rounded-full bg-[#1C1917]/10 dark:bg-white/15 hover:bg-[#D96B52] hover:text-white inline-flex items-center justify-center text-[#57534E] dark:text-[#D6D3CD] transition-colors cursor-pointer ml-0.5"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}

          {participants.length < 20 && (
            <button
              type="button"
              onClick={() => setAddingPerson((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-dashed border-[#1C1917]/25 dark:border-white/25 text-[#57534E] dark:text-[#D6D3CD] hover:bg-[#F1EFEA] dark:hover:bg-white/5 text-xs font-semibold shrink-0 cursor-pointer min-h-[40px]"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Add Person
            </button>
          )}
        </div>

        {addingPerson && (
          <form onSubmit={handleAddPerson} className="flex items-center gap-2 pt-1">
            <input
              type="text"
              autoFocus
              value={newPersonName}
              maxLength={60}
              onChange={(e) => setNewPersonName(e.target.value)}
              placeholder="Enter person's name"
              className="flex-1 rounded-2xl bg-[#FAF9F6] dark:bg-[#141311] border border-[#1C1917]/10 dark:border-white/10 px-4 py-2 text-sm text-[#1C1917] dark:text-[#F5F5F4] focus:outline-none focus:ring-2 focus:ring-[#1C1917]/20 dark:focus:ring-white/25"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-full bg-[#1C1917] hover:bg-[#292524] dark:bg-[#F5F5F4] dark:hover:bg-white text-[#FAF9F6] dark:text-[#141311] text-xs font-semibold cursor-pointer min-h-[40px]"
            >
              Add
            </button>
            <button
              type="button"
              onClick={() => {
                setAddingPerson(false);
                setNewPersonName('');
              }}
              className="px-3.5 py-2 rounded-full bg-[#F1EFEA] dark:bg-[#2A2723] text-[#57534E] dark:text-[#D6D3CD] text-xs font-semibold cursor-pointer min-h-[40px]"
            >
              Cancel
            </button>
          </form>
        )}
      </section>

      {/* Receipt Items + Inline Quick-Add */}
      <section className="cupertino-card rounded-[24px] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F5F4]">
            Receipt Items ({items.length})
          </h2>
          <span className="font-money text-xs font-semibold text-[#78716C] dark:text-[#A8A29E]">
            Subtotal {formatCents(calc.itemsSubtotalCents, currency)}
          </span>
        </div>

        {/* Unassigned Items Warning Banner */}
        {calc.unassignedCount > 0 && (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#F6EFE2] dark:bg-amber-950/40 border border-amber-500/25 px-3.5 py-2.5 text-xs text-[#A67128] dark:text-amber-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                {calc.unassignedCount} unassigned item{calc.unassignedCount === 1 ? '' : 's'} (
                <span className="font-money font-semibold">
                  {formatCents(calc.unassignedCents, currency)}
                </span>
                ) — tap items to assign.
              </span>
            </div>
            <button
              type="button"
              onClick={handleSplitAllEvenly}
              className="font-semibold underline shrink-0 cursor-pointer"
            >
              Split evenly
            </button>
          </div>
        )}

        {/* Inline Quick-Add Form */}
        <form onSubmit={handleAddItem} className="grid grid-cols-1 sm:grid-cols-[1fr_110px_72px_auto] gap-2">
          <input
            type="text"
            value={newItemName}
            maxLength={100}
            onChange={(e) => setNewItemName(e.target.value)}
            placeholder="Item name (e.g., Ribeye Steak)"
            className="rounded-2xl bg-[#FAF9F6] dark:bg-[#141311] border border-[#1C1917]/10 dark:border-white/10 px-4 py-2.5 text-sm text-[#1C1917] dark:text-[#F5F5F4] focus:outline-none focus:ring-2 focus:ring-[#1C1917]/20 dark:focus:ring-white/25"
          />
          <input
            type="text"
            inputMode="decimal"
            value={newItemPrice}
            onChange={(e) => setNewItemPrice(e.target.value)}
            placeholder={`${currency}0.00`}
            className="font-money rounded-2xl bg-[#FAF9F6] dark:bg-[#141311] border border-[#1C1917]/10 dark:border-white/10 px-3.5 py-2.5 text-sm text-[#1C1917] dark:text-[#F5F5F4] focus:outline-none focus:ring-2 focus:ring-[#1C1917]/20 dark:focus:ring-white/25"
          />
          <input
            type="number"
            min={1}
            max={99}
            value={newItemQty}
            onChange={(e) => setNewItemQty(e.target.value)}
            aria-label="Quantity"
            className="font-money rounded-2xl bg-[#FAF9F6] dark:bg-[#141311] border border-[#1C1917]/10 dark:border-white/10 px-3 py-2.5 text-sm text-[#1C1917] dark:text-[#F5F5F4] focus:outline-none focus:ring-2 focus:ring-[#1C1917]/20 dark:focus:ring-white/25"
          />
          <motion.button
            type="submit"
            whileTap={{ scale: 0.96 }}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-full bg-[#1C1917] hover:bg-[#292524] dark:bg-[#F5F5F4] dark:hover:bg-white text-[#FAF9F6] dark:text-[#141311] text-sm font-semibold transition-colors cursor-pointer min-h-[42px]"
          >
            <Plus className="w-4 h-4" />
            Add
          </motion.button>
        </form>

        {/* Item Cards */}
        {items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#1C1917]/15 dark:border-white/15 py-8 px-4 text-center text-sm text-[#78716C] dark:text-[#A8A29E]">
            Scan a receipt above or add items manually to start splitting.
          </div>
        ) : (
          <div className="space-y-2.5">
            {items.map((item) => {
              const lineTotalCents = item.unitPriceCents * Math.max(1, item.quantity);
              const isEditingThis = editingItemId === item.id;
              const claimedByActive =
                activeClaimer === 'everyone'
                  ? participants.length > 0 &&
                    participants.every((p) => item.claimedBy.includes(p.id))
                  : item.claimedBy.includes(activeClaimer);

              const cardStyle =
                claimedByActive && activeColorToken
                  ? `${activeColorToken.softBg} ${activeColorToken.softBorder}`
                  : claimedByActive && activeClaimer === 'everyone'
                    ? 'bg-[#E9F1EC]/75 dark:bg-emerald-950/30 border-[#2D7A5E]/30 dark:border-emerald-800'
                    : 'bg-[#FAF9F6] dark:bg-[#141311]/70 border-[#1C1917]/[0.08] dark:border-white/[0.08] hover:border-[#1C1917]/20 dark:hover:border-white/20';

              if (isEditingThis) {
                return (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-[#1C1917]/25 dark:border-white/25 bg-[#FAF9F6] dark:bg-[#141311] p-3 space-y-2.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_110px_70px] gap-2">
                      <input
                        type="text"
                        value={editItemName}
                        maxLength={100}
                        onChange={(e) => setEditItemName(e.target.value)}
                        className="rounded-xl bg-[#FFFFFF] dark:bg-[#1D1B18] border border-[#1C1917]/10 dark:border-white/10 px-3 py-2 text-sm text-[#1C1917] dark:text-[#F5F5F4]"
                      />
                      <input
                        type="text"
                        inputMode="decimal"
                        value={editItemPrice}
                        onChange={(e) => setEditItemPrice(e.target.value)}
                        className="font-money rounded-xl bg-[#FFFFFF] dark:bg-[#1D1B18] border border-[#1C1917]/10 dark:border-white/10 px-3 py-2 text-sm text-[#1C1917] dark:text-[#F5F5F4]"
                      />
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={editItemQty}
                        onChange={(e) => setEditItemQty(e.target.value)}
                        className="font-money rounded-xl bg-[#FFFFFF] dark:bg-[#1D1B18] border border-[#1C1917]/10 dark:border-white/10 px-3 py-2 text-sm text-[#1C1917] dark:text-[#F5F5F4]"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingItemId(null)}
                        className="px-3.5 py-1.5 rounded-full bg-[#EFECE6] dark:bg-[#2A2723] text-xs font-semibold text-[#57534E] dark:text-[#D6D3CD] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => saveEditItem(item.id)}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-[#1C1917] dark:bg-[#F5F5F4] text-[#FAF9F6] dark:text-[#141311] text-xs font-semibold cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Done
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <motion.div
                  key={item.id}
                  whileTap={{ scale: 0.99 }}
                  transition={APPLE_SPRING}
                  onClick={() => handleToggleItemClaim(item.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleToggleItemClaim(item.id);
                    }
                  }}
                  className={`rounded-2xl border p-3.5 transition-colors cursor-pointer select-none ${cardStyle}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm text-[#1C1917] dark:text-[#F5F5F4] truncate">
                          {item.name}
                        </span>
                        {item.quantity > 1 && (
                          <span className="font-money text-xs text-[#78716C] dark:text-[#A8A29E] shrink-0">
                            ×{item.quantity} ({formatCents(item.unitPriceCents, currency)})
                          </span>
                        )}
                      </div>

                      {/* Color-coded assignee pills */}
                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        {item.claimedBy.length === 0 ? (
                          <span className="text-[11px] font-medium text-[#A67128] dark:text-amber-300">
                            Unassigned · Tap to claim
                          </span>
                        ) : (
                          item.claimedBy.map((pid) => {
                            const person = participants.find((p) => p.id === pid);
                            if (!person) return null;
                            const tok = getAvatarColor(person.colorIndex);
                            return (
                              <span
                                key={pid}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${tok.chipBg} ${tok.chipText}`}
                              >
                                <span className={`w-1.5 h-1.5 rounded-full ${tok.dot}`} />
                                {person.name}
                              </span>
                            );
                          })
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-money text-sm font-bold text-[#1C1917] dark:text-[#F5F5F4] mr-1">
                        {formatCents(lineTotalCents, currency)}
                      </span>
                      <button
                        type="button"
                        aria-label={`Edit ${item.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          startEditItem(item);
                        }}
                        className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-white hover:bg-[#FFFFFF]/80 dark:hover:bg-white/10 transition-colors cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${item.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteItem(item.id);
                        }}
                        className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[#A8A29E] hover:text-[#D96B52] hover:bg-[#FDF1EC] dark:hover:bg-[#D96B52]/15 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </section>

      {/* Tax, Fees & Tip Section */}
      <section className="cupertino-card rounded-[24px] p-5 space-y-4">
        <h2 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F5F4]">
          Tax, Fees &amp; Tip
        </h2>

        {/* Quick Tip Presets + Custom % */}
        <div>
          <span className="block text-xs font-semibold text-[#57534E] dark:text-[#A8A29E] mb-2">
            Tip Percentage (auto-updates with items)
          </span>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {SPLIT_TIP_PRESETS.map((pct) => {
              const active = tipPercent === pct && customTipInput === '';
              return (
                <motion.button
                  key={pct}
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={() => {
                    setTipPercent(pct);
                    setCustomTipInput('');
                    setManualTipInput('');
                  }}
                  className={`font-money py-2 rounded-full text-xs font-bold border transition-all cursor-pointer min-h-[40px] ${
                    active
                      ? 'bg-[#1C1917] dark:bg-[#F5F5F4] text-[#FAF9F6] dark:text-[#141311] border-[#1C1917] dark:border-[#F5F5F4] shadow-sm'
                      : 'bg-[#FAF9F6] dark:bg-[#141311] text-[#57534E] dark:text-[#D6D3CD] border-[#1C1917]/10 dark:border-white/10 hover:border-[#1C1917]/25'
                  }`}
                >
                  {pct}%
                </motion.button>
              );
            })}
            <div
              className={`relative flex items-center rounded-full border min-h-[40px] px-2.5 transition-all ${
                isCustomTipInvalid
                  ? 'border-[#D96B52] ring-2 ring-[#D96B52]/20 bg-[#FAF9F6] dark:bg-[#141311] text-[#1C1917] dark:text-[#F5F5F4]'
                  : tipPercent >= 0 && customTipInput !== ''
                    ? 'border-[#1C1917] dark:border-[#F5F5F4] ring-2 ring-[#1C1917]/15 dark:ring-white/20 bg-[#F1EFEA] dark:bg-[#25221E] text-[#1C1917] dark:text-[#F5F5F4]'
                    : 'bg-[#FAF9F6] dark:bg-[#141311] text-[#57534E] dark:text-[#D6D3CD] border-[#1C1917]/10 dark:border-white/10 hover:border-[#1C1917]/25'
              }`}
            >
              <input
                type="text"
                inputMode="decimal"
                value={customTipInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  setCustomTipInput(raw);
                  const parsed = parseTipPercentInput(raw);
                  if (parsed.status === 'valid' && parsed.value !== null) {
                    setTipPercent(parsed.value);
                    setManualTipInput('');
                  } else if (parsed.status === 'empty') {
                    setTipPercent(0);
                    setManualTipInput('');
                  }
                }}
                placeholder="Custom"
                aria-label="Custom tip percentage"
                className="font-money w-full bg-transparent text-xs font-bold text-center pr-3 focus:outline-none placeholder:font-sans placeholder:font-semibold placeholder:opacity-70"
              />
              <span className="font-money text-xs font-bold opacity-65 absolute right-2.5 pointer-events-none">
                %
              </span>
            </div>
          </div>
          {isCustomTipInvalid && (
            <p className="mt-1.5 text-xs font-medium text-[#D96B52]">
              Enter a percentage between 0% and 100%
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div>
            <label
              htmlFor="split-tax"
              className="block text-xs font-semibold text-[#57534E] dark:text-[#A8A29E] mb-1.5"
            >
              Tax ({currency})
            </label>
            <input
              id="split-tax"
              type="text"
              inputMode="decimal"
              value={taxInput}
              onChange={(e) => setTaxInput(e.target.value)}
              placeholder="0.00"
              className="font-money w-full rounded-2xl bg-[#FAF9F6] dark:bg-[#141311] border border-[#1C1917]/10 dark:border-white/10 px-4 py-2.5 text-sm text-[#1C1917] dark:text-[#F5F5F4] focus:outline-none focus:ring-2 focus:ring-[#1C1917]/20 dark:focus:ring-white/25"
            />
          </div>

          <div>
            <label
              htmlFor="split-fees"
              className="block text-xs font-semibold text-[#57534E] dark:text-[#A8A29E] mb-1.5"
            >
              Fees ({currency})
            </label>
            <input
              id="split-fees"
              type="text"
              inputMode="decimal"
              value={feesInput}
              onChange={(e) => setFeesInput(e.target.value)}
              placeholder="0.00"
              className="font-money w-full rounded-2xl bg-[#FAF9F6] dark:bg-[#141311] border border-[#1C1917]/10 dark:border-white/10 px-4 py-2.5 text-sm text-[#1C1917] dark:text-[#F5F5F4] focus:outline-none focus:ring-2 focus:ring-[#1C1917]/20 dark:focus:ring-white/25"
            />
          </div>

          <div className="col-span-2 sm:col-span-1">
            <label
              htmlFor="split-tip-manual"
              className="block text-xs font-semibold text-[#57534E] dark:text-[#A8A29E] mb-1.5"
            >
              Tip ({currency}){tipPercent >= 0 ? ` · ${formatTipPercent(tipPercent)}%` : ' · Custom'}
            </label>
            <input
              id="split-tip-manual"
              type="text"
              inputMode="decimal"
              value={tipPercent >= 0 ? centsToInputString(tipCents) : manualTipInput}
              onChange={(e) => {
                setTipPercent(-1);
                setCustomTipInput('');
                setManualTipInput(e.target.value);
              }}
              placeholder="0.00"
              className="font-money w-full rounded-2xl bg-[#FAF9F6] dark:bg-[#141311] border border-[#1C1917]/10 dark:border-white/10 px-4 py-2.5 text-sm text-[#1C1917] dark:text-[#F5F5F4] focus:outline-none focus:ring-2 focus:ring-[#1C1917]/20 dark:focus:ring-white/25"
            />
          </div>
        </div>
      </section>

      {/* Live Per-Person Breakdown Card */}
      <section className="cupertino-card rounded-[26px] p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-[#1C1917]/[0.06] dark:border-white/[0.07]">
          <div>
            <h2 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F5F4]">
              Live Breakdown
            </h2>
            <p className="text-xs text-[#78716C] dark:text-[#A8A29E]">
              Largest-remainder rounding · Zero penny drift
            </p>
          </div>
          <div className="text-right">
            <span className="block text-[11px] font-medium text-[#78716C] dark:text-[#A8A29E]">
              Receipt Total
            </span>
            <span className="font-money text-xl font-bold text-[#1C1917] dark:text-[#FAF9F6]">
              {formatCents(calc.grandTotalCents, currency)}
            </span>
          </div>
        </div>

        <div className="space-y-3">
          {calc.perPerson.map((row) => (
            <div
              key={row.participant.id}
              className="flex items-center justify-between gap-3 py-1"
            >
              <div className="flex items-center gap-3 min-w-0">
                <AvatarBadge
                  name={row.participant.name}
                  colorIndex={row.participant.colorIndex}
                  size="sm"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-[#1C1917] dark:text-[#F5F5F4] truncate">
                      {row.participant.name}
                    </span>
                    {row.isPayer && (
                      <span className="px-2 py-0.5 rounded-full bg-[#E9F1EC] dark:bg-emerald-950/70 text-[#2D7A5E] dark:text-emerald-300 text-[10px] font-bold">
                        Paid
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#78716C] dark:text-[#A8A29E] font-money">
                    {row.itemCount} item{row.itemCount === 1 ? '' : 's'} · tax{' '}
                    {formatCents(row.taxCents, currency)} · tip{' '}
                    {formatCents(row.tipCents, currency)}
                    {calc.feesCents > 0 ? ` · fees ${formatCents(row.feesCents, currency)}` : ''}
                  </p>
                </div>
              </div>

              <span className="font-money text-base font-bold text-[#1C1917] dark:text-[#F5F5F4] shrink-0">
                {formatCents(row.totalCents, currency)}
              </span>
            </div>
          ))}
        </div>

        {saveError && (
          <div className="rounded-2xl bg-[#FDF1EC] dark:bg-[#D96B52]/15 border border-[#D96B52]/30 px-3.5 py-2.5 text-xs text-[#B8543B] dark:text-[#F09A84]">
            {saveError}
          </div>
        )}

        {/* Action Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={handleShareBreakdown}
            disabled={items.length === 0}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-[#F1EFEA] hover:bg-[#E7E3DC] dark:bg-[#2A2723] dark:hover:bg-[#34302B] text-[#1C1917] dark:text-[#F5F5F4] text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer min-h-[48px]"
          >
            <Share2 className="w-4 h-4" />
            Share Breakdown
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-[#1C1917] hover:bg-[#292524] dark:bg-[#F5F5F4] dark:hover:bg-white text-[#FAF9F6] dark:text-[#141311] text-sm font-semibold shadow-sm transition-colors disabled:opacity-60 cursor-pointer min-h-[48px]"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>
              {saving
                ? 'Saving...'
                : isEditingGroupExpense
                  ? 'Save Changes'
                  : !isEditing && selectedGroupId
                    ? 'Save & Post to Group'
                    : 'Save Split'}
            </span>
          </motion.button>
        </div>
      </section>
        </>
      )}

      {/* Delete Split / Group Expense Confirmation Modal */}
      <AppleModal
        open={confirmDeleteOpen}
        onClose={() => {
          if (!deleting) setConfirmDeleteOpen(false);
        }}
        maxWidthClass="sm:max-w-sm"
      >
        <h2 className="font-display text-lg font-bold text-[#1C1917] dark:text-[#F5F5F4]">
          Delete &ldquo;{deleteTargetTitle}&rdquo;?
        </h2>
        <p className="text-sm text-[#78716C] dark:text-[#A8A29E] mt-2 leading-relaxed">
          {isEditingGroupExpense && existingSplit && existingSplit.ownerUid === profile.uid
            ? 'This permanently removes this expense from the group ledger and deletes its linked receipt split.'
            : isEditingGroupExpense
              ? 'This permanently removes this expense from the group ledger.'
              : 'This permanently removes this receipt split from your history.'}
        </p>
        <div className="grid grid-cols-2 gap-2.5 mt-6">
          <button
            type="button"
            disabled={deleting}
            onClick={() => setConfirmDeleteOpen(false)}
            className="py-2.5 rounded-full bg-[#F1EFEA] hover:bg-[#E7E3DC] dark:bg-[#2A2723] dark:hover:bg-[#34302B] text-sm font-semibold text-[#1C1917] dark:text-[#F5F5F4] transition-colors disabled:opacity-60 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={handleConfirmDelete}
            className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-full bg-[#D96B52] hover:bg-[#C65A42] text-white text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
          >
            {deleting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{deleting ? 'Deleting...' : 'Delete'}</span>
          </button>
        </div>
      </AppleModal>
    </div>
  );
}
