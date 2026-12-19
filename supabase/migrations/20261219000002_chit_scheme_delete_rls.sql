-- Add explicit company-scoped DELETE access for chit schemes and their directly related records.
DROP POLICY IF EXISTS chit_schemes_delete_policy ON chit_schemes;

CREATE POLICY chit_schemes_delete_policy ON chit_schemes
  FOR DELETE
  TO authenticated
  USING (company_id = get_current_company_id());

DROP POLICY IF EXISTS financial_transactions_delete_policy ON financial_transactions;

CREATE POLICY financial_transactions_delete_policy ON financial_transactions
  FOR DELETE
  TO authenticated
  USING (company_id = get_current_company_id());

DROP POLICY IF EXISTS notifications_delete_policy ON notifications;

CREATE POLICY notifications_delete_policy ON notifications
  FOR DELETE
  TO authenticated
  USING (company_id = get_current_company_id());
