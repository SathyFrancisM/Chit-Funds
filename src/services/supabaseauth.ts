import { supabase } from '../lib/supabase';
import { CompanyProfile, UserProfile } from '../types';

export interface SupabaseAuthContext {
  user: UserProfile;
  company: CompanyProfile;
}

export type SupabaseAuthResolution =
  | { status: 'unauthenticated' }
  | { status: 'missing_profile'; email: string; fullName: string }
  | { status: 'inactive_profile' }
  | { status: 'missing_company' }
  | { status: 'authenticated'; user: UserProfile; company: CompanyProfile };

function mapUserProfile(profile: Record<string, unknown>): UserProfile {
  return {
    id: String(profile.id),
    company_id: String(profile.company_id),
    email: String(profile.email),
    full_name: String(profile.full_name),
    role: profile.role as UserProfile['role'],
    is_active: Boolean(profile.is_active),
    created_at: String(profile.created_at),
  };
}

function mapCompanyProfile(company: Record<string, unknown>): CompanyProfile {
  return {
    id: String(company.id),
    name: String(company.name),
    registration_no: String(company.registration_no),
    phone: String(company.phone),
    email: String(company.email),
    address: String(company.address),
    currency: String(company.currency),
    currency_symbol: String(company.currency_symbol),
    receipt_prefix: String(company.receipt_prefix),
    timezone: String(company.timezone),
    created_at: String(company.created_at),
  };
}

function isPlaceholderUserName(fullName: string, companyName: string): boolean {
  const normalizedName = fullName.trim().toLocaleLowerCase();
  const normalizedCompany = companyName.trim().toLocaleLowerCase();
  return (
    !normalizedName ||
    ['company owner', 'company owner (administrator)', 'operations staff', 'staff user', 'administrator', 'user'].includes(normalizedName) ||
    normalizedName === normalizedCompany
  );
}

export async function resolveSupabaseAuthState(): Promise<SupabaseAuthResolution> {
  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();

  if (sessionError) {
    throw new Error('Unable to verify your session. Please sign in again.');
  }

  const authUser = session?.user;
  if (!authUser) {
    return { status: 'unauthenticated' };
  }

  const { data: profile, error: profileError } = await supabase
    .from('user_profiles')
    .select('*')
    .eq('id', authUser.id)
    .maybeSingle();

  if (profileError) {
    throw new Error('Unable to load your account profile. Please try again.');
  }

  let resolvedProfile = profile;

  if (!resolvedProfile || !resolvedProfile.is_active) {
    const fullName = String(authUser.user_metadata?.full_name || '').trim();
    const { error: repairError } = await supabase.rpc('ensure_supabase_account_profile', {
      p_full_name: fullName || (authUser.email || '').split('@')[0].replace(/[._-]+/g, ' ').trim() || 'User',
    });

    if (repairError) {
      const message = repairError.message.toLocaleLowerCase();
      if (message.includes('could not find') || message.includes('function')) {
        try {
          const fallback = await completeOwnerCompanySetup({
            companyName: 'SRI KARPAGAM SMALL SAVINGS',
            registrationNo: `REG/AUTO/${Date.now().toString(36).toUpperCase()}`,
            phone: 'Not provided',
            address: 'Not provided',
            fullName: fullName || 'User',
          });
          return {
            status: 'authenticated',
            user: fallback.user,
            company: fallback.company,
          };
        } catch (fallbackError) {
          throw new Error(
            fallbackError instanceof Error
              ? fallbackError.message
              : 'Unable to repair your account profile.'
          );
        }
      }
      throw new Error(repairError.message || 'Unable to repair your account profile.');
    }

    const { data: repairedProfile, error: repairedProfileError } = await supabase
      .from('user_profiles')
      .select('*')
      .eq('id', authUser.id)
      .maybeSingle();

    if (repairedProfileError) {
      throw new Error('Unable to load your repaired account profile.');
    }
    resolvedProfile = repairedProfile;
  }

  if (!resolvedProfile) {
    return {
      status: 'missing_profile',
      email: authUser.email || '',
      fullName: String(authUser.user_metadata?.full_name || ''),
    };
  }

  if (!resolvedProfile.is_active) {
    return { status: 'inactive_profile' };
  }

  const { data: company, error: companyError } = await supabase
    .from('company_profiles')
    .select('*')
    .eq('id', resolvedProfile.company_id)
    .maybeSingle();

  if (companyError || !company) {
    return { status: 'missing_company' };
  }

  const mappedCompany = mapCompanyProfile(company);
  const mappedUser = mapUserProfile(resolvedProfile);
  if (isPlaceholderUserName(mappedUser.full_name, mappedCompany.name)) {
    const metadataName = String(authUser.user_metadata?.full_name || '').trim();
    mappedUser.full_name =
      metadataName ||
      (authUser.email || '').split('@')[0].replace(/[._-]+/g, ' ').trim() ||
      'User';
  }

  return {
    status: 'authenticated',
    user: mappedUser,
    company: mappedCompany,
  };
}

export async function completeOwnerCompanySetup(params: {
  companyName: string;
  registrationNo: string;
  phone: string;
  address: string;
  fullName?: string;
}): Promise<SupabaseAuthContext> {
  const { data, error } = await supabase.rpc('create_company_and_owner_profile', {
    p_company_name: params.companyName,
    p_registration_no: params.registrationNo,
    p_phone: params.phone,
    p_address: params.address,
    p_full_name: params.fullName || null,
  });

  if (error || !data || !data.user || !data.company) {
    const raw = error?.message?.toLowerCase() || '';
    if (raw.includes('duplicate') || raw.includes('registration_no')) {
      throw new Error('A company with this registration number already exists.');
    }
    if (raw.includes('already exists')) {
      throw new Error('A profile already exists for this account. Please sign in again.');
    }
    throw new Error('Unable to complete company setup. Please check your details and try again.');
  }

  return {
    user: mapUserProfile(data.user as Record<string, unknown>),
    company: mapCompanyProfile(data.company as Record<string, unknown>),
  };
}

export async function createDefaultOwnerCompanyProfile(fullName: string): Promise<SupabaseAuthContext> {
  const { data, error } = await supabase.rpc('ensure_supabase_account_profile', {
    p_full_name: fullName,
  });

  if (error && (error.message.toLowerCase().includes('could not find') || error.message.toLowerCase().includes('function'))) {
    return completeOwnerCompanySetup({
      companyName: 'SRI KARPAGAM SMALL SAVINGS',
      registrationNo: `REG/AUTO/${Date.now().toString(36).toUpperCase()}`,
      phone: 'Not provided',
      address: 'Not provided',
      fullName,
    });
  }

  if (error || !data || !data.user || !data.company) {
    throw new Error(error?.message || 'Unable to create or repair your account profile.');
  }

  return {
    user: mapUserProfile(data.user as Record<string, unknown>),
    company: mapCompanyProfile(data.company as Record<string, unknown>),
  };
}

export async function getSupabaseAuthContext(): Promise<SupabaseAuthContext> {
  const resolution = await resolveSupabaseAuthState();

  if (resolution.status === 'unauthenticated') {
    throw new Error('Please sign in to continue.');
  }
  if (resolution.status === 'missing_profile') {
    throw new Error('Your account setup is incomplete. Please complete company registration or contact your administrator.');
  }
  if (resolution.status === 'inactive_profile') {
    throw new Error('Your account is currently inactive. Please contact your administrator.');
  }
  if (resolution.status === 'missing_company') {
    throw new Error('Your account is not linked to a company.');
  }

  return {
    user: resolution.user,
    company: resolution.company,
  };
}
