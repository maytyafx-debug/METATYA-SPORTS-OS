-- Local, empty-by-default dues management foundation. No tariff, amount, liability,
-- payment detail or account is seeded. Online payment processing is not implemented.
BEGIN;

CREATE TABLE IF NOT EXISTS public.sports_dues_tariffs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 160),
  description text CHECK (description IS NULL OR length(description) <= 1200),
  amount numeric(20,4),
  currency text,
  cadence_label text CHECK (cadence_label IS NULL OR length(btrim(cadence_label)) <= 80),
  config_suggestion_id text CHECK (config_suggestion_id IS NULL OR length(btrim(config_suggestion_id)) BETWEEN 1 AND 80),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','active','archived')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  archived_at timestamptz,
  archived_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sports_dues_tariffs_amount_positive_check
    CHECK (amount IS NULL OR amount > 0),
  CONSTRAINT sports_dues_tariffs_currency_nonblank_check
    CHECK (currency IS NULL OR length(btrim(currency)) BETWEEN 1 AND 12),
  CONSTRAINT sports_dues_tariffs_active_config_check
    CHECK (status <> 'active' OR (amount IS NOT NULL AND currency IS NOT NULL AND length(btrim(currency)) > 0)),
  CONSTRAINT sports_dues_tariffs_archive_metadata_check
    CHECK ((status = 'archived' AND archived_at IS NOT NULL) OR (status <> 'archived' AND archived_at IS NULL)),
  UNIQUE (id, tenant_id)
);

CREATE INDEX IF NOT EXISTS sports_dues_tariffs_tenant_status_idx
  ON public.sports_dues_tariffs(tenant_id, status, name);
CREATE UNIQUE INDEX IF NOT EXISTS sports_dues_tariffs_config_suggestion_unique_idx
  ON public.sports_dues_tariffs(tenant_id, config_suggestion_id)
  WHERE config_suggestion_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.sports_member_dues_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
  member_id uuid NOT NULL,
  tariff_id uuid NOT NULL,
  period_label text NOT NULL CHECK (length(btrim(period_label)) BETWEEN 1 AND 80),
  amount numeric(20,4) NOT NULL CHECK (amount > 0),
  currency text NOT NULL CHECK (length(btrim(currency)) BETWEEN 1 AND 12),
  due_date date,
  status text NOT NULL DEFAULT 'issued'
    CHECK (status IN ('issued','paid','waived','void')),
  issued_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  paid_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  paid_at timestamptz,
  receipt_reference text,
  receipt_note text CHECK (receipt_note IS NULL OR length(receipt_note) <= 1000),
  resolved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  resolution_note text CHECK (resolution_note IS NULL OR length(resolution_note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sports_member_dues_invoice_member_fk
    FOREIGN KEY (member_id, tenant_id)
    REFERENCES public.sports_members(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT sports_member_dues_invoice_tariff_fk
    FOREIGN KEY (tariff_id, tenant_id)
    REFERENCES public.sports_dues_tariffs(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT sports_member_dues_invoice_paid_metadata_check
    CHECK (status <> 'paid' OR (paid_at IS NOT NULL AND length(btrim(coalesce(receipt_reference,''))) > 0)),
  CONSTRAINT sports_member_dues_invoice_unpaid_fields_check
    CHECK (status = 'paid' OR (paid_at IS NULL AND paid_by IS NULL AND receipt_reference IS NULL AND receipt_note IS NULL)),
  CONSTRAINT sports_member_dues_invoice_resolution_metadata_check
    CHECK (status NOT IN ('waived','void') OR (resolved_at IS NOT NULL AND length(btrim(coalesce(resolution_note,''))) > 0)),
  CONSTRAINT sports_member_dues_invoice_unresolved_fields_check
    CHECK (status IN ('waived','void') OR (resolved_at IS NULL AND resolved_by IS NULL AND resolution_note IS NULL)),
  UNIQUE (id, tenant_id),
  UNIQUE (tenant_id, member_id, tariff_id, period_label)
);

CREATE INDEX IF NOT EXISTS sports_member_dues_invoice_member_issued_idx
  ON public.sports_member_dues_invoices(tenant_id, member_id, issued_at DESC);
CREATE INDEX IF NOT EXISTS sports_member_dues_invoice_tenant_status_idx
  ON public.sports_member_dues_invoices(tenant_id, status, due_date);

CREATE TABLE IF NOT EXISTS public.sports_dues_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN ('tariff','invoice')),
  record_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('created','updated','status_changed')),
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  before_values jsonb,
  after_values jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sports_dues_audit_events_tenant_created_idx
  ON public.sports_dues_audit_events(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sports_dues_audit_events_record_idx
  ON public.sports_dues_audit_events(tenant_id, entity_type, record_id, created_at DESC);

ALTER TABLE public.sports_dues_tariffs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_dues_tariffs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.sports_member_dues_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_member_dues_invoices FORCE ROW LEVEL SECURITY;
ALTER TABLE public.sports_dues_audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_dues_audit_events FORCE ROW LEVEL SECURITY;

CREATE POLICY sports_dues_tariffs_select_managers
ON public.sports_dues_tariffs FOR SELECT TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.sports_tenants t WHERE t.id = sports_dues_tariffs.tenant_id AND t.status = 'active')
  AND (SELECT private.has_active_tenant_role(tenant_id, ARRAY['owner','admin']::text[]))
);
CREATE POLICY sports_dues_tariffs_insert_managers
ON public.sports_dues_tariffs FOR INSERT TO authenticated
WITH CHECK (
  status = 'draft'
  AND created_by = (SELECT auth.uid())
  AND EXISTS (SELECT 1 FROM public.sports_tenants t WHERE t.id = sports_dues_tariffs.tenant_id AND t.status = 'active')
  AND (SELECT private.has_active_tenant_role(tenant_id, ARRAY['owner','admin']::text[]))
);
CREATE POLICY sports_dues_tariffs_update_managers
ON public.sports_dues_tariffs FOR UPDATE TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.sports_tenants t WHERE t.id = sports_dues_tariffs.tenant_id AND t.status = 'active')
  AND (SELECT private.has_active_tenant_role(tenant_id, ARRAY['owner','admin']::text[]))
)
WITH CHECK (
  EXISTS (SELECT 1 FROM public.sports_tenants t WHERE t.id = sports_dues_tariffs.tenant_id AND t.status = 'active')
  AND (SELECT private.has_active_tenant_role(tenant_id, ARRAY['owner','admin']::text[]))
);

