-- ==============================================================================
-- CHITFLOW - Incremental Migration: Idempotent Profile Repair & Company Setup RPC
-- ==============================================================================

-- 1. Idempotently ensure the existing production company & owner profile exist
--    without overwriting any existing valid records.
DO $$
DECLARE
    v_company_id UUID := '83177ffa-3a10-4337-9e52-420e0b3dac39';
    v_owner_id UUID := 'ab1f0f93-f3fc-440b-ac66-481b6a951c0c';
    v_owner_email TEXT;
BEGIN
    IF EXISTS (SELECT 1 FROM auth.users WHERE id = v_owner_id) THEN
        SELECT email INTO v_owner_email FROM auth.users WHERE id = v_owner_id;

        INSERT INTO public.company_profiles (
            id, name, registration_no, phone, email, address, currency, currency_symbol, receipt_prefix, timezone
        )
        VALUES (
            v_company_id,
            'SRI KARPAGAM SMALL SAVINGS',
            'REG/CF/2026/001',
            '+91 98480 12345',
            COALESCE(v_owner_email, 'admin@chitflow.internal'),
            'India',
            'INR',
            '₹',
            'CF-REC-',
            'Asia/Kolkata'
        )
        ON CONFLICT (id) DO NOTHING;

        INSERT INTO public.user_profiles (
            id, company_id, email, full_name, role, is_active
        )
        VALUES (
            v_owner_id,
            v_company_id,
            COALESCE(v_owner_email, 'admin@chitflow.internal'),
            'Company Owner (Administrator)',
            'owner',
            TRUE
        )
        ON CONFLICT (id) DO NOTHING;
    END IF;
END $$;

-- 2. Secure RPC for new company owners to create their company + owner profile
--    after verifying their Supabase Auth email. Never attaches to an existing company.
CREATE OR REPLACE FUNCTION public.create_company_and_owner_profile(
    p_company_name VARCHAR(255),
    p_registration_no VARCHAR(100),
    p_phone VARCHAR(20),
    p_address TEXT,
    p_full_name VARCHAR(150) DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_email TEXT;
    v_meta_name TEXT;
    v_company_id UUID;
    v_company public.company_profiles%ROWTYPE;
    v_profile public.user_profiles%ROWTYPE;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    IF EXISTS (SELECT 1 FROM public.user_profiles WHERE id = v_uid) THEN
        RAISE EXCEPTION 'A user profile already exists for this account.';
    END IF;

    SELECT email, raw_user_meta_data->>'full_name'
    INTO v_email, v_meta_name
    FROM auth.users
    WHERE id = v_uid;

    IF v_email IS NULL THEN
        RAISE EXCEPTION 'Authenticated user record not found.';
    END IF;

    INSERT INTO public.company_profiles (
        name,
        registration_no,
        phone,
        email,
        address,
        currency,
        currency_symbol,
        receipt_prefix,
        timezone
    )
    VALUES (
        TRIM(p_company_name),
        TRIM(p_registration_no),
        TRIM(p_phone),
        v_email,
        TRIM(p_address),
        'INR',
        '₹',
        'CF-REC-',
        'Asia/Kolkata'
    )
    RETURNING * INTO v_company;

    v_company_id := v_company.id;

    INSERT INTO public.user_profiles (
        id,
        company_id,
        email,
        full_name,
        role,
        is_active
    )
    VALUES (
        v_uid,
        v_company_id,
        v_email,
        COALESCE(NULLIF(TRIM(p_full_name), ''), NULLIF(TRIM(v_meta_name), ''), 'Company Owner'),
        'owner',
        TRUE
    )
    RETURNING * INTO v_profile;

    RETURN jsonb_build_object(
        'user', to_jsonb(v_profile),
        'company', to_jsonb(v_company)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.create_company_and_owner_profile(VARCHAR, VARCHAR, VARCHAR, TEXT, VARCHAR) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_company_and_owner_profile(VARCHAR, VARCHAR, VARCHAR, TEXT, VARCHAR) TO authenticated;
