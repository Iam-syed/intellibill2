# WhatsApp invoice PDF delivery (QR-linked)

Invoice PDF delivery now uses the same owner-scoped Baileys session as payment reminders. It sends the generated GST invoice PDF as a WhatsApp document attachment from the owner's linked account. No Meta Cloud API media upload, template, token, WABA ID or webhook is used.

Baileys is an unofficial WhatsApp Web library. WhatsApp may change its protocol or restrict linked accounts; this is not an official WhatsApp Business Platform integration. Use only for customers who explicitly agreed to receive invoice documents, avoid bulk/unsolicited messaging, and review WhatsApp's current terms before deployment. No real invoice was sent during development.

## Existing invoice/PDF pipeline retained

The existing saved-invoice renderer is reused. The backend creates the PDF from the owner-scoped invoice, populated customer and company settings. The client cannot supply a PDF, URL, amount or recipient. The PDF and SHA-256 hash remain in the private delivery record, with the existing 5 MB application limit. PDF bytes are excluded from ordinary queries and are available only through authenticated owner-scoped download; nothing is written to public uploads.

Automatic queue creation after a successful sale remains. Manual delivery remains available from the invoice details page. A queued job is atomically claimed before dispatch; uncertain sends are not automatically resent.

## Consent and eligibility

Invoice-PDF consent is separate from payment-reminder consent. A reminder opt-in does not authorize invoice delivery. Consent is stored per owner/customer and tied to the normalized WhatsApp number. A changed number requires fresh consent.

A linked customer and valid Indian WhatsApp number are required for live delivery. Cancelled invoices and opt-outs are blocked. Paid invoices remain eligible because this feature delivers a document, not a payment demand. Legacy invoices without an owner and walk-in invoices without a linked customer are excluded.

Inbound STOP/UNSUBSCRIBE/OPT OUT received by the linked session revokes both reminder and invoice-delivery consent for that owner/recipient. A delayed old opt-out does not override newer consent.

## Connection and safe modes

Connect the owner's WhatsApp account from **WhatsApp Reminders** at `/whatsapp`. Invoice delivery uses that same session; there is no second QR or separate phone account configuration.

- `WHATSAPP_INVOICE_MODE=dry-run` by default. The actual PDF is generated and stored, but no WhatsApp message is sent. The history outcome is `simulated`.
- `WHATSAPP_INVOICE_MODE=test` sends a real document only to recipients in `WHATSAPP_TEST_RECIPIENTS`, with `WHATSAPP_INVOICE_SENDING_ENABLED=true` and a connected owner session. Every other recipient, including valid-looking demo numbers, is simulated and never sent. IntelliBill does not check WhatsApp account registration for simulated recipients.
- `WHATSAPP_INVOICE_MODE=production` sends eligible documents with `WHATSAPP_INVOICE_SENDING_ENABLED=true` and a connected owner session.
- Reminder sending flags do not enable invoice delivery.

See `whatsapp-invoice-delivery.env.example`. Existing Meta access-token and webhook variables are no longer required by this transport. Session files live in the ignored owner-specific directory `backend/uploads/whatsapp-agent-sessions/<userId>/`; protect them as credentials.

## Dispatch and delivery states

The worker continues to process up to ten pending invoice jobs per 15-second tick. It checks the latest invoice/customer/consent before sending. PDF sending is serialized with other WhatsApp messages for the same owner and observes the three-second minimum send gap.

Baileys provides message identifiers and message update events. IntelliBill stores the message ID after the send call and applies sent/delivered/read events when received. A receipt arriving before the message ID is persisted is temporarily buffered in memory and applied afterward. These are WhatsApp Web session events, not signed Meta webhooks; availability and timing can vary.

A timeout or ambiguous send result becomes `queued / uncertain` and is not automatically retried. A crash after an external send but before its ID is persisted cannot be made exactly-once; inspect history and the linked WhatsApp chat before any separately reviewed recovery. No automatic duplicate-send override is provided.

## API

All application routes are under `/api/whatsapp-invoice-delivery`, use JWT and enforce invoice ownership.

| Method | Path | Purpose |
|---|---|---|
| GET | `/invoices/:invoiceId` | Saved invoice, consent, delivery mode/history and owner session status |
| POST | `/invoices/:invoiceId/send` | Queue manual document delivery |
| PUT | `/invoices/:invoiceId/consent` | Record invoice-specific consent/opt-out |
| GET | `/invoices/:invoiceId/deliveries/:deliveryId/pdf` | Private PDF download |

The invoice details page retains a free `wa.me` click-to-chat text preview. It does not attach the PDF or send automatically; for this fallback, the owner must open the generated invoice PDF and attach it manually in the chat.

The former Meta webhook endpoints are no longer mounted.

## Verification

From `backend`:

```sh
npm install
npm test
```

The dedicated MongoDB integration test continues to use only its documented disposable test database and must never be pointed at application data. Unit/integration mocks do not prove live WhatsApp delivery. A real test requires a connected owner session and an explicitly consenting test recipient.
