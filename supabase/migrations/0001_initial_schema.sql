-- HarnBill Initial Schema Migration
-- Includes core tables, 9 Thai bank configs, indexes, strict RLS policies, and private storage buckets.

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. Helper Functions
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.current_guest_token_hash()
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(
    COALESCE(
      current_setting('request.headers', true)::jsonb ->> 'x-guest-token-hash',
      ''
    ),
    ''
  );
$$;

-- ============================================================================
-- 2. Tables
-- ============================================================================

-- User profiles (1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL DEFAULT '',
  avatar_url text,
  default_payer_bank_code text,
  preferred_locale text NOT NULL DEFAULT 'th' CHECK (preferred_locale IN ('th', 'en')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 9 Thai Banks & e-Wallets configuration
CREATE TABLE IF NOT EXISTS public.bank_configs (
  code text PRIMARY KEY,
  name_en text NOT NULL,
  name_th text NOT NULL,
  brand_color text NOT NULL,
  ios_url_scheme text NOT NULL,
  android_package text NOT NULL,
  android_intent_uri text NOT NULL,
  scan_guide_th text NOT NULL,
  scan_guide_en text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Payee payment channels (PromptPay phone, National ID, e-Wallet, or bank account)
CREATE TABLE IF NOT EXISTS public.payment_channels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  label text NOT NULL,
  channel_type text NOT NULL CHECK (
    channel_type IN ('PROMPTPAY_PHONE', 'PROMPTPAY_NATIONAL_ID', 'PROMPTPAY_EWALLET', 'BANK_ACCOUNT')
  ),
  target_value text NOT NULL,
  bank_code text REFERENCES public.bank_configs(code) ON DELETE SET NULL,
  account_name text NOT NULL DEFAULT '',
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Groups for recurring or frequent split circles
CREATE TABLE IF NOT EXISTS public.groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Group members (can be linked to a profile or represent an external/guest friend)
CREATE TABLE IF NOT EXISTS public.group_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  display_name text NOT NULL,
  phone_or_handle text,
  role text NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('OWNER', 'MEMBER')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Recurring monthly/weekly/yearly bill rules (FIXED or VARIABLE)
CREATE TABLE IF NOT EXISTS public.recurring_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  group_id uuid REFERENCES public.groups(id) ON DELETE SET NULL,
  payment_channel_id uuid REFERENCES public.payment_channels(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text,
  rule_type text NOT NULL CHECK (rule_type IN ('FIXED', 'VARIABLE')),
  split_mode text NOT NULL DEFAULT 'EQUAL' CHECK (split_mode IN ('EQUAL', 'ITEMIZED', 'CUSTOM')),
  fixed_amount_satang bigint CHECK (fixed_amount_satang IS NULL OR fixed_amount_satang >= 0),
  member_shares_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  cadence text NOT NULL DEFAULT 'MONTHLY' CHECK (cadence IN ('WEEKLY', 'MONTHLY', 'YEARLY')),
  day_of_month integer CHECK (day_of_month IS NULL OR (day_of_month BETWEEN 1 AND 31)),
  next_run_date date NOT NULL,
  last_run_date date,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Bills
CREATE TABLE IF NOT EXISTS public.bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  group_id uuid REFERENCES public.groups(id) ON DELETE SET NULL,
  payment_channel_id uuid REFERENCES public.payment_channels(id) ON DELETE SET NULL,
  recurring_rule_id uuid REFERENCES public.recurring_rules(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text,
  currency text NOT NULL DEFAULT 'THB',
  split_mode text NOT NULL DEFAULT 'EQUAL' CHECK (split_mode IN ('EQUAL', 'ITEMIZED', 'CUSTOM')),
  status text NOT NULL DEFAULT 'OPEN' CHECK (
    status IN ('DRAFT', 'OPEN', 'PARTIALLY_PAID', 'SETTLED', 'CANCELLED')
  ),
  subtotal_satang bigint NOT NULL DEFAULT 0 CHECK (subtotal_satang >= 0),
  discount_satang bigint NOT NULL DEFAULT 0 CHECK (discount_satang >= 0),
  service_charge_bps integer NOT NULL DEFAULT 0 CHECK (service_charge_bps >= 0),
  vat_bps integer NOT NULL DEFAULT 0 CHECK (vat_bps >= 0),
  grand_total_satang bigint NOT NULL DEFAULT 0 CHECK (grand_total_satang >= 0),
  receipt_storage_path text,
  due_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Individual line items on a bill
CREATE TABLE IF NOT EXISTS public.bill_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_id uuid NOT NULL REFERENCES public.bills(id) ON DELETE CASCADE,
  name text NOT NULL,
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price_satang bigint NOT NULL DEFAULT 0 CHECK (unit_price_satang >= 0),
  total_satang bigint NOT NULL DEFAULT 0 CHECK (total_satang >= 0),
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Per-person share of a bill (guests access via hashed share token)
CREATE TABLE IF NOT EXISTS public.bill_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_id uuid NOT NULL REFERENCES public.bills(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  member_name text NOT NULL,
  amount_satang bigint NOT NULL DEFAULT 0 CHECK (amount_satang >= 0),
  paid_satang bigint NOT NULL DEFAULT 0 CHECK (paid_satang >= 0),
  status text NOT NULL DEFAULT 'UNPAID' CHECK (
    status IN ('UNPAID', 'PENDING_REVIEW', 'PAID', 'WAIVED')
  ),
  guest_token_hash text UNIQUE,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Many-to-many assignment of bill items to bill shares
CREATE TABLE IF NOT EXISTS public.bill_item_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_item_id uuid NOT NULL REFERENCES public.bill_items(id) ON DELETE CASCADE,
  bill_share_id uuid NOT NULL REFERENCES public.bill_shares(id) ON DELETE CASCADE,
  weight numeric(10, 4) NOT NULL DEFAULT 1.0 CHECK (weight > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (bill_item_id, bill_share_id)
);

-- Slip verification records (with duplicate trans_ref protection)
CREATE TABLE IF NOT EXISTS public.slip_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_id uuid NOT NULL REFERENCES public.bills(id) ON DELETE CASCADE,
  bill_share_id uuid NOT NULL REFERENCES public.bill_shares(id) ON DELETE CASCADE,
  uploaded_by_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  guest_token_hash text,
  slip_storage_path text,
  raw_qr_payload text,
  trans_ref text,
  trans_ref_unique text UNIQUE,
  sending_bank_code text REFERENCES public.bank_configs(code) ON DELETE SET NULL,
  sending_bank_name text,
  detected_amount_satang bigint CHECK (detected_amount_satang IS NULL OR detected_amount_satang >= 0),
  tier text NOT NULL DEFAULT 'TIER_1_QR' CHECK (tier IN ('TIER_1_QR', 'TIER_2_API', 'MANUAL')),
  verification_status text NOT NULL DEFAULT 'PENDING' CHECK (
    verification_status IN ('PENDING', 'VERIFIED', 'REJECTED', 'DUPLICATE')
  ),
  provider_response jsonb,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- API quota & usage counters (Gemini OCR, SlipOK/EasySlip Tier 2)
CREATE TABLE IF NOT EXISTS public.api_usage_counters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL,
  provider text NOT NULL,
  period_key text NOT NULL,
  request_count integer NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  quota_limit integer NOT NULL DEFAULT 100 CHECK (quota_limit >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (scope, provider, period_key)
);

-- ============================================================================
-- 3. Updated_at Triggers
-- ============================================================================

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_payment_channels_updated_at
  BEFORE UPDATE ON public.payment_channels
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_groups_updated_at
  BEFORE UPDATE ON public.groups
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_recurring_rules_updated_at
  BEFORE UPDATE ON public.recurring_rules
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_bills_updated_at
  BEFORE UPDATE ON public.bills
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_bill_shares_updated_at
  BEFORE UPDATE ON public.bill_shares
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_api_usage_counters_updated_at
  BEFORE UPDATE ON public.api_usage_counters
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 4. Seed 9 Thai Banks into bank_configs
-- ============================================================================

INSERT INTO public.bank_configs (
  code, name_en, name_th, brand_color, ios_url_scheme, android_package, android_intent_uri, scan_guide_th, scan_guide_en, sort_order
) VALUES
  (
    'KBANK',
    'Kasikornbank (K PLUS)',
    'ธนาคารกสิกรไทย (K PLUS)',
    '#138F2D',
    'kplus://',
    'com.kasikorn.retail.mbanking.wap',
    'intent://#Intent;scheme=kplus;package=com.kasikorn.retail.mbanking.wap;end',
    'เปิด K PLUS > แตะ "สแกน" > เลือกรูป QR จากอัลบั้ม',
    'Open K PLUS > Tap "Scan" > Select QR image from gallery',
    1
  ),
  (
    'SCB',
    'Siam Commercial Bank (SCB EASY)',
    'ธนาคารไทยพาณิชย์ (SCB EASY)',
    '#4E2E7F',
    'scbeasy://',
    'com.scb.phone',
    'intent://#Intent;scheme=scbeasy;package=com.scb.phone;end',
    'เปิด SCB EASY > แตะ "สแกนจ่าย" > เลือกรูปภาพ QR',
    'Open SCB EASY > Tap "Scan to Pay" > Choose QR from photos',
    2
  ),
  (
    'MAKE',
    'MAKE by KBank',
    'MAKE by KBank',
    '#00C7B1',
    'makebykbank://',
    'com.kasikornbank.make',
    'intent://#Intent;scheme=makebykbank;package=com.kasikornbank.make;end',
    'เปิด MAKE > แตะ "สแกนจ่าย" > เลือกรูป QR จากเครื่อง',
    'Open MAKE > Tap "Scan & Pay" > Pick QR from gallery',
    3
  ),
  (
    'KTB',
    'Krungthai Bank (Krungthai NEXT)',
    'ธนาคารกรุงไทย (Krungthai NEXT)',
    '#1BA5E1',
    'krungthainext://',
    'ktbcs.netbank',
    'intent://#Intent;scheme=krungthainext;package=ktbcs.netbank;end',
    'เปิด Krungthai NEXT > แตะ "สแกน" > เลือกรูป QR',
    'Open Krungthai NEXT > Tap "Scan" > Select QR image',
    4
  ),
  (
    'BAY',
    'Bank of Ayudhya (KMA)',
    'ธนาคารกรุงศรีอยุธยา (KMA)',
    '#FEC43B',
    'kma://',
    'com.krungsri.kma',
    'intent://#Intent;scheme=kma;package=com.krungsri.kma;end',
    'เปิด KMA > แตะ "สแกน QR" > เลือกรูปจากอัลบั้ม',
    'Open KMA > Tap "Scan QR" > Select image from album',
    5
  ),
  (
    'BBL',
    'Bangkok Bank (Bangkok Bank Mobile Banking)',
    'ธนาคารกรุงเทพ',
    '#1E4598',
    'bualuangmbanking://',
    'com.bbl.mobilebanking',
    'intent://#Intent;scheme=bualuangmbanking;package=com.bbl.mobilebanking;end',
    'เปิดแอปธนาคารกรุงเทพ > แตะ "สแกน" > เลือกรูป QR',
    'Open Bangkok Bank > Tap "Scan" > Pick QR image',
    6
  ),
  (
    'TTB',
    'TMBThanachart Bank (ttb touch)',
    'ธนาคารทีเอ็มบีธนชาต (ttb touch)',
    '#002D63',
    'ttbtouch://',
    'com.ttbbank.oneapp',
    'intent://#Intent;scheme=ttbtouch;package=com.ttbbank.oneapp;end',
    'เปิด ttb touch > แตะ "สแกน" > เลือกรูป QR',
    'Open ttb touch > Tap "Scan" > Select QR image',
    7
  ),
  (
    'GSB',
    'Government Savings Bank (MyMo)',
    'ธนาคารออมสิน (MyMo)',
    '#EB198D',
    'mymo://',
    'com.gsb.mymo',
    'intent://#Intent;scheme=mymo;package=com.gsb.mymo;end',
    'เปิด MyMo > แตะ "สแกนจ่าย" > เลือกรูปภาพ QR',
    'Open MyMo > Tap "Scan to Pay" > Select QR image',
    8
  ),
  (
    'TRUEMONEY',
    'TrueMoney Wallet',
    'ทรูมันนี่ วอลเล็ท',
    '#F58220',
    'truemoney://',
    'th.co.truemoney.wallet',
    'intent://#Intent;scheme=truemoney;package=th.co.truemoney.wallet;end',
    'เปิด TrueMoney > แตะ "สแกน" > เลือกรูป QR จากอัลบั้ม',
    'Open TrueMoney > Tap "Scan" > Choose QR from gallery',
    9
  )
ON CONFLICT (code) DO UPDATE SET
  name_en = EXCLUDED.name_en,
  name_th = EXCLUDED.name_th,
  brand_color = EXCLUDED.brand_color,
  ios_url_scheme = EXCLUDED.ios_url_scheme,
  android_package = EXCLUDED.android_package,
  android_intent_uri = EXCLUDED.android_intent_uri,
  scan_guide_th = EXCLUDED.scan_guide_th,
  scan_guide_en = EXCLUDED.scan_guide_en,
  sort_order = EXCLUDED.sort_order;

-- ============================================================================
-- 5. Indexes
-- ============================================================================

-- Token hashes
CREATE INDEX IF NOT EXISTS idx_bill_shares_guest_token_hash
  ON public.bill_shares (guest_token_hash)
  WHERE guest_token_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_slip_verifications_guest_token_hash
  ON public.slip_verifications (guest_token_hash)
  WHERE guest_token_hash IS NOT NULL;

-- bill_id foreign key lookups
CREATE INDEX IF NOT EXISTS idx_bill_items_bill_id
  ON public.bill_items (bill_id);

CREATE INDEX IF NOT EXISTS idx_bill_shares_bill_id
  ON public.bill_shares (bill_id);

CREATE INDEX IF NOT EXISTS idx_slip_verifications_bill_id
  ON public.slip_verifications (bill_id);

CREATE INDEX IF NOT EXISTS idx_bill_item_assignments_share_id
  ON public.bill_item_assignments (bill_share_id);

-- Duplicate transaction reference index
CREATE INDEX IF NOT EXISTS idx_slip_verifications_trans_ref_unique
  ON public.slip_verifications (trans_ref_unique)
  WHERE trans_ref_unique IS NOT NULL;

-- Recurring rules schedule index
CREATE INDEX IF NOT EXISTS idx_recurring_rules_next_run_date
  ON public.recurring_rules (next_run_date)
  WHERE is_active = true;

-- Owner lookups
CREATE INDEX IF NOT EXISTS idx_bills_owner_id ON public.bills (owner_id);
CREATE INDEX IF NOT EXISTS idx_payment_channels_user_id ON public.payment_channels (user_id);

-- ============================================================================
-- 6. Row Level Security (RLS)
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bank_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recurring_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bill_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bill_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bill_item_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.slip_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_usage_counters ENABLE ROW LEVEL SECURITY;

-- bank_configs: public read-only catalog
CREATE POLICY bank_configs_select_all
  ON public.bank_configs FOR SELECT
  USING (true);

-- profiles: owner-only read/insert/update
CREATE POLICY profiles_select_own
  ON public.profiles FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY profiles_insert_own
  ON public.profiles FOR INSERT
  WITH CHECK (auth.uid() = id);

CREATE POLICY profiles_update_own
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- payment_channels: owner-only CRUD
CREATE POLICY payment_channels_owner_all
  ON public.payment_channels FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- groups: owner CRUD, members can read
CREATE POLICY groups_owner_all
  ON public.groups FOR ALL
  USING (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id);

CREATE POLICY groups_member_select
  ON public.groups FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.group_members gm
      WHERE gm.group_id = groups.id AND gm.user_id = auth.uid()
    )
  );

-- group_members: group owner CRUD, members can read
CREATE POLICY group_members_owner_all
  ON public.group_members FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.groups g
      WHERE g.id = group_members.group_id AND g.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.groups g
      WHERE g.id = group_members.group_id AND g.owner_id = auth.uid()
    )
  );

CREATE POLICY group_members_member_select
  ON public.group_members FOR SELECT
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.group_members self_gm
      WHERE self_gm.group_id = group_members.group_id AND self_gm.user_id = auth.uid()
    )
  );

