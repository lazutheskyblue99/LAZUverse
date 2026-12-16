/**
 * Security Rules Verification Suite (Phase 0 TDD) for LAZUverse Personal Hub.
 * Verifies the "Dirty Dozen" adversarial payloads against firestore.rules
 * when executed with @firebase/rules-unit-testing against the Firestore emulator.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'create' | 'update' | 'get' | 'list';
  expected: 'PERMISSION_DENIED';
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated create on workouts',
    collectionPath: 'users/u1/workouts/w1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: null,
    payload: { ownerId: 'u1', name: 'Bench', details: '4x10', calories: 150, minutes: 20, status: 'Completed' }
  },
  {
    id: 2,
    name: 'Unverified email write on reflections',
    collectionPath: 'users/u1/reflections/r1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'u1', email_verified: false },
    payload: { ownerId: 'u1', dateLabel: 'Dec 15, 2026', mood: 'Calm', energy: 8, note: 'Test' }
  },
  {
    id: 3,
    name: 'Cross-user get on medicalRecords',
    collectionPath: 'users/u1/medicalRecords/m1',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'u2', email_verified: true }
  },
  {
    id: 4,
    name: 'Cross-user list on workouts',
    collectionPath: 'users/u1/workouts',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'u2', email_verified: true }
  },
  {
    id: 5,
    name: 'Identity spoofing ownerId on create',
    collectionPath: 'users/u1/workouts/w1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'u1', email_verified: true },
    payload: { ownerId: 'u2', name: 'Squat', details: '5x5', calories: 200, minutes: 30, status: 'Completed' }
  },
  {
    id: 6,
    name: 'Shadow ghost field injection on cvItems',
    collectionPath: 'users/u1/cvItems/c1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'u1', email_verified: true },
    payload: { ownerId: 'u1', itemType: 'skill', title: 'Figma', details: '', status: 'Updated', isAdmin: true }
  },
  {
    id: 7,
    name: 'ID poisoning with invalid characters',
    collectionPath: 'users/u1/workouts/invalid$id!',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'u1', email_verified: true },
    payload: { ownerId: 'u1', name: 'Run', details: '5km', calories: 300, minutes: 28, status: 'Completed' }
  },
  {
    id: 8,
    name: 'Client-forged createdAt timestamp',
    collectionPath: 'users/u1/reflections/r1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'u1', email_verified: true },
    payload: { ownerId: 'u1', dateLabel: 'Dec 15, 2026', mood: 'Calm', energy: 8, note: 'Good', createdAt: '2020-01-01T00:00:00Z' }
  },
  {
    id: 9,
    name: 'Immortal ownerId mutation on update',
    collectionPath: 'users/u1/gymPlans/p1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'u1', email_verified: true },
    payload: { ownerId: 'u2', remind: false }
  },
  {
    id: 10,
    name: 'Oversized reflection note (>500 chars)',
    collectionPath: 'users/u1/reflections/r1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'u1', email_verified: true },
    payload: { ownerId: 'u1', dateLabel: 'Dec 15, 2026', mood: 'Calm', energy: 8, note: 'x'.repeat(1000) }
  },
  {
    id: 11,
    name: 'Invalid mood enum bypass',
    collectionPath: 'users/u1/reflections/r1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'u1', email_verified: true },
    payload: { ownerId: 'u1', dateLabel: 'Dec 15, 2026', mood: 'HACKED', energy: 8, note: 'Valid note' }
  },
  {
    id: 12,
    name: 'Out-of-range calories or energy metric',
    collectionPath: 'users/u1/hub/default',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'u1', email_verified: true },
    payload: { calories: -50, energyLevel: 999 }
  }
];
