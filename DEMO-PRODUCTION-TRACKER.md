![1797915446462](image/DEMO-PRODUCTION-TRACKER/1797915446462.png)![1797915447923](image/DEMO-PRODUCTION-TRACKER/1797915447923.png)# StayVenue demo and production tracker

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
- The backend PDF and browser print view follow the Sri Ranga Complex reference layout. Both read supplier details from business settings. The demo uses the supplied SRC invoice profile with sample booking and customer data.
- The demo will be isolated per browser and can be removed when browser site data is cleared.

## Validation completed

- Browser smoke test covered sign-in, persistence, combined booking, custom pricing, issuing an invoice and recording a payment.
- The backend PDF includes the amount in words. The browser print view shows numeric totals. Both use the invoice’s saved tax amounts.
- Demo reporting is a simplified overview and has not been reconciled with backend reporting.

## Sri Ranga Complex invoice reference

- The reference determines the supplier header, customer section, service table, totals, declaration, bank details and signatory placement.
- Existing demo browsers with the old sample profile load the SRC supplier name, address, contact, GSTIN and payment instructions when they next open the app. The PostgreSQL migration fills those details for the default business profile. The local preview uses example charges.
- Customer GSTIN, line-level HSN/SAC, separate GST components and round-off require corresponding billing fields before they can be printed.

## Client presentation sample

- New browser installations start with one sample combined booking, customer, invoice and advance payment. Sample records are illustrative and stored locally.
- The sample print view shows the negotiated package amount and can be printed or saved through the browser.
- Payment receipt download is hidden in demo mode pending integration. Demo reporting is illustrative and remains subject to backend reconciliation.
- Existing browsers keep their current local data. Clear this site's browser storage to load the initial sample again.

## Room setup

- Staff with setup access enter the room type, rate and capacity on the Rooms form. The browser demo and API resolve the room type to an internal category when saving.

## Cancellation pilot

- Setup has a separate Cancellation fees tab. The demo applies time-based fees to bookings. The backend stores settings and calculates cancellation settlements. New bookings save the policy in effect at creation. The review shows used charges, fees, and the refund or balance due.
- Full booking cancellation releases inventory. Draft invoices are updated or cancelled. Issued invoices link to the booking settlement. Staff record refunds separately.
- Production follow-up includes partial cancellation, formal adjustments to issued invoices, and broader transactional and reporting reconciliation tests.

- In demo mode, an invoice linked to a cancelled booking offers a separate printable cancellation statement with the charge, refund, and remaining settlement.

## Backend cancellation implementation

- Added migration 007 for booking policy snapshots and cancellation settlements. The API calculates fees while holding a booking lock, releases reservations, adjusts drafts and preserves issued invoices. Refunds use the settlement excess and share the booking lock.
- Frontend cancellation controls now call the API in backend mode. Production builds use /api/v1 with a Vercel rewrite to the Render API. IONOS hosting is retired; see DEPLOYMENT.md in the backend repository.
- Verified API cancellation, original invoice linkage, full refund and duplicate refund retry locally. Local test records were created with Cancellation test names.
- Remote deployment, HTTPS, proxy cookie handling and backups still require verification on Render and Vercel.

## SRC logo and rate autofill

- Selecting a room or venue fills its saved rate in the editable price field.
- The supplied SRC logo appears on sign-in, sidebar branding and browser invoice fallback. The browser tab uses a compact SRC icon.
- Migration 008 fills an empty invoice logo. Existing uploaded invoice logos can be replaced in Business details.

## Pending GST work

- Migration 009 enables automatic item-based GST for new bookings and invoices. Migration 010 sets 18% on every booking (rooms, hall or both), as the client instructed. The published rate for rooms up to ₹7,500 per day is 5%, so SRC should confirm this with its accountant. Tamil Nadu supplier and property billing splits GST into equal CGST and SGST components.
- Package prices and discounts are allocated proportionally to lines before determining tax. Issued historical invoices keep their existing calculation. Legacy bookings retain their calculation when converted to invoices.
- The standard additional-service branch assumes an 18% taxable service. Catering, composite food-and-hall packages, exempt supplies, and supplies with a different place of supply need separate classification before use.
- GST sources include the GST Council September 2025 rate changes and the CBIC service rates schedule.
- Migration 011 stores the rate on each booking and invoice, so a later rate change does not alter existing ones. An invoice made from a booking keeps the booking's rate. A draft invoice rewritten by a cancellation adds no further GST.
- Before migration 010, verified SQL room thresholds, mixed room/hall totals, package allocation, new booking and invoice API totals, and PDF generation locally. The local GST verification booking was cancelled after testing.
- GST work remains local pending review and deployment of migration 009.

- Free cancellation and Cancelled by SRC fees are editable too. Both default to 0%.