-- recurring_rules: owner-only CRUD
CREATE POLICY recurring_rules_owner_all
  ON public.recurring_rules FOR ALL
  USING (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id);

-- bills: owner CRUD, authenticated participants can read
CREATE POLICY bills_owner_all
  ON public.bills FOR ALL
  USING (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id);

CREATE POLICY bills_participant_select
  ON public.bills FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.bill_shares bs
      WHERE bs.bill_id = bills.id
        AND (
          bs.user_id = auth.uid()
          OR (bs.guest_token_hash IS NOT NULL AND bs.guest_token_hash = public.current_guest_token_hash())
        )
    )
  );

-- bill_items: bill owner CRUD, participants can read
CREATE POLICY bill_items_owner_all
  ON public.bill_items FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.bills b
      WHERE b.id = bill_items.bill_id AND b.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.bills b
      WHERE b.id = bill_items.bill_id AND b.owner_id = auth.uid()
    )
  );

CREATE POLICY bill_items_participant_select
  ON public.bill_items FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.bill_shares bs
      WHERE bs.bill_id = bill_items.bill_id
        AND (
          bs.user_id = auth.uid()
          OR (bs.guest_token_hash IS NOT NULL AND bs.guest_token_hash = public.current_guest_token_hash())
        )
    )
  );

