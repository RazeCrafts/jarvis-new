# JARVIS Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Identity & Email Verification**: All user workspace reads and writes require a non-null Firebase Auth session (`request.auth != null`) and verified email (`request.auth.token.email_verified == true`), matching `request.auth.uid == userId` (or verified bootstrapped admin).
2. **PII Isolation**: User email addresses are never stored on `/users/{userId}`; they are isolated in `/users/{userId}/private/{privateDocId}` and accessible only to the owner (`isOwner(userId)`) or verified admin (`isAdmin()`).
3. **Master Gate Relational Sync**: Every subcollection write (`conversations`, `memories`, `tasks`, `creations`, `private`) verifies that the parent `/users/{userId}` document exists and its `uid` matches `request.auth.uid`.
4. **Immutable Ownership & Timestamps**: `userId`/`uid` and `createdAt` cannot change after document creation. `createdAt == request.time` on `create`, and `updatedAt == request.time` on `create` and `update`.
5. **Anti-Update-Gap & Strict Schema**: Every `create` checks `hasAll` + `hasOnly`; every `update` uses named action branches with `affectedKeys().hasOnly(...)` AND begins with `isValid[Entity](incoming())`.
6. **Terminal State Locking**: Once a `Task` enters `completed` or `cancelled`, non-admin clients cannot mutate it.
7. **Zero Unbounded Query Exposure**: Every `allow list` explicitly checks `existing().userId == request.auth.uid` (without calling `get()`/`exists()` inside `allow list`).

## 2. The "Dirty Dozen" Attack Payloads
1. **Unauthenticated Write**: Creating `/users/u1/memories/m1` with `request.auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: Creating `/users/u1/memories/m1` with `email_verified: false` -> `PERMISSION_DENIED`.
3. **Identity Spoofing**: User `u2` creating `/users/u1/memories/m1` or setting `userId: "u1"` while authenticated as `u2` -> `PERMISSION_DENIED`.
4. **Self-Assigned Admin Role**: User `u1` creating `/users/u1` with `{ role: "admin" }` -> `PERMISSION_DENIED`.
5. **Privilege Escalation Update**: User `u1` updating `/users/u1` with `{ role: "admin" }` -> `PERMISSION_DENIED`.
6. **Shadow / Ghost Field**: Creating `/users/u1/memories/m1` with extra field `{ isVerified: true }` -> `PERMISSION_DENIED`.
7. **Timestamp Forgery**: Creating `/users/u1/memories/m1` with a client-supplied past timestamp instead of `request.time` -> `PERMISSION_DENIED`.
8. **Immutable Field Tampering**: Updating `createdAt` or `userId` on `/users/u1/memories/m1` -> `PERMISSION_DENIED`.
9. **ID Poisoning**: Writing to `/users/u1/memories/invalid..id!1500chars...` -> `PERMISSION_DENIED`.
10. **PII Blanket Read**: Authenticated user `u2` attempting `get` on `/users/u1/private/profile` -> `PERMISSION_DENIED`.
11. **Terminal State Violation**: Updating a `Task` with existing `status: "completed"` back to `"running"` as non-admin -> `PERMISSION_DENIED`.
12. **Blanket List / Value Poisoning**: Updating `memory.title` to a `5000`-char string or integer `123` -> `PERMISSION_DENIED`.