CREATE POLICY sports_member_dues_invoices_select_managers
ON public.sports_member_dues_invoices FOR SELECT TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.sports_tenants t WHERE t.id = sports_member_dues_invoices.tenant_id AND t.status = 'active')
  AND (SELECT private.has_active_tenant_role(tenant_id, ARRAY['owner','admin']::text[]))
);
CREATE POLICY sports_member_dues_invoices_select_linked_member
ON public.sports_member_dues_invoices FOR SELECT TO authenticated
USING (
  status IN ('issued','paid','waived','void')
  AND EXISTS (SELECT 1 FROM public.sports_tenants t WHERE t.id = sports_member_dues_invoices.tenant_id AND t.status = 'active')
  AND (SELECT private.has_active_tenant_role(tenant_id, ARRAY['member']::text[]))
  AND EXISTS (
    SELECT 1 FROM public.sports_member_accounts a
    WHERE a.tenant_id = sports_member_dues_invoices.tenant_id
      AND a.member_id = sports_member_dues_invoices.member_id
      AND a.user_id = (SELECT auth.uid())
  )
);

CREATE POLICY sports_dues_audit_events_select_managers
ON public.sports_dues_audit_events FOR SELECT TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.sports_tenants t WHERE t.id = sports_dues_audit_events.tenant_id AND t.status = 'active')
  AND (SELECT private.has_active_tenant_role(tenant_id, ARRAY['owner','admin']::text[]))
);

CREATE OR REPLACE FUNCTION private.set_sports_dues_tariff_metadata()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' THEN
      RAISE EXCEPTION 'new dues tariffs must begin as drafts' USING ERRCODE = '23514';
    END IF;
    NEW.updated_at := now();
    NEW.updated_by := auth.uid();
    RETURN NEW;
  END IF;

  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  IF NEW.status = 'archived' THEN
    NEW.archived_at := coalesce(OLD.archived_at, now());
    NEW.archived_by := coalesce(OLD.archived_by, auth.uid());
  ELSE
    NEW.archived_at := NULL;
    NEW.archived_by := NULL;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER sports_dues_tariff_metadata
