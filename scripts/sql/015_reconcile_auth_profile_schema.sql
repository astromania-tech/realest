-- Reconcile the legacy profile schema with the current application auth model.
--
-- The original database setup stored the role in profiles.user_type and used
-- an auth.users trigger that only inserted into profiles. The current app
-- reads the canonical role from public.users.role and onboarding writes to
-- public.profiles, public.agents, and public.owners.
--
-- This repair is intentionally additive. It keeps profiles.user_type with a
-- safe default so older code and existing rows continue to work while the app
-- moves to public.users.role as the source of truth.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'user_role'
  ) THEN
    CREATE TYPE public.user_role AS ENUM ('user', 'agent', 'owner', 'admin');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.users (
  id          UUID NOT NULL PRIMARY KEY,
  email       TEXT UNIQUE,
  phone       TEXT,
  full_name   TEXT,
  avatar_url  TEXT,
  role        public.user_role NOT NULL DEFAULT 'user'::public.user_role,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  metadata    JSONB DEFAULT '{}'::JSONB,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  updated_at  TIMESTAMPTZ DEFAULT NOW(),
  deleted_at  TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_users_role ON public.users (role);
CREATE INDEX IF NOT EXISTS idx_users_email ON public.users (email);
CREATE INDEX IF NOT EXISTS idx_users_deleted_at
  ON public.users (deleted_at)
  WHERE deleted_at IS NOT NULL;

-- The legacy column remains only as a compatibility bridge. Its default is
-- required because onboarding upserts a profile without sending user_type.
ALTER TABLE public.profiles
  ALTER COLUMN user_type SET DEFAULT 'user';

UPDATE public.profiles
SET user_type = 'user'
WHERE user_type IS NULL;

-- Backfill the canonical role table from existing profile rows.
INSERT INTO public.users (
  id, email, phone, full_name, avatar_url, role, created_at, updated_at
)
SELECT
  p.id,
  p.email,
  p.phone,
  p.full_name,
  p.avatar_url,
  CASE
    WHEN COALESCE(NULLIF(p.candidate_role, ''), p.user_type)
      IN ('user', 'agent', 'owner', 'admin')
      THEN COALESCE(NULLIF(p.candidate_role, ''), p.user_type)::public.user_role
    ELSE 'user'::public.user_role
  END,
  COALESCE(p.created_at, NOW()),
  COALESCE(p.updated_at, NOW())
FROM public.profiles p
ON CONFLICT (id) DO UPDATE SET
  email      = EXCLUDED.email,
  phone      = EXCLUDED.phone,
  full_name  = EXCLUDED.full_name,
  avatar_url = EXCLUDED.avatar_url,
  updated_at = EXCLUDED.updated_at;

-- Repair Auth accounts that were created while the old trigger was broken and
-- therefore never received a public profile row.
INSERT INTO public.users (
  id, email, phone, full_name, role, created_at, updated_at
)
SELECT
  a.id,
  a.email,
  a.phone,
  COALESCE(
    a.raw_user_meta_data ->> 'full_name',
    a.raw_user_meta_data ->> 'name',
    split_part(COALESCE(a.email, ''), '@', 1)
  ),
  CASE
    WHEN COALESCE(
      a.raw_user_meta_data ->> 'user_type',
      a.raw_user_meta_data ->> 'role',
      'user'
    ) IN ('user', 'agent', 'owner', 'admin')
      THEN COALESCE(
        a.raw_user_meta_data ->> 'user_type',
        a.raw_user_meta_data ->> 'role',
        'user'
      )::public.user_role
    ELSE 'user'::public.user_role
  END,
  COALESCE(a.created_at, NOW()),
  NOW()
FROM auth.users a
WHERE NOT EXISTS (
  SELECT 1 FROM public.users u WHERE u.id = a.id
);

INSERT INTO public.profiles (id, email, full_name, user_type)
SELECT
  a.id,
  COALESCE(a.email, ''),
  COALESCE(
    a.raw_user_meta_data ->> 'full_name',
    a.raw_user_meta_data ->> 'name'
  ),
  CASE
    WHEN COALESCE(
      a.raw_user_meta_data ->> 'user_type',
      a.raw_user_meta_data ->> 'role',
      'user'
    ) IN ('user', 'agent', 'owner', 'admin')
      THEN COALESCE(
        a.raw_user_meta_data ->> 'user_type',
        a.raw_user_meta_data ->> 'role',
        'user'
      )
    ELSE 'user'
  END
FROM auth.users a
WHERE NOT EXISTS (
  SELECT 1 FROM public.profiles p WHERE p.id = a.id
);

CREATE OR REPLACE FUNCTION public.get_user_type(p_uid UUID)
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role::TEXT FROM public.users WHERE id = p_uid;
$$;

-- Keep new Auth users in both current tables. The legacy profile column is
-- populated deliberately so old clients do not fail during the transition.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role_text TEXT;
  v_role public.user_role;
BEGIN
  v_role_text := COALESCE(
    NEW.raw_user_meta_data ->> 'user_type',
    NEW.raw_user_meta_data ->> 'role',
    'user'
  );

  IF v_role_text NOT IN ('user', 'agent', 'owner', 'admin') THEN
    v_role_text := 'user';
  END IF;
  v_role := v_role_text::public.user_role;

  INSERT INTO public.users (
    id, email, phone, full_name, role, created_at, updated_at
  )
  VALUES (
    NEW.id,
    NEW.email,
    NEW.phone,
    COALESCE(
      NEW.raw_user_meta_data ->> 'full_name',
      NEW.raw_user_meta_data ->> 'name',
      split_part(COALESCE(NEW.email, ''), '@', 1)
    ),
    v_role,
    NOW(),
    NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    updated_at = NOW();

  INSERT INTO public.profiles (id, email, full_name, user_type)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(
      NEW.raw_user_meta_data ->> 'full_name',
      NEW.raw_user_meta_data ->> 'name'
    ),
    v_role_text
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    updated_at = NOW();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS users_select_own ON public.users;
CREATE POLICY users_select_own
  ON public.users FOR SELECT
  USING (auth.uid() = id);

DROP POLICY IF EXISTS users_update_own ON public.users;
CREATE POLICY users_update_own
  ON public.users FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND role::TEXT = public.get_user_type(auth.uid())
  );

DROP POLICY IF EXISTS users_admin_all ON public.users;
CREATE POLICY users_admin_all
  ON public.users FOR ALL
  USING (public.get_user_type(auth.uid()) = 'admin')
  WITH CHECK (public.get_user_type(auth.uid()) = 'admin');

DROP POLICY IF EXISTS users_select_public_owners ON public.users;
CREATE POLICY users_select_public_owners
  ON public.users FOR SELECT
  USING (role = 'owner'::public.user_role AND deleted_at IS NULL);

-- These tables are required by the current agent/owner onboarding flow. The
-- unique profile_id constraint makes retries safe and prevents duplicate
-- role-specific records for one Auth user.
CREATE TABLE IF NOT EXISTS public.agents (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id        UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  license_number    TEXT NOT NULL,
  agency_name       TEXT,
  specialization    TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  phone             TEXT,
  verified          BOOLEAN DEFAULT FALSE,
  verification_date TIMESTAMPTZ,
  years_experience  INTEGER,
  bio               TEXT,
  photo_url         TEXT,
  rating            NUMERIC,
  total_sales       INTEGER DEFAULT 0,
  total_listings    INTEGER DEFAULT 0,
  whatsapp          VARCHAR(20),
  created_at        TIMESTAMPTZ DEFAULT NOW(),
  updated_at        TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agents_profile_id ON public.agents(profile_id);
CREATE INDEX IF NOT EXISTS idx_agents_verified ON public.agents(verified);

ALTER TABLE public.agents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS agents_select_own ON public.agents;
CREATE POLICY agents_select_own
  ON public.agents FOR SELECT
  USING (auth.uid() = profile_id);
DROP POLICY IF EXISTS agents_insert_own ON public.agents;
CREATE POLICY agents_insert_own
  ON public.agents FOR INSERT
  WITH CHECK (auth.uid() = profile_id);
DROP POLICY IF EXISTS agents_update_own ON public.agents;
CREATE POLICY agents_update_own
  ON public.agents FOR UPDATE
  USING (auth.uid() = profile_id)
  WITH CHECK (auth.uid() = profile_id);
DROP POLICY IF EXISTS agents_admin_all ON public.agents;
CREATE POLICY agents_admin_all
  ON public.agents FOR ALL
  USING (public.get_user_type(auth.uid()) = 'admin')
  WITH CHECK (public.get_user_type(auth.uid()) = 'admin');

CREATE TABLE IF NOT EXISTS public.owners (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id        UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  business_name     TEXT,
  property_types    TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  phone             TEXT,
  verified          BOOLEAN DEFAULT FALSE,
  verification_date TIMESTAMPTZ,
  years_experience  INTEGER,
  bio               TEXT,
  photo_url         TEXT,
  rating            NUMERIC,
  total_properties  INTEGER DEFAULT 0,
  whatsapp          VARCHAR(20),
  created_at        TIMESTAMPTZ DEFAULT NOW(),
  updated_at        TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_owners_profile_id ON public.owners(profile_id);
CREATE INDEX IF NOT EXISTS idx_owners_verified ON public.owners(verified);

ALTER TABLE public.owners ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS owners_select_own ON public.owners;
CREATE POLICY owners_select_own
  ON public.owners FOR SELECT
  USING (auth.uid() = profile_id);
DROP POLICY IF EXISTS owners_insert_own ON public.owners;
CREATE POLICY owners_insert_own
  ON public.owners FOR INSERT
  WITH CHECK (auth.uid() = profile_id);
DROP POLICY IF EXISTS owners_update_own ON public.owners;
CREATE POLICY owners_update_own
  ON public.owners FOR UPDATE
  USING (auth.uid() = profile_id)
  WITH CHECK (auth.uid() = profile_id);
DROP POLICY IF EXISTS owners_admin_all ON public.owners;
CREATE POLICY owners_admin_all
  ON public.owners FOR ALL
  USING (public.get_user_type(auth.uid()) = 'admin')
  WITH CHECK (public.get_user_type(auth.uid()) = 'admin');
