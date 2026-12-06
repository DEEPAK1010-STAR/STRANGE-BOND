# Security Specification: End-to-End Encrypted Chat (WhatsApp Clone)

This document outlines the data invariants, threat mitigation patterns, and verification tests designed for the chat application's secure access control layer.

## 1. Data Invariants

1. **Identity Protection**: A user profile (`/users/{uid}`) must be writeable *only* by the owner who has been authenticated with the exact same `uid` and whose email is verified.
2. **Key Security**: Public keys and encrypted private keys must be immutable after initial setup or modifiable only by the authenticated owner. No third party may write or modify keys.
3. **Conversational Isolation**:
   - Chats (`/chats/{chatId}`) can only be created by users who are listed as part of the `participants` array.
   - Non-participants must be mathematically and dynamically blocked from reading any chat metadata.
4. **Message Integrity**:
   - Messages (`/chats/{chatId}/messages/{messageId}`) can only be written by registered members of the parent chat.
   - Decryption metadata (`recipientKeys`, `iv`, `encryptedContent`) must be fully defined and matching specified strict boundaries (no empty fields, strict limits on sizes).
   - Non-participants can never read messages.
5. **No System Overwrites**: Users cannot modify system fields or other users' private keys.

---

## 2. The "Dirty Dozen" Attacks (Rogue Payloads)

Here are 12 specific malicious payloads designed to crack the laws of Identity, Integrity, and State, and how our Firestore rules must reject them with a `PERMISSION_DENIED`:

### Domain A: Identity & Key Tampering
1. **The Spoof Profile Hijack**:
   - *Attack*: Authenticated User `A` attempts to write on `/users/userB` to assign user B's username and key.
   - *Rogue Payload*: `{ uid: 'userB', email: 'victim@gmail.com', publicKey: 'A-key' }` (Target path: `/users/userB` on create/update)
   - *Mitigation*: Profile write is guarded by `request.auth.uid == userId`.

2. **The Unverified Email Sign-up**:
   - *Attack*: An attacker with an unverified email registers.
   - *Mitigation*: All write operations to `/users/{userId}` mandate `request.auth.token.email_verified == true`.

3. **The Key Poison Attack**:
   - *Attack*: Attacker sends a payload with a massive 5MB random payload as `publicKey` to induce high CPU/RAM usage and deny wallets.
   - *Mitigation*: Strict `.size()` check on the `publicKey` (e.g., must be under 4000 characters).

4. **The Ghost Field Insertion**:
   - *Attack*: Attacker attempts to modify an existing user profile with an unlisted field `isAdmin: true` or `role: 'moderator'` to leak or escalate privileges.
   - *Mitigation*: Strict map length matching and `affectedKeys().hasOnly(...)` verify that only explicit fields are updated.

### Domain B: Conversation Interception
5. **The Chat Infiltration**:
   - *Attack*: User `A` attempts to create a chat folder `/chats/roomAB` but lists participants as `['userB', 'userC']` to eavesdrop without their awareness.
   - *Mitigation*: Creating a chat requires the caller to be a member of the participants list: `request.auth.uid in chats.participants`.

6. **The Uninvited Eavesdropper**:
   - *Attack*: User `C` queries `/chats/roomAB` (which contains `['userA', 'userB']`) to view chat details.
   - *Mitigation*: `allow read` on chat documents requires `request.auth.uid in resource.data.participants`.

7. **The Chat Metadata Hijack**:
   - *Attack*: User `A` tries to update an existing chat between user `B` and user `C` to alter variables or add themselves as participant.
   - *Mitigation*: Chat updates are completely disallowed or restricted to valid members, and participants list is immutable once created.

### Domain C: Message Integrity & Forgery
8. **The Imposter Whispering**:
   - *Attack*: User `A` (who is not in the chat) writes to `/chats/roomBC/messages/msgKey` to forge an entry.
   - *Mitigation*: `allow create` on messages checks that the requesting user `uid` is in the parent chat's participants list.

9. **The Identity Spoofing Message**:
   - *Attack*: User `A` (in the chat) drafts a message set with `senderId: 'userB'` to impersonate `userB`.
   - *Mitigation*: Message schema checks `incoming().senderId == request.auth.uid`.

10. **The Message Replacement/Wipe**:
    - *Attack*: User `A` attempts to edit, delete or blank out old messages sent by user `B` to destroy evidence.
    - *Mitigation*: Messages are completely immutable after creation (deletion and updating are forbidden, or updates restricted with affectedKeys().hasOnly(['readReceipts'])).

11. **The Empty Cipher Payload Injection**:
    - *Attack*: Attacker sends a message with an empty or undefined `encryptedContent`, causing crashes in client decrypters.
    - *Mitigation*: Strict type checks: `incoming().encryptedContent is string && incoming().encryptedContent.size() > 0`.

12. **The Temporal Manipulation Forgery**:
    - *Attack*: Attacker provides a synthetic message written into the future (`timestamp: '2030-01-01'`) to pinning it to the top.
    - *Mitigation*: Strict temporal validation: `incoming().timestamp == request.time`.

---

## 3. Test Runner Design (`firestore.rules`)

Due to the sandbox development flow, our Firestore rules in `firestore.rules` will be thoroughly parsed and verified by our security structure. All "Dirty Dozen" payloads listed above must trigger positive rule enforcement and fail securely.
