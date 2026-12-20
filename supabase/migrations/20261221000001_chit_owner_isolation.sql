-- ==============================================================================
-- CHITFLOW - Per-Auth-User Chit Ownership Isolation
-- ==============================================================================
-- Adds an explicit owner to chit_schemes and restricts chit schemes and every
-- dependent financial record to the authenticated Supabase user who owns them.
-- Legacy rows (owner_user_id IS NULL) intentionally remain company-wide shared
-- so existing data is not silently assigned to an arbitrary user.
-- Company profile, user directory and company members stay company-wide.
-- ==============================================================================

ALTER TABLE chit_schemes
    ADD COLUMN IF NOT EXISTS owner_user_id UUID REFERENCES auth.users(id);

-- New inserts default to the authenticated user; existing legacy rows remain NULL.
ALTER TABLE chit_schemes
    ALTER COLUMN owner_user_id SET DEFAULT auth.uid();

CREATE INDEX IF NOT EXISTS idx_schemes_owner ON chit_schemes(owner_user_id);

-- Notifications are per-account so a notification attached to a private chit (or
-- a global notification) can never leak between users sharing a company.
ALTER TABLE notifications
    ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id);

ALTER TABLE notifications
    ALTER COLUMN user_id SET DEFAULT auth.uid();

CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(company_id, user_id);

-- Central ownership check: same company AND (shared legacy row OR owned by caller).
CREATE OR REPLACE FUNCTION public.current_user_can_access_chit(target_chit_id UUID)
RETURNS BOOLEAN AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.chit_schemes cs
        WHERE cs.id = target_chit_id
          AND cs.company_id = public.get_current_company_id()
          AND (cs.owner_user_id IS NULL OR cs.owner_user_id = auth.uid())
    );
