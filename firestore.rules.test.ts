/**
 * Kanopoly 3D Security Rules Test Specification (Dirty Dozen Adversarial Suite)
 * Verifies all 12 adversarial payloads against the Eight Pillars in firestore.rules.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  collection: 'rooms' | 'leaderboard';
  operation: 'create' | 'update' | 'get' | 'list';
  expected: 'PERMISSION_DENIED';
  payload: Record<string, unknown>;
}

export const DIRTY_DOZEN_PAYLOADS: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Shadow Field Injection on Room Create',
    collection: 'rooms',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { roomCode: 'KANO', hostUid: 'user_a', isAdmin: true },
  },
  {
    id: 2,
    name: 'Identity Spoofing on Room Create',
    collection: 'rooms',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { roomCode: 'KANO', hostUid: 'victim_uid', memberUids: ['victim_uid'] },
  },
  {
    id: 3,
    name: 'Invalid Room Code Path Poisoning',
    collection: 'rooms',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { roomCode: 'invalid-long-id-999999', hostUid: 'user_a' },
  },
  {
    id: 4,
    name: 'Unverified Email Write Attempt',
    collection: 'rooms',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { email_verified: false, roomCode: 'KANO' },
  },
  {
    id: 5,
    name: 'Non-Host Match Start',
    collection: 'rooms',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { actorUid: 'guest_b', status: 'playing' },
  },
  {
    id: 6,
    name: 'Outsider Turn Injection',
    collection: 'rooms',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { actorUid: 'outsider_x', currentPlayerIdx: 0, durbarPot: 999999 },
  },
  {
    id: 7,
    name: 'Terminal State Tampering After Match Finished',
    collection: 'rooms',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { existingStatus: 'finished', winnerName: 'Tampered Winner' },
  },
  {
    id: 8,
    name: 'Host Hijacking on Update',
    collection: 'rooms',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { hostUid: 'attacker_uid' },
  },
  {
    id: 9,
    name: 'Oversized Array / Denial of Wallet Payload',
    collection: 'rooms',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { winnerName: 'X'.repeat(5000), logsCount: 200 },
  },
  {
    id: 10,
    name: 'Client-Forged Timestamp',
    collection: 'rooms',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { createdAt: '1999-01-01T00:00:00Z' },
  },
  {
    id: 11,
    name: 'Leaderboard Entry Spoofing & Mutation',
    collection: 'leaderboard',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'victim_uid', netWorth: 999999999 },
  },
  {
    id: 12,
    name: 'Blanket Room List Scraping',
    collection: 'rooms',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    payload: { query: 'collection(db, "rooms") without memberUids filter' },
  },
];
