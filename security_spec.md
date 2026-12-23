# ChopSteaks Firestore Security Specification

## 1. Data Invariants
1. **PII Isolation**: `/users/{userId}` stores email and display preferences; only the verified owner (`request.auth.uid == userId`) can read or mutate it.
2. **Owner-Scoped Personal Splits & Group-Editable Linked Splits**: Personal `/splits/{splitId}` documents (`groupId == ''`) are strictly private to `ownerUid == request.auth.uid`. Group-linked splits (`groupId != ''`) may be read (`get`) and edited (`update`) by verified members of that group, with `ownerUid`, `groupId`, and `createdAt` immutable and `delete` restricted to `ownerUid`.
3. **Master Gate on Group Expenses**: `/groups/{groupId}/expenses/{expenseId}` access is derived synchronously from `get(/databases/$(database)/documents/groups/$(groupId)).data.memberUids`. Leaving or being removed from a group immediately revokes all subcollection access.
4. **Invite Code Lookup Without Scraping**: `/inviteCodes/{code}` permits single-document `get` by exact uppercase alphanumeric code (6–10 chars), forbids `list`, stores zero PII, and requires atomic creation alongside its parent group (`existsAfter`).
5. **Strict Action-Based Group Updates**: Non-members may only perform the `Join` action (appending strictly themselves to `memberUids` and `members` while a valid invite code exists). Members may add manual members or leave (transferring ownership if they are `ownerUid`). Only `ownerUid` may rename, remove members from, or delete the group.
6. **Temporal & Volumetric Integrity**: Every `createdAt`/`updatedAt` timestamp must equal `request.time`, all IDs must match `^[a-zA-Z0-9_\-]+$`, and every string/list/map field enforces strict `.size()` caps.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-User PII Read**: Authenticated user B attempts `get(/users/userA)`. Expected: `PERMISSION_DENIED`.
2. **Shadow Field Injection on Profile**: User A writes `{ ...validProfile, isAdmin: true }`. Expected: `PERMISSION_DENIED`.
3. **Owner Spoofing on Split Create**: User A creates `/splits/s1` with `ownerUid: "userB"`. Expected: `PERMISSION_DENIED`.
4. **Client Timestamp Forgery**: User A creates `/splits/s1` with `createdAt: Timestamp(2020-01-01)`. Expected: `PERMISSION_DENIED`.
5. **Unbounded Array / Denial-of-Wallet**: User A creates `/splits/s1` with 25 participants (`> 20`) or 150 items (`> 100`). Expected: `PERMISSION_DENIED`.
6. **Invalid Document ID Poisoning**: User A writes `/splits/invalid$id!with*badchars`. Expected: `PERMISSION_DENIED`.
7. **Invite Code Scraping**: User A runs `list(/inviteCodes)`. Expected: `PERMISSION_DENIED`.
8. **Hijack Group Ownership on Join**: User B joins `/groups/g1` while also changing `ownerUid` to `"userB"`. Expected: `PERMISSION_DENIED`.
9. **Evict Existing Member on Join**: User B joins `/groups/g1` while dropping User A from `memberUids`. Expected: `PERMISSION_DENIED`.
10. **Non-Member Expense Read/Write**: User C (not in `g1.memberUids`) reads or creates `/groups/g1/expenses/e1`. Expected: `PERMISSION_DENIED`.
11. **Mutate Settlement or Immutable Expense Fields**: Group member attempts `update` on a settlement entry (`isSettlement: true`) or mutates immutable fields (`createdByUid`, `createdAt`, `linkedSplitId`, `isSettlement`) on `/groups/g1/expenses/e1`. Expected: `PERMISSION_DENIED`.
12. **Unverified Email Token Write**: User with `email_verified: false` attempts to create a group or split. Expected: `PERMISSION_DENIED`.
