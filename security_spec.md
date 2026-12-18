# Kanopoly 3D Security Specification (Phase 0)

## 1. Data Invariants
1. **Room Ownership & Membership**: A room in `/rooms/{roomCode}` must always have a valid 4-character code (`^[A-Z2-9]{4}$`), an immutable `hostUid` matching the authenticated verified creator, and a bounded `memberUids` list (1 to 4 unique verified UIDs).
2. **State Lifecycle**: Rooms strictly transition `lobby -> playing -> finished`. Once `status == 'finished'`, the room document is terminally locked against all further updates.
3. **Action-Scoped Updates**:
   - Joining a room is only permitted while `status == 'lobby'`, `memberUids.size() < 4`, and the joining user appends strictly their own UID to `memberUids`.
   - Starting a match (`lobby -> playing`) is restricted strictly to `hostUid`.
   - Playing a turn (`playing -> playing | finished`) is restricted strictly to users in `existing().memberUids`.
4. **Leaderboard Integrity & Zero PII**: `/leaderboard/{entryId}` stores no emails, phone numbers, or addresses. Every entry's `uid` must match `request.auth.uid`, `isPublic` must be `true`, and entries are immutable after creation (only the creator can delete their own entry).
5. **Temporal Integrity**: `createdAt` and `updatedAt` must always equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Shadow Field Injection on Room Create**: Including an extra key `isAdmin: true` in `/rooms/ABCD`. Must fail (`hasOnly` check).
2. **Identity Spoofing on Room Create**: Setting `hostUid` to another user's UID or omitting own UID from `memberUids`. Must fail.
3. **Invalid Room Code Path Poisoning**: Creating `/rooms/invalid-long-room-code-99999` or lowercase code. Must fail (`isValidRoomCode`).
4. **Unverified Email Bypass**: Attempting any write with `email_verified: false`. Must fail (`isVerified()`).
5. **Non-Host Match Start**: A joined guest attempting to transition `status` from `lobby` to `playing`. Must fail.
6. **Outsider Turn Injection**: A non-member attempting to update `players` or `owners` in a `playing` room. Must fail.
7. **Terminal State Tampering**: Attempting to update `winnerName`, `players`, or `status` after `status == 'finished'`. Must fail.
8. **Host Hijacking**: Attempting to mutate `hostUid`, `roomCode`, or `createdAt` during an update. Must fail.
9. **Oversized Array / Denial of Wallet**: Sending 50 players or 100 logs in a room update, or a 10KB `winnerName`. Must fail.
10. **Client-Forged Timestamp**: Setting `createdAt` or `updatedAt` to a past/future timestamp instead of `request.time`. Must fail.
11. **Leaderboard Spoofing & Mutation**: Creating a leaderboard entry with another user's `uid`, or updating an existing entry's `netWorth`. Must fail.
12. **Blanket Room Scraping**: Calling `list` on `/rooms` without filtering to `memberUids` containing `request.auth.uid`. Must fail.
