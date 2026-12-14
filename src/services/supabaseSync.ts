import { supabase } from '../lib/supabase';
import { storageService } from './storage';

export async function pullMembersFromSupabase(): Promise<void> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) {
    throw new Error(`Supabase authentication error: ${authError.message}`);
  }

  if (!user) {
    throw new Error('No authenticated Supabase user found.');
  }

  const { data: profile, error: profileError } = await supabase
    .from('user_profiles')
    .select('company_id')
    .eq('id', user.id)
    .single();

  if (profileError || !profile) {
    throw new Error(
      `Could not load company information: ${
        profileError?.message || 'Profile not found'
      }`
    );
  }

  const { data: members, error: membersError } = await supabase
    .from('company_members')
    .select('*')
    .eq('company_id', profile.company_id)
    .order('created_at', { ascending: false });

  if (membersError) {
    throw new Error(
      `Could not load members from Supabase: ${membersError.message}`
    );
  }

  console.log('Members loaded from Supabase:', members);

  // IMPORTANT:
  // Do not write these records into SQLite yet.
  // We first need to establish the UUID mapping between
  // Supabase members and the existing local SQLite members.

  return;
}

export async function syncCompanyFromSupabase(): Promise<void> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) {
    throw new Error(`Supabase authentication error: ${authError.message}`);
  }

  if (!user) {
    throw new Error('No authenticated Supabase user found.');
  }

  // Get the authenticated user's company
  const { data: profile, error: profileError } = await supabase
    .from('user_profiles')
    .select('company_id')
    .eq('id', user.id)
    .single();

  if (profileError || !profile) {
    throw new Error(
      `Could not load user company: ${
        profileError?.message || 'Profile not found'
      }`
    );
  }

  // Load company from Supabase
  const { data: company, error: companyError } = await supabase
    .from('company_profiles')
    .select('*')
    .eq('id', profile.company_id)
    .single();

  if (companyError || !company) {
    throw new Error(
      `Could not load company profile: ${
        companyError?.message || 'Company not found'
      }`
    );
  }

  // Store the central company profile in the local SQLite-backed storage.
  storageService.updateCompanyProfile({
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
  });

  console.log('Company synchronized from Supabase:', company);
}