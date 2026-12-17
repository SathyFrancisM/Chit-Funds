CREATE OR REPLACE FUNCTION public.ensure_supabase_account_profile(
    p_full_name VARCHAR(150) DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_email TEXT;
    v_full_name TEXT;
    v_company public.company_profiles%ROWTYPE;
    v_profile public.user_profiles%ROWTYPE;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    SELECT email
    INTO v_email
    FROM auth.users
    WHERE id = v_uid;

    IF v_email IS NULL THEN
        RAISE EXCEPTION 'Authenticated user record not found.';
    END IF;

    SELECT COALESCE(
        NULLIF(BTRIM(p_full_name), ''),
        NULLIF(BTRIM(raw_user_meta_data->>'full_name'), ''),
        'User'
    )
    INTO v_full_name
    FROM auth.users
    WHERE id = v_uid;

    SELECT *
    INTO v_profile
    FROM public.user_profiles
    WHERE id = v_uid;

    IF v_profile.id IS NULL THEN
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
            'SRI KARPAGAM SMALL SAVINGS',
            'REG/AUTO/' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12),
            'Not provided',
            v_email,
            'Not provided',
            'INR',
            '₹',
            'CF-REC-',
            'Asia/Kolkata'
        )
        RETURNING * INTO v_company;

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
            v_company.id,
            v_email,
            v_full_name,
            'owner',
            TRUE
        )
        RETURNING * INTO v_profile;
    ELSE
        SELECT *
        INTO v_company
        FROM public.company_profiles
        WHERE id = v_profile.company_id;

        UPDATE public.user_profiles
        SET
            email = v_email,
            full_name = CASE
                WHEN full_name IS NULL
                    OR BTRIM(full_name) = ''
                    OR LOWER(BTRIM(full_name)) IN ('company owner', 'company owner (administrator)', 'operations staff', 'staff user', 'administrator', 'user')
                THEN v_full_name
                ELSE full_name
            END,
            is_active = TRUE
        WHERE id = v_uid
        RETURNING * INTO v_profile;
    END IF;

    RETURN jsonb_build_object(
        'user', to_jsonb(v_profile),
        'company', to_jsonb(v_company)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_supabase_account_profile(VARCHAR) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ensure_supabase_account_profile(VARCHAR) TO authenticated;
