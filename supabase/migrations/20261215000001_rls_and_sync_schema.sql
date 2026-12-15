-- ==============================================================================
-- CHITFLOW - Incremental Migration: RLS Policies & Sync Schema Alignment
-- ==============================================================================

-- 1. Align helper functions to ensure only active user profiles are authorized
CREATE OR REPLACE FUNCTION get_current_company_id()
RETURNS UUID AS $$
    SELECT company_id
    FROM user_profiles
    WHERE id = auth.uid() AND is_active = TRUE
    LIMIT 1;
$$ LANGUAGE SQL STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION is_company_owner()
RETURNS BOOLEAN AS $$
    SELECT COALESCE(
        (SELECT (role = 'owner') FROM user_profiles WHERE id = auth.uid() AND is_active = TRUE LIMIT 1),
        FALSE
    );
$$ LANGUAGE SQL STABLE SECURITY DEFINER;

-- 2. Align columns with frontend TypeScript models
ALTER TABLE chit_schemes
    ADD COLUMN IF NOT EXISTS shuffling_date DATE;

ALTER TABLE chit_memberships
    ADD COLUMN IF NOT EXISTS joined_installment_no INT;

ALTER TABLE financial_transactions
    ADD COLUMN IF NOT EXISTS bank_account VARCHAR(100);

-- Expand payment_method check constraint to include 'neft' and 'net_banking'
ALTER TABLE financial_transactions
    DROP CONSTRAINT IF EXISTS financial_transactions_payment_method_check;

ALTER TABLE financial_transactions
    ADD CONSTRAINT financial_transactions_payment_method_check
    CHECK (payment_method IN ('cash', 'upi', 'bank_transfer', 'neft', 'net_banking'));

ALTER TABLE notifications
    ADD COLUMN IF NOT EXISTS type VARCHAR(50) NOT NULL DEFAULT 'info',
    ADD COLUMN IF NOT EXISTS link TEXT,
    ADD COLUMN IF NOT EXISTS chit_name VARCHAR(200),
    ADD COLUMN IF NOT EXISTS member_name VARCHAR(200);

-- 3. Explicit RLS Policies for company_members (SELECT, INSERT, UPDATE only; no hard DELETE)
DROP POLICY IF EXISTS company_members_policy ON company_members;
DROP POLICY IF EXISTS company_members_select_policy ON company_members;
DROP POLICY IF EXISTS company_members_insert_policy ON company_members;
DROP POLICY IF EXISTS company_members_update_policy ON company_members;

CREATE POLICY company_members_select_policy ON company_members
    FOR SELECT
    TO authenticated
    USING (company_id = get_current_company_id());

CREATE POLICY company_members_insert_policy ON company_members
    FOR INSERT
    TO authenticated
    WITH CHECK (company_id = get_current_company_id());

CREATE POLICY company_members_update_policy ON company_members
    FOR UPDATE
    TO authenticated
    USING (company_id = get_current_company_id())
    WITH CHECK (company_id = get_current_company_id());

-- 4. RLS Policies for company_profiles and user_profiles
DROP POLICY IF EXISTS company_profiles_select_policy ON company_profiles;
DROP POLICY IF EXISTS company_profiles_update_policy ON company_profiles;

CREATE POLICY company_profiles_select_policy ON company_profiles
    FOR SELECT
    TO authenticated
    USING (id = get_current_company_id());

CREATE POLICY company_profiles_update_policy ON company_profiles
    FOR UPDATE
    TO authenticated
    USING (id = get_current_company_id() AND is_company_owner())
    WITH CHECK (id = get_current_company_id() AND is_company_owner());

DROP POLICY IF EXISTS user_profiles_select_policy ON user_profiles;

CREATE POLICY user_profiles_select_policy ON user_profiles
    FOR SELECT
    TO authenticated
    USING (id = auth.uid() OR company_id = get_current_company_id());

-- 5. RLS Policies for chit_memberships
DROP POLICY IF EXISTS chit_memberships_select_policy ON chit_memberships;
DROP POLICY IF EXISTS chit_memberships_insert_policy ON chit_memberships;
DROP POLICY IF EXISTS chit_memberships_update_policy ON chit_memberships;
DROP POLICY IF EXISTS chit_memberships_delete_policy ON chit_memberships;

CREATE POLICY chit_memberships_select_policy ON chit_memberships
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM chit_schemes cs
            WHERE cs.id = chit_memberships.chit_id
              AND cs.company_id = get_current_company_id()
        )
    );

CREATE POLICY chit_memberships_insert_policy ON chit_memberships
    FOR INSERT
    TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM chit_schemes cs
            WHERE cs.id = chit_memberships.chit_id
              AND cs.company_id = get_current_company_id()
        )
    );

CREATE POLICY chit_memberships_update_policy ON chit_memberships
    FOR UPDATE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM chit_schemes cs
            WHERE cs.id = chit_memberships.chit_id
              AND cs.company_id = get_current_company_id()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM chit_schemes cs
            WHERE cs.id = chit_memberships.chit_id
              AND cs.company_id = get_current_company_id()
        )
    );

CREATE POLICY chit_memberships_delete_policy ON chit_memberships
    FOR DELETE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM chit_schemes cs
            WHERE cs.id = chit_memberships.chit_id
              AND cs.company_id = get_current_company_id()
        )
    );

-- 6. RLS Policies for installment_schedules
DROP POLICY IF EXISTS installment_schedules_select_policy ON installment_schedules;
DROP POLICY IF EXISTS installment_schedules_insert_policy ON installment_schedules;
DROP POLICY IF EXISTS installment_schedules_update_policy ON installment_schedules;
DROP POLICY IF EXISTS installment_schedules_delete_policy ON installment_schedules;

CREATE POLICY installment_schedules_select_policy ON installment_schedules
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM chit_schemes cs
            WHERE cs.id = installment_schedules.chit_id
              AND cs.company_id = get_current_company_id()
        )
    );

CREATE POLICY installment_schedules_insert_policy ON installment_schedules
    FOR INSERT
    TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM chit_schemes cs
            WHERE cs.id = installment_schedules.chit_id
              AND cs.company_id = get_current_company_id()
        )
    );

CREATE POLICY installment_schedules_update_policy ON installment_schedules
    FOR UPDATE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM chit_schemes cs
            WHERE cs.id = installment_schedules.chit_id
              AND cs.company_id = get_current_company_id()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM chit_schemes cs
            WHERE cs.id = installment_schedules.chit_id
              AND cs.company_id = get_current_company_id()
        )
    );

CREATE POLICY installment_schedules_delete_policy ON installment_schedules
    FOR DELETE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM chit_schemes cs
            WHERE cs.id = installment_schedules.chit_id
              AND cs.company_id = get_current_company_id()
        )
    );

-- 7. RLS Policies for transaction_allocations
DROP POLICY IF EXISTS transaction_allocations_select_policy ON transaction_allocations;
DROP POLICY IF EXISTS transaction_allocations_insert_policy ON transaction_allocations;
DROP POLICY IF EXISTS transaction_allocations_update_policy ON transaction_allocations;

CREATE POLICY transaction_allocations_select_policy ON transaction_allocations
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM financial_transactions ft
            WHERE ft.id = transaction_allocations.transaction_id
              AND ft.company_id = get_current_company_id()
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
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM financial_transactions ft
            WHERE ft.id = transaction_allocations.transaction_id
              AND ft.company_id = get_current_company_id()
        )
    );
