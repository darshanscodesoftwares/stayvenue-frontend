# StayVenue demo and production tracker

## Goal

Provide a Vercel-hosted proof of concept with browser-local IndexedDB storage. Keep the existing API and PostgreSQL implementation available for production development.

## Demo implementation status

Demo mode is selected with `VITE_DEMO_MODE=true`. IndexedDB stores each browser’s demo records. The backend remains the default when the flag is absent. The browser demo is a POC and its business rules require further parity testing.

- [x] Add a build-time demo mode that routes application data operations to IndexedDB.
- [x] Provide demo sign-in and persist the session locally.
- [ ] Save business settings, logo, customers, room categories, rooms, venues and services.
- [ ] Support bookings, availability checks, custom pricing, combined room and venue reservations, and booking status changes.
- [ ] Support invoices, payments, balances, refunds and browser-side invoice printing.
- [ ] Derive dashboard information and applicable reports from demo data.
- [ ] Provide sample data and a clear indication that data is stored in the visitor's browser.
- [ ] Verify all workflows, exports, report calculations and the deployed Vercel build. Client-side invoice printing is available; payment receipts still need a demo implementation. CSV export is implemented and needs parity testing.

## Production follow-up

- Retain the backend and PostgreSQL as the authoritative shared data store.
- Use server-side authentication, authorization and booking conflict checks.
- Reconcile browser demo calculations and invoice behavior with the backend rules.
- Replace the hardcoded demo sign-in with properly managed production credentials.
- Plan data migration separately if the client wants to retain demo records.
- Review hosting, backups, monitoring, access control and operational requirements after approval.

## Existing differences

- Issued invoice business details are captured when issued. Printed invoices currently use the latest saved logo.
- The backend PDF and browser print view follow the Sri Ranga Complex reference layout. Both read supplier details from business settings. The public demo uses sample supplier details.
- The demo will be isolated per browser and can be removed when browser site data is cleared.

## Validation completed

- Browser smoke test covered sign-in, persistence, combined booking, custom pricing, issuing an invoice and recording a payment.
- The backend PDF includes the amount in words. The browser print view shows numeric totals. Both use the invoice’s saved tax amounts.
- Demo reporting is a simplified overview and has not been reconciled with backend reporting.

## Sri Ranga Complex invoice reference

- The reference determines the supplier header, customer section, service table, totals, declaration, bank details and signatory placement.
- Production setup should record the supplied business name, address, contact, GSTIN and bank details. The local preview uses those details with example charges.
- Customer GSTIN, line-level HSN/SAC, separate GST components and round-off require corresponding billing fields before they can be printed.

## Client presentation sample

- New browser installations start with one sample combined booking, customer, invoice and advance payment. Sample records are illustrative and stored locally.
- The sample print view shows the negotiated package amount and can be printed or saved through the browser.
- Payment receipt download is hidden in demo mode pending integration. Demo reporting is illustrative and remains subject to backend reconciliation.
- Existing browsers keep their current local data. Clear this site's browser storage to load the initial sample again.
