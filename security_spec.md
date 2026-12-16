# Security Specification — LAZUverse Personal Hub

## 1. Data Invariants
1. **Strict Ownership**: Every document in `/users/{userId}/hub/{hubId}`, `workouts`, `gymPlans`, `medicalRecords`, `reflections`, `cvItems`, and `targets` belongs strictly to `{userId}` (`request.auth.uid == userId` and `data.ownerId == request.auth.uid`).
2. **Verified Identity**: Write operations require a signed-in user with a verified email (`request.auth != null && request.auth.token.email_verified == true`).
3. **Path Variable Hardening**: Every single-document operation (`get`, `create`, `update`, `delete`) validates `isValidId(userId)` and `isValidId(docId)` (`^[a-zA-Z0-9_-]+$`, `<= 128` chars).
4. **No Shadow Fields**: Every `create` checks exact `keys().hasAll(...) && keys().hasOnly(...)`. Every `update` validates `isValid[Entity](incoming())`, enforces `ownerId` and `createdAt` immutability, checks `updatedAt == request.time`, and restricts `affectedKeys().hasOnly(...)`.
5. **Bounded Types & Ranges**: All strings enforce `.size()` bounds; numeric counters (`calories`, `protein`, `energy`, `progress`, etc.) enforce realistic numeric bounds; enums validate exact allowed values.
6. **Zero Cross-User Reads**: No blanket `isSignedIn()` reads or list queries. Every `get` and `list` requires `isOwner(userId)` (and `resource.data.ownerId == request.auth.uid` on `list`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Create**: Unauthenticated user attempts `create` on `/users/u1/workouts/w1` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: Signed-in user with `email_verified: false` attempts `create` on `/users/u1/reflections/r1` -> `PERMISSION_DENIED`.
3. **Cross-User Read**: User `u2` attempts `get` on `/users/u1/medicalRecords/m1` -> `PERMISSION_DENIED`.
4. **Cross-User List**: User `u2` attempts `list` on `/users/u1/workouts` -> `PERMISSION_DENIED`.
5. **Identity Spoofing on Create**: User `u1` creates `/users/u1/workouts/w1` with `ownerId: "u2"` -> `PERMISSION_DENIED`.
6. **Shadow / Ghost Field Injection**: User `u1` creates `/users/u1/cvItems/c1` with extra `isAdmin: true` field -> `PERMISSION_DENIED`.
7. **ID Poisoning**: User `u1` creates `/users/u1/workouts/` with a 200-char or `bad$id` document ID -> `PERMISSION_DENIED`.
8. **Timestamp Forgery on Create**: User `u1` creates `/users/u1/reflections/r1` with client-supplied past `createdAt` -> `PERMISSION_DENIED`.
9. **Immortal Field Mutation on Update**: User `u1` updates `/users/u1/gymPlans/p1` trying to alter `createdAt` or `ownerId` -> `PERMISSION_DENIED`.
10. **Value Poisoning / Oversized String**: User `u1` creates `/users/u1/reflections/r1` with a 10,000-character `note` -> `PERMISSION_DENIED`.
11. **Enum Bypass**: User `u1` creates `/users/u1/reflections/r1` with `mood: "HACKED"` -> `PERMISSION_DENIED`.
12. **Out-of-Range Metric**: User `u1` updates `/users/u1/hub/default` with `energyLevel: 999` or `calories: -50` -> `PERMISSION_DENIED`.
