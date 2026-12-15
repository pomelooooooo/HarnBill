-- HarnBill Recurring Bundles and Per-Item Splits Migration
-- Adds service_id and items_json to recurring_rules to support multi-item
-- FIXED + VARIABLE bundles and per-item EQUAL / PERCENTAGE / FIXED_SHARE splits.

ALTER TABLE public.recurring_rules
  ADD COLUMN IF NOT EXISTS service_id text;

ALTER TABLE public.recurring_rules
  ADD COLUMN IF NOT EXISTS items_json jsonb NOT NULL DEFAULT '[]'::jsonb;
