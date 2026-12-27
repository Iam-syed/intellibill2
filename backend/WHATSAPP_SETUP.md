# IntelliBill WhatsApp payment reminders (QR-linked)

## Transport and limitations

Payment reminders now use an owner-scoped WhatsApp Web session through Baileys. The owner links an account by scanning a QR code in **WhatsApp Reminders**. Messages are sent from that linked account; Meta Cloud API tokens, WABA IDs, approved templates and Meta webhooks are not used by this transport.

Baileys is an unofficial, community-maintained WhatsApp Web library and is not affiliated with WhatsApp. WhatsApp may change its protocol or restrict linked accounts. This is not an official WhatsApp Business Platform integration and must not be used for bulk messaging or unsolicited messages. Use only for customers who have explicitly agreed, keep volumes low, and review WhatsApp's current terms before deployment. A zero Meta API bill does not mean zero operational or account risk.

No real customer message was sent during implementation. Local tests and dry runs are not proof of successful live delivery.

## Existing business rules retained

- Outstanding balance comes from `Invoice.balanceAmount`; reminders do not change invoices, payments or ledger entries.
- The destination comes only from the linked customer's `Customer.whatsappNumber`.
- Invoices are owner-scoped. Historical invoices without an owner remain excluded.
- Cancelled/paid invoices, invalid numbers, missing consent, changed numbers and opted-out contacts are blocked.
- Reminder consent is separate from invoice-PDF consent. One never authorizes the other.
- Explicit owner-recorded consent and inbound STOP/UNSUBSCRIBE/OPT OUT revoke reminder consent.
- Weekly IST scheduling, business hours, one attempt per invoice/owner/mode/week, dry-run, history and uncertainty protection remain.
- Sends are serialized per owner with a minimum three-second gap. The scheduler caps work at 20 attempts per tick.

## QR connection and session storage

Open **WhatsApp Reminders** at `/whatsapp`.

1. Choose **Connect WhatsApp / Show QR**.
2. On the phone, open WhatsApp → **Linked devices** → **Link a device** and scan the QR shown in IntelliBill.
3. Wait for the dashboard to show **Connected** and the linked number.
4. Use **Disconnect** to close the server connection while retaining the saved session.
5. Use **Logout** to unlink the session and delete its saved server credentials. A new QR scan is required afterward.

Each owner's credentials are stored separately under:

`backend/uploads/whatsapp-agent-sessions/<userId>/`

The repository ignores `backend/uploads/`; never commit, email, or share this folder. Treat it like a password: anyone who obtains the session files may be able to use the linked account. Restrict server filesystem access and protect backups. The QR endpoint is authenticated and marked no-store. Do not share QR screenshots.

After a backend restart, an owner visiting the WhatsApp page or the scheduler can restore an existing saved session. If WhatsApp logs the device out, connect again with a fresh QR.

## Backend configuration

Use `whatsapp.env.example` as the reference. All settings belong in the backend environment only.

- `WHATSAPP_MODE=dry-run|test|production`; default `dry-run`.
- `WHATSAPP_SENDING_ENABLED=true` is additionally required for test/production sending.
- `WHATSAPP_TEST_RECIPIENTS=919XXXXXXXXX,...` is required for real sending in test mode and is an IntelliBill-side allowlist. If it is empty, all test-mode recipients are simulated.
- `WHATSAPP_SCHEDULER_ENABLED=true` enables weekly processing; default false.

The QR connection can be established while in dry-run. Dry-run never sends a message. In test mode, only recipients on the local allowlist can trigger real WhatsApp sends; every other recipient (including valid-looking demo numbers) is recorded as simulated and never reaches Baileys. IntelliBill does not check whether an unapproved number is registered on WhatsApp. Production mode sends to consented eligible customers after the owner has connected a session. Keep the sending flag false until the owner has reviewed the setup.

Node.js 20 or later is required. This branch pins Baileys `^7.3.1`; v7 is ESM-only, so the existing CommonJS backend loads it with dynamic `import()`. Version 7.3.1 is the current security release and should not be downgraded to earlier 7.x releases. Run `npm install` in `backend` after pulling this branch to install the new dependencies and update the lockfile.

## Dashboard workflow

1. Connect the owner's WhatsApp account using the QR.
2. Save the business name, reminder weekday/time and business hours. Times use `Asia/Kolkata`.
3. Ensure the customer has a valid Indian mobile number in the customer record.
4. Record explicit customer agreement and its source/date. A phone number alone is not consent.
5. The invoice details page also retains a **Share on WhatsApp** — a free `wa.me` click-to-chat preview. It opens a draft for the owner to review and send manually; it does not auto-send.
6. Use **Record dry run** first. It creates a simulation record and sends nothing.
6. For live testing, use test mode and a verified, consenting recipient on the backend allowlist. Other test-mode recipients are simulated only.
7. Review history. The message ID is stored after WhatsApp accepts the send; Baileys status events may update sent/delivered/read. If the status is unavailable, do not assume delivery.

## Modes

| Mode | Behaviour |
|---|---|
| dry-run | No WhatsApp message is sent. A simulation is recorded. |
| test | Real sends only to the backend allowlist, with sending flag enabled and an owner's QR session connected. All other recipients are simulated and never sent. |
| production | Sends real messages to eligible, consented customers when the sending flag is enabled and the owner's session is connected. |

A timeout or ambiguous send result is recorded as uncertain and is not automatically retried. Check the linked WhatsApp chat and history before any separately reviewed retry.

## API

All application routes use the existing JWT, WhatsApp permission and owner validation under `/api/whatsapp`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/status` | Owner's QR session status and current QR data, if pairing |
| POST | `/connect` | Start or resume the owner's session |
| POST | `/disconnect` | Close the session but retain saved credentials |
| POST | `/logout` | Log out and delete the owner's saved session |
| GET / PUT | `/settings` | Owner-scoped weekly settings |
| GET | `/invoices?page=1` | Owner-scoped outstanding invoice list |
| GET | `/history?page=1&invoiceId=...` | Owner-scoped reminder history |
| PUT | `/customers/:customerId/consent` | Record reminder consent or opt-out |
| POST | `/invoices/:invoiceId/remind` | Manual reminder attempt |

The old Meta webhook routes are no longer mounted. Receipt updates come from the linked Baileys session, not signed Meta callbacks.

## Verification

Run from `backend`:

```sh
npm install
npm test
```

Then run the frontend checks documented in the project README. A live pairing and message-delivery check still needs to be performed by the owner using a test recipient who has agreed to receive it. Never claim that the feature is live-verified until that test succeeds.

The separate **WhatsApp Diagnostic** page/CLI, if retained in a deployment, is a legacy Meta phone-number diagnostic only. It is not used by the QR-based reminder or invoice-delivery transport.
