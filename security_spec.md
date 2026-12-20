# Security Specification — FSena Finance Firestore Rules

## 1. Data Invariants
1. **Workspace Ownership**: Every `/users/{userId}` document must have `uid == userId == request.auth.uid`, with `email_verified == true` and `email == 'fernandobatistasena@gmail.com'`.
2. **Master Gate on Subcollections**: Every `Account`, `CreditCard`, `Category`, and `Transaction` document lives under `/users/{userId}/...` and can only be accessed if the parent `/users/{userId}` document exists and its `uid` equals `request.auth.uid`.
3. **Identity Integrity**: Every subcollection document must store `ownerId == request.auth.uid == userId`, and `ownerId` and `id` must equal the document path ID and remain immutable on update.
4. **Strict Key Allowlisting**: Every `create` checks `keys().hasAll(...) && keys().hasOnly(...)`; every `update` uses action-based branches with `affectedKeys().hasOnly(...)`.
5. **Temporal Integrity & Immutability**: `createdAt` must equal `request.time` on `create` and remain unchanged (`incoming().createdAt == existing().createdAt`) on `update`; `updatedAt` must equal `request.time` on both `create` and `update`.
6. **Path & Field Bounds**: All IDs match `^[a-zA-Z0-9_\-]+$` (1..128 chars). Every string field has strict `.size()` bounds and regex checks where applicable.
7. **Secure List Queries**: Every `allow list` validates `userId == request.auth.uid && resource.data.ownerId == request.auth.uid` without calling `get()` or `exists()`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated Workspace Read**: `GET /users/userA` with `request.auth == null`.
2. **Cross-Tenant Account Read**: `GET /users/userA/accounts/acc_1` signed in as `userB`.
3. **Identity Spoofing on Create**: `CREATE /users/userA/transactions/tx_1` signed in as `userA` with `ownerId: "userB"`.
4. **Unverified Email Write**: `CREATE /users/userA/accounts/acc_1` signed in as `userA` with `token.email_verified == false`.
5. **Shadow / Ghost Field Injection**: `CREATE /users/userA/accounts/acc_1` including extra field `"isAdmin": true`.
6. **Oversized Description Attack**: `CREATE /users/userA/transactions/tx_1` with `description` of 500 characters (`> 200`).
7. **Poisoned Document ID**: `CREATE /users/userA/accounts/acc$invalid!id` violating `^[a-zA-Z0-9_\-]+$`.
8. **Negative or Zero Amount**: `CREATE /users/userA/transactions/tx_1` with `amount: -50` or `amount: 0`.
9. **Client-Forged Timestamp**: `CREATE /users/userA/accounts/acc_1` with `createdAt` set to a past client timestamp instead of `request.time`.
10. **Immutable Field Mutation**: `UPDATE /users/userA/transactions/tx_1` attempting to mutate `createdAt`, `id`, or `ownerId`.
11. **Invalid Enum / Value Poisoning on Update**: `UPDATE /users/userA/transactions/tx_1` setting `status: "hacked"` or `amount: "100"`.
12. **Blanket Collection Group / Root Access**: `LIST /users` or `GET /anything/else` by any authenticated user.
