# Manuscript Admin — Ebook Management Portal

A secure, independent administrative web application for the Manuscript ebook platform, built with **Next.js 16 (App Router)**, **TypeScript**, **Vanilla CSS**, and **Supabase Auth & Database**.

---

## ✦ Core Features & Milestone 1 Deliverables

1. **Admin Authentication Screen (`/login`)**:
   - Modern, dark teal aesthetics with glowing mint accents.
   - Live Supabase Auth client integration via `@supabase/ssr`.
   - Security disclosure: Self-service registration is strictly disabled.
   - Interactive password visibility toggle and real-time error banner.

2. **Server-Side Route Protection (`proxy.ts` & `src/lib/auth/admin.ts`)**:
   - Server-level route interception that redirects unauthenticated requests from `/dashboard/*` to `/login`.
   - Trusted server-side authorization: inspects user session via `supabase.auth.getUser()`.
   - Validates trusted administrative claims in `user.app_metadata` (e.g. `role === 'admin'` or `is_admin === true`) before granting access.
   - Dedicated server-side `UnauthorizedView` if an authenticated non-admin attempts access.

3. **Responsive Dashboard Shell & Navigation**:
   - **Overview (`/dashboard`)**: System metrics, backend connectivity summary, and quick navigation.
   - **Books (`/dashboard/books`)**: Catalog management shell with filters and search input.
   - **Add Book (`/dashboard/books/new`)**: Ingestion form shell (read-only draft preview per Milestone 1 restrictions).
   - **Submissions (`/dashboard/submissions`)**: Author submission pipeline queue shell.
   - **Genres (`/dashboard/genres`)**: Taxonomy and category management shell.
   - **Settings (`/dashboard/settings`)**: Infrastructure inspection and credentials audit.

4. **Security & Secrets Isolation**:
   - Only public client keys (`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) are exposed to the browser.
   - No database passwords, service-role keys, or secret tokens in client code.
   - Mutations (uploads, publish, delete, moderation) are restricted until subsequent milestones.

---

## ✦ Technology Stack

- **Framework**: Next.js 16 (App Router with Server Components & Actions)
- **Language**: TypeScript
- **Styling**: Vanilla CSS & CSS Modules (Dark Teal `#061316` + Mint `#2dd4bf`)
- **Backend / Auth**: Supabase SSR (`@supabase/ssr` & `@supabase/supabase-js`)
- **Icons**: Lucide React

---

## ✦ Local Development Instructions

### 1. Environment Variables

Create `.env.local` in the project root:

```env
NEXT_PUBLIC_SUPABASE_URL=https://cofybuofqgyasyyqitwc.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_cHcRorJow55UxfYeJUtn8w_tEPwTb9P
NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_cHcRorJow55UxfYeJUtn8w_tEPwTb9P
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Run Development Server

```bash
npm run dev
```

The portal will be accessible at:
- `http://localhost:3000` (or `http://localhost:3001` if port 3000 is occupied)

### 4. Build & Lint Verification

```bash
# Type check and build production bundle
npm run build

# Run ESLint
npm run lint
```

---

## ✦ Provisioning Administrator Accounts in Supabase

Because public registration is disabled and Row Level Security (RLS) on database tables and Storage buckets requires trusted claims in the authenticated user's JWT, administrator accounts must be provisioned through Supabase Auth `raw_app_meta_data`:

### Method A: Assign `admin` Role via SQL Editor (Recommended)
```sql
UPDATE auth.users
SET raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}'::jsonb
WHERE email = 'your-email@example.com';
```

### Method B: Via Supabase Dashboard UI
Under **Authentication → Users**, select the user account and edit **App Metadata** (not User Metadata):
```json
{
  "role": "admin"
}
```

---

## ✦ Directory Structure

```
Manuscript-Admin/
├── src/
│   ├── app/
│   │   ├── auth/signout/route.ts       # Server-side sign-out handler
│   │   ├── dashboard/
│   │   │   ├── books/
│   │   │   │   ├── new/                # Add Book shell (upload locked)
│   │   │   │   └── page.tsx            # Books catalog shell
│   │   │   ├── genres/page.tsx         # Genres taxonomy shell
│   │   │   ├── settings/page.tsx       # System settings & security audit
│   │   │   ├── submissions/page.tsx    # Submissions queue shell
│   │   │   ├── layout.tsx              # Server-side auth & role guard
│   │   │   ├── page.tsx                # Overview dashboard
│   │   │   ├── dashboard.module.css
│   │   │   └── section.module.css
│   │   ├── login/
│   │   │   ├── page.tsx                # Admin login interface
│   │   │   └── login.module.css
│   │   ├── globals.css                 # Dark teal & mint design tokens
│   │   ├── layout.tsx                  # Root HTML shell
│   │   └── page.tsx                    # Route redirect to /dashboard
│   ├── components/
│   │   └── dashboard/
│   │       ├── DashboardShell.tsx      # Responsive drawer & layout
│   │       ├── Header.tsx              # Top bar status indicators
│   │       ├── Sidebar.tsx             # Sidebar navigation
│   │       └── UnauthorizedView.tsx    # Server-side non-admin denial view
│   ├── lib/
│   │   ├── auth/admin.ts               # Server-side role verification
│   │   └── supabase/
│   │       ├── client.ts               # Browser client (createBrowserClient)
│   │       ├── server.ts               # Server client (createServerClient)
│   │       ├── middleware.ts           # Session refresh helper
│   │       └── config.ts               # Supabase credentials loader
│   └── proxy.ts                        # Next.js 16 Edge proxy & route guard
├── .env.example
├── .env.local
├── package.json
└── tsconfig.json
```
