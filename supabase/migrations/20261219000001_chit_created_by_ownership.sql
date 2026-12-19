-- Add and backfill chit ownership for Supabase and local/Cloud synchronization.
ALTER TABLE chit_schemes
    ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES auth.users(id);

UPDATE chit_schemes cs
SET created_by = COALESCE(
    (
        SELECT up.id
        FROM user_profiles up
        WHERE up.company_id = cs.company_id
          AND up.is_active = TRUE
          AND up.role = 'owner'
        ORDER BY up.created_at
        LIMIT 1
    ),
    (
        SELECT up.id
        FROM user_profiles up
        WHERE up.company_id = cs.company_id
          AND up.is_active = TRUE
        ORDER BY up.created_at
        LIMIT 1
    )
)
WHERE cs.created_by IS NULL;

ALTER TABLE chit_schemes
    ALTER COLUMN created_by SET DEFAULT auth.uid(),
    ALTER COLUMN created_by SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_schemes_created_by ON chit_schemes(created_by);

ALTER TABLE chit_schemes DROP CONSTRAINT IF EXISTS uq_scheme_code_company;
ALTER TABLE chit_schemes
    ADD CONSTRAINT uq_scheme_code_company_creator UNIQUE (company_id, created_by, scheme_code);

-- Owner-scoped RLS for chit_schemes.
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
        AND created_by = auth.uid()
    );

CREATE POLICY chit_schemes_insert_policy ON chit_schemes
    FOR INSERT
    TO authenticated
    WITH CHECK (
        company_id = get_current_company_id()
        AND created_by = auth.uid()
    );

CREATE POLICY chit_schemes_update_policy ON chit_schemes
    FOR UPDATE
    TO authenticated
    USING (
        company_id = get_current_company_id()
        AND created_by = auth.uid()
    )
    WITH CHECK (
        company_id = get_current_company_id()
        AND created_by = auth.uid()
    );

CREATE POLICY chit_schemes_delete_policy ON chit_schemes
    FOR DELETE
    TO authenticated
    USING (
        company_id = get_current_company_id()
        AND created_by = auth.uid()
    );

-- Keep associated records owner-scoped through their parent chit.
DROP POLICY IF EXISTS chit_memberships_select_policy ON chit_memberships;
DROP POLICY IF EXISTS chit_memberships_insert_policy ON chit_memberships;
DROP POLICY IF EXISTS chit_memberships_update_policy ON chit_memberships;
DROP POLICY IF EXISTS chit_memberships_delete_policy ON chit_memberships;

CREATE POLICY chit_memberships_select_policy ON chit_memberships
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM chit_schemes cs
            WHERE cs.id = chit_memberships.chit_id
              AND cs.company_id = get_current_company_id()
              AND cs.created_by = auth.uid()
        )
    );

CREATE POLICY chit_memberships_insert_policy ON chit_memberships
    FOR INSERT TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM chit_schemes cs
            WHERE cs.id = chit_memberships.chit_id
              AND cs.company_id = get_current_company_id()
              AND cs.created_by = auth.uid()
        )
    );

CREATE POLICY chit_memberships_update_policy ON chit_memberships
    FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM chit_schemes cs
            WHERE cs.id = chit_memberships.chit_id
              AND cs.company_id = get_current_company_id()
              AND cs.created_by = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM chit_schemes cs
            WHERE cs.id = chit_memberships.chit_id
              AND cs.company_id = get_current_company_id()
              AND cs.created_by = auth.uid()
        )
    );

CREATE POLICY chit_memberships_delete_policy ON chit_memberships
    FOR DELETE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM chit_schemes cs
            WHERE cs.id = chit_memberships.chit_id
              AND cs.company_id = get_current_company_id()
              AND cs.created_by = auth.uid()
        )
    );

DROP POLICY IF EXISTS installment_schedules_select_policy ON installment_schedules;
DROP POLICY IF EXISTS installment_schedules_insert_policy ON installment_schedules;
DROP POLICY IF EXISTS installment_schedules_update_policy ON installment_schedules;
DROP POLICY IF EXISTS installment_schedules_delete_policy ON installment_schedules;

CREATE POLICY installment_schedules_select_policy ON installment_schedules
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM chit_schemes cs
            WHERE cs.id = installment_schedules.chit_id
              AND cs.company_id = get_current_company_id()
              AND cs.created_by = auth.uid()
        )
    );

CREATE POLICY installment_schedules_insert_policy ON installment_schedules
    FOR INSERT TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM chit_schemes cs
            WHERE cs.id = installment_schedules.chit_id
              AND cs.company_id = get_current_company_id()
              AND cs.created_by = auth.uid()
        )
    );

