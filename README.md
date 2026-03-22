# tellmo

Tellmo is a Next.js app for handling inbound call routing and related call event storage.

## Development

Install dependencies and start the local server.

```bash
npm install
npm run dev
```

The app runs on [http://localhost:3000](http://localhost:3000).

## Environment Variables

Configure `.env.local` before starting the app.

The project expects these environment variables:

- `TELLMO_TENANTS_JSON`
- `TELLMO_CUSTOMERS_JSON`
- `TELLMO_DEFAULT_TRANSFER_TO`
- `FIREBASE_PROJECT_ID`
- `FIREBASE_CLIENT_EMAIL`
- `FIREBASE_PRIVATE_KEY`

## API Overview

The app exposes server routes for call routing and call status updates.

- `POST /api/calls/webhook`: accepts inbound call event data and returns the next action for the voice platform
- `POST /api/calls/status`: updates call status data
- `PUT /api/calls/status`: stores compliance alert data

The call webhook accepts `application/json` and `application/x-www-form-urlencoded`.

## Tech Stack

- Next.js
- React
- Firebase Admin SDK
