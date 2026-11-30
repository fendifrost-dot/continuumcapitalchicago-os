-- Staff can mail a certified letter on Continuum's Lob account, with no
-- client card charge. Apply in the Lovable SQL editor. The app does not
-- apply this file itself.
--
-- payer stays off the customer column grant. Clients still cannot see it.
-- packet_sha256 is the duplicate key for a live Lob-account letter.

ALTER TABLE public.credit_mailings
  ADD COLUMN IF NOT EXISTS payer TEXT NOT NULL DEFAULT 'client',
  ADD COLUMN IF NOT EXISTS packet_sha256 TEXT;

ALTER TABLE public.credit_mailings
  DROP CONSTRAINT IF EXISTS credit_mailings_payer_chk;
ALTER TABLE public.credit_mailings
  ADD CONSTRAINT credit_mailings_payer_chk CHECK (payer IN ('client', 'lob_account'));

ALTER TABLE public.credit_mailings
  DROP CONSTRAINT IF EXISTS credit_mailings_packet_sha256_chk;
ALTER TABLE public.credit_mailings
  ADD CONSTRAINT credit_mailings_packet_sha256_chk CHECK (
    packet_sha256 IS NULL OR packet_sha256 ~ '^[0-9a-f]{64}$'
  );

COMMENT ON COLUMN public.credit_mailings.payer IS
  'client: the customer pays Continuum by card. lob_account: Continuum pays Lob and the client is not charged.';
COMMENT ON COLUMN public.credit_mailings.packet_sha256 IS
  'SHA-256 of the packet PDF. A live Lob-account letter refuses the same client, recipient, and hash for 7 days.';

CREATE INDEX IF NOT EXISTS credit_mailings_lob_duplicate_idx
  ON public.credit_mailings (client_id, packet_sha256, created_at DESC)
  WHERE payer = 'lob_account' AND is_test = FALSE;
