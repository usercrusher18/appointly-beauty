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
3. Apply every SQL migration in `supabase/migrations/` in lexicographic order, from `0001_initial_schema.sql` through the latest numbered migration. Do not skip migrations; later security, booking, messaging, billing, and rate-limit changes depend on earlier schema versions. Before applying to production, compare the Supabase migration history and review pending migrations.
4. Create a public Supabase Storage bucket named `salon-assets` for staff avatars and salon logos.
5. Run tests and start development server:
   ```bash
   npm test
   npm run dev
   ```
