# Firestore Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **Owner-Isolated Player Profiles (`/users/{uid}`)**: Every player document contains PII (`email`, `phoneNumber`). Only the authenticated owner (`request.auth.uid == uid`) or a verified admin (`isAdmin()`) may `get` a profile. Blanket `list` is restricted strictly to `isAdmin()`. Users cannot self-assign `role: 'admin'`, cannot inject arbitrary coin jackpots (> +2000 delta per update), and cannot spoof `uid` or `createdAt`.
2. **bKash / Nagad Deposit Integrity (`/coinRequests/{requestId}`)**: Players may create requests ONLY for themselves (`uid == request.auth.uid`), strictly with `status == 'pending'`, valid `method in ['bkash', 'nagad']`, bounded package amounts, and server timestamps (`request.time`). Players CANNOT approve their own requests (`status` updates are strictly Admin-only).
3. **Terminal State Locking & Atomic Coin Credit**: Once a `coinRequest` transitions from `'pending'` to `'approved'` or `'rejected'`, it cannot be re-approved or modified to double-credit coins (`existing().status == 'pending'`). Approving a `coinRequest` enforces atomic `writeBatch` coin crediting via `getAfter(/users/{uid}).data.coins >= get(/users/{uid}).data.coins + existing().coins`.
4. **Verified Admin Protection (`/admins/{uid}`, `/appConfig/{configId}`)**: Admin access supports the exact Admin Auth UID (`hj544HQvryO9gzoOgpnsA3T49O93`) and verified admin emails (`coctamim588@gmail.com`, `coctamim5588@gmail.com`) strictly with `request.auth.token.email_verified == true` for email-based bootstrap. Unverified accounts or spoofed tokens are rejected. Only admins may modify `/appConfig/*`.

## 2. Dirty Dozen Attack Payloads (All Must Fail with `PERMISSION_DENIED`)
1. **Unauthenticated Profile Read**: Unauthenticated client attempts `get /users/abc`.
2. **Cross-User PII Read**: Signed-in user `alice` attempts `get /users/bob` to scrape Bob's email/phone.
3. **Self-Privilege Escalation on Create**: Signed-in user `alice` creates `/users/alice` with `role: 'admin'`.
4. **Self-Privilege Escalation on Update**: Signed-in user `alice` updates `/users/alice` changing `role` from `'player'` to `'admin'`.
5. **Unbounded Coin Cheat on Profile Update**: Signed-in user `alice` updates `/users/alice` increasing `coins` by `+50000`.
6. **Admin Email Spoof (Unverified Email)**: User registers with another UID and `email: 'coctamim588@gmail.com'` with `email_verified: false` and attempts `/admins/{uid}` create or `/appConfig/payment` write.
7. **Shadow Ghost Field Injection**: Signed-in user `alice` creates `/coinRequests/req1` with valid fields plus ghost field `autoApprove: true`.
8. **Self-Approved Coin Request on Create**: Signed-in user `alice` creates `/coinRequests/req2` with `status: 'approved'`.
9. **Player Approves Own Pending Request**: Signed-in user `alice` updates `/coinRequests/req1` setting `status: 'approved'`.
10. **Double-Credit Replay Attack**: Admin attempts to re-update an already `'approved'` `/coinRequests/req1` to `'approved'` again.
11. **Scrape All Coin Requests (`list`)**: Non-admin user queries `/coinRequests` without `where('uid', '==', auth.uid)`.
12. **Resource Poisoning / Oversized ID**: Attacker attempts `create /coinRequests/<1500-char-id>` or injects `trxId` exceeding 40 chars or non-alphanumeric chars.
