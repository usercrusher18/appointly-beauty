# Appointly — Beauty Salon Management SaaS (Azerbaijan)

Appointly is a multi-tenant appointment, staff scheduling, and customer management SaaS built with **Next.js 16**, **React 19**, **Tailwind CSS 4**, and **Supabase (PostgreSQL + Auth + RLS)**.

## Quick Start

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and fill in your Supabase credentials:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-only, never expose to browser)
3. Apply SQL migrations only after reviewing the target environment and its migration history. Apply the migrations in lexicographic order, but **do not apply `0028_remove_temporary_public_booking_anon_access.sql` until the new server-side public booking page is deployed to Production and its booking/availability smoke tests pass**. That migration intentionally removes the temporary anonymous read bridge used by the older live page; applying it early will break that page. Do not run `supabase db push` against an existing Production database until its remote migration history has been reconciled with the repository.
4. Create a public Supabase Storage bucket named `salon-assets` for staff avatars and salon logos.
5. Run tests and start development server:
   ```bash
   npm test
   npm run dev
   ```