BEFORE INSERT OR UPDATE ON public.sports_dues_tariffs
FOR EACH ROW EXECUTE FUNCTION private.set_sports_dues_tariff_metadata();

CREATE OR REPLACE FUNCTION private.audit_sports_dues_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_tenant_id uuid;
  v_record_id uuid;
  v_action text;
  v_before jsonb;
  v_after jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_tenant_id := NEW.tenant_id;
    v_record_id := NEW.id;
    v_action := 'created';
    v_before := NULL;
    v_after := to_jsonb(NEW);
  ELSE
    v_tenant_id := NEW.tenant_id;
    v_record_id := NEW.id;
    v_before := to_jsonb(OLD);
    v_after := to_jsonb(NEW);
    IF v_before ->> 'status' IS DISTINCT FROM v_after ->> 'status' THEN
      v_action := 'status_changed';
    ELSE
      v_action := 'updated';
    END IF;
  END IF;

  INSERT INTO public.sports_dues_audit_events(
    tenant_id, entity_type, record_id, action, actor_id, before_values, after_values
  ) VALUES (
    v_tenant_id, TG_ARGV[0], v_record_id, v_action, auth.uid(), v_before, v_after
  );
  RETURN NEW;
END;
$$;
CREATE TRIGGER sports_dues_tariff_audit
AFTER INSERT OR UPDATE ON public.sports_dues_tariffs
FOR EACH ROW EXECUTE FUNCTION private.audit_sports_dues_change('tariff');
CREATE TRIGGER sports_member_dues_invoice_audit
AFTER INSERT OR UPDATE ON public.sports_member_dues_invoices
FOR EACH ROW EXECUTE FUNCTION private.audit_sports_dues_change('invoice');

CREATE OR REPLACE FUNCTION public.create_sports_member_dues_invoice(
  p_tenant_id uuid,
  p_member_id uuid,
  p_tariff_id uuid,
  p_period_label text,
  p_due_date date DEFAULT NULL
)
RETURNS TABLE (
  invoice_id uuid,
  member_id uuid,
  tariff_id uuid,
  period_label text,
  amount numeric,
  currency text,
  due_date date,
  status text,
  issued_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_amount numeric(20,4);
  v_currency text;
  v_invoice_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '28000';
  END IF;
  IF p_tenant_id IS NULL OR p_member_id IS NULL OR p_tariff_id IS NULL
     OR p_period_label IS NULL OR length(btrim(p_period_label)) NOT BETWEEN 1 AND 80 THEN
    RAISE EXCEPTION 'invoice request is incomplete' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
       SELECT 1 FROM public.sports_tenants t
       WHERE t.id = p_tenant_id AND t.status = 'active'
     )
     OR NOT private.has_active_tenant_role(p_tenant_id, ARRAY['owner','admin']::text[]) THEN
    RAISE EXCEPTION 'invoice creation is not authorized' USING ERRCODE = '42501';
  END IF;

  SELECT t.amount, t.currency INTO v_amount, v_currency
  FROM public.sports_dues_tariffs t
  WHERE t.id = p_tariff_id AND t.tenant_id = p_tenant_id AND t.status = 'active';
  IF NOT FOUND OR v_amount IS NULL OR v_currency IS NULL THEN
    RAISE EXCEPTION 'an active, fully configured official tariff is required' USING ERRCODE = 'P0002';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.sports_members m
    WHERE m.id = p_member_id AND m.tenant_id = p_tenant_id AND m.status = 'active'
  ) THEN
    RAISE EXCEPTION 'active member was not found in this organization' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.sports_member_dues_invoices(
    tenant_id, member_id, tariff_id, period_label, amount, currency,
    due_date, status, issued_by, issued_at, created_at, updated_at
  ) VALUES (
    p_tenant_id, p_member_id, p_tariff_id, btrim(p_period_label), v_amount, v_currency,
    p_due_date, 'issued', auth.uid(), now(), now(), now()
  ) RETURNING id INTO v_invoice_id;

  RETURN QUERY
  SELECT i.id, i.member_id, i.tariff_id, i.period_label, i.amount, i.currency,
         i.due_date, i.status, i.issued_at
  FROM public.sports_member_dues_invoices i
  WHERE i.id = v_invoice_id AND i.tenant_id = p_tenant_id;
