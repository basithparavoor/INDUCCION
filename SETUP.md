# INDUCCION 5.0 Camp Management System

A reusable multi-camp management web app built with Next.js, Supabase and Vercel.

## Included
- Email/password authentication (no parent portal)
- Role-aware user profiles and database RLS
- Dashboard
- Student registration records
- Six starter teams
- Programme sessions
- Staff duty assignments
- Manual and QR-scanner/registration-code attendance (USB/Bluetooth scanner input)
- Automatic student registration IDs (IND26-00001 sequence)
- Inventory and procurement checklist
- CSV student export
- Responsive premium institutional UI

## 1. Create Supabase project
1. Create a project at https://supabase.com/dashboard.
2. Open SQL Editor.
3. Run all of `supabase/schema.sql`.
4. Open Project Settings → API and copy Project URL and anon/public key.
5. Create `.env.local` from `.env.example` and paste those values.

## 2. Create the first administrator
1. In Supabase → Authentication → Users, create a user with email/password.
2. Copy that user's UUID.
3. In SQL Editor run (replace UUID and name):
```sql
insert into public.profiles(id, full_name, role)
values ('YOUR-AUTH-USER-UUID', 'System Administrator', 'super_admin');
```
4. Sign in at `/login`.
5. Create additional users in Authentication → Users, then insert their profiles with the appropriate role. Do not allow public self-registration.

Example:
```sql
insert into public.profiles(id, full_name, role)
values ('USER-UUID', 'Camp Director', 'camp_director');
```

Available roles:
`super_admin`, `camp_director`, `camp_coordinator`, `registration`, `finance`,
`academic`, `team_mentor`, `volunteer_coordinator`, `department_supervisor`,
`medical`, `accommodation`, `dining`, `viewer`.

## 3. Run locally
```bash
npm install
npm run dev
```
Open http://localhost:3000.

## 4. Deploy to Vercel
1. Push this project to a private GitHub repository.
2. In Vercel, import the repository.
3. Add environment variables:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
4. Deploy.
5. In Supabase Authentication → URL Configuration, set Site URL to your Vercel domain and add redirect URLs for the deployed domain.

## 5. Important security and production notes
- Keep the Supabase service-role key out of browser code and out of Vercel public environment variables.
- RLS is enabled on all camp tables. Only authenticated users with an active `profiles` record can read operational data.
- The initial role policies are a baseline. Before live use, review permissions with your camp administrator and test each role using separate accounts.
- The starter UI is a working CRUD foundation, not a complete ERP. Finance, parent messaging, medical workflows, accommodation allocation, certificates, QR image generation, and advanced report filters are database-ready extension areas but need their dedicated screens and approval workflows.
- For QR attendance, print QR codes encoding each student's `registration_no`. A USB/Bluetooth QR scanner that types into the scan field works immediately. Camera-based QR scanning can be added later.
- The attendance page records per-student attendance by date and session label. Test duplicate marking and date/session handling before camp.
- The app intentionally has no parent login or public registration endpoint.
- Back up the Supabase database before importing real student records.