CREATE POLICY installment_schedules_update_policy ON installment_schedules
    FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM chit_schemes cs
            WHERE cs.id = installment_schedules.chit_id
              AND cs.company_id = get_current_company_id()
              AND cs.created_by = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM chit_schemes cs
            WHERE cs.id = installment_schedules.chit_id
              AND cs.company_id = get_current_company_id()
              AND cs.created_by = auth.uid()
        )
    );

CREATE POLICY installment_schedules_delete_policy ON installment_schedules
    FOR DELETE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM chit_schemes cs
            WHERE cs.id = installment_schedules.chit_id
              AND cs.company_id = get_current_company_id()
              AND cs.created_by = auth.uid()
        )
    );

DROP POLICY IF EXISTS financial_transactions_policy ON financial_transactions;
DROP POLICY IF EXISTS financial_transactions_select_policy ON financial_transactions;
DROP POLICY IF EXISTS financial_transactions_insert_policy ON financial_transactions;
DROP POLICY IF EXISTS financial_transactions_update_policy ON financial_transactions;
DROP POLICY IF EXISTS financial_transactions_delete_policy ON financial_transactions;

CREATE POLICY financial_transactions_select_policy ON financial_transactions
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM chit_schemes cs
            WHERE cs.id = financial_transactions.chit_id
              AND cs.company_id = get_current_company_id()
              AND cs.created_by = auth.uid()
        )
    );

CREATE POLICY financial_transactions_insert_policy ON financial_transactions
    FOR INSERT TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM chit_schemes cs
            WHERE cs.id = financial_transactions.chit_id
              AND cs.company_id = get_current_company_id()
              AND cs.created_by = auth.uid()
        )
    );

CREATE POLICY financial_transactions_update_policy ON financial_transactions
    FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM chit_schemes cs
            WHERE cs.id = financial_transactions.chit_id
              AND cs.company_id = get_current_company_id()
              AND cs.created_by = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM chit_schemes cs
            WHERE cs.id = financial_transactions.chit_id
              AND cs.company_id = get_current_company_id()
              AND cs.created_by = auth.uid()
        )
    );

CREATE POLICY financial_transactions_delete_policy ON financial_transactions
    FOR DELETE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM chit_schemes cs
            WHERE cs.id = financial_transactions.chit_id
              AND cs.company_id = get_current_company_id()
              AND cs.created_by = auth.uid()
        )
    );

DROP POLICY IF EXISTS transaction_allocations_select_policy ON transaction_allocations;
DROP POLICY IF EXISTS transaction_allocations_insert_policy ON transaction_allocations;
DROP POLICY IF EXISTS transaction_allocations_update_policy ON transaction_allocations;
DROP POLICY IF EXISTS transaction_allocations_delete_policy ON transaction_allocations;

CREATE POLICY transaction_allocations_select_policy ON transaction_allocations
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM financial_transactions ft
            JOIN chit_schemes cs ON cs.id = ft.chit_id
            WHERE ft.id = transaction_allocations.transaction_id
              AND cs.company_id = get_current_company_id()
              AND cs.created_by = auth.uid()
        )
    );

CREATE POLICY transaction_allocations_insert_policy ON transaction_allocations
    FOR INSERT TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM financial_transactions ft
            JOIN chit_schemes cs ON cs.id = ft.chit_id
            WHERE ft.id = transaction_allocations.transaction_id
              AND cs.company_id = get_current_company_id()
              AND cs.created_by = auth.uid()
        )
    );

CREATE POLICY transaction_allocations_update_policy ON transaction_allocations
    FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM financial_transactions ft
            JOIN chit_schemes cs ON cs.id = ft.chit_id
            WHERE ft.id = transaction_allocations.transaction_id
              AND cs.company_id = get_current_company_id()
              AND cs.created_by = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM financial_transactions ft
            JOIN chit_schemes cs ON cs.id = ft.chit_id
            WHERE ft.id = transaction_allocations.transaction_id
              AND cs.company_id = get_current_company_id()
              AND cs.created_by = auth.uid()
        )
    );

CREATE POLICY transaction_allocations_delete_policy ON transaction_allocations
    FOR DELETE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM financial_transactions ft
            JOIN chit_schemes cs ON cs.id = ft.chit_id
            WHERE ft.id = transaction_allocations.transaction_id
              AND cs.company_id = get_current_company_id()
              AND cs.created_by = auth.uid()
        )
    );