$$ LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.current_user_can_access_chit(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_user_can_access_chit(UUID) TO authenticated;

-- Ownership is immutable after creation so a client cannot claim a shared row
-- or transfer a chit to another user.
CREATE OR REPLACE FUNCTION public.prevent_chit_owner_change()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id THEN
        RAISE EXCEPTION 'chit_schemes.owner_user_id cannot be changed';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS trg_chit_schemes_owner_immutable ON chit_schemes;
CREATE TRIGGER trg_chit_schemes_owner_immutable
    BEFORE UPDATE OF owner_user_id ON chit_schemes
    FOR EACH ROW EXECUTE FUNCTION public.prevent_chit_owner_change();

-- ------------------------------------------------------------------------------
-- 1. chit_schemes
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS chit_schemes_policy ON chit_schemes;
DROP POLICY IF EXISTS chit_schemes_select_policy ON chit_schemes;
DROP POLICY IF EXISTS chit_schemes_insert_policy ON chit_schemes;
DROP POLICY IF EXISTS chit_schemes_update_policy ON chit_schemes;
DROP POLICY IF EXISTS chit_schemes_delete_policy ON chit_schemes;

CREATE POLICY chit_schemes_select_policy ON chit_schemes
    FOR SELECT
    TO authenticated
    USING (
        company_id = get_current_company_id()
        AND (owner_user_id IS NULL OR owner_user_id = auth.uid())
    );

CREATE POLICY chit_schemes_insert_policy ON chit_schemes
    FOR INSERT
    TO authenticated
    WITH CHECK (
        company_id = get_current_company_id()
        AND owner_user_id IS NOT NULL
        AND owner_user_id = auth.uid()
    );

CREATE POLICY chit_schemes_update_policy ON chit_schemes
    FOR UPDATE
    TO authenticated
    USING (
        company_id = get_current_company_id()
        AND (owner_user_id IS NULL OR owner_user_id = auth.uid())
    )
    WITH CHECK (
        company_id = get_current_company_id()
        AND (owner_user_id IS NULL OR owner_user_id = auth.uid())
    );

CREATE POLICY chit_schemes_delete_policy ON chit_schemes
    FOR DELETE
    TO authenticated
    USING (
        company_id = get_current_company_id()
        AND (owner_user_id IS NULL OR owner_user_id = auth.uid())
    );

-- ------------------------------------------------------------------------------
-- 2. chit_memberships
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS chit_memberships_select_policy ON chit_memberships;
DROP POLICY IF EXISTS chit_memberships_insert_policy ON chit_memberships;
DROP POLICY IF EXISTS chit_memberships_update_policy ON chit_memberships;
DROP POLICY IF EXISTS chit_memberships_delete_policy ON chit_memberships;

CREATE POLICY chit_memberships_select_policy ON chit_memberships
    FOR SELECT
    TO authenticated
    USING (current_user_can_access_chit(chit_id));

CREATE POLICY chit_memberships_insert_policy ON chit_memberships
    FOR INSERT
    TO authenticated
    WITH CHECK (current_user_can_access_chit(chit_id));

CREATE POLICY chit_memberships_update_policy ON chit_memberships
    FOR UPDATE
    TO authenticated
    USING (current_user_can_access_chit(chit_id))
    WITH CHECK (current_user_can_access_chit(chit_id));

CREATE POLICY chit_memberships_delete_policy ON chit_memberships
    FOR DELETE
    TO authenticated
    USING (current_user_can_access_chit(chit_id));

-- ------------------------------------------------------------------------------
-- 3. installment_schedules
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS installment_schedules_select_policy ON installment_schedules;
DROP POLICY IF EXISTS installment_schedules_insert_policy ON installment_schedules;
DROP POLICY IF EXISTS installment_schedules_update_policy ON installment_schedules;
DROP POLICY IF EXISTS installment_schedules_delete_policy ON installment_schedules;

CREATE POLICY installment_schedules_select_policy ON installment_schedules
    FOR SELECT
    TO authenticated
    USING (current_user_can_access_chit(chit_id));

CREATE POLICY installment_schedules_insert_policy ON installment_schedules
    FOR INSERT
    TO authenticated
    WITH CHECK (current_user_can_access_chit(chit_id));

CREATE POLICY installment_schedules_update_policy ON installment_schedules
    FOR UPDATE
    TO authenticated
    USING (current_user_can_access_chit(chit_id))
    WITH CHECK (current_user_can_access_chit(chit_id));

CREATE POLICY installment_schedules_delete_policy ON installment_schedules
    FOR DELETE
    TO authenticated
    USING (current_user_can_access_chit(chit_id));

-- ------------------------------------------------------------------------------
-- 4. financial_transactions
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS financial_transactions_policy ON financial_transactions;
DROP POLICY IF EXISTS financial_transactions_select_policy ON financial_transactions;
DROP POLICY IF EXISTS financial_transactions_insert_policy ON financial_transactions;
DROP POLICY IF EXISTS financial_transactions_update_policy ON financial_transactions;
DROP POLICY IF EXISTS financial_transactions_delete_policy ON financial_transactions;

CREATE POLICY financial_transactions_select_policy ON financial_transactions
    FOR SELECT
    TO authenticated
    USING (
        company_id = get_current_company_id()
        AND current_user_can_access_chit(chit_id)
    );

CREATE POLICY financial_transactions_insert_policy ON financial_transactions
    FOR INSERT
    TO authenticated
    WITH CHECK (
        company_id = get_current_company_id()
        AND current_user_can_access_chit(chit_id)
    );

CREATE POLICY financial_transactions_update_policy ON financial_transactions
    FOR UPDATE
    TO authenticated
    USING (
        company_id = get_current_company_id()
        AND current_user_can_access_chit(chit_id)
    )
    WITH CHECK (
        company_id = get_current_company_id()
        AND current_user_can_access_chit(chit_id)
    );

CREATE POLICY financial_transactions_delete_policy ON financial_transactions
    FOR DELETE
    TO authenticated
    USING (
        company_id = get_current_company_id()
        AND current_user_can_access_chit(chit_id)
    );

-- ------------------------------------------------------------------------------
-- 5. transaction_allocations
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS transaction_allocations_select_policy ON transaction_allocations;
DROP POLICY IF EXISTS transaction_allocations_insert_policy ON transaction_allocations;
DROP POLICY IF EXISTS transaction_allocations_update_policy ON transaction_allocations;
DROP POLICY IF EXISTS transaction_allocations_delete_policy ON transaction_allocations;

CREATE POLICY transaction_allocations_select_policy ON transaction_allocations
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM financial_transactions ft
            WHERE ft.id = transaction_allocations.transaction_id
              AND ft.company_id = get_current_company_id()
              AND current_user_can_access_chit(ft.chit_id)
        )
    );

CREATE POLICY transaction_allocations_insert_policy ON transaction_allocations
    FOR INSERT
    TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM financial_transactions ft
            WHERE ft.id = transaction_allocations.transaction_id
              AND ft.company_id = get_current_company_id()
              AND current_user_can_access_chit(ft.chit_id)
        )
    );

