# PigCare Nepal
**Smarter Technology. Healthier Pigs. More Profitable Farms.**

A responsive pig farm management platform for Nepal, built with HTML5, CSS3, vanilla JavaScript, Vercel Functions and Neon PostgreSQL.

## Stack
- Static HTML, CSS and vanilla JavaScript (no React/Next/Vue/TypeScript)
- Vercel Node.js serverless API at `api/[...path].js`
- Neon PostgreSQL via `@neondatabase/serverless`
- bcryptjs password hashing and opaque, hashed server-side sessions
- Chart.js and Lucide from public CDNs

## Local development
1. Copy `.env.example` to `.env.local` and fill the values.
2. Run `npm install`.
3. Run `npm start` (requires Vercel CLI).

## Vercel
Connect this GitHub repository to Vercel. Set `DATABASE_URL` and `SESSION_SECRET` as encrypted environment variables for Production, Preview and Development. The database migration has already been applied to the configured Neon project. Never commit real secrets.

## Security notes
- Passwords are bcrypt-hashed; session tokens are random, stored only as SHA-256 hashes, and delivered in HttpOnly cookies.
- Every private resource query is scoped to the authenticated user's farm.
- SQL identifiers are allowlisted; values use parameterized queries.
- The in-memory auth throttle is best-effort on serverless instances. Use a shared rate limiter for stronger distributed protection.
- Email-based password reset and outbound email/SMS are not enabled until an email provider is configured. Do not promise delivery.
- Pig photos accept a URL in this first release; object upload storage is not configured.

## Demo
The interface includes a clearly labelled local demonstration mode with fictional records. Demo changes remain in the browser and are never sent to the database.
