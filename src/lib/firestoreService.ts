import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  generateId,
  generateInviteCode,
  hashToColorIndex,
  normalizeETransferEmail,
  normalizeTipPercent,
} from './math';
import type {
  CurrencySymbol,
  DefaultTipPreset,
  ExpenseGroup,
  ExpenseSplitMode,
  GroupCategory,
  GroupExpense,
  GroupMember,
  ReceiptItem,
  ReceiptSplit,
  SplitParticipant,
  UserProfile,
} from '../types/chopsteaks';

function readDefaultTipPercent(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val) && val >= 0 && val <= 100) {
    return normalizeTipPercent(val);
  }
  return 18;
}

function tsToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'number') return val;
  return Date.now();
}

// ============================================================================
// User Profile & Preferences (/users/{uid})
// ============================================================================
export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: user.uid,
        displayName: String(data.displayName || user.displayName || 'ChopSteaks User'),
        email: String(data.email || user.email || ''),
        photoURL: String(data.photoURL || user.photoURL || ''),
        darkMode: Boolean(data.darkMode),
        billDisplayName: String(data.billDisplayName || user.displayName?.split(' ')[0] || 'Me'),
        defaultCurrency: (data.defaultCurrency as CurrencySymbol) || '$',
        defaultTipPercent: readDefaultTipPercent(data.defaultTipPercent),
        eTransferEmail: typeof data.eTransferEmail === 'string' ? data.eTransferEmail : '',
        createdAtMs: tsToMs(data.createdAt),
        updatedAtMs: tsToMs(data.updatedAt),
      };
    }

    const displayName = (user.displayName || 'ChopSteaks User').trim().slice(0, 80);
    const firstName = (displayName.split(/\s+/)[0] || 'Me').slice(0, 60);
    const initialDoc = {
      uid: user.uid,
      displayName,
      email: (user.email || '').slice(0, 254),
      photoURL: (user.photoURL || '').slice(0, 600),
      darkMode: false,
      billDisplayName: firstName,
      defaultCurrency: '$' as CurrencySymbol,
      defaultTipPercent: 18 as DefaultTipPreset,
      eTransferEmail: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, initialDoc);
    const now = Date.now();
    return {
      ...initialDoc,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
) {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      onData({
        uid,
        displayName: String(d.displayName || 'User'),
        email: String(d.email || ''),
        photoURL: String(d.photoURL || ''),
        darkMode: Boolean(d.darkMode),
        billDisplayName: String(d.billDisplayName || 'Me'),
        defaultCurrency: (d.defaultCurrency as CurrencySymbol) || '$',
        defaultTipPercent: readDefaultTipPercent(d.defaultTipPercent),
        eTransferEmail: typeof d.eTransferEmail === 'string' ? d.eTransferEmail : '',
        createdAtMs: tsToMs(d.createdAt),
        updatedAtMs: tsToMs(d.updatedAt),
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    },
  );
}

export async function updateUserProfile(
  uid: string,
  updates: Partial<
    Pick<
      UserProfile,
      'darkMode' | 'billDisplayName' | 'defaultCurrency' | 'defaultTipPercent' | 'eTransferEmail'
    >
  >,
) {
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (typeof updates.darkMode === 'boolean') payload.darkMode = updates.darkMode;
    if (typeof updates.billDisplayName === 'string') {
      const cleaned = updates.billDisplayName.trim().slice(0, 60);
      if (cleaned.length > 0) payload.billDisplayName = cleaned;
    }
    if (updates.defaultCurrency) payload.defaultCurrency = updates.defaultCurrency;
    if (typeof updates.defaultTipPercent === 'number' && Number.isFinite(updates.defaultTipPercent)) {
      payload.defaultTipPercent = normalizeTipPercent(updates.defaultTipPercent);
    }
    if (typeof updates.eTransferEmail === 'string') {
      payload.eTransferEmail = normalizeETransferEmail(updates.eTransferEmail);
    }
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ============================================================================
// Receipt Splits (/splits/{splitId})
// ============================================================================
function sanitizeSettledIds(
  raw: unknown,
  paidById: string,
  validIds?: Set<string>,
): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const id = item.slice(0, 64);
    if (!id || id === paidById || seen.has(id)) continue;
    if (validIds && !validIds.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= 20) break;
  }
  return out;
}

