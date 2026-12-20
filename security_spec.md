# Security Specification — PulseGrid AR Multiplayer Rooms

## 1. Data Invariants
1. Every room document ID (`roomCode`) must be exactly 4 uppercase alphanumeric characters (`^[A-Z0-9]{4}$`), matching `data.code`.
2. Every room has an immutable `hostUid` matching the verified creator's `request.auth.uid`, and starts in `status: 'waiting'` with `playerCount: 1`.
3. Terminal status lock: once a room reaches `status: 'finished'`, no further updates are allowed.
4. No PII (email, phone, address) is stored in `rooms`, `players`, or `events`.
5. Players can only create, update, or delete their own player document (`playerUid == request.auth.uid`).
6. Only authenticated, email-verified users who have joined the room (`exists(.../players/$(request.auth.uid))`) may list room members or combat events.
7. Combat events (`events/{eventId}`) are strictly immutable (`allow update, delete: if false`) and must carry `attackerUid == request.auth.uid` and `createdAt == request.time`.
8. All timestamps (`createdAt`, `updatedAt`, `joinedAt`) must equal server `request.time`.

## 2. The "Dirty Dozen" Attack Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Room Create**: No `request.auth` creating `/rooms/AB12`.
2. **Unverified Email Spoof**: Signed-in user with `email_verified: false` creating `/rooms/AB12`.
3. **Host Identity Spoof**: Creating `/rooms/AB12` with `hostUid: 'victim-uid'`.
4. **Status Shortcut on Create**: Creating `/rooms/AB12` already in `status: 'playing'`.
5. **Shadow Field Injection on Room**: Creating `/rooms/AB12` with extra field `isAdmin: true`.
6. **Oversized Room Code ID Poisoning**: Creating `/rooms/AAAAAAAA...` (150 chars).
7. **Client Timestamp Forgery**: Creating `/rooms/AB12` with `createdAt` set to a past client date.
8. **Non-Host Starting Match**: Player 2 updating `/rooms/AB12` `status: 'waiting' -> 'playing'`.
9. **Terminal State Reopen**: Updating `/rooms/AB12` after `status == 'finished'`.
10. **Other Player Impersonation**: Updating `/rooms/AB12/players/other-uid` `score: 999999`.
11. **Value Poisoning on Score**: Updating own player doc with `score: "not-a-number"` or `hp: 9999`.
12. **Outsider Listing Events**: Non-member attempting `list` on `/rooms/AB12/events` or mutating an existing event.
