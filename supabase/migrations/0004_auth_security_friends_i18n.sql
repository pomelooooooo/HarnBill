-- HarnBill Auth, Security (PIN/Biometrics), Friends & i18n Migration
-- Extends profiles for multi-provider social auth (Google/LINE/Facebook/Email),
-- 6-digit PIN + biometrics, unique HB-XXXXXX friend codes, friendships table + RLS,
-- and automatic profile provisioning trigger on auth.users.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. Friend Code Generator Function
-- ============================================================================

CREATE OR REPLACE FUNCTION public.generate_friend_code()
RETURNS text
LANGUAGE sql
VOLATILE
AS $$
  SELECT 'HB-' || upper(substr(md5(gen_random_uuid()::text), 1, 6));
$$;

-- ============================================================================
-- 2. Extend public.profiles
-- ============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS avatar_color text NOT NULL DEFAULT '#2EA63A',
  ADD COLUMN IF NOT EXISTS auth_provider text NOT NULL DEFAULT 'email',
  ADD COLUMN IF NOT EXISTS friend_code text UNIQUE DEFAULT public.generate_friend_code(),
  ADD COLUMN IF NOT EXISTS pin_hash text,
  ADD COLUMN IF NOT EXISTS biometric_enabled boolean NOT NULL DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_auth_provider_check'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_auth_provider_check
      CHECK (auth_provider IN ('email', 'google', 'line', 'facebook'));
  END IF;
END;
$$;

ALTER TABLE public.profiles
  ALTER COLUMN friend_code SET DEFAULT public.generate_friend_code();

-- Backfill any existing rows with NULL friend_code safely without collisions
DO $$
DECLARE
  r RECORD;
  v_code text;
  v_attempts int;
BEGIN
  FOR r IN
    SELECT id FROM public.profiles WHERE friend_code IS NULL
  LOOP
    v_attempts := 0;
    LOOP
      v_code := public.generate_friend_code();
      EXIT WHEN NOT EXISTS (
        SELECT 1 FROM public.profiles WHERE friend_code = v_code
      );
      v_attempts := v_attempts + 1;
      IF v_attempts >= 15 THEN
        RAISE EXCEPTION 'Unable to generate unique friend_code after 15 attempts';
      END IF;
    END LOOP;

    UPDATE public.profiles
    SET friend_code = v_code
    WHERE id = r.id;
  END LOOP;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_profiles_friend_code
  ON public.profiles (friend_code)
  WHERE friend_code IS NOT NULL;

-- ============================================================================
-- 3. Friendships Table, Indexes & RLS Policies
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.friendships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  friend_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'ACCEPTED' CHECK (status IN ('PENDING', 'ACCEPTED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, friend_user_id),
  CHECK (user_id <> friend_user_id)
);

CREATE INDEX IF NOT EXISTS idx_friendships_user_id
  ON public.friendships (user_id);

CREATE INDEX IF NOT EXISTS idx_friendships_friend_user_id
  ON public.friendships (friend_user_id);

ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS friendships_select_involved ON public.friendships;
CREATE POLICY friendships_select_involved
  ON public.friendships FOR SELECT
  USING (auth.uid() = user_id OR auth.uid() = friend_user_id);

DROP POLICY IF EXISTS friendships_insert_own ON public.friendships;
CREATE POLICY friendships_insert_own
  ON public.friendships FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS friendships_update_involved ON public.friendships;
CREATE POLICY friendships_update_involved
  ON public.friendships FOR UPDATE
  USING (auth.uid() = user_id OR auth.uid() = friend_user_id)
  WITH CHECK (auth.uid() = user_id OR auth.uid() = friend_user_id);

DROP POLICY IF EXISTS friendships_delete_involved ON public.friendships;
CREATE POLICY friendships_delete_involved
  ON public.friendships FOR DELETE
  USING (auth.uid() = user_id OR auth.uid() = friend_user_id);

-- ============================================================================
-- 4. Auth Users Trigger -> Upsert public.profiles
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_raw_provider text;
  v_provider text;
  v_display_name text;
  v_avatar_url text;
  v_locale text;
  v_friend_code text;
  v_attempts int := 0;
BEGIN
  v_raw_provider := lower(
    COALESCE(
      NULLIF(trim(NEW.raw_app_meta_data ->> 'provider'), ''),
      NULLIF(trim(NEW.raw_user_meta_data ->> 'auth_provider'), ''),
      'email'
    )
  );

  v_provider := CASE
    WHEN v_raw_provider IN ('google', 'line', 'facebook', 'email') THEN v_raw_provider
    ELSE 'email'
  END;

  v_display_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(trim(NEW.raw_user_meta_data ->> 'name'), ''),
    NULLIF(trim(NEW.raw_user_meta_data ->> 'display_name'), ''),
    NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
    'HarnBill User'
  );

  v_avatar_url := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'avatar_url'), ''),
    NULLIF(trim(NEW.raw_user_meta_data ->> 'picture'), '')
  );

  v_locale := CASE
    WHEN lower(COALESCE(NEW.raw_user_meta_data ->> 'preferred_locale', '')) = 'en' THEN 'en'
    ELSE 'th'
  END;

  LOOP
    v_friend_code := public.generate_friend_code();
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.friend_code = v_friend_code
    );
    v_attempts := v_attempts + 1;
    IF v_attempts >= 15 THEN
      RAISE EXCEPTION 'Unable to generate unique friend_code for user %', NEW.id;
    END IF;
  END LOOP;

  INSERT INTO public.profiles (
    id,
    display_name,
    avatar_url,
    auth_provider,
    friend_code,
    preferred_locale
  )
  VALUES (
    NEW.id,
    v_display_name,
    v_avatar_url,
    v_provider,
    v_friend_code,
    v_locale
  )
  ON CONFLICT (id) DO UPDATE SET
    display_name = CASE
      WHEN public.profiles.display_name = '' THEN EXCLUDED.display_name
      ELSE public.profiles.display_name
    END,
    avatar_url = COALESCE(public.profiles.avatar_url, EXCLUDED.avatar_url),
    auth_provider = EXCLUDED.auth_provider,
    friend_code = COALESCE(public.profiles.friend_code, EXCLUDED.friend_code),
    updated_at = now();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user();
