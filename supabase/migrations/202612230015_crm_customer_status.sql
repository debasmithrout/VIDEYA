-- VIDEYA Migration 0015: Additive CRM customer status column (QA-107 / QA-129)
-- Adds customers.status ('active' | 'suspended', default 'active') so OWNER CRM
-- directory filters and suspend/reactivate controls operate against authoritative DB state.
-- Zero existing rows deleted or altered beyond default 'active'.

BEGIN;

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'customers_status_check'
       AND conrelid = 'public.customers'::regclass
  ) THEN
    ALTER TABLE public.customers
      ADD CONSTRAINT customers_status_check CHECK (status IN ('active', 'suspended'));
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_customers_status
  ON public.customers (status);

COMMIT;
