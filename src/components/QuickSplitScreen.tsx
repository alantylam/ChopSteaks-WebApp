import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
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
  type ReceiptItem,
  type ReceiptSplit,
  type SplitParticipant,
  type UserProfile,
} from '../types/chopsteaks';
import {
  centsToInputString,
  computeSplitBreakdown,
  formatCents,
  formatSplitShareText,
  generateId,
  hashToColorIndex,
  parseCurrencyToCents,
} from '../lib/math';
import { scanReceiptImage } from '../lib/receiptScanner';
import { addGroupExpense, saveReceiptSplit } from '../lib/firestoreService';
import { AvatarBadge } from './AvatarBadge';

interface QuickSplitScreenProps {
  profile: UserProfile;
  existingSplit?: ReceiptSplit;
  groups: ExpenseGroup[];
  autoScan?: boolean;
  preselectedGroupId?: string;
  onBack: () => void;
  onSaved: (splitId: string, postedGroupId?: string) => void;
  onToast: (message: string) => void;
}

export function QuickSplitScreen({
  profile,
  existingSplit,
  groups,
  autoScan,
  preselectedGroupId,
  onBack,
  onSaved,
  onToast,
}: QuickSplitScreenProps) {
  const isEditing = Boolean(existingSplit);

  // Initialize from existing split, preselected group, or user defaults
  const initialGroup = useMemo(() => {
    const gid = existingSplit?.groupId || preselectedGroupId || '';
    return groups.find((g) => g.id === gid) || null;
  }, [existingSplit?.groupId, preselectedGroupId, groups]);

  const [title, setTitle] = useState(existingSplit?.title || '');
  const [currency, setCurrency] = useState<CurrencySymbol>(
    existingSplit?.currency || initialGroup?.currency || profile.defaultCurrency || '$',
  );
  const [status] = useState<'open' | 'settled'>(existingSplit?.status || 'open');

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
  const [tipPercent, setTipPercent] = useState<number>(() => {
    if (existingSplit) return existingSplit.tipPercent;
    const def = profile.defaultTipPercent;
    if ((SPLIT_TIP_PRESETS as readonly number[]).includes(def)) return def;
    return 18;
  });
  const [manualTipInput, setManualTipInput] = useState(
    existingSplit && existingSplit.tipPercent === -1
      ? centsToInputString(existingSplit.tipCents)
      : '',
  );

  const [paidById, setPaidById] = useState<string>(() => {
    if (existingSplit?.paidById) return existingSplit.paidById;
    if (initialGroup) {
      const me = initialGroup.members.find((m) => m.uid === profile.uid);
      if (me) return me.id;
      return initialGroup.members[0]?.id || '';
    }
    return `u_${profile.uid.slice(0, 14)}`;
  });

  const [selectedGroupId, setSelectedGroupId] = useState<string>(
    existingSplit?.groupId || preselectedGroupId || '',
  );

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

  const personTotalsMap = useMemo(() => {
    const map = new Map<string, number>();
    calc.perPerson.forEach((row) => map.set(row.participant.id, row.totalCents));
    return map;
  }, [calc.perPerson]);

  // Handle selecting a Post-to-Group option on new bills
  const handleSelectPostGroup = (groupId: string) => {
    setSelectedGroupId(groupId);
    if (!groupId) return;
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
    const text = formatSplitShareText(
      { title: title.trim() || 'Receipt Split', currency, paidById },
      calc,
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

  // Save Split (and optionally log itemized breakdown to Group Ledger on new bills)
  const handleSave = async () => {
    setSaveError(null);
    if (items.length === 0) {
      setSaveError('Add at least one item before saving this split.');
      return;
    }
    setSaving(true);
    try {
      const safeTitle = title.trim() || 'Quick Split';
      const splitId = await saveReceiptSplit({
        uid: profile.uid,
        existingSplitId: existingSplit?.id,
        title: safeTitle,
        currency,
        status,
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

      // If posting a new split to a Group, log the itemized breakdown into the group ledger
      let postedGroupId: string | undefined;
      if (!isEditing && selectedGroupId && calc.grandTotalCents > 0) {
        const targetGroup = groups.find((g) => g.id === selectedGroupId);
        if (targetGroup) {
          const shares: Record<string, number> = {};
          let allocatedSum = 0;
          for (const row of calc.perPerson) {
            const memberId = row.participant.linkedMemberId || row.participant.id;
            if (row.totalCents > 0 && targetGroup.members.some((m) => m.id === memberId)) {
              shares[memberId] = (shares[memberId] || 0) + row.totalCents;
              allocatedSum += row.totalCents;
            }
          }

          // If unassigned items remain, assign remainder to payer so group expense balances to exact total
          const payerParticipant = participants.find((p) => p.id === paidById) || participants[0];
          const payerMemberId =
            payerParticipant?.linkedMemberId ||
            targetGroup.members.find((m) => m.uid === profile.uid)?.id ||
            targetGroup.members[0]?.id;

          if (payerMemberId) {
            const diff = calc.grandTotalCents - allocatedSum;
            if (diff > 0) {
              shares[payerMemberId] = (shares[payerMemberId] || 0) + diff;
            }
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

  const activeParticipantObj = participants.find((p) => p.id === activeClaimer) || null;
  const activeColorToken = activeParticipantObj
    ? getAvatarColor(activeParticipantObj.colorIndex)
    : null;

  return (
    <div className="space-y-5 pb-28 md:pb-14">
      {/* Header */}
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Go back"
            className="w-10 h-10 rounded-full bg-white dark:bg-[#1C1C1E] border border-black/[0.08] dark:border-white/[0.10] inline-flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white truncate">
              {isEditing ? 'Edit Receipt Split' : 'Quick Split'}
            </h1>
            <p className="text-xs text-[#6C6C70] dark:text-[#98989F]">
              Exact cent math · Proportional tax & tip
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleShareBreakdown}
          disabled={items.length === 0}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white dark:bg-[#1C1C1E] border border-black/[0.08] dark:border-white/[0.10] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer shrink-0 min-h-[40px]"
        >
          <Share2 className="w-4 h-4" />
          Share
        </button>
      </header>

      {/* AI Receipt Scanner Dropzone */}
      <section
        ref={scanSectionRef}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`rounded-2xl border-2 border-dashed p-5 transition-all ${
          isDragging
            ? 'border-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/50'
            : 'border-emerald-200/90 dark:border-emerald-800/60 bg-white dark:bg-[#1C1C1E]'
        } shadow-[0_6px_20px_-14px_rgba(15,23,42,0.12)]`}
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
          <div className="flex flex-col items-center justify-center py-5 text-center">
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 dark:bg-emerald-950/80 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-3">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
            <p className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Scanning receipt with AI Vision...
            </p>
            <p className="text-xs text-[#6C6C70] dark:text-[#98989F] mt-1">
              Extracting merchant, line items, tax, and tip
            </p>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <span className="w-11 h-11 rounded-2xl bg-emerald-100/90 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" />
              </span>
              <div>
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  AI Receipt Scanner
                </h2>
                <p className="text-xs text-[#6C6C70] dark:text-[#98989F] mt-0.5">
                  Drag & drop a receipt photo, upload an image, or snap with your camera.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#0A8F5C] hover:bg-[#087A4E] dark:bg-[#30D158] dark:hover:bg-[#28BC4D] text-white dark:text-black text-xs font-semibold transition-colors cursor-pointer min-h-[42px]"
              >
                <Camera className="w-4 h-4" />
                Camera
              </button>
              <button
                type="button"
                onClick={() => uploadInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold transition-colors cursor-pointer min-h-[42px]"
              >
                <Upload className="w-4 h-4" />
                Upload
              </button>
            </div>
          </div>
        )}

        {scanSuccess && (
          <div className="mt-4 flex items-start justify-between gap-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
              <span>{scanSuccess}</span>
            </div>
            <button
              type="button"
              onClick={() => setScanSuccess(null)}
              aria-label="Dismiss success banner"
              className="text-emerald-600 hover:text-emerald-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {scanWarning && (
          <div className="mt-4 flex items-start justify-between gap-3 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <span>{scanWarning}</span>
            </div>
            <button
              type="button"
              onClick={() => setScanWarning(null)}
              aria-label="Dismiss warning banner"
              className="text-amber-600 hover:text-amber-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {scanError && (
          <div className="mt-4 flex items-start justify-between gap-3 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-3.5 py-2.5 text-xs text-[#E85D4A] dark:text-rose-200">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{scanError}</span>
            </div>
            <button
              type="button"
              onClick={() => setScanError(null)}
              aria-label="Dismiss error banner"
              className="text-rose-500 hover:text-rose-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </section>

      {/* Merchant, Currency, Paid By & Optional Post to Group */}
      <section className="bg-white dark:bg-[#1C1C1E] rounded-2xl border border-black/[0.08] dark:border-white/[0.10] shadow-[0_6px_22px_-14px_rgba(15,23,42,0.1)] p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_116px] gap-3">
          <div>
            <label
              htmlFor="split-title"
              className="block text-xs font-semibold text-[#6C6C70] dark:text-[#98989F] mb-1.5"
            >
              Merchant or Bill Title
            </label>
            <input
              id="split-title"
              type="text"
              value={title}
              maxLength={120}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Bistro Verde Dinner"
              className="w-full rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-white/[0.14] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label
              htmlFor="split-currency"
              className="block text-xs font-semibold text-[#6C6C70] dark:text-[#98989F] mb-1.5"
            >
              Currency
            </label>
            <select
              id="split-currency"
              value={currency}
              disabled={Boolean(selectedGroupId)}
              onChange={(e) => setCurrency(e.target.value as CurrencySymbol)}
              className="w-full rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-white/[0.14] px-3 py-2.5 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-60"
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
              className="block text-xs font-semibold text-[#6C6C70] dark:text-[#98989F] mb-1.5"
            >
              Paid by
            </label>
            <select
              id="split-paid-by"
              value={paidById}
              onChange={(e) => setPaidById(e.target.value)}
              className="w-full rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-white/[0.14] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {participants.map((p) => (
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
                className="block text-xs font-semibold text-[#6C6C70] dark:text-[#98989F] mb-1.5"
              >
                Post to Group (optional)
              </label>
              <select
                id="split-group-link"
                value={selectedGroupId}
                onChange={(e) => handleSelectPostGroup(e.target.value)}
                className="w-full rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-white/[0.14] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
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

      {/* 1-Tap Claiming Participant Chip Bar */}
      <section className="bg-white dark:bg-[#1C1C1E] rounded-2xl border border-black/[0.08] dark:border-white/[0.10] shadow-[0_6px_22px_-14px_rgba(15,23,42,0.1)] p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              1-Tap Claiming
            </h2>
            <p className="text-xs text-[#6C6C70] dark:text-[#98989F]">
              Select a person, then tap receipt items below to assign them.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSplitAllEvenly}
            disabled={items.length === 0}
            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-40 cursor-pointer"
          >
            Split all evenly
          </button>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {/* Everyone chip */}
          <button
            type="button"
            onClick={() => setActiveClaimer('everyone')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-semibold border transition-all shrink-0 cursor-pointer min-h-[40px] ${
              activeClaimer === 'everyone'
                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white shadow-sm'
                : 'bg-slate-50 dark:bg-slate-900/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/[0.14] hover:bg-slate-100'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Everyone</span>
          </button>

          {participants.map((p) => {
            const token = getAvatarColor(p.colorIndex);
            const selected = activeClaimer === p.id;
            const liveTotal = personTotalsMap.get(p.id) ?? 0;

            return (
              <div
                key={p.id}
                className={`inline-flex items-center gap-1.5 pl-1.5 pr-2.5 py-1 rounded-full border transition-all shrink-0 min-h-[40px] ${
                  selected
                    ? `${token.softBg} ${token.softBorder} ring-2 ring-offset-1 ring-emerald-500/30 dark:ring-offset-[#151E1B]`
                    : 'bg-white dark:bg-slate-900/70 border-slate-200 dark:border-white/[0.14] hover:border-slate-300'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveClaimer(p.id)}
                  className="inline-flex items-center gap-2 text-left cursor-pointer"
                >
                  <AvatarBadge name={p.name} colorIndex={p.colorIndex} size="xs" />
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {p.name}
                  </span>
                  <span className="font-money text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    {formatCents(liveTotal, currency)}
                  </span>
                </button>

                {selected && participants.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Remove ${p.name}`}
                    onClick={() => handleRemovePerson(p.id)}
                    className="w-5 h-5 rounded-full bg-slate-900/10 dark:bg-white/15 hover:bg-rose-500 hover:text-white inline-flex items-center justify-center text-slate-600 dark:text-slate-200 transition-colors cursor-pointer ml-0.5"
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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-dashed border-emerald-400 dark:border-emerald-700 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-xs font-semibold shrink-0 cursor-pointer min-h-[40px]"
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
              className="flex-1 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-white/[0.14] px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-2xl bg-[#0A8F5C] hover:bg-[#087A4E] dark:bg-[#30D158] dark:hover:bg-[#28BC4D] text-white dark:text-black text-xs font-semibold cursor-pointer min-h-[40px]"
            >
              Add
            </button>
            <button
              type="button"
              onClick={() => {
                setAddingPerson(false);
                setNewPersonName('');
              }}
              className="px-3 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-semibold cursor-pointer min-h-[40px]"
            >
              Cancel
            </button>
          </form>
        )}
      </section>

      {/* Receipt Items + Inline Quick-Add */}
      <section className="bg-white dark:bg-[#1C1C1E] rounded-2xl border border-black/[0.08] dark:border-white/[0.10] shadow-[0_6px_22px_-14px_rgba(15,23,42,0.1)] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            Receipt Items ({items.length})
          </h2>
          <span className="font-money text-xs font-semibold text-[#6C6C70] dark:text-[#98989F]">
            Subtotal {formatCents(calc.itemsSubtotalCents, currency)}
          </span>
        </div>

        {/* Unassigned Items Warning Banner */}
        {calc.unassignedCount > 0 && (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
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
            className="rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-white/[0.14] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <input
            type="text"
            inputMode="decimal"
            value={newItemPrice}
            onChange={(e) => setNewItemPrice(e.target.value)}
            placeholder={`${currency}0.00`}
            className="font-money rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-white/[0.14] px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <input
            type="number"
            min={1}
            max={99}
            value={newItemQty}
            onChange={(e) => setNewItemQty(e.target.value)}
            aria-label="Quantity"
            className="font-money rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-white/[0.14] px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-2xl bg-[#0A8F5C] hover:bg-[#087A4E] dark:bg-[#30D158] dark:hover:bg-[#28BC4D] text-white dark:text-black text-sm font-semibold transition-colors cursor-pointer min-h-[42px]"
          >
            <Plus className="w-4 h-4" />
            Add
          </button>
        </form>

        {/* Item Cards */}
        {items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 dark:border-white/[0.10] py-8 px-4 text-center text-sm text-[#6C6C70] dark:text-[#98989F]">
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
                    ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800'
                    : 'bg-slate-50/70 dark:bg-slate-900/50 border-black/[0.08] dark:border-white/[0.10] hover:border-slate-300 dark:hover:border-slate-700';

              if (isEditingThis) {
                return (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-emerald-400 dark:border-emerald-700 bg-emerald-50/30 dark:bg-emerald-950/20 p-3 space-y-2.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_110px_70px] gap-2">
                      <input
                        type="text"
                        value={editItemName}
                        maxLength={100}
                        onChange={(e) => setEditItemName(e.target.value)}
                        className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/[0.14] px-3 py-2 text-sm text-slate-900 dark:text-white"
                      />
                      <input
                        type="text"
                        inputMode="decimal"
                        value={editItemPrice}
                        onChange={(e) => setEditItemPrice(e.target.value)}
                        className="font-money rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/[0.14] px-3 py-2 text-sm text-slate-900 dark:text-white"
                      />
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={editItemQty}
                        onChange={(e) => setEditItemQty(e.target.value)}
                        className="font-money rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/[0.14] px-3 py-2 text-sm text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingItemId(null)}
                        className="px-3 py-1.5 rounded-xl bg-slate-200/80 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => saveEditItem(item.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Done
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={item.id}
                  onClick={() => handleToggleItemClaim(item.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleToggleItemClaim(item.id);
                    }
                  }}
                  className={`rounded-2xl border p-3.5 transition-all cursor-pointer select-none ${cardStyle}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm text-slate-900 dark:text-white truncate">
                          {item.name}
                        </span>
                        {item.quantity > 1 && (
                          <span className="font-money text-xs text-[#6C6C70] dark:text-[#98989F] shrink-0">
                            ×{item.quantity} ({formatCents(item.unitPriceCents, currency)})
                          </span>
                        )}
                      </div>

                      {/* Color-coded assignee pills */}
                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        {item.claimedBy.length === 0 ? (
                          <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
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
                      <span className="font-money text-sm font-bold text-slate-900 dark:text-white mr-1">
                        {formatCents(lineTotalCents, currency)}
                      </span>
                      <button
                        type="button"
                        aria-label={`Edit ${item.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          startEditItem(item);
                        }}
                        className="w-8 h-8 rounded-full inline-flex items-center justify-center text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-white/80 dark:hover:bg-slate-800 transition-colors cursor-pointer"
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
                        className="w-8 h-8 rounded-full inline-flex items-center justify-center text-slate-400 hover:text-[#E85D4A] hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Tax, Fees & Tip Section */}
      <section className="bg-white dark:bg-[#1C1C1E] rounded-2xl border border-black/[0.08] dark:border-white/[0.10] shadow-[0_6px_22px_-14px_rgba(15,23,42,0.1)] p-5 space-y-4">
        <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
          Tax, Fees & Tip
        </h2>

        {/* Quick Tip Presets */}
        <div>
          <span className="block text-xs font-semibold text-[#6C6C70] dark:text-[#98989F] mb-2">
            Tip Preset (auto-updates with items)
          </span>
          <div className="grid grid-cols-5 gap-2">
            {SPLIT_TIP_PRESETS.map((pct) => {
              const active = tipPercent === pct;
              return (
                <button
                  key={pct}
                  type="button"
                  onClick={() => {
                    setTipPercent(pct);
                    setManualTipInput('');
                  }}
                  className={`font-money py-2 rounded-2xl text-xs font-bold border transition-all cursor-pointer min-h-[40px] ${
                    active
                      ? 'bg-[#0A8F5C] dark:bg-[#30D158] text-white dark:text-black border-[#0A8F5C] dark:border-[#30D158] shadow-sm'
                      : 'bg-slate-50 dark:bg-slate-900/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/[0.14] hover:border-emerald-300'
                  }`}
                >
                  {pct}%
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div>
            <label
              htmlFor="split-tax"
              className="block text-xs font-semibold text-[#6C6C70] dark:text-[#98989F] mb-1.5"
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
              className="font-money w-full rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-white/[0.14] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label
              htmlFor="split-fees"
              className="block text-xs font-semibold text-[#6C6C70] dark:text-[#98989F] mb-1.5"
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
              className="font-money w-full rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-white/[0.14] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="col-span-2 sm:col-span-1">
            <label
              htmlFor="split-tip-manual"
              className="block text-xs font-semibold text-[#6C6C70] dark:text-[#98989F] mb-1.5"
            >
              Tip ({currency}){tipPercent >= 0 ? ` · ${tipPercent}%` : ' · Custom'}
            </label>
            <input
              id="split-tip-manual"
              type="text"
              inputMode="decimal"
              value={tipPercent >= 0 ? centsToInputString(tipCents) : manualTipInput}
              onChange={(e) => {
                setTipPercent(-1);
                setManualTipInput(e.target.value);
              }}
              placeholder="0.00"
              className="font-money w-full rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-white/[0.14] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </div>
      </section>

      {/* Live Per-Person Breakdown Card */}
      <section className="bg-white dark:bg-[#1C1C1E] rounded-2xl border border-emerald-200/80 dark:border-emerald-900/60 shadow-[0_10px_28px_-14px_rgba(5,150,105,0.18)] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-white/[0.10]">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Live Breakdown
            </h2>
            <p className="text-xs text-[#6C6C70] dark:text-[#98989F]">
              Largest-remainder rounding · Zero penny drift
            </p>
          </div>
          <div className="text-right">
            <span className="block text-[11px] font-medium text-[#6C6C70] dark:text-[#98989F]">
              Receipt Total
            </span>
            <span className="font-money text-xl font-bold text-emerald-700 dark:text-emerald-400">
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
                    <span className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                      {row.participant.name}
                    </span>
                    {row.isPayer && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                        Paid
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#6C6C70] dark:text-[#98989F] font-money">
                    {row.itemCount} item{row.itemCount === 1 ? '' : 's'} · tax{' '}
                    {formatCents(row.taxCents, currency)} · tip{' '}
                    {formatCents(row.tipCents, currency)}
                    {calc.feesCents > 0 ? ` · fees ${formatCents(row.feesCents, currency)}` : ''}
                  </p>
                </div>
              </div>

              <span className="font-money text-base font-bold text-slate-900 dark:text-white shrink-0">
                {formatCents(row.totalCents, currency)}
              </span>
            </div>
          ))}
        </div>

        {saveError && (
          <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs text-[#E85D4A] dark:text-rose-200">
            {saveError}
          </div>
        )}

        {/* Action Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
          <button
            type="button"
            onClick={handleShareBreakdown}
            disabled={items.length === 0}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-900 dark:text-white text-sm font-semibold transition-all active:scale-[0.98] disabled:opacity-50 cursor-pointer min-h-[48px]"
          >
            <Share2 className="w-4 h-4" />
            Share Breakdown
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-[#0A8F5C] hover:bg-[#087A4E] dark:bg-[#30D158] dark:hover:bg-[#28BC4D] text-white dark:text-black text-sm font-semibold shadow-md shadow-emerald-600/20 transition-all active:scale-[0.98] disabled:opacity-60 cursor-pointer min-h-[48px]"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>
              {saving
                ? 'Saving...'
                : !isEditing && selectedGroupId
                  ? 'Save & Post to Group'
                  : 'Save Split'}
            </span>
          </button>
        </div>
      </section>
    </div>
  );
}