function mapSplitDoc(
  id: string,
  data: Record<string, unknown>,
  fallbackOwnerUid = '',
): ReceiptSplit {
  const status: 'open' | 'settled' = data.status === 'settled' ? 'settled' : 'open';
  const participants = Array.isArray(data.participants)
    ? (data.participants as SplitParticipant[])
    : [];
  const paidById = String(data.paidById || '');
  const settledParticipantIds = Array.isArray(data.settledParticipantIds)
    ? sanitizeSettledIds(data.settledParticipantIds, paidById)
    : status === 'settled'
      ? sanitizeSettledIds(
          participants.filter((p) => p.id !== paidById).map((p) => p.id),
          paidById,
        )
      : [];

  return {
    id,
    ownerUid: String(data.ownerUid || fallbackOwnerUid),
    title: String(data.title || 'Untitled Split'),
    currency: (data.currency as CurrencySymbol) || '$',
    status,
    settledParticipantIds,
    participants,
    items: Array.isArray(data.items) ? (data.items as ReceiptItem[]) : [],
    taxCents: Math.round(Number(data.taxCents || 0)),
    tipCents: Math.round(Number(data.tipCents || 0)),
    feesCents: Math.round(Number(data.feesCents || 0)),
    tipPercent: normalizeTipPercent(Number(data.tipPercent ?? -1), { allowManual: true }),
    paidById,
    totalCents: Math.round(Number(data.totalCents || 0)),
    groupId: String(data.groupId || ''),
    createdAtMs: tsToMs(data.createdAt),
    updatedAtMs: tsToMs(data.updatedAt),
  };
}