END;
$$;
REVOKE ALL ON FUNCTION public.create_sports_member_dues_invoice(uuid,uuid,uuid,text,date)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_sports_member_dues_invoice(uuid,uuid,uuid,text,date)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.set_sports_member_dues_invoice_status(
  p_tenant_id uuid,
  p_invoice_id uuid,
  p_action text,
  p_receipt_reference text DEFAULT NULL,
  p_note text DEFAULT NULL
)
RETURNS TABLE (
  invoice_id uuid,
  invoice_status text,
  paid_at timestamptz,
  receipt_reference text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_id uuid;
  v_status text;
  v_paid_at timestamptz;
  v_receipt_reference text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '28000';
  END IF;
  IF p_tenant_id IS NULL OR p_invoice_id IS NULL
     OR p_action IS NULL OR p_action NOT IN ('paid','waived','void') THEN
    RAISE EXCEPTION 'invoice status request is invalid' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
       SELECT 1 FROM public.sports_tenants t
       WHERE t.id = p_tenant_id AND t.status = 'active'
     )
     OR NOT private.has_active_tenant_role(p_tenant_id, ARRAY['owner','admin']::text[]) THEN
    RAISE EXCEPTION 'invoice status change is not authorized' USING ERRCODE = '42501';
  END IF;
  IF p_action = 'paid' AND (
       p_receipt_reference IS NULL
       OR length(btrim(p_receipt_reference)) NOT BETWEEN 1 AND 160
       OR (p_note IS NOT NULL AND length(btrim(p_note)) > 1000)
     ) THEN
    RAISE EXCEPTION 'verified receipt reference is required for manual payment recording' USING ERRCODE = '22023';
  END IF;
  IF p_action IN ('waived','void') AND (
       p_note IS NULL OR length(btrim(p_note)) NOT BETWEEN 1 AND 1000
     ) THEN
    RAISE EXCEPTION 'a reason is required for this invoice decision' USING ERRCODE = '22023';
  END IF;

  IF p_action = 'paid' THEN
    UPDATE public.sports_member_dues_invoices AS i
    SET status = 'paid', paid_by = auth.uid(), paid_at = now(),
        receipt_reference = btrim(p_receipt_reference),
        receipt_note = nullif(btrim(p_note), ''), updated_at = now()
    WHERE i.id = p_invoice_id AND i.tenant_id = p_tenant_id AND i.status = 'issued'
    RETURNING i.id, i.status, i.paid_at, i.receipt_reference
    INTO v_id, v_status, v_paid_at, v_receipt_reference;
  ELSE
    UPDATE public.sports_member_dues_invoices AS i
    SET status = p_action, resolved_by = auth.uid(), resolved_at = now(),
        resolution_note = btrim(p_note), updated_at = now()
    WHERE i.id = p_invoice_id AND i.tenant_id = p_tenant_id AND i.status = 'issued'
    RETURNING i.id, i.status, i.paid_at, i.receipt_reference
    INTO v_id, v_status, v_paid_at, v_receipt_reference;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'issued invoice was not found or has already been resolved'
      USING ERRCODE = 'P0002';
  END IF;

  RETURN QUERY SELECT v_id, v_status, v_paid_at, v_receipt_reference;
END;
$$;
REVOKE ALL ON FUNCTION public.set_sports_member_dues_invoice_status(uuid,uuid,text,text,text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_sports_member_dues_invoice_status(uuid,uuid,text,text,text)
  TO authenticated;

REVOKE ALL ON public.sports_dues_tariffs, public.sports_member_dues_invoices, public.sports_dues_audit_events
  FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT ON public.sports_dues_tariffs TO authenticated;
GRANT INSERT (tenant_id, name, description, amount, currency, cadence_label, config_suggestion_id, created_by)
  ON public.sports_dues_tariffs TO authenticated;
GRANT UPDATE (name, description, amount, currency, cadence_label, status)
  ON public.sports_dues_tariffs TO authenticated;
GRANT SELECT ON public.sports_member_dues_invoices, public.sports_dues_audit_events
  TO authenticated;
GRANT ALL ON public.sports_dues_tariffs, public.sports_member_dues_invoices, public.sports_dues_audit_events
  TO service_role;

COMMIT;
