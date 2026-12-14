import { supabase } from '../lib/supabase';
import { CompanyProfile, UserProfile } from '../types';

export interface SupabaseAuthContext {
  user: UserProfile;
  company: CompanyProfile;
}

export async function getSupabaseAuthContext(): Promise<SupabaseAuthContext> {
  const {
    data: { user: authUser },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) {
    throw new Error(`Authentication error: ${authError.message}`);
  }

  if (!authUser) {
    throw new Error('No authenticated Supabase user found.');
  }

  const { data: profile, error: profileError } = await supabase
    .from('user_profiles')
    .select('*')
    .eq('id', authUser.id)
    .eq('is_active', true)
    .single();

  if (profileError || !profile) {
    throw new Error(
      'Your Supabase account does not have an active user profile.'
    );
  }

  const { data: company, error: companyError } = await supabase
    .from('company_profiles')
    .select('*')
    .eq('id', profile.company_id)
    .single();

  if (companyError || !company) {
    throw new Error(
      'Your account is not linked to a company. Please contact the administrator.'
    );
  }

  const authenticatedUser: UserProfile = {
    id: profile.id,
    company_id: profile.company_id,
    email: profile.email,
    full_name: profile.full_name,
    role: profile.role,
    is_active: profile.is_active,
    created_at: profile.created_at,
  };

  const authenticatedCompany: CompanyProfile = {
    id: company.id,
    name: company.name,
    registration_no: company.registration_no,
    phone: company.phone,
    email: company.email,
    address: company.address,
    currency: company.currency,
    currency_symbol: company.currency_symbol,
    receipt_prefix: company.receipt_prefix,
    timezone: company.timezone,
    created_at: company.created_at,
  };

  return {
    user: authenticatedUser,
    company: authenticatedCompany,
  };
}