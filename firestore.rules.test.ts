/**
 * Phase 0 Security TDD Suite for JARVIS Firestore Rules.
 * Verifies all "Dirty Dozen" attack payloads map to PERMISSION_DENIED under firestore.rules.
 */
export interface AttackPayloadCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  data?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: AttackPayloadCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Write',
    operation: 'create',
    path: 'users/u1/memories/m1',
    auth: null,
    data: { id: 'm1', userId: 'u1', category: 'fact', title: 'Test', content: 'Data', enabled: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Write',
    operation: 'create',
    path: 'users/u1/memories/m1',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: false },
    data: { id: 'm1', userId: 'u1', category: 'fact', title: 'Test', content: 'Data', enabled: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-Tenant Identity Spoofing',
    operation: 'create',
    path: 'users/u1/memories/m1',
    auth: { uid: 'u2', email: 'u2@example.com', email_verified: true },
    data: { id: 'm1', userId: 'u1', category: 'fact', title: 'Spoof', content: 'Data', enabled: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Self-Assigned Admin Role on User Registration',
    operation: 'create',
    path: 'users/u1',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    data: { uid: 'u1', displayName: 'Attacker', role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Privilege Escalation via User Profile Update',
    operation: 'update',
    path: 'users/u1',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    data: { uid: 'u1', displayName: 'User', role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow / Ghost Field Injection',
    operation: 'create',
    path: 'users/u1/memories/m2',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    data: {
      id: 'm2',
      userId: 'u1',
      category: 'fact',
      title: 'Note',
      content: 'Valid content',
      enabled: true,
      isVerified: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Client Timestamp Forgery',
    operation: 'create',
    path: 'users/u1/memories/m3',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    data: {
      id: 'm3',
      userId: 'u1',
      category: 'fact',
      title: 'Forged time',
      content: 'Body',
      enabled: true,
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Immutable createdAt Modification',
    operation: 'update',
    path: 'users/u1/memories/m1',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    data: { createdAt: '1999-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Path Variable ID Poisoning',
    operation: 'create',
    path: `users/u1/memories/${'bad!'.repeat(80)}`,
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    data: { id: 'bad', userId: 'u1', category: 'fact', title: 'X', content: 'Y', enabled: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'PII Cross-User Read Attempt',
    operation: 'get',
    path: 'users/u1/private/info',
    auth: { uid: 'u2', email: 'u2@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Terminal Task State Mutation',
    operation: 'update',
    path: 'users/u1/tasks/t_done',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    data: { status: 'running' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Oversized Title Value Poisoning',
    operation: 'update',
    path: 'users/u1/memories/m1',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    data: { title: 'A'.repeat(2500) },
    expected: 'PERMISSION_DENIED',
  },
];
