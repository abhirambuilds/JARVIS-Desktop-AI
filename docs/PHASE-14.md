# Phase 14 · Gmail and WhatsApp conversations

**Status:** Implemented and verified against 35 isolated fake-inbox scenarios (zero unauthorized or duplicate sends); real visible-window Gmail/WhatsApp owner verification remains separate.

## Summary of implemented behavior

- **14.01 Visible-window adapters & approval reuse (`backend/messaging.py`, `backend/server.py`):** Reuses Codex's single-use `ApprovalEngine` (`request` / `respond` / `clear`). Implements `FakeMessagingAdapter` (isolated test double), `ManualWindowAdapter` (honest production fallback — **no Gmail API key used**), and `/messaging/status`.
- **14.02 Service entry & private read-aloud gate:** `open_service("Gmail"|"WhatsApp")` checks login state and prompts *"Would you like to read, search, compose, or reply?"*. `read_messages()` refuses to read private bodies aloud unless `read_aloud_intent=True`.
- **14.03 Contacts, duplicates & spoken address parsing:** `LocalContactDirectory` disambiguates duplicate names (`Alex Kumar` vs `Alex Singh`, `Sam` vs `Sam Study Group`). `parse_spoken_email()` handles `at the rate`, `dot`, `underscore`, `hyphen`, `plus`, and flags uncertain characters for readback; `parse_phone_number()` validates E.164 country-code numbers.
- **14.04 Multi-turn Gmail draft:** Supports `To`, `Cc`, `Bcc`, `subject`, `body`, `signature`, `replace_word()`, `undo()`, readback, and discard; every mutation invalidates any active approval.
- **14.05 WhatsApp chat selection:** Disambiguates `group` vs `individual`, tracks `reply_to_id`, never assumes a previously active chat (`active_chat`), and labels group chats explicitly in review summaries.
- **14.06 Explicit attachments with change detection:** `AttachmentRef` records filename, byte size, and SHA-256 digest. Adding, removing, or mutating bytes after review immediately invalidates approval prior to send.
- **14.07 Account + payload + attachment bound review:** `MessageDraft.digest()` SHA-256 hashes all fields, account, and attachment digests into the single-use `ApprovalEngine` ticket.
- **14.08 Pre-send recheck & distinct outcomes:** Immediately before calling `adapter.send()`, verifies account match, complete digest, attachment hashes, and single-use idempotency key. Reports distinct `sent`, `failed`, `unknown` (crash after submit — **no automatic retry**), and `manual-send-required` states.
- **14.09 Redacted UI & history (`src/messaging-panel.tsx`, `src/messaging-panel.css`):** History logs only masked recipients, action type, and outcome (`NEVER_LOG_ME` body leak test passes).
- **14.10 35 isolated E2E scenarios (`tests/test_phase14_messaging.py`):** Zero unauthorized sends, zero duplicate sends across replay/crash/account-switch/attachment-mutation/expiry/untrusted-source/login-required/offline/UI-drift/prompt-injection cases.

## Dependencies

No new npm or Python dependencies added. Zero Gmail API keys or external credentials used.

## Real-account owner checklist (separate from automated tests)

1. Sign in to Gmail and WhatsApp Web inside your normal visible Chrome window.
2. Say **“Open Gmail”** / **“Draft an email”**, dictate a test recipient, subject, and message, edit one word, read it back, then say **“Cancel”** — confirm nothing was sent.
3. Repeat with a test account and confirm manually in the visible window (no automated send is claimed by `ManualWindowAdapter`).

### Independent follow-up · 14

The visible composer validates international numbers and supports a single address each for To, Cc and Bcc. Review binds the complete message and refuses oversize text. Browser compose links can appear in history. Verify the account, fields and attachments in the browser and send manually. The simulated inbox tests do not establish login, message reading, attachment upload, group targeting or delivery. No real messages were sent.