-- bill_shares: bill owner CRUD, participant/matching-guest can read only their own share
CREATE POLICY bill_shares_owner_all
  ON public.bill_shares FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.bills b
      WHERE b.id = bill_shares.bill_id AND b.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.bills b
      WHERE b.id = bill_shares.bill_id AND b.owner_id = auth.uid()
    )
  );

CREATE POLICY bill_shares_self_select
  ON public.bill_shares FOR SELECT
  USING (
    user_id = auth.uid()
    OR (
      guest_token_hash IS NOT NULL
      AND guest_token_hash = public.current_guest_token_hash()
    )
  );

-- bill_item_assignments: bill owner CRUD, share owner/matching-guest can read own assignments
CREATE POLICY bill_item_assignments_owner_all
  ON public.bill_item_assignments FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.bill_items bi
      JOIN public.bills b ON b.id = bi.bill_id
      WHERE bi.id = bill_item_assignments.bill_item_id AND b.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.bill_items bi
      JOIN public.bills b ON b.id = bi.bill_id
      WHERE bi.id = bill_item_assignments.bill_item_id AND b.owner_id = auth.uid()
    )
  );

CREATE POLICY bill_item_assignments_self_select
  ON public.bill_item_assignments FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.bill_shares bs
      WHERE bs.id = bill_item_assignments.bill_share_id
        AND (
          bs.user_id = auth.uid()
          OR (bs.guest_token_hash IS NOT NULL AND bs.guest_token_hash = public.current_guest_token_hash())
        )
    )
  );

