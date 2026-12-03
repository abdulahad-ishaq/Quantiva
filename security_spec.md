# Quantiva Firestore Security Specification (Phase 0)

## Data Invariants
1. Strict user isolation: No user can read, list, create, update, or delete any document outside `/users/{request.auth.uid}/...`.
2. Privilege escalation prevention: On `/users/{userId}` creation, `tier` MUST be `'free'` and `role` MUST be `'analyst'`. On update, `tier`, `role`, `uid`, and `createdAt` are immutable.
3. Master Gate integrity: Watchlist items require parent watchlist existence; paper positions and transactions require parent paper portfolio existence and `status == 'ACTIVE'`.
4. Ledger immutability: `paperPortfolios/{id}/transactions/{txId}` records are append-only (`update` and `delete` denied).
5. Terminal state locking: `alerts/{id}` with `status == 'ARCHIVED'` and `paperPortfolios/{id}` with `status == 'CLOSED'` cannot be mutated.
6. Temporal integrity: All `createdAt` and `updatedAt` timestamps must match `request.time`.
7. Path & string length bounds: All IDs match `^[a-zA-Z0-9_-]+$` (`<= 128` chars) and all strings enforce `.size()` bounds.

## Dirty Dozen Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. Cross-user profile read: `GET /users/other_uid` by `userA` -> DENIED.
2. Unverified email write: `CREATE /users/userA` with `email_verified: false` -> DENIED.
3. Self-assigned premium tier: `CREATE /users/userA` with `tier: "premium"` -> DENIED.
4. Tier escalation on update: `UPDATE /users/userA` changing `tier` from `"free"` to `"plus"` -> DENIED.
5. Ghost field injection: `CREATE /users/userA/watchlists/w1` with extra `isAdmin: true` -> DENIED.
6. Ownership spoofing: `CREATE /users/userA/alerts/a1` with `userId: "userB"` -> DENIED.
7. Oversized string DoS: `CREATE /users/userA/watchlists/w1` with 2KB `name` -> DENIED.
8. ID poisoning: `CREATE /users/userA/watchlists/invalid..slash` -> DENIED.
9. Orphaned watchlist item: `CREATE /users/userA/watchlists/missing_parent/items/i1` -> DENIED.
10. Ledger tampering: `UPDATE` or `DELETE /users/userA/paperPortfolios/p1/transactions/tx1` -> DENIED.
11. Closed portfolio trading: `CREATE /users/userA/paperPortfolios/closed_p/transactions/tx2` -> DENIED.
12. Fake timestamp backdating: `CREATE /users/userA/paperPortfolios/p1` with client `createdAt` != `request.time` -> DENIED.