CREATE POLICY transaction_allocations_update_policy ON transaction_allocations
    FOR UPDATE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM financial_transactions ft
            WHERE ft.id = transaction_allocations.transaction_id
              AND ft.company_id = get_current_company_id()
              AND current_user_can_access_chit(ft.chit_id)
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM financial_transactions ft
            WHERE ft.id = transaction_allocations.transaction_id
              AND ft.company_id = get_current_company_id()
              AND current_user_can_access_chit(ft.chit_id)
        )
    );

CREATE POLICY transaction_allocations_delete_policy ON transaction_allocations
    FOR DELETE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM financial_transactions ft
            WHERE ft.id = transaction_allocations.transaction_id
              AND ft.company_id = get_current_company_id()
              AND current_user_can_access_chit(ft.chit_id)
        )
    );

-- ------------------------------------------------------------------------------
-- 6. notifications
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS notifications_policy ON notifications;
DROP POLICY IF EXISTS notifications_select_policy ON notifications;
DROP POLICY IF EXISTS notifications_insert_policy ON notifications;
DROP POLICY IF EXISTS notifications_update_policy ON notifications;
DROP POLICY IF EXISTS notifications_delete_policy ON notifications;

CREATE POLICY notifications_select_policy ON notifications
    FOR SELECT
    TO authenticated
    USING (
        company_id = get_current_company_id()
        AND (chit_id IS NULL OR current_user_can_access_chit(chit_id))
        AND (
            user_id = auth.uid()
            OR (user_id IS NULL AND chit_id IS NOT NULL)
        )
    );

CREATE POLICY notifications_insert_policy ON notifications
    FOR INSERT
    TO authenticated
    WITH CHECK (
        company_id = get_current_company_id()
        AND user_id IS NOT NULL
        AND user_id = auth.uid()
        AND (chit_id IS NULL OR current_user_can_access_chit(chit_id))
    );

CREATE POLICY notifications_update_policy ON notifications
    FOR UPDATE
    TO authenticated
    USING (
        company_id = get_current_company_id()
        AND (chit_id IS NULL OR current_user_can_access_chit(chit_id))
        AND (
            user_id = auth.uid()
            OR (user_id IS NULL AND chit_id IS NOT NULL)
        )
    )
    WITH CHECK (
        company_id = get_current_company_id()
        AND (chit_id IS NULL OR current_user_can_access_chit(chit_id))
        AND (
            user_id = auth.uid()
            OR (user_id IS NULL AND chit_id IS NOT NULL)
        )
    );

CREATE POLICY notifications_delete_policy ON notifications
    FOR DELETE
    TO authenticated
    USING (
        company_id = get_current_company_id()
        AND (chit_id IS NULL OR current_user_can_access_chit(chit_id))
        AND (
            user_id = auth.uid()
            OR (user_id IS NULL AND chit_id IS NOT NULL)
        )
    );

-- ------------------------------------------------------------------------------
-- 7. audit_logs
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS audit_logs_policy ON audit_logs;
DROP POLICY IF EXISTS audit_logs_select_policy ON audit_logs;
DROP POLICY IF EXISTS audit_logs_insert_policy ON audit_logs;
DROP POLICY IF EXISTS audit_logs_update_policy ON audit_logs;
DROP POLICY IF EXISTS audit_logs_delete_policy ON audit_logs;

CREATE POLICY audit_logs_select_policy ON audit_logs
    FOR SELECT
    TO authenticated
    USING (
        company_id = get_current_company_id()
        AND user_id = auth.uid()
    );

CREATE POLICY audit_logs_insert_policy ON audit_logs
    FOR INSERT
    TO authenticated
    WITH CHECK (
        company_id = get_current_company_id()
        AND user_id = auth.uid()
    );

CREATE POLICY audit_logs_update_policy ON audit_logs
    FOR UPDATE
    TO authenticated
    USING (
        company_id = get_current_company_id()
        AND user_id = auth.uid()
    )
    WITH CHECK (
        company_id = get_current_company_id()
        AND user_id = auth.uid()
    );

CREATE POLICY audit_logs_delete_policy ON audit_logs
    FOR DELETE
    TO authenticated
    USING (
        company_id = get_current_company_id()
        AND user_id = auth.uid()
    );
