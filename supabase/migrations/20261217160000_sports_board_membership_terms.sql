BEGIN;

-- Flexible board titles belong to each tenant. Existing sports_members remain
-- the canonical people registry; this feature adds terms/positions, not duplicate people.
CREATE TABLE IF NOT EXISTS public.sports_board_positions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 100),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS sports_board_positions_tenant_title_uidx
  ON public.sports_board_positions (tenant_id, lower(btrim(title)));
CREATE INDEX IF NOT EXISTS sports_board_positions_tenant_active_idx
  ON public.sports_board_positions (tenant_id, is_active);

CREATE TABLE IF NOT EXISTS public.sports_board_membership_terms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.sports_tenants(id) ON DELETE RESTRICT,
  member_id uuid NOT NULL,
  position_id uuid NOT NULL,
  position_title_snapshot text NOT NULL CHECK (char_length(btrim(position_title_snapshot)) BETWEEN 2 AND 100),
  start_date date NOT NULL,
  end_date date,
  notes text CHECK (notes IS NULL OR char_length(notes) <= 1000),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sports_board_term_dates_check CHECK (end_date IS NULL OR end_date >= start_date),
  CONSTRAINT sports_board_term_member_tenant_fk
    FOREIGN KEY (member_id, tenant_id)
    REFERENCES public.sports_members(id, tenant_id) ON DELETE RESTRICT,
  CONSTRAINT sports_board_term_position_tenant_fk
    FOREIGN KEY (position_id, tenant_id)
    REFERENCES public.sports_board_positions(id, tenant_id) ON DELETE RESTRICT,
  UNIQUE (id, tenant_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS sports_board_term_open_position_uidx
  ON public.sports_board_membership_terms (tenant_id, member_id, position_id)
  WHERE end_date IS NULL;
CREATE INDEX IF NOT EXISTS sports_board_terms_tenant_start_idx
  ON public.sports_board_membership_terms (tenant_id, start_date DESC);
CREATE INDEX IF NOT EXISTS sports_board_terms_member_history_idx
  ON public.sports_board_membership_terms (tenant_id, member_id, start_date DESC);

ALTER TABLE public.sports_board_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_board_positions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.sports_board_membership_terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sports_board_membership_terms FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sports_board_positions_select_member ON public.sports_board_positions;
CREATE POLICY sports_board_positions_select_member
  ON public.sports_board_positions FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_board_positions.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.status = 'active'
  ));

DROP POLICY IF EXISTS sports_board_positions_manage_admin ON public.sports_board_positions;
CREATE POLICY sports_board_positions_manage_admin
  ON public.sports_board_positions FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_board_positions.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.status = 'active'
      AND m.role IN ('owner','admin')
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_board_positions.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.status = 'active'
      AND m.role IN ('owner','admin')
  ));

DROP POLICY IF EXISTS sports_board_terms_select_member ON public.sports_board_membership_terms;
CREATE POLICY sports_board_terms_select_member
  ON public.sports_board_membership_terms FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_board_membership_terms.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.status = 'active'
  ));

DROP POLICY IF EXISTS sports_board_terms_manage_admin ON public.sports_board_membership_terms;
CREATE POLICY sports_board_terms_manage_admin
  ON public.sports_board_membership_terms FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_board_membership_terms.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.status = 'active'
      AND m.role IN ('owner','admin')
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.sports_tenant_memberships m
    WHERE m.tenant_id = sports_board_membership_terms.tenant_id
      AND m.user_id = (SELECT auth.uid()) AND m.status = 'active'
      AND m.role IN ('owner','admin')
  ));

-- Remove inherited/default table privileges before granting the narrow API surface.
REVOKE ALL ON TABLE public.sports_board_positions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.sports_board_membership_terms FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.sports_board_positions TO authenticated;
GRANT UPDATE (is_active, updated_at) ON public.sports_board_positions TO authenticated;
GRANT SELECT, INSERT ON public.sports_board_membership_terms TO authenticated;
GRANT UPDATE (end_date, updated_at) ON public.sports_board_membership_terms TO authenticated;

COMMIT;
