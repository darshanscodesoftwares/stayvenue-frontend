# StayVenue frontend

StayVenue is the internal front desk and billing workspace for a lodging and event hall business. The Phase 2 frontend is connected to the Express API and PostgreSQL data.

## Start locally

Use Node.js 22.13+ from the 22.x line or Node.js 24+ and npm.

```sh
npm ci
npm run dev
```

Open <http://localhost:5188>. Start the backend and set up its database and first administrator using the backend README. Sign in with that account. Optional backend demo data appears automatically after you seed the same database the API uses.

| Variable            | Default                        |
| ------------------- | ------------------------------ |
| `VITE_APP_NAME`     | `StayVenue`                    |
| `VITE_API_BASE_URL` | `http://localhost:5011/api/v1` |

Copy `.env.example` to `.env` to override frontend values. Vite exposes these variables to the browser. Keep the browser origin and the backend’s `FRONTEND_URL` consistent. The sign-in session stays in a server-managed cookie.

## Workspace

- **Today** shows live booking and room figures, a month-to-date revenue and collections chart, arrivals and departures, upcoming events, and bookings with a balance due.
- **Bookings** supports rooms, party venues, and combined reservations. Create or select a customer, choose available inventory, set a custom rate or combined price, add a manual charge, and collect an advance.
- **Invoices** starts from a booking. Review charges, issue the invoice, download or print the A4 PDF, and record the balance.
- **Setup** gives administrators one place to configure rooms, room categories, party venues, and the business details used on printed invoices.

The POC sidebar exposes these four areas. The existing standalone administration and reporting features are outside the demo flow.

In local development, **Auto-fill sample** fills data-entry drafts for setup, bookings, invoices, payments, and other business records. A room draft uses an existing active category. If the list is empty, **Create sample category** in the room dialog saves and selects a category. A new booking uses tomorrow's available rooms and venues. The sample customer form is prefilled when that customer needs to be added. Use each form's regular save action when ready.

The navigation adapts to desktop and mobile and respects the browser’s reduced-motion setting. Shared controls and styles are under `src/components` and `src/styles`. Feature screens are grouped under `src/features`. Redux manages the signed-in user and Axios handles API requests.

## Checks and production build

```sh
npm run typecheck
npm run lint
npm run format:check
npm run build
npm run preview
```

The production build writes to `dist/`. Configure the host to serve `index.html` for SPA routes, and serve the frontend and backend same-site over HTTPS. For Vite preview on port `4173`, set the backend’s `FRONTEND_URL` to `http://localhost:4173` or give preview the development port after stopping the dev server.

## Workspace photograph

The built-in ImageGen tool created [the pavilion photograph](public/pavilion.jpg) for the dashboard and sign-in screen. The saved JPEG is resized for web delivery.

> Use case: photorealistic-natural. Asset type: editorial hospitality photograph for StayVenue, a lodging and event hall management dashboard. A contemporary South Indian boutique hotel courtyard and open event pavilion, with deep archways, weathered natural sandstone, warm terracotta walls, a small grove of palms and leafy plants. Tasteful and realistic architectural photography, architectural lines, generous negative space and dark foliage on the left, strongest architecture on the right. Landscape, warm late afternoon light, earthy tobacco and muted coral tones, no people, no text, no logo, no watermark.