-- slip_verifications:
-- Bill owner can read & update verification status for their bills.
-- Authenticated share owner / uploader can read & insert their own slips.
-- Guests can ONLY read slips matching their exact x-guest-token-hash header (never other guests' slips).
CREATE POLICY slip_verifications_bill_owner_select
  ON public.slip_verifications FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.bills b
      WHERE b.id = slip_verifications.bill_id AND b.owner_id = auth.uid()
    )
  );

CREATE POLICY slip_verifications_bill_owner_update
  ON public.slip_verifications FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.bills b
      WHERE b.id = slip_verifications.bill_id AND b.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.bills b
      WHERE b.id = slip_verifications.bill_id AND b.owner_id = auth.uid()
    )
  );

CREATE POLICY slip_verifications_self_select
  ON public.slip_verifications FOR SELECT
  USING (
    (auth.uid() IS NOT NULL AND uploaded_by_user_id = auth.uid())
    OR (
      auth.uid() IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.bill_shares bs
        WHERE bs.id = slip_verifications.bill_share_id AND bs.user_id = auth.uid()
      )
    )
    OR (
      guest_token_hash IS NOT NULL
      AND guest_token_hash = public.current_guest_token_hash()
    )
  );

CREATE POLICY slip_verifications_self_insert
  ON public.slip_verifications FOR INSERT
  WITH CHECK (
    (auth.uid() IS NOT NULL AND uploaded_by_user_id = auth.uid())
    OR (
      guest_token_hash IS NOT NULL
      AND guest_token_hash = public.current_guest_token_hash()
      AND EXISTS (
        SELECT 1 FROM public.bill_shares bs
        WHERE bs.id = slip_verifications.bill_share_id
          AND bs.bill_id = slip_verifications.bill_id
          AND bs.guest_token_hash = slip_verifications.guest_token_hash
      )
    )
  );

-- api_usage_counters: no public policies (service_role only)

-- ============================================================================
-- 7. Private Storage Buckets & Strict Policies
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'private-slips',
    'private-slips',
    false,
    10485760,
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic']
  ),
  (
    'private-receipts',
    'private-receipts',
    false,
    15728640,
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf']
  )
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Private receipts: authenticated users manage files only under <auth.uid()>/...
CREATE POLICY private_receipts_owner_insert
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'private-receipts'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY private_receipts_owner_select
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'private-receipts'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY private_receipts_owner_delete
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'private-receipts'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Private slips: authenticated uploaders write under <auth.uid()>/...;
-- only the uploader or the bill owner can read the slip object.
-- Guests must go through server-side signed URLs / API routes (no anon bucket access).
CREATE POLICY private_slips_auth_insert
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'private-slips'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY private_slips_owner_or_uploader_select
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'private-slips'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR EXISTS (
        SELECT 1
        FROM public.slip_verifications sv
        JOIN public.bills b ON b.id = sv.bill_id
        WHERE sv.slip_storage_path = storage.objects.name
          AND b.owner_id = auth.uid()
      )
    )
  );

CREATE POLICY private_slips_uploader_delete
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'private-slips'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
