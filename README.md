# EMRALD CAS

EMRALD CAS is a multi-tenant AI-assisted client acquisition and sales operations application built with Next.js, React, TypeScript and MongoDB.

## Requirements

- Node.js 20.9 or newer
- npm
- MongoDB Atlas or a reachable MongoDB deployment

## Local setup

1. Install dependencies:

   ```bash
   npm ci
   ```

2. Copy `.env.example` to `.env.local` and set server-only values:

   - `MONGODB_URI`
   - `MONGODB_DB_NAME`
   - `AUTH_SESSION_SECRET` (at least 32 random characters)

3. Start the development server:

   ```bash
   npm run dev
   ```

4. Open `http://localhost:3000`.

Never commit `.env.local`, provider credentials, or database connection strings. `.env.example` contains placeholders only.

## Validation

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

Some existing tests still expect removed Supabase SQL migrations. Replace these with MongoDB integration tests before treating the test suite or application as production-ready.

## Database and deployment status

MongoDB is the selected application database. The shared MongoDB driver connection, session authentication and health check are server-side. Several product feature modules still reference legacy Supabase persistence and need migration to MongoDB before production use. Configure Atlas network access and production environment variables securely in the deployment provider; do not add credentials to source control.