export function subscribeUserSplits(
  uid: string,
  onData: (splits: ReceiptSplit[]) => void,
) {
  const path = 'splits';
  const q = query(
    collection(db, path),
    where('ownerUid', '==', uid),
    limit(60),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: ReceiptSplit[] = snapshot.docs.map((d) =>
        mapSplitDoc(d.id, d.data() as Record<string, unknown>, uid),
      );
      rows.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(rows);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function getReceiptSplit(splitId: string): Promise<ReceiptSplit | null> {
  const path = `splits/${splitId}`;
  try {
    const snap = await getDoc(doc(db, 'splits', splitId));
    if (!snap.exists()) return null;
    return mapSplitDoc(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveReceiptSplit(params: {
  uid: string;
  existingSplitId?: string;
  title: string;
  currency: CurrencySymbol;
  status: 'open' | 'settled';
  settledParticipantIds?: string[];
  participants: SplitParticipant[];
  items: ReceiptItem[];
  taxCents: number;
  tipCents: number;
  feesCents?: number;
  tipPercent: number;
  paidById: string;
  totalCents: number;
  groupId: string;
}): Promise<string> {
  const splitId = params.existingSplitId || generateId('spl');
  const path = `splits/${splitId}`;

  const cleanParticipants = params.participants.slice(0, 20).map((p, idx) => ({
    id: p.id.slice(0, 64),
    name: (p.name.trim() || `Person ${idx + 1}`).slice(0, 60),
    colorIndex: Math.abs(Math.floor(p.colorIndex)) % 8,
    linkedMemberId: (p.linkedMemberId || '').slice(0, 64),
  }));

  const cleanItems = params.items.slice(0, 100).map((it) => ({
    id: it.id.slice(0, 64),
    name: (it.name.trim() || 'Item').slice(0, 100),
    quantity: Math.max(1, Math.min(99, Math.round(it.quantity || 1))),
    unitPriceCents: Math.max(0, Math.min(100_000_000, Math.round(it.unitPriceCents || 0))),
    claimedBy: Array.isArray(it.claimedBy) ? it.claimedBy.slice(0, 20) : [],
  }));

  const safeTitle = (params.title.trim() || 'Quick Split').slice(0, 120);
  const safePaidById =
    cleanParticipants.find((p) => p.id === params.paidById)?.id ||
    cleanParticipants[0]?.id ||
    'me';

  const validParticipantIds = new Set(cleanParticipants.map((p) => p.id));
  const cleanSettledParticipantIds = sanitizeSettledIds(
    params.settledParticipantIds,
    safePaidById,
    validParticipantIds,
  );

  const basePayload = {
    title: safeTitle,
    currency: params.currency,
    status: params.status,
    settledParticipantIds: cleanSettledParticipantIds,
    participants: cleanParticipants,
    items: cleanItems,
    taxCents: Math.max(0, Math.min(100_000_000, Math.round(params.taxCents))),
    tipCents: Math.max(0, Math.min(100_000_000, Math.round(params.tipCents))),
    feesCents: Math.max(0, Math.min(100_000_000, Math.round(params.feesCents ?? 0))),
    tipPercent: normalizeTipPercent(params.tipPercent, { allowManual: true }),
    paidById: safePaidById,
    totalCents: Math.max(0, Math.min(200_000_000, Math.round(params.totalCents))),
    groupId: (params.groupId || '').slice(0, 128),
    updatedAt: serverTimestamp(),
  };

  try {
    if (params.existingSplitId) {
      await updateDoc(doc(db, 'splits', splitId), basePayload);
    } else {
      await setDoc(doc(db, 'splits', splitId), {
        ownerUid: params.uid,
        ...basePayload,
        createdAt: serverTimestamp(),
      });
    }
    return splitId;
  } catch (error) {
    handleFirestoreError(
      error,
      params.existingSplitId ? OperationType.UPDATE : OperationType.CREATE,
      path,
    );
  }
}

export async function updateSplitSettlement(
  splitId: string,
  settledParticipantIds: string[],
  status: 'open' | 'settled',
) {
  const path = `splits/${splitId}`;
  const cleanIds = sanitizeSettledIds(settledParticipantIds, '');
  try {
    await updateDoc(doc(db, 'splits', splitId), {
      settledParticipantIds: cleanIds,
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleSplitStatus(
  splitId: string,
  nextStatus: 'open' | 'settled',
  settledParticipantIds?: string[],
) {
  const path = `splits/${splitId}`;
  const payload: Record<string, unknown> = {
    status: nextStatus,
    updatedAt: serverTimestamp(),
  };
  if (settledParticipantIds !== undefined) {
    payload.settledParticipantIds = sanitizeSettledIds(settledParticipantIds, '');
  }
  try {
    await updateDoc(doc(db, 'splits', splitId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteReceiptSplit(splitId: string) {
  const path = `splits/${splitId}`;
  try {
    await deleteDoc(doc(db, 'splits', splitId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// Multi-User Groups (/groups/{groupId}) & Invite Codes (/inviteCodes/{code})
// ============================================================================
export function subscribeUserGroups(
  uid: string,
  onData: (groups: ExpenseGroup[]) => void,
) {
  const path = 'groups';
  const q = query(
    collection(db, path),
    where('memberUids', 'array-contains', uid),
    limit(40),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: ExpenseGroup[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name || 'Untitled Group'),
          category: (data.category as GroupCategory) || 'Other',
          currency: (data.currency as CurrencySymbol) || '$',
          ownerUid: String(data.ownerUid || ''),
          memberUids: Array.isArray(data.memberUids) ? (data.memberUids as string[]) : [],
          members: Array.isArray(data.members) ? (data.members as GroupMember[]) : [],
          inviteCode: String(data.inviteCode || ''),
          createdAtMs: tsToMs(data.createdAt),
          updatedAtMs: tsToMs(data.updatedAt),
        };
      });
      list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function syncMemberETransferEmailAcrossGroups(
  uid: string,
  groups: ExpenseGroup[],
  rawEmail: string,
): Promise<void> {
  const email = normalizeETransferEmail(rawEmail);
  const groupsToUpdate = groups.filter((group) =>
    group.members.some((m) => m.uid === uid && (m.eTransferEmail || '') !== email),
  );
  if (groupsToUpdate.length === 0) return;

  const batch = writeBatch(db);
  for (const group of groupsToUpdate) {
    const updatedMembers = group.members.map((m) =>
      m.uid === uid ? { ...m, eTransferEmail: email } : m,
    );
    batch.update(doc(db, 'groups', group.id), {
      members: updatedMembers,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'groups');
  }
}

export async function createGroup(params: {
  ownerUid: string;
  ownerDisplayName: string;
  ownerETransferEmail?: string;
  name: string;
  category: GroupCategory;
  currency: CurrencySymbol;
  manualMemberNames: string[];
}): Promise<string> {
  const groupId = generateId('grp');
  const inviteCode = generateInviteCode(7);
  const safeName = params.name.trim().slice(0, 80) || 'New Group';
  const normalizedEmail = params.ownerETransferEmail
    ? normalizeETransferEmail(params.ownerETransferEmail)
    : '';

  const ownerMember: GroupMember = {
    id: `u_${params.ownerUid.slice(0, 14)}`,
    name: (params.ownerDisplayName.trim() || 'Me').slice(0, 60),
    uid: params.ownerUid,
    colorIndex: hashToColorIndex(params.ownerUid),
    ...(normalizedEmail ? { eTransferEmail: normalizedEmail } : {}),
  };

  const manualMembers: GroupMember[] = params.manualMemberNames
    .map((n) => n.trim())
    .filter(Boolean)
    .slice(0, 20)
    .map((mName, idx) => ({
      id: generateId('mem'),
      name: mName.slice(0, 60),
      uid: '',
      colorIndex: (ownerMember.colorIndex + idx + 1) % 8,
    }));

  const batch = writeBatch(db);
  batch.set(doc(db, 'groups', groupId), {
    name: safeName,
    category: params.category,
    currency: params.currency,
    ownerUid: params.ownerUid,
    memberUids: [params.ownerUid],
    members: [ownerMember, ...manualMembers],
    inviteCode,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'inviteCodes', inviteCode), {
    groupId,
    groupName: safeName,
    createdByUid: params.ownerUid,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return groupId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `groups/${groupId}`);
  }
}

export async function joinGroupByInviteCode(params: {
  rawCode: string;
  uid: string;
  displayName: string;
  eTransferEmail?: string;
  existingGroupIds: string[];
}): Promise<{ groupId: string; alreadyMember: boolean; groupName: string }> {
  const code = params.rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 6 || code.length > 10) {
    throw new Error('Invite codes must be 6 to 10 letters or numbers.');
  }

  let inviteSnap;
  try {
    inviteSnap = await getDoc(doc(db, 'inviteCodes', code));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `inviteCodes/${code}`);
  }

  if (!inviteSnap.exists()) {
    throw new Error('No group found with that invite code. Double-check and try again.');
  }

  const inviteData = inviteSnap.data();
  const groupId = String(inviteData.groupId || '');
  const groupName = String(inviteData.groupName || 'Group');

  if (!groupId) {
    throw new Error('That invite code is no longer valid.');
  }

  if (params.existingGroupIds.includes(groupId)) {
    return { groupId, alreadyMember: true, groupName };
  }

  const normalizedEmail = params.eTransferEmail
    ? normalizeETransferEmail(params.eTransferEmail)
    : '';
  const newMember: GroupMember = {
    id: `u_${params.uid.slice(0, 14)}`,
    name: (params.displayName.trim() || 'Member').slice(0, 60),
    uid: params.uid,
    colorIndex: hashToColorIndex(params.uid),
    ...(normalizedEmail ? { eTransferEmail: normalizedEmail } : {}),
  };

  try {
    await updateDoc(doc(db, 'groups', groupId), {
      memberUids: arrayUnion(params.uid),
      members: arrayUnion(newMember),
      updatedAt: serverTimestamp(),
    });
    return { groupId, alreadyMember: false, groupName };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `groups/${groupId}`);
  }
}

export async function addManualMemberToGroup(group: ExpenseGroup, rawName: string) {
  const cleaned = rawName.trim().slice(0, 60);
  if (!cleaned) return;
  if (group.members.length >= 30) {
    throw new Error('Groups can have up to 30 members.');
  }

  const nextMember: GroupMember = {
    id: generateId('mem'),
    name: cleaned,
    uid: '',
    colorIndex: (group.members.length + hashToColorIndex(cleaned)) % 8,
  };

  const path = `groups/${group.id}`;
  try {
    await updateDoc(doc(db, 'groups', group.id), {
      members: [...group.members, nextMember],
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeMemberFromGroup(group: ExpenseGroup, member: GroupMember): Promise<void> {
  if (member.uid && member.uid === group.ownerUid) {
    throw new Error('The group creator cannot be removed. Use Leave or Delete Group instead.');
  }
  if (group.members.length <= 1) {
    throw new Error('A group must have at least one member.');
  }

  const updatedMembers = group.members.filter((m) => m.id !== member.id);
  if (updatedMembers.length === group.members.length) {
    return;
  }

  const path = `groups/${group.id}`;
  try {
    if (member.uid && group.memberUids.includes(member.uid)) {
      await updateDoc(doc(db, 'groups', group.id), {
        memberUids: arrayRemove(member.uid),
        members: updatedMembers,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'groups', group.id), {
        members: updatedMembers,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function leaveGroup(group: ExpenseGroup, uid: string): Promise<'left' | 'deleted'> {
  const remainingUids = group.memberUids.filter((id) => id !== uid);

  if (remainingUids.length === 0) {
    await deleteGroup(group);
    return 'deleted';
  }

  // Keep member name in historical expenses, detach uid and payment email so they are no longer linked
  const updatedMembers = group.members.map((m) =>
    m.uid === uid ? { ...m, uid: '', eTransferEmail: '' } : m,
  );

  const path = `groups/${group.id}`;
  try {
    if (group.ownerUid === uid) {
      const nextOwnerUid = remainingUids[0];
      await updateDoc(doc(db, 'groups', group.id), {
        ownerUid: nextOwnerUid,
        memberUids: arrayRemove(uid),
        members: updatedMembers,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'groups', group.id), {
        memberUids: arrayRemove(uid),
        members: updatedMembers,
        updatedAt: serverTimestamp(),
      });
    }
    return 'left';
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteGroup(group: ExpenseGroup) {
  const path = `groups/${group.id}`;
  try {
    await deleteDoc(doc(db, 'groups', group.id));
    if (group.inviteCode) {
      try {
        await deleteDoc(doc(db, 'inviteCodes', group.inviteCode));
      } catch {
        // Ignore if invite code was already cleaned up
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// Group Expenses (/groups/{groupId}/expenses/{expenseId})
// ============================================================================
export function subscribeGroupExpenses(
  groupId: string,
  onData: (expenses: GroupExpense[]) => void,
) {
  const path = `groups/${groupId}/expenses`;
  const q = query(
    collection(db, 'groups', groupId, 'expenses'),
    orderBy('createdAt', 'desc'),
    limit(100),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: GroupExpense[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          groupId,
          description: String(data.description || 'Expense'),
          amountCents: Math.round(Number(data.amountCents || 0)),
          paidByMemberId: String(data.paidByMemberId || ''),
          isSettlement: Boolean(data.isSettlement),
          splitMode: (data.splitMode as ExpenseSplitMode) || 'equal',
          shares: (data.shares && typeof data.shares === 'object'
            ? data.shares
            : {}) as Record<string, number>,
          createdByUid: String(data.createdByUid || ''),
          linkedSplitId: String(data.linkedSplitId || ''),
          createdAtMs: tsToMs(data.createdAt),
        };
      });
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function addGroupExpense(params: {
  groupId: string;
  description: string;
  amountCents: number;
  paidByMemberId: string;
  isSettlement: boolean;
  splitMode: ExpenseSplitMode;
  shares: Record<string, number>;
  createdByUid: string;
  linkedSplitId?: string;
}): Promise<string> {
  const expenseId = generateId('exp');
  const path = `groups/${params.groupId}/expenses/${expenseId}`;

  const cleanShares: Record<string, number> = {};
  for (const [k, v] of Object.entries(params.shares)) {
    const rounded = Math.round(v);
    if (rounded > 0) {
      cleanShares[k.slice(0, 64)] = rounded;
    }
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'groups', params.groupId, 'expenses', expenseId), {
    groupId: params.groupId,
    description: (params.description.trim() || 'Expense').slice(0, 140),
    amountCents: Math.max(1, Math.min(1_000_000_000, Math.round(params.amountCents))),
    paidByMemberId: params.paidByMemberId.slice(0, 64),
    isSettlement: Boolean(params.isSettlement),
    splitMode: params.splitMode,
    shares: cleanShares,
    createdByUid: params.createdByUid,
    linkedSplitId: (params.linkedSplitId || '').slice(0, 128),
    createdAt: serverTimestamp(),
  });

  batch.update(doc(db, 'groups', params.groupId), {
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return expenseId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateGroupExpense(params: {
  groupId: string;
  expenseId: string;
  description: string;
  amountCents: number;
  paidByMemberId: string;
  splitMode: ExpenseSplitMode;
  shares: Record<string, number>;
}): Promise<void> {
  const path = `groups/${params.groupId}/expenses/${params.expenseId}`;

  const cleanShares: Record<string, number> = {};
  for (const [k, v] of Object.entries(params.shares)) {
    const rounded = Math.round(v);
    if (rounded > 0) {
      cleanShares[k.slice(0, 64)] = rounded;
    }
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'groups', params.groupId, 'expenses', params.expenseId), {
    description: (params.description.trim() || 'Expense').slice(0, 140),
    amountCents: Math.max(1, Math.min(1_000_000_000, Math.round(params.amountCents))),
    paidByMemberId: params.paidByMemberId.slice(0, 64),
    splitMode: params.splitMode,
    shares: cleanShares,
  });

  batch.update(doc(db, 'groups', params.groupId), {
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteGroupExpense(groupId: string, expenseId: string) {
  const path = `groups/${groupId}/expenses/${expenseId}`;
  try {
    await deleteDoc(doc(db, 'groups', groupId, 'expenses', expenseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
