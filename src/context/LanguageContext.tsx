import React, { createContext, useContext, useState, useMemo, useEffect, ReactNode } from 'react';
import { storageService } from '../services/storage';
import { appendTamilMessageFooter } from '../utils/whatsappTemplates';

export type SupportedLanguage = 'en' | 'ta';

export interface MotivationalQuote {
  quote: string;
  author: string;
}

export const ENGLISH_QUOTES: MotivationalQuote[] = [
  { quote: "A small saving today is the cornerstone of great security tomorrow.", author: "Chanakya (Arthashastra)" },
  { quote: "Discipline in financial record-keeping builds the foundation of trust and prosperity.", author: "Warren Buffett" },
  { quote: "Trust is earned when actions meet commitments every single month.", author: "Financial Wisdom" },
  { quote: "Mutual credit and community trust turn collective savings into empowered growth.", author: "Indian Chit Fund Heritage" },
  { quote: "He who looks after the small pennies will never have to worry about the millions.", author: "Proverb" },
  { quote: "Consistency in collection is the lifeblood of a healthy chit fund company.", author: "Operations Rule" },
  { quote: "Integrity in accounts is the highest virtue of an entrepreneur.", author: "M. K. Gandhi" },
  { quote: "A rupee saved and pooled systematically compounds into life-changing opportunities.", author: "Financial Principle" },
  { quote: "Punctuality in payments creates an unshakeable reputation in business.", author: "Commerce Adage" },
  { quote: "Clarity in financial ledgers dispels all ambiguity and preserves long-term harmony.", author: "Accounting Canon" },
  { quote: "The secret to financial success is simple: track every single transaction with diligence.", author: "B. Franklin" },
  { quote: "Community-driven finance is the oldest and most resilient form of cooperative prosperity.", author: "Economic Thought" },
];

export const TAMIL_QUOTES: MotivationalQuote[] = [
  { quote: "சிறுகச் சேமித்து முறைப்படி முதலீடு செய்வதே பெருஞ்செல்வத்தின் தொடக்கம்.", author: "சாணக்கியர் (அர்த்தசாஸ்திரம்)" },
  { quote: "துல்லியமான கணக்குப் பதிவேடு தேவையற்ற குழப்பங்களைத் தவிர்த்து வாடிக்கையாளர் நம்பிக்கையை வளர்க்கும்.", author: "வாரன் பஃபெட்" },
  { quote: "வாக்குறுதிகளை மாதாந்தோறும் தவறாமல் நிறைவேற்றுவதே நம்பிக்கையின் அடித்தளம்.", author: "நிதி ஞானம்" },
  { quote: "பரஸ்பர நம்பிக்கையும் கூட்டுச் சேமிப்பும் சமுதாயத்தை வலிமைப்படுத்தும் மூலதனம்.", author: "சீட்டு நிதி பாரம்பரியம்" },
  { quote: "சிறு துளி பெரு வெள்ளம்; முறையான சிறு சேமிப்பே எதிர்காலத்தைப் பாதுகாக்கும் கவசம்.", author: "தமிழ் பழமொழி" },
  { quote: "ஒழுங்கான மாதாந்திர வசூலே கூட்டு நிதியின் நிலைத்தன்மைக்கு உயிர்நாடி.", author: "நிதி மேலாண்மை விதி" },
  { quote: "கணக்கில் நேர்மையும் ஒழுக்கமும் கொண்ட வணிகமே தலைமுறை கடந்து நிலைத்து நிற்கும்.", author: "அண்ணல் காந்தியடிகள்" },
  { quote: "கூட்டாகச் சேர்க்கும் சிறு சேமிப்பும் பெரும் வாழ்க்கை வாய்ப்புகளை உருவாக்கித் தரும்.", author: "பொருளாதாரத் தத்துவம்" },
  { quote: "தவணைத் தொகையை உரிய நாளில் செலுத்துவது சமூகத்தில் நன்மதிப்பை உருவாக்கும்.", author: "வணிக நெறி" },
  { quote: "தெளிவான கணக்கு வழக்குகளே நீண்டகால நல்லுறவுக்கும் வளர்ச்சிக்கும் அடிப்படை.", author: "கணக்கியல் மரபு" },
  { quote: "நாள்தோறும் வரவு செலவுகளைத் துல்லியமாகக் கண்காணிப்பதே நிதி வெற்றியின் ரகசியம்.", author: "பெஞ்சமின் பிராங்க்ளின்" },
  { quote: "சமுதாயம் சார்ந்த கூட்டு நிதி முறையே மக்கள் பொருளாதாரத்தின் மிகச் சிறந்த வடிவம்.", author: "பொருளாதார சிந்தனை" },
];

export const TRANSLATIONS: Record<SupportedLanguage, Record<string, string>> = {
  en: {
    dashboard: "Dashboard",
    all_chits: "All Chits",
    ledger: "Master Ledger",
    collections: "Collections",
    cashbook: "Cashbook",
    reminders: "Reminders",
    settings: "Settings",
    new_chit: "New Chit",
    create_chit: "Create Chit Scheme",
    record_payment: "Record Payment",
    welcome_back: "Welcome back",
    admin_suite: "Admin Suite",
    local_database: "Local Database",
    cloud_active: "Supabase Cloud Active",
    total_collections: "Total Collections",
    cash_in_hand: "Cash in Hand",
    upi_bank_balance: "UPI / Bank Balance",
    active_chits: "Active Chit Schemes",
    outstanding_dues: "Outstanding Dues",
    daily_quote_title: "Daily Financial & Motivational Inspiration",
    share_quote_wa: "Share Quote to WhatsApp",
    quote_shared: "Quote opened in WhatsApp!",
    paid: "Paid",
    unpaid: "Unpaid",
    partially_paid: "Partially Paid",
    eligible: "Eligible",
    verified: "Verified",
    reversed: "Reversed",
    active: "Active",
    completed: "Completed",
    draft: "Draft",
    mark_paid: "Mark Paid",
    top_up: "+ Top Up",
    pay: "Pay",
    pay_due: "Pay Due",
    receipt: "Receipt",
    undo: "Undo",
    redo: "Redo",
    edit: "Edit",
    unmark: "Unmark",
    undo_payment: "Undo Payment",
    edit_payment: "Edit Payment",
    undo_shuffle: "Undo Winner Mark",
    resend_wa: "Resend WA",
    share_wa: "Share WA",
    enroll_member: "Enroll Member",
    remove: "Remove",
    cancel: "Cancel",
    confirm: "Confirm",
    save: "Save Changes",
    update_redo: "Update & Redo Payment",
    confirm_receipt: "Confirm & Issue Receipt",
    chit_shuffle: "Chit Shuffle",
    shuffled: "Shuffled",
    winner: "Winner",
    monthly_winner_register: "Monthly Chit Shuffling Winners Register",
    mark_shuffle_winner: "Mark Chit Shuffling Winner",
    mark_as_shuffled: "Mark as Shuffled",
    update_mark_only: "Update Mark Only",
    undo_remove_mark: "Undo / Remove Winner Mark",
    share_on_whatsapp: "Share on WhatsApp",
    whatsapp_winner_msg: "Based on our chit shuffling process you have been selected as this month winner, for further details and query contact the Admin",
    col_receipt: "Receipt #",
    col_date: "Date",
    col_subscriber: "Subscriber Contact",
    col_seat: "Seat #",
    col_installment: "Installment",
    col_base_due: "Base Due",
    col_carried_balance: "Carried Balance / Credit",
    col_adjusted_due: "Total Adjusted Due",
    col_amount_paid: "Amount Actually Paid",
    col_remaining_balance: "Remaining Net Balance",
    col_payment_mode: "Payment Mode",
    col_bank_account: "Bank Account",
    col_status: "Status",
    col_actions: "Actions",
    cash: "Cash",
    upi: "UPI",
    bank_transfer: "Bank Transfer",
    select_bank: "Select Bank Account *",
    reversal_title: "Undo / Reverse Mistaken Transaction",
    reversal_desc: "Immediately nullifies this record and recalculates all running balances",
    audit_reason: "Reason for Correction / Undo *",
    confirm_undo: "Confirm Undo & Recalculate",
    edit_redo_instead: "Edit & Redo Instead",
    language_label: "Language",
    english: "English",
    tamil: "தமிழ்",
  },
  ta: {
    dashboard: "டாஷ்போர்டு",
    all_chits: "சீட்டு திட்டங்கள்",
    ledger: "முதன்மைப் பேரேடு",
    collections: "வசூல் பதிவேடு",
    cashbook: "ரொக்கப் புத்தகம்",
    reminders: "நினைவூட்டல்கள்",
    settings: "அமைப்புகள்",
    new_chit: "புதிய சீட்டு",
    create_chit: "புதிய சீட்டுத் திட்டம்",
    record_payment: "கட்டணம் பதிவு செய்க",
    welcome_back: "வணக்கம்",
    admin_suite: "நிர்வாகத் தொகுப்பு",
    local_database: "உள்ளகத் தரவுத்தளம்",
    cloud_active: "கிளவுட் தரவுத்தளம் இணைப்பில் உள்ளது",
    total_collections: "மொத்த வசூல் தொகை",
    cash_in_hand: "கையில் உள்ள ரொக்கம்",
    upi_bank_balance: "UPI / வங்கிக் கணக்கு இருப்பு",
    active_chits: "செயலில் உள்ள சீட்டுகள்",
    outstanding_dues: "நிலுவையில் உள்ள தவணைகள்",
    daily_quote_title: "இன்றைய சேமிப்பு மற்றும் நிதிப் பொன்மொழி",
    share_quote_wa: "வாட்ஸ்அப்-ல் பகிர்க",
    quote_shared: "பொன்மொழி வாட்ஸ்அப்-ல் பகிரப்பட்டது!",
    paid: "முழுமையாகச் செலுத்தப்பட்டது",
    unpaid: "செலுத்தப்படவில்லை",
    partially_paid: "பகுதித் தொகை செலுத்தப்பட்டது",
    eligible: "தகுதியுடையவர்",
    verified: "சரிபார்க்கப்பட்டது",
    reversed: "செயல்தவிர்க்கப்பட்டது",
    active: "செயலில் உள்ளது",
    completed: "முடிவுற்றது",
    draft: "வரைவு",
    mark_paid: "கட்டணம் பதிவு செய்க",
    top_up: "+ மீதித் தொகை செலுத்துக",
    pay: "செலுத்துக",
    pay_due: "தவணை செலுத்துக",
    receipt: "ரசீது",
    undo: "செயல்தவிர்",
    redo: "மீண்டும் செய்",
    edit: "திருத்து",
    unmark: "நீக்கு",
    undo_payment: "கட்டணம் செயல்தவிர்",
    edit_payment: "கட்டணம் திருத்து",
    undo_shuffle: "குலுக்கல் செயல்தவிர்",
    resend_wa: "மீண்டும் வாட்ஸ்அப் செய்க",
    share_wa: "வாட்ஸ்அப்-ல் பகிர்க",
    enroll_member: "உறுப்பினரைச் சேர்",
    remove: "நீக்கு",
    cancel: "ரத்து செய்",
    confirm: "உறுதிப்படுத்துக",
    save: "சேமிக்க",
    update_redo: "திருத்தி மீண்டும் பதிவு செய்",
    confirm_receipt: "உறுதி செய்து ரசீது வழங்குக",
    chit_shuffle: "சீட்டுக் குலுக்கல்",
    shuffled: "குலுக்கல் முடிந்தது",
    winner: "வெற்றியாளர்",
    monthly_winner_register: "மாதாந்திர சீட்டுக் குலுக்கல் வெற்றியாளர்கள் பதிவு",
    mark_shuffle_winner: "சீட்டுக் குலுக்கல் வெற்றியாளர் பதிவு",
    mark_as_shuffled: "குலுக்கல் முடித்தவராகப் பதிவு செய்",
    update_mark_only: "பதிவை மட்டும் புதுப்பிக்க",
    undo_remove_mark: "வெற்றியாளர் பதிவைச் செயல்தவிர்",
    share_on_whatsapp: "வாட்ஸ்அப் மூலம் பகிர்க",
    whatsapp_winner_msg: "வணக்கம்! நமது சீட்டுக் குலுக்கல் முறையில் இந்த மாத வெற்றியாளராக நீங்கள் தேர்ந்தெடுக்கப்பட்டுள்ளீர்கள் என்பதை மகிழ்ச்சியுடன் தெரிவித்துக் கொள்கிறோம். கூடுதல் விவரங்களுக்கு நிர்வாகியைத் தொடர்பு கொள்ளவும். வாழ்த்துகள்!",
    col_receipt: "ரசீது எண்",
    col_date: "தேதி",
    col_subscriber: "சந்தாதாரர் பெயர் & எண்",
    col_seat: "இருக்கை எண்",
    col_installment: "மாதத் தவணை",
    col_base_due: "அடிப்படைத் தவணை",
    col_carried_balance: "முந்தைய நிலுவை / முன்பணம்",
    col_adjusted_due: "செலுத்த வேண்டிய மொத்தத் தவணை",
    col_amount_paid: "செலுத்தப்பட்ட தொகை",
    col_remaining_balance: "மீதமுள்ள நிலுவைத் தொகை",
    col_payment_mode: "செலுத்தும் முறை",
    col_bank_account: "வங்கிக் கணக்கு",
    col_status: "நிலை",
    col_actions: "செயல்கள்",
    cash: "ரொக்கம்",
    upi: "UPI",
    bank_transfer: "வங்கிப் பரிமாற்றம்",
    select_bank: "வங்கிக் கணக்கைத் தேர்ந்தெடுக்கவும் *",
    reversal_title: "தவறான பதிவைச் செயல்தவிர்த்தல் / ரத்து செய்தல்",
    reversal_desc: "இப்பதிவை உடனடியாக ரத்து செய்து அனைத்து மாதாந்திர நிலுவைக் கணக்குகளையும் துல்லியமாக மறு கணக்கீடு செய்யும்",
    audit_reason: "செயல்தவிர்ப்பதற்கான காரணம் *",
    confirm_undo: "செயல்தவிர் & மீண்டும் கணக்கிடு",
    edit_redo_instead: "இதனைத் திருத்தி மீண்டும் செய்க",
    language_label: "மொழி",
    english: "English",
    tamil: "தமிழ்",
  },
};

export const PHRASE_DICTIONARY: Record<string, string> = {
  // Navigation & Core App
  "Dashboard": "முகப்பு பலகை",
  "All Chits": "அனைத்து சீட்டுகள்",
  "Master Ledger": "முதன்மைப் பேரேடு",
  "Collections": "வசூல் பதிவேடு",
  "Cashbook": "ரொக்கப் புத்தகம்",
  "Reminders": "நினைவூட்டல்கள்",
  "Settings": "அமைப்புகள்",
  "SRI KARPAGAM SMALL SAVINGS": "ஸ்ரீ கற்பகம் சிறுசேமிப்புத் திட்டம்",
  "Admin Suite": "நிர்வாகத் தொகுப்பு",
  "Local Database": "உள்ளகத் தரவுத்தளம்",
  "Supabase Cloud Active": "கிளவுட் தரவுத்தளம் இணைப்பில் உள்ளது",
  "Switch Active Operator": "நிர்வாகப் பயனரை மாற்று",
  "Simulate Owner vs Staff role permissions": "உரிமையாளர் மற்றும் ஊழியர் அனுமதிகளை மாற்றி அமை",
  "Create New Chit": "புதிய சீட்டு உருவாக்குக",
  "Create New Scheme": "புதிய திட்டம் உருவாக்குக",
  "New Chit": "புதிய சீட்டு",
  "Connect DB": "தரவுத்தள இணைப்பு",
  "Language": "மொழி",
  "English": "English",
  "Tamil": "தமிழ்",

  // Roles
  "owner": "உரிமையாளர் / நிர்வாகி",
  "collector": "வசூலிப்பாளர்",
  "auditor": "தணிக்கையாளர்",
  "staff": "ஊழியர்",
  "Owner": "உரிமையாளர் / நிர்வாகி",
  "Collector": "வசூலிப்பாளர்",
  "Auditor": "தணிக்கையாளர்",
  "Staff": "ஊழியர்",

  // Authentication & Status
  "Sign in to your account": "உங்கள் கணக்கில் உள்நுழையவும்",
  "Create a new account": "புதிய கணக்கை உருவாக்கவும்",
  "Reset your password": "கடவுச்சொல்லை மீட்டமைக்கவும்",
  "Email": "மின்னஞ்சல்",
  "Password": "கடவுச்சொல்",
  "Confirm Password": "கடவுச்சொல்லை உறுதிப்படுத்தவும்",
  "Full Name": "முழுப் பெயர்",
  "Remember session": "உள்நுழைவை நினைவில் கொள்க",
  "Forgot password?": "கடவுச்சொல் மறந்துவிட்டதா?",
  "Sign in": "உள்நுழைக",
  "Signing in…": "உள்நுழைகிறது…",
  "Sign up": "பதிவு செய்க",
  "Create account": "கணக்கை உருவாக்குக",
  "Creating account…": "கணக்கு உருவாக்கப்படுகிறது…",
  "Already have an account?": "ஏற்கனவே கணக்கு உள்ளதா?",
  "Don't have an account?": "கணக்கு இல்லையா?",
  "Send reset link": "மீட்டமைப்பு இணைப்பை அனுப்புக",
  "Sending…": "அனுப்புகிறது…",
  "Back to sign in": "உள்நுழைவுக்குத் திரும்புக",
  "Log out": "வெளியேறு",
  "Synced": "இணைப்பில் உள்ளது",
  "Offline": "இணையம் இல்லை",
  "Loading your workspace…": "உங்கள் பணியிடம் தயாராகிறது…",
  "Please enter a valid email address.": "சரியான மின்னஞ்சல் முகவரியை உள்ளிடவும்.",
  "Please enter your password.": "உங்கள் கடவுச்சொல்லை உள்ளிடவும்.",
  "Please enter your full name (at least 2 characters).": "உங்கள் முழுப் பெயரை உள்ளிடவும் (குறைந்தது 2 எழுத்துகள்).",
  "Password must be at least 8 characters long.": "கடவுச்சொல் குறைந்தது 8 எழுத்துகள் இருக்க வேண்டும்.",
  "Passwords do not match.": "கடவுச்சொற்கள் பொருந்தவில்லை.",
  "An account with this email already exists. Please sign in instead.": "இந்த மின்னஞ்சலில் ஏற்கனவே கணக்கு உள்ளது. தயவுசெய்து உள்நுழையவும்.",
  "New accounts must be approved and linked to a company by an administrator before accessing company data.": "நிறுவனத் தரவை அணுகும் முன் புதிய கணக்குகளை நிர்வாகி அங்கீகரித்து நிறுவனத்துடன் இணைக்க வேண்டும்.",
  "Account created successfully. Please verify your email if prompted, and contact your company administrator to link your account before signing in.": "கணக்கு வெற்றிகரமாக உருவாக்கப்பட்டது. மின்னஞ்சலைச் சரிபார்த்து, உள்நுழையும் முன் உங்கள் நிறுவன நிர்வாகியைத் தொடர்பு கொள்ளவும்.",
  "If an account exists for that email address, password reset instructions have been sent.": "இந்த மின்னஞ்சலில் கணக்கு இருந்தால், கடவுச்சொல் மீட்டமைப்பு வழிமுறைகள் அனுப்பப்பட்டுள்ளன.",
  "Enter your registered email address and we will send you instructions to reset your password.": "பதிவு செய்யப்பட்ட மின்னஞ்சலை உள்ளிடவும்; கடவுச்சொல்லை மீட்டமைக்க வழிமுறைகள் அனுப்பப்படும்.",
  "Unable to sign in. Please check your credentials and try again.": "உள்நுழைய முடியவில்லை. விவரங்களைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.",
  "Unable to sign in. Please try again.": "உள்நுழைய முடியவில்லை. மீண்டும் முயற்சிக்கவும்.",
  "Unable to create your account. Please try again.": "கணக்கை உருவாக்க முடியவில்லை. மீண்டும் முயற்சிக்கவும்.",
  "Unable to send reset instructions. Please try again.": "மீட்டமைப்பு வழிமுறைகளை அனுப்ப முடியவில்லை. மீண்டும் முயற்சிக்கவும்.",

  // Dashboard Stats & Cards
  "Welcome back": "வணக்கம்",
  "Company Administration": "நிறுவன நிர்வாகம்",
  "Total Collections": "மொத்த வசூல் தொகை",
  "Cash in Hand": "கையில் உள்ள ரொக்கம்",
  "Cash In Hand": "கையில் உள்ள ரொக்கம்",
  "UPI / Bank Balance": "UPI / வங்கிக் கணக்கு இருப்பு",
  "Active Chit Schemes": "செயலில் உள்ள சீட்டுகள்",
  "Active Chits": "செயலில் உள்ள சீட்டுகள்",
  "Outstanding Dues": "நிலுவையில் உள்ள தவணைகள்",
  "All Schemes Combined": "அனைத்து திட்டங்களின் மொத்தம்",
  "Quick Actions": "விரைவுச் செயல்கள்",
  "Active Schemes": "செயலில் உள்ள திட்டங்கள்",
  "Active Schemes Overview": "செயலில் உள்ள திட்டங்கள்",
  "Recent Financial Collections": "சமீபத்திய வசூல்கள்",
  "Recent Financial Transactions": "சமீபத்திய நிதிப் பரிவர்த்தனைகள்",
  "View All": "அனைத்தையும் காண்க",
  "View All Collections": "அனைத்து வசூல்களையும் காண்க",
  "Total Members": "மொத்த உறுப்பினர்கள்",
  "Active Subscribers": "செயலில் உள்ள சந்தாதாரர்கள்",
  "Gross Collected": "மொத்த வசூலான தொகை",
  "Daily Financial & Motivational Inspiration": "இன்றைய சேமிப்பு மற்றும் நிதிப் பொன்மொழி",
  "Share Quote to WhatsApp": "வாட்ஸ்அப்-ல் பகிர்க",
  "Quote opened in WhatsApp!": "பொன்மொழி வாட்ஸ்அப்-ல் பகிரப்பட்டது!",
  "Dashboard Filters:": "முகப்பு வடிகட்டிகள்:",
  "All Chit Schemes": "அனைத்து சீட்டுத் திட்டங்கள்",
  "All Time": "அனைத்துக் காலமும்",
  "This Month": "இந்த மாதம்",
  "Today": "இன்று",
  "Contact Ledger": "சந்தாதாரர் பேரேடு",
  "Unified multi-chit payments": "ஒருங்கிணைந்த பல-சீட்டு கட்டணங்கள்",
  "Direct bank settlements": "நேரடி வங்கி வரவுகள்",
  "All schemes on schedule": "அனைத்து திட்டங்களும் சரியான அட்டவணையில் உள்ளன",
  "No Chit Schemes Created Yet": "சீட்டுத் திட்டங்கள் எதுவும் உருவாக்கப்படவில்லை",
  "Create Your First Chit Scheme": "உங்கள் முதல் சீட்டுத் திட்டத்தை உருவாக்கவும்",
  "Create Your First Scheme": "முதல் திட்டத்தை உருவாக்கவும்",
  "No payments recorded yet. Financial transactions appear here only when explicitly collected.": "இதுவரை எந்தக் கட்டணமும் பதிவு செய்யப்படவில்லை. வசூலிக்கப்படும் போது நிதிப் பரிவர்த்தனைகள் இங்கு தோன்றும்.",
  "Click any scheme to open its dedicated workspace": "திட்டத்தின் பிரத்யேகப் பக்கத்தைத் திறக்க அதன் மீது சொடுக்கவும்",
  "Real-time ledger audit trail with Cash/UPI verification": "ரொக்கம் மற்றும் UPI சரிபார்ப்புடன் நேரலை பேரேட்டு தணிக்கை பதிவு",
  "All Chit Schemes & Groups": "அனைத்து சீட்டுத் திட்டங்கள் & குழுக்கள்",
  "No Chit Schemes Found": "சீட்டுத் திட்டங்கள் எதுவும் இல்லை",

  // Common Table Headers
  "Receipt #": "ரசீது எண்",
  "Receipt No": "ரசீது எண்",
  "Date": "தேதி",
  "Subscriber": "சந்தாதாரர்",
  "Subscriber Contact": "சந்தாதாரர் பெயர் & எண்",
  "Subscriber Name": "சந்தாதாரர் பெயர்",
  "Scheme": "சீட்டுத் திட்டம்",
  "Scheme Name": "திட்டத்தின் பெயர்",
  "Scheme Code": "திட்டக் குறியீடு",
  "Monthly Due": "மாதத் தவணை",
  "Installment": "மாதத் தவணை",
  "Inst #": "தவணை #",
  "Installment #": "தவணை எண்",
  "Month": "மாதம்",
  "Duration": "கால அளவு",
  "Total Value": "மொத்த மதிப்பு",
  "Total Pool": "மொத்த நிதித் தொகை",
  "Total Pot Pool": "மொத்த நிதித் தொகை",
  "Total Pot": "மொத்த நிதி",
  "Seats Filled": "நிரப்பப்பட்ட இருக்கைகள்",
  "Seats": "இருக்கைகள்",
  "Capacity": "கொள்ளளவு",
  "Seat #": "இருக்கை எண்",
  "Status": "நிலை",
  "Actions": "செயல்கள்",
  "Action": "செயல்",
  "Method": "செலுத்தும் முறை",
  "Transaction Mode": "செலுத்தும் முறை",
  "Payment Mode": "செலுத்தும் முறை",
  "Amount": "தொகை",
  "Amount Paid": "செலுத்தப்பட்ட தொகை",
  "Amount Actually Paid": "செலுத்தப்பட்ட தொகை",
  "Balance": "மீதி நிலுவை",
  "Remaining Balance": "மீதமுள்ள நிலுவைத் தொகை",
  "Net Balance": "நிகர நிலுவை",
  "Due Date": "செலுத்த வேண்டிய தேதி",
  "Due Day": "தவணைத் தேதி",
  "Chit Shuffling Date": "சீட்டுக் குலுக்கல் தேதி",
  "Shuffling Date": "குலுக்கல் தேதி",
  "Reference / Notes": "குறிப்பு / பரிவர்த்தனை எண்",
  "Reference ID": "பரிவர்த்தனை எண்",
  "Notes": "குறிப்புகள்",
  "Running Total": "மொத்தக் கூட்டுத் தொகை",
  "Round": "சுற்று / மாதம்",
  "Winner Contact": "வெற்றியாளர் பெயர்",
  "Mobile Number": "அலைபேசி எண்",
  "WhatsApp Notification": "வாட்ஸ்அப் அறிவிப்பு",
  "Winner Notified": "வெற்றியாளருக்கு அறிவிக்கப்பட்டது",
  "Monthly / Seat": "மாதத் தவணை",

  // Statuses
  "Paid": "முழுமையாகச் செலுத்தப்பட்டது",
  "Unpaid": "செலுத்தப்படவில்லை",
  "Partially Paid": "பகுதித் தொகை செலுத்தப்பட்டது",
  "Partial": "பகுதித் தொகை",
  "Pending": "நிலுவையில் உள்ளது",
  "Active": "செயலில் உள்ளது",
  "Active Only": "செயலில் உள்ளவை",
  "Completed": "முடிவுற்றது",
  "Completed / Matured": "முடிவுற்றவை",
  "Draft": "வரைவு",
  "Drafts": "வரைவுகள்",
  "Reversed": "செயல்தவிர்க்கப்பட்டது",
  "Eligible": "தகுதியுடையவர்",
  "Verified": "சரிபார்க்கப்பட்டது",
  "Overdue": "தவணை தவறியது",
  "Opened": "திறக்கப்பட்டது",
  "Delivered": "சென்றடைந்தது",
  "Accepted": "ஏற்றுக்கொள்ளப்பட்டது",
  "Failed": "தோல்வி",
  "Not Sent": "அனுப்பப்படவில்லை",

  // Buttons & Actions
  "Record Payment": "கட்டணம் பதிவு செய்க",
  "Mark Paid": "கட்டணம் செலுத்து",
  "Pay": "செலுத்துக",
  "+ Pay": "+ தவணை",
  "+ Top Up": "+ மீதி செலுத்துக",
  "Top Up": "மீதி செலுத்துக",
  "Receipt": "ரசீது",
  "View Receipt": "ரசீது காண்க",
  "Print Receipt": "ரசீதை அச்சிடுக",
  "Print / View Receipt": "ரசீதை அச்சிடுக / காண்க",
  "Share Receipt": "ரசீதை வாட்ஸ்அப்பில் பகிர்க",
  "Share Receipt to WhatsApp": "ரசீதை வாட்ஸ்அப்பில் பகிர்க",
  "Share WhatsApp": "வாட்ஸ்அப்பில் பகிர்க",
  "Share WA": "வாட்ஸ்அப் பகிர்வு",
  "Resend WA": "மீண்டும் வாட்ஸ்அப்",
  "Undo": "செயல்தவிர்",
  "Redo": "மீண்டும் செய்",
  "Edit": "திருத்துக",
  "Edit Payment": "கட்டணம் திருத்துக",
  "Undo Payment": "கட்டணம் செயல்தவிர்",
  "Undo Seat": "இருக்கை ஒதுக்கீட்டை ரத்து செய்",
  "Save": "சேமிக்க",
  "Save Changes": "மாற்றங்களைச் சேமி",
  "Cancel": "ரத்து செய்",
  "Confirm": "உறுதிப்படுத்துக",
  "Close": "மூடுக",
  "Search": "தேடுக",
  "Filter": "வடிகட்டுக",
  "Export": "ஏற்றுமதி செய்க",
  "Download": "பதிவிறக்குக",
  "Download PDF": "PDF பதிவிறக்கு",
  "Print": "அச்சிடுக",
  "Print Register": "பதிவேட்டை அச்சிடுக",
  "Delete": "நீக்குக",
  "Remove": "நீக்குக",
  "Add Member": "உறுப்பினரைச் சேர்க்க",
  "Enroll Member": "உறுப்பினரைச் சேர்க்க",
  "Assign Seat": "இருக்கை ஒதுக்கீடு",
  "Open WhatsApp": "வாட்ஸ்அப் திறக்க",
  "Send Reminder": "நினைவூட்டல் அனுப்புக",
  "Select All": "அனைத்தையும் தேர்ந்தெடு",
  "Deselect All": "அனைத்தையும் நீக்கு",
  "Send to Selected": "தேர்ந்தெடுத்தவருக்கு அனுப்புக",
  "Send to Everyone": "அனைவருக்கும் அனுப்புக",
  "Back to all chits": "அனைத்து சீட்டுகளுக்கும் பின்செல்",
  "Overview": "கண்ணோட்டம்",
  "Members": "உறுப்பினர்கள்",
  "Schedule & Maturity": "அட்டவணை & முதிர்வு",

  // Chit Shuffling & Winners
  "Chit Shuffle": "சீட்டுக் குலுக்கல்",
  "Chit Shuffled": "குலுக்கல் முடிந்தது",
  "Shuffled": "குலுக்கல் முடிந்தது",
  "Winner": "வெற்றியாளர்",
  "Mark as Winner": "வெற்றியாளராகப் பதிவு செய்",
  "Mark Chit Shuffling Winner": "சீட்டுக் குலுக்கல் வெற்றியாளர் பதிவு",
  "Mark as Chit Shuffled": "குலுக்கல் முடித்தவராகப் பதிவு செய்",
  "Monthly Chit Shuffling Winners Register": "மாதாந்திர சீட்டுக் குலுக்கல் வெற்றியாளர்கள் பதிவேடு",
  "Undo Winner Mark": "வெற்றியாளர் பதிவைச் செயல்தவிர்",
  "Undo / Remove Winner Mark": "வெற்றியாளர் பதிவைச் செயல்தவிர்",
  "Direct WhatsApp Share": "நேரடி வாட்ஸ்அப் பகிர்வு",
  "Direct WhatsApp Link": "வாட்ஸ்அப் இணைப்பு",
  "Mark as Chit Shuffled & Notify WhatsApp": "குலுக்கல் வெற்றியாளராகப் பதிவு செய்து வாட்ஸ்அப்பில் அறிவிக்க",
  "Update Mark Only": "பதிவை மட்டும் புதுப்பிக்க",

  // Payment Recording Modal
  "Mark Monthly Chit Payment": "சீட்டு மாதாந்திர தவணை பதிவு செய்தல்",
  "Edit & Redo Payment": "கட்டணத்தை திருத்தி மீண்டும் பதிவு செய்தல்",
  "Chit Scheme *": "சீட்டுத் திட்டம் *",
  "Subscriber Member *": "சந்தாதாரர் உறுப்பினர் *",
  "No members enrolled in this chit": "இந்த சீட்டில் உறுப்பினர்கள் யாரும் சேர்க்கப்படவில்லை",
  "Current Month Due Breakdown": "இந்த மாதத் தவணை விவரம்",
  "Current Month Due": "இந்த மாதத் தவணை",
  "Base Due Amount": "அடிப்படைத் தவணைத் தொகை",
  "Previous Carried Balance": "முந்தைய நிலுவை / முன்பணம்",
  "Total Adjusted Due to Collect": "வசூலிக்க வேண்டிய மொத்தத் தொகை",
  "Actual Amount Received *": "பெறப்பட்ட தொகை *",
  "Quick Fill Amount": "விரைவுத் தொகை உள்ளீடு",
  "Payment Method *": "செலுத்தும் முறை *",
  "Bank Account *": "வங்கிக் கணக்கு *",
  "Select Bank Account *": "வங்கிக் கணக்கைத் தேர்ந்தெடுக்கவும் *",
  "Installment Number": "தவணை மாதம்",
  "Transaction Date *": "பரிவர்த்தனை தேதி *",
  "Reference ID / Transaction Ref": "பரிவர்த்தனை எண் / குறிப்பு",
  "Collector Notes / Remarks": "வசூலிப்பாளர் குறிப்புரை",
  "Confirm & Issue Receipt": "உறுதி செய்து ரசீது வழங்குக",
  "Update & Redo Payment": "திருத்தி மீண்டும் பதிவு செய்க",
  "Undo This Payment": "இந்தக் கட்டணத்தை செயல்தவிர்",
  "Cash": "ரொக்கம்",
  "UPI": "UPI",
  "Bank Transfer": "வங்கிப் பரிமாற்றம்",
  "Net Banking": "நெட் பேங்கிங்",
  "Please select a chit scheme.": "தயவுசெய்து ஒரு சீட்டுத் திட்டத்தைத் தேர்ந்தெடுக்கவும்.",
  "Please select an enrolled subscriber member.": "தயவுசெய்து பதிவு செய்த உறுப்பினரைத் தேர்ந்தெடுக்கவும்.",
  "Please enter a valid payment amount greater than zero.": "பூஜ்ஜியத்தை விட அதிகமான சரியான தொகையை உள்ளிடவும்.",
  "Bank Account selection is mandatory for UPI payments. Please choose an account.": "UPI கட்டணங்களுக்கு வங்கிக் கணக்கைத் தேர்ந்தெடுப்பது கட்டாயமாகும்.",

  // Reversal Modal
  "Authorize Financial Reversal": "பரிவர்த்தனையை செயல்தவிர்த்தல் / ரத்து செய்தல்",
  "Undo / Reverse Transaction": "பரிவர்த்தனையை செயல்தவிர் / மாற்று",
  "Undo / Reverse Mistaken Transaction": "தவறான பதிவைச் செயல்தவிர்த்தல் / ரத்து செய்தல்",
  "Amount to Nullify:": "ரத்து செய்யப்படும் தொகை:",
  "Amount to Reverse:": "ரத்து செய்யப்படும் தொகை:",
  "Mandatory Audit Reason *": "செயல்தவிர்ப்பதற்கான காரணம் *",
  "Reason for Correction / Undo *": "செயல்தவிர்ப்பதற்கான காரணம் *",
  "Reason / Mistake Note": "காரணம் (விரைவுத் தேர்வு)",
  "Confirm Reversal": "செயல்தவிர்ப்பை உறுதிப்படுத்துக",
  "Confirm Undo & Recalculate": "செயல்தவிர் & மீண்டும் கணக்கிடு",
  "Edit & Redo Instead": "இதனைத் திருத்தி மீண்டும் செய்க",
  "Edit Instead": "மாற்றி அமை (திருத்து)",
  "Wrong member selected": "தவறான சந்தாதாரருக்கு பதிவு செய்யப்பட்டது",
  "Wrong amount entered": "தவறான தொகை உள்ளிடப்பட்டது",
  "Duplicate entry": "இருமுறை பதிவு செய்யப்பட்டது",
  "Wrong bank account selected": "தவறான வங்கி தேர்வு",

  // Member Ledger Modal & Details
  "Monthly Due Schedule": "மாதாந்திர தவணை அட்டவணை",
  "Itemized Collection Receipts Register": "வசூல் ரசீதுகளின் முழுப் பதிவேடு",
  "Itemized Receipts Register": "வசூல் ரசீதுகளின் முழுப் பதிவேடு",
  "Subscriber Ledger": "சந்தாதாரர் பேரேடு",
  "Base Due": "அடிப்படைத் தவணை",
  "Carried Balance": "முந்தைய நிலுவை",
  "Total Adjusted Due": "மொத்தத் தவணை",
  "Payment Mode & Bank": "செலுத்தும் முறை & வங்கி",
  "Remaining Net Balance": "மீதமுள்ள நிலுவைத் தொகை",
  "Total Expected Contribution": "மொத்த சேமிப்புத் தொகை",
  "Total Net Paid to Date": "இதுவரை செலுத்திய மொத்தத் தொகை",
  "Current Outstanding Balance": "தற்போதைய நிலுவைத் தொகை",
  "Excess Credit Available": "முன்பணமாக உள்ள தொகை",
  "Total Chit Pool": "மொத்த சீட்டு நிதித் தொகை",
  "Actual Collections Received": "பெறப்பட்ட மொத்த வசூல்",
  "Outstanding Balance": "நிலுவையில் உள்ள தொகை",
  "Scheme Progress": "திட்ட முன்னேற்றம்",
  "Scheduled future collections": "எதிர்காலத்தில் வசூலிக்கப்பட வேண்டியவை",
  "Overall Collection Milestone": "ஒட்டுமொத்த வசூல் இலக்கு",
  "Scheme Rules & Agreement Terms": "திட்ட விதிகள் மற்றும் ஒப்பந்த நிபந்தனைகள்",
  "Foreman Notes & Operating Guidelines": "நிர்வாகக் குறிப்புகள் மற்றும் வழிகாட்டுதல்கள்",
  "Enrolled Subscribers & Payment Status": "பதிவு செய்த சந்தாதாரர்கள் மற்றும் தவணை நிலை",

  // Master Ledger & Collections Views
  "Master Financial Payment Register": "முதன்மை நிதி வசூல் பதிவேடு",
  "Contacts Ledger": "சந்தாதாரர் வாரியான பேரேடு",
  "Contact-Wise Ledger": "சந்தாதாரர் வாரியான பேரேடு",
  "All Transactions Register": "அனைத்து பரிவர்த்தனைகள் பதிவேடு",
  "Payment History": "கட்டண வரலாறு",
  "All Transactions": "அனைத்து பரிவர்த்தனைகள்",
  "Subscription Collections Register": "சந்தா வசூல் பதிவேடு",
  "Complete audit register of all member installment receipts and payment allocations": "அனைத்து உறுப்பினர் தவணை ரசீதுகள் மற்றும் கட்டண ஒதுக்கீடுகளின் முழுமையான தணிக்கைப் பதிவேடு",
  "Due Balance": "நிலுவைத் தவணை",
  "Remaining scheduled installments": "மீதமுள்ள திட்டமிட்ட தவணைகள்",
  "UPI / Bank Mode": "UPI / வங்கி முறை",
  "All Schemes": "அனைத்து திட்டங்கள்",
  "All Payment Methods": "அனைத்து செலுத்தும் முறைகள்",
  "All Methods (Cash & UPI)": "அனைத்து முறைகள் (ரொக்கம் & UPI)",
  "Cash Only": "ரொக்கம் மட்டும்",
  "UPI Only": "UPI மட்டும்",
  "All Members": "அனைத்து உறுப்பினர்கள்",
  "With Active Chits": "செயலில் உள்ள சீட்டுகள் மட்டும்",
  "With Due Balance": "நிலுவைத் தொகை உள்ளவர்கள்",
  "No contacts match the current search filter.": "தேடல் முடிவுகளுக்கு எந்த சந்தாதாரரும் பொருந்தவில்லை.",
  "No financial transactions recorded yet.": "இதுவரை எந்தப் பரிவர்த்தனைகளும் பதிவு செய்யப்படவில்லை.",

  // Cashbook & Reminders & Settings
  "Company Cashbook & Flow Register": "ரொக்கப் புத்தகம் மற்றும் பணப்புழக்கப் பதிவேடு",
  "Cash Flow & Running Ledger": "பணப்புழக்கம் மற்றும் நடப்புப் பேரேடு",
  "Real-time tracking of cash in hand and UPI bank balances across all chits": "அனைத்து சீட்டுகளின் கையில் உள்ள ரொக்கம் மற்றும் UPI வங்கி நிலுவைகளின் நேரலை கண்காணிப்பு",
  "Add Entry": "புதிய பதிவு சேர்க்க",
  "Add Cashbook Entry": "ரொக்கப் புத்தகப் பதிவு சேர்க்க",
  "Income": "வரவு",
  "Expense": "செலவு",
  "Payout": "பட்டுவாடா",
  "Net Liquid Balance": "நிகர திரவ இருப்பு",
  "Money In": "வரவுத் தொகை",
  "Money Out": "செலவுத் தொகை",
  "Party": "நபரின் பெயர்",
  "Entry Type": "பதிவு வகை",
  "Net Bal": "நிகர இருப்பு",
  "Cash Bal": "ரொக்க இருப்பு",
  "UPI Bal": "UPI இருப்பு",
  "WhatsApp Reminders Hub": "வாட்ஸ்அப் நினைவூட்டல் மையம்",
  "Dispatch individual customized WhatsApp due notifications and track delivery logs": "தனிப்பயனாக்கப்பட்ட வாட்ஸ்அப் தவணை நினைவூட்டல்களை அனுப்பி நிலவரத்தைக் கண்காணிக்கவும்",
  "Send Due Reminder": "தவணை நினைவூட்டல் அனுப்புக",
  "Templates": "செய்தி வார்ப்புருக்கள்",
  "Delivery History": "அனுப்பப்பட்ட வரலாறு",
  "Backend Settings": "வாட்ஸ்அப் அமைப்புகள்",
  "Select All Recipients": "அனைத்து பெறுநர்களையும் தேர்ந்தெடு",
  "Notifications": "அறிவிப்புகள்",
  "Mark all as read": "அனைத்தையும் படித்ததாகக் குறி",
  "No unread notifications": "புதிய அறிவிப்புகள் ஏதுமில்லை",
  "System Settings & Master Configuration": "கணினி அமைப்புகள் & முதன்மை உள்ளமைவு",
  "Company Profile": "நிறுவன விவரங்கள்",
  "Team & User Permissions": "குழு மற்றும் பயனர் அனுமதிகள்",
  "Audit Trail Log": "தணிக்கை பதிவு வரலாறு",
  "Database Backup & Export": "தரவுத்தள காப்பு & ஏற்றுமதி",
  "Export JSON Backup": "JSON காப்புப் பதிவிறக்கு",
  "Download JSON Backup": "JSON காப்புப் பதிவிறக்கு",
  "Clear All Data & Reset": "அனைத்து தரவுகளையும் நீக்குக",
  "Company Name *": "நிறுவனத்தின் பெயர் *",
  "Registration Number": "பதிவு எண்",
  "Official Phone Number *": "அலுவலகத் தொலைபேசி எண் *",
  "Official Email Address *": "அலுவலக மின்னஞ்சல் முகவரி *",
  "Physical Address": "நிறுவன முகவரி",
  "Receipt Number Prefix": "ரசீது எண் முன்னொட்டு",
  "Save Company Profile": "நிறுவன விவரங்களைச் சேமிக்க",
  "Company profile updated successfully!": "நிறுவன விவரங்கள் வெற்றிகரமாக சேமிக்கப்பட்டன!",
  "Add New Team Member": "புதிய உறுப்பினரைச் சேர்க்க",
  "Email Address": "மின்னஞ்சல் முகவரி",
  "Role": "பொறுப்பு",
  "Add User": "பயனரைச் சேர்க்க",

  // Wizard Steps
  "Step 1: Scheme Details": "படி 1: திட்ட விவரங்கள்",
  "Step 2: Add Members": "படி 2: உறுப்பினர்களைச் சேர்த்தல்",
  "Step 3: Review Members List": "படி 3: உறுப்பினர்கள் சரிபார்ப்பு",
  "Step 4: Confirm & Launch": "படி 4: உறுதி செய்து தொடங்குதல்",
  "Create New Chit Scheme": "புதிய சீட்டுத் திட்டம் உருவாக்குதல்",
  "Scheme Name *": "திட்டத்தின் பெயர் *",
  "Monthly Installment Amount *": "மாதாந்திர தவணைத் தொகை *",
  "Duration (Months) *": "கால அளவு (மாதங்கள்) *",
  "Total Seats (Subscribers) *": "மொத்த இருக்கைகள் (சந்தாதாரர்கள்) *",
  "Start Date *": "தொடங்கும் தேதி *",
  "Payment Due Day of Month *": "மாதாந்திர தவணை தேதி *",
  "Chit Shuffling Date (Day of Month)": "சீட்டுக் குலுக்கல் தேதி",
  "Next Step: Add Members": "அடுத்த படி: உறுப்பினர்களைச் சேர்க்க",
  "Back": "பின்செல்",
  "Next": "அடுத்து",
  "Launch Scheme": "திட்டத்தை உருவாக்குக",

  // Receipt Modal
  "Payment Receipt": "கட்டண ரசீது",
  "PAYMENT RECEIPT": "கட்டண ரசீது",
  "SRI KARPAGAM SMALL SAVINGS MANAGEMENT SYSTEM": "ஸ்ரீ கற்பகம் சிறுசேமிப்புத் திட்ட மேலாண்மை அமைப்பு",
  "OFFICIAL CHIT INSTALLMENT RECEIPT": "அதிகாரப்பூர்வ சீட்டுத் தவணை ரசீது",
  "Received From": "பெறப்பட்டவர்",
  "Amount in Words": "தொகை எழுத்தால்",
  "Authorized Signatory": "அங்கீகரிக்கப்பட்ட கையொப்பம்",
  "Member Signatory": "சந்தாதாரர் கையொப்பம்",
  "Official Receipt Copy": "அதிகாரப்பூர்வ ரசீது நகல்",
  "Receipt Generated At": "ரசீது உருவாக்கப்பட்ட நேரம்",

  // Placeholders
  "Search scheme, subscriber, phone, receipt #...": "தேடுக: திட்டம், சந்தாதாரர், போன் எண், ரசீது...",
  "Search by scheme name or code...": "திட்டத்தின் பெயர் அல்லது குறியீடு மூலம் தேடுக...",
  "Search contact by name or phone...": "பெயர் அல்லது தொலைபேசி எண் மூலம் தேடுக...",
  "Search contact name, phone, chit code, receipt no...": "பெயர், எண், திட்டக் குறியீடு, ரசீது எண் மூலம் தேடுக...",
  "Search by receipt #, subscriber name, UPI reference...": "ரசீது எண், சந்தாதாரர் பெயர், UPI எண் மூலம் தேடுக...",
  "Search by party name, receipt number, reference...": "பெயர், ரசீது எண், குறிப்பு மூலம் தேடுக...",
  "Search by subscriber name or phone...": "சந்தாதாரர் பெயர் அல்லது எண் மூலம் தேடுக...",
  "Search in ledger...": "பேரேட்டில் தேடுக...",
  "Enter search term...": "தேடல் சொல்லை உள்ளிடவும்...",
  "Optional transaction reference or note...": "பரிவர்த்தனை எண் அல்லது குறிப்பு...",
};

// DYNAMIC REGEX PATTERNS FOR SEAMLESS REAL-TIME TRANSLATION
export const DYNAMIC_PATTERNS: Array<{ regex: RegExp; replace: (...args: any[]) => string }> = [
  { regex: /^All\s*\(\s*(\d+)\s*\)$/i, replace: (_, n) => `அனைத்தும் (${n})` },
  { regex: /^Unpaid\s*\(\s*(\d+)\s*\)$/i, replace: (_, n) => `செலுத்தப்படாதவை (${n})` },
  { regex: /^Partial\s*\(\s*(\d+)\s*\)$/i, replace: (_, n) => `பகுதித் தொகை (${n})` },
  { regex: /^Paid\s*\(\s*(\d+)\s*\)$/i, replace: (_, n) => `செலுத்தப்பட்டவை (${n})` },
  { regex: /^Paid\s*\(\s*(₹[\d,]+)\s*\)$/i, replace: (_, amt) => `செலுத்தப்பட்டது (${amt})` },
  { regex: /^Select All\s*\(\s*(\d+)\s*\)$/i, replace: (_, n) => `அனைத்தையும் தேர்ந்தெடு (${n})` },
  { regex: /^Send to Selected\s*\(\s*(\d+)\s*\)$/i, replace: (_, n) => `தேர்ந்தெடுத்தவருக்கு அனுப்புக (${n})` },
  { regex: /^Send to Everyone\s*\(\s*(\d+)\s*\)$/i, replace: (_, n) => `அனைவருக்கும் அனுப்புக (${n})` },
  { regex: /^(\d+)\s+of\s+(\d+)\s+selected$/i, replace: (_, a, b) => `${a} / ${b} தேர்ந்தெடுக்கப்பட்டது` },
  { regex: /^(\d+)\s+of\s+(\d+)\s+seats filled$/i, replace: (_, a, b) => `${a} / ${b} இருக்கைகள் நிரம்பின` },
  { regex: /^(\d+)\s+of\s+(\d+)\s+monthly shuffling rounds completed$/i, replace: (_, a, b) => `${a} / ${b} மாதாந்திர குலுக்கல்கள் முடிந்தது` },
  { regex: /^Month\s*#?(\d+)\s+Winner$/i, replace: (_, n) => `மாதம் #${n} வெற்றியாளர்` },
  { regex: /^Month\s*#?(\d+)$/i, replace: (_, n) => `மாதம் #${n}` },
  { regex: /^Month\s*(\d+)\s*\/\s*(\d+)$/i, replace: (_, a, b) => `மாதம் ${a} / ${b}` },
  { regex: /^(\d+)\s+months to planned maturity$/i, replace: (_, n) => `முதிர்வடைய இன்னும் ${n} மாதங்கள்` },
  { regex: /^(\d+)\s+seats\s*×\s*(₹[\d,]+)\/mo$/i, replace: (_, seats, amt) => `${seats} இருக்கைகள் × ${amt}/மாதம்` },
  { regex: /^Cash:\s*(₹[\d,]+)\s*•\s*UPI:\s*(₹[\d,]+)$/i, replace: (_, c, u) => `ரொக்கம்: ${c} • UPI: ${u}` },
  { regex: /^Cash:\s*(₹[\d,]+)$/i, replace: (_, c) => `ரொக்கம்: ${c}` },
  { regex: /^UPI:\s*(₹[\d,]+)$/i, replace: (_, u) => `UPI: ${u}` },
  { regex: /^Showing\s+(\d+)\s+receipts$/i, replace: (_, n) => `${n} ரசீதுகள் காட்டப்படுகின்றன` },
  { regex: /^Active Total:\s*(₹[\d,]+)$/i, replace: (_, a) => `நடப்பு வசூல்: ${a}` },
  { regex: /^Filtered Total:\s*(₹[\d,]+)$/i, replace: (_, a) => `வடிகட்டப்பட்ட மொத்தம்: ${a}` },
  { regex: /^Members\s*\(\s*(\d+\/\d+)\s*\)$/i, replace: (_, s) => `உறுப்பினர்கள் (${s})` },
  { regex: /^Collections\s*\(\s*(\d+)\s*\)$/i, replace: (_, s) => `வசூல் (${s})` },
  { regex: /^Enrolled Subscribers & Payment Status\s*\((.*)\)$/i, replace: (_, s) => `சந்தாதாரர்கள் & தவணை நிலை (${s})` },
  { regex: /^Collections Register for\s+(.*)$/i, replace: (_, s) => `${s} வசூல் பதிவேடு` },
  { regex: /^Due on\s+(\d+)(?:st|nd|rd|th)$/i, replace: (_, d) => `மாதம் ${d}-ஆம் தேதி` },
  { regex: /^Due\s+(\d+)(?:st|nd|rd|th)\s+of month$/i, replace: (_, d) => `மாதம் ${d}-ஆம் தேதி` },
  { regex: /^Due on\s+(.*)$/i, replace: (_, d) => `தவணைத் தேதி: ${d}` },
  { regex: /^Shuffling:\s*(.*)$/i, replace: (_, d) => `குலுக்கல் தேதி: ${d}` },
  { regex: /^Started\s*(.*?)\s*•\s*Maturity\s*(.*?)\s*•\s*(\d+)\s*Months\s*•\s*Due on\s*(.*)$/i, replace: (_, s, m, mo, d) => `தொடங்கியது ${s} • முதிர்வு ${m} • ${mo} மாதங்கள் • தவணை ${d}` },
  { regex: /^(\d+)\s+Months$/i, replace: (_, n) => `${n} மாதங்கள்` },
  { regex: /^(\d+)\s+schemes nearing maturity$/i, replace: (_, n) => `${n} திட்டங்கள் விரைவில் முதிர்வடைகின்றன` },
  { regex: /^(\d+)\s+contacts in chits$/i, replace: (_, n) => `${n} உறுப்பினர்கள் சீட்டுகளில் உள்ளனர்` },
  { regex: /^\/\s*(\d+)\s+total$/i, replace: (_, n) => `/ ${n} மொத்தம்` },
  { regex: /^Seat\s*#(\d+)$/i, replace: (_, n) => `இருக்கை #${n}` },
  { regex: /^#(\d+)$/i, replace: (_, n) => `#${n}` },
];

const REVERSE_PHRASE_DICTIONARY = Object.entries(PHRASE_DICTIONARY).reduce<Record<string, string>>(
  (translations, [english, tamil]) => {
    if (!translations[tamil]) translations[tamil] = english;
    return translations;
  },
  {}
);
Object.entries(TRANSLATIONS.ta).forEach(([key, tamil]) => {
  const english = TRANSLATIONS.en[key];
  if (english && !REVERSE_PHRASE_DICTIONARY[tamil]) {
    REVERSE_PHRASE_DICTIONARY[tamil] = english;
  }
});
REVERSE_PHRASE_DICTIONARY['குலுக்கல் வெற்றியாளர்'] = 'Winner';

const REVERSE_DYNAMIC_PATTERNS: Array<{ regex: RegExp; replace: (...args: string[]) => string }> = [
  { regex: /^அனைத்தும்\s*\(\s*(\d+)\s*\)$/i, replace: (_, count) => `All (${count})` },
  { regex: /^செலுத்தப்படாதவை\s*\(\s*(\d+)\s*\)$/i, replace: (_, count) => `Unpaid (${count})` },
  { regex: /^பகுதித் தொகை\s*\(\s*(\d+)\s*\)$/i, replace: (_, count) => `Partial (${count})` },
  { regex: /^செலுத்தப்பட்டவை\s*\(\s*(\d+)\s*\)$/i, replace: (_, count) => `Paid (${count})` },
  { regex: /^செலுத்தப்பட்டது\s*\((₹[\d,]+)\)$/i, replace: (_, amount) => `Paid (${amount})` },
  { regex: /^அனைத்தையும் தேர்ந்தெடு\s*\(\s*(\d+)\s*\)$/i, replace: (_, count) => `Select All (${count})` },
  { regex: /^தேர்ந்தெடுத்தவருக்கு அனுப்புக\s*\(\s*(\d+)\s*\)$/i, replace: (_, count) => `Send to Selected (${count})` },
  { regex: /^அனைவருக்கும் அனுப்புக\s*\(\s*(\d+)\s*\)$/i, replace: (_, count) => `Send to Everyone (${count})` },
  { regex: /^உறுப்பினர்கள்\s*\((\d+\/\d+)\)$/i, replace: (_, count) => `Members (${count})` },
  { regex: /^வசூல்\s*\((\d+)\)$/i, replace: (_, count) => `Collections (${count})` },
  { regex: /^மாதம்\s*#?(\d+)\s+வெற்றியாளர்$/i, replace: (_, month) => `Month #${month} Winner` },
  { regex: /^மாதம்\s*#?(\d+)$/i, replace: (_, month) => `Month #${month}` },
  { regex: /^மாதம்\s*(\d+)\s*\/\s*(\d+)$/i, replace: (_, month, duration) => `Month ${month} / ${duration}` },
  { regex: /^(\d+)\s*\/\s*(\d+)\s*இருக்கைகள் நிரம்பின$/i, replace: (_, filled, total) => `${filled} of ${total} seats filled` },
  { regex: /^(\d+)\s*\/\s*(\d+)\s*மாதாந்திர குலுக்கல்கள் முடிந்தது$/i, replace: (_, completed, total) => `${completed} of ${total} monthly shuffling rounds completed` },
  { regex: /^முதிர்வடைய இன்னும்\s+(\d+)\s+மாதங்கள்$/i, replace: (_, count) => `${count} months to planned maturity` },
  { regex: /^(\d+)\s+இருக்கைகள்\s*×\s*(₹[\d,]+)\/மாதம்$/i, replace: (_, seats, amount) => `${seats} seats × ${amount}/mo` },
  { regex: /^ரொக்கம்:\s*(₹[\d,]+)\s*•\s*UPI:\s*(₹[\d,]+)$/i, replace: (_, cash, upi) => `Cash: ${cash} • UPI: ${upi}` },
  { regex: /^ரொக்கம்:\s*(₹[\d,]+)$/i, replace: (_, amount) => `Cash: ${amount}` },
  { regex: /^UPI:\s*(₹[\d,]+)$/i, replace: (_, amount) => `UPI: ${amount}` },
  { regex: /^(\d+)\s+ரசீதுகள் காட்டப்படுகின்றன$/i, replace: (_, count) => `Showing ${count} receipts` },
  { regex: /^நடப்பு வசூல்:\s*(₹[\d,]+)$/i, replace: (_, amount) => `Active Total: ${amount}` },
  { regex: /^வடிகட்டப்பட்ட மொத்தம்:\s*(₹[\d,]+)$/i, replace: (_, amount) => `Filtered Total: ${amount}` },
  { regex: /^(\d+)\s+திட்டங்கள் விரைவில் முதிர்வடைகின்றன$/i, replace: (_, count) => `${count} schemes nearing maturity` },
  { regex: /^(\d+)\s+உறுப்பினர்கள் சீட்டுகளில் உள்ளனர்$/i, replace: (_, count) => `${count} contacts in chits` },
  { regex: /^வணக்கம்,\s*(.+)$/i, replace: (_, name) => `Welcome back, ${name}` },
  { regex: /^(\d+)\s*\/\s*(\d+)\s*தேர்ந்தெடுக்கப்பட்டது$/i, replace: (_, selected, total) => `${selected} of ${total} selected` },
  { regex: /^தொடங்கியது\s*(.*?)\s*•\s*முதிர்வு\s*(.*?)\s*•\s*(\d+)\s*மாதங்கள்\s*•\s*தவணை\s*(.*)$/i, replace: (_, start, maturity, months, due) => `Started ${start} • Maturity ${maturity} • ${months} Months • Due on ${due}` },
  { regex: /^மாதம்\s*(\d+)-ஆம் தேதி$/i, replace: (_, day) => {
    const number = Number(day);
    const suffix = number % 100 >= 11 && number % 100 <= 13
      ? 'th'
      : number % 10 === 1
      ? 'st'
      : number % 10 === 2
      ? 'nd'
      : number % 10 === 3
      ? 'rd'
      : 'th';
    return `Due on ${number}${suffix}`;
  } },
];

export const translateText = (text: string, language: SupportedLanguage): string => {
  const trimmed = text.trim();
  if (!trimmed) return text;

  const dictionary = language === 'ta' ? PHRASE_DICTIONARY : REVERSE_PHRASE_DICTIONARY;
  const exactTranslation = dictionary[trimmed];
  if (exactTranslation) return text.replace(trimmed, exactTranslation);

  const patterns = language === 'ta' ? DYNAMIC_PATTERNS : REVERSE_DYNAMIC_PATTERNS;
  for (const { regex, replace } of patterns) {
    if (regex.test(trimmed)) {
      return text.replace(trimmed, trimmed.replace(regex, replace));
    }
  }
  return text;
};

export const translateStatus = (status: string, language: SupportedLanguage): string => {
  if (language !== 'ta') return translateText(status, language);
  const s = status.toLowerCase();
  if (s === 'paid') return 'முழுமையாகச் செலுத்தப்பட்டது';
  if (s === 'unpaid') return 'செலுத்தப்படவில்லை';
  if (s === 'partial' || s === 'partially_paid') return 'பகுதித் தொகை';
  if (s === 'pending') return 'நிலுவை';
  if (s === 'active') return 'செயலில் உள்ளது';
  if (s === 'completed' || s === 'matured') return 'முடிவுற்றது';
  if (s === 'draft') return 'வரைவு';
  if (s === 'reversed') return 'செயல்தவிர்க்கப்பட்டது';
  if (s === 'eligible') return 'தகுதியுடையவர்';
  if (s === 'winner' || s === 'shuffled') return 'குலுக்கல் வெற்றியாளர்';
  return PHRASE_DICTIONARY[status] || status;
};

export const translateRole = (role: string, language: SupportedLanguage): string => {
  if (language !== 'ta') return translateText(role, language);
  const r = role.toLowerCase();
  if (r === 'owner') return 'உரிமையாளர் / நிர்வாகி';
  if (r === 'collector') return 'வசூலிப்பாளர்';
  if (r === 'auditor') return 'தணிக்கையாளர்';
  if (r === 'staff') return 'ஊழியர்';
  return PHRASE_DICTIONARY[role] || role;
};

export const translatePaymentMethod = (method: string, language: SupportedLanguage): string => {
  const m = method.toLowerCase();
  const englishLabels: Record<string, string> = {
    cash: 'Cash',
    upi: 'UPI',
    bank_transfer: 'Bank Transfer',
    neft: 'NEFT',
    net_banking: 'Net Banking',
  };
  if (language !== 'ta') return englishLabels[m] || translateText(method, language);
  if (m === 'cash') return 'ரொக்கம்';
  if (m === 'upi') return 'UPI';
  if (m === 'bank_transfer') return 'வங்கிப் பரிமாற்றம்';
  if (m === 'neft') return 'NEFT';
  if (m === 'net_banking') return 'நெட் பேங்கிங்';
  return PHRASE_DICTIONARY[method] || method;
};

export const translateMonthName = (month: string | number, language: SupportedLanguage): string => {
  if (language !== 'ta') {
    const englishMonths: Record<string, string> = {
      'ஜனவரி': 'January',
      'பிப்ரவரி': 'February',
      'மார்ச்': 'March',
      'ஏப்ரல்': 'April',
      'மே': 'May',
      'ஜூன்': 'June',
      'ஜூலை': 'July',
      'ஆகஸ்ட்': 'August',
      'செப்டம்பர்': 'September',
      'அக்டோபர்': 'October',
      'நவம்பர்': 'November',
      'டிசம்பர்': 'December',
    };
    const value = String(month);
    return englishMonths[value] || translateText(value, language);
  }
  const tamilMonths: Record<string, string> = {
    '1': 'மாதம் 1', '2': 'மாதம் 2', '3': 'மாதம் 3', '4': 'மாதம் 4', '5': 'மாதம் 5',
    '6': 'மாதம் 6', '7': 'மாதம் 7', '8': 'மாதம் 8', '9': 'மாதம் 9', '10': 'மாதம் 10',
    '11': 'மாதம் 11', '12': 'மாதம் 12',
    'jan': 'ஜனவரி', 'january': 'ஜனவரி',
    'feb': 'பிப்ரவரி', 'february': 'பிப்ரவரி',
    'mar': 'மார்ச்', 'march': 'மார்ச்',
    'apr': 'ஏப்ரல்', 'april': 'ஏப்ரல்',
    'may': 'மே',
    'jun': 'ஜூன்', 'june': 'ஜூன்',
    'jul': 'ஜூலை', 'july': 'ஜூலை',
    'aug': 'ஆகஸ்ட்', 'august': 'ஆகஸ்ட்',
    'sep': 'செப்டம்பர்', 'september': 'செப்டம்பர்',
    'oct': 'அக்டோபர்', 'october': 'அக்டோபர்',
    'nov': 'நவம்பர்', 'november': 'நவம்பர்',
    'dec': 'டிசம்பர்', 'december': 'டிசம்பர்',
  };
  const key = String(month).toLowerCase().trim();
  return tamilMonths[key] || String(month);
};

interface LanguageContextType {
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
  t: (keyOrText: string, defaultText?: string) => string;
  getQuote: (date?: Date) => MotivationalQuote;
  getWinnerWhatsAppMessage: () => string;
  translateStatus: (status: string) => string;
  translateRole: (role: string) => string;
  translatePaymentMethod: (method: string) => string;
  translateMonthName: (month: string | number) => string;
}

const LanguageContext = createContext<LanguageContextType>({
  language: 'en',
  setLanguage: () => {},
  t: (keyOrText, defaultText) => defaultText || keyOrText,
  getQuote: () => ENGLISH_QUOTES[0],
  getWinnerWhatsAppMessage: () => TRANSLATIONS.en.whatsapp_winner_msg,
  translateStatus: (s) => s,
  translateRole: (r) => r,
  translatePaymentMethod: (m) => m,
  translateMonthName: (m) => String(m),
});

export const LanguageProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<SupportedLanguage>(() => {
    try {
      const fromStorage = storageService.getPreference<SupportedLanguage>('language', 'en');
      if (fromStorage === 'ta' || fromStorage === 'en') return fromStorage;
    } catch {
      // Fallback to browser localStorage if storageService is not yet ready
    }
    const localSaved = typeof window !== 'undefined' ? window.localStorage.getItem('chitflow_app_language') : null;
    return localSaved === 'ta' ? 'ta' : 'en';
  });

  const setLanguage = (lang: SupportedLanguage) => {
    setLanguageState(lang);
    try {
      storageService.setPreference('language', lang);
    } catch {
      // Ignore if called before DB init
    }
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('chitflow_app_language', lang);
    }
    document.documentElement.lang = lang;
  };

  const t = useMemo(() => {
    return (keyOrText: string, defaultText?: string): string => {
      if (language === 'en') {
        return TRANSLATIONS.en[keyOrText] || translateText(defaultText || keyOrText, language);
      }
      
      // 1. Exact key match in TRANSLATIONS.ta
      if (TRANSLATIONS.ta[keyOrText]) {
        return TRANSLATIONS.ta[keyOrText];
      }

      // 2. Exact match in PHRASE_DICTIONARY
      if (PHRASE_DICTIONARY[keyOrText]) {
        return PHRASE_DICTIONARY[keyOrText];
      }

      // 3. Fallback match in PHRASE_DICTIONARY or TRANSLATIONS.ta
      if (defaultText) {
        if (TRANSLATIONS.ta[defaultText]) return TRANSLATIONS.ta[defaultText];
        if (PHRASE_DICTIONARY[defaultText]) return PHRASE_DICTIONARY[defaultText];
      }

      // 4. Trimmed match
      const trimmed = keyOrText.trim();
      if (PHRASE_DICTIONARY[trimmed]) {
        return PHRASE_DICTIONARY[trimmed];
      }

      // 5. Dynamic pattern test
      for (const { regex, replace } of DYNAMIC_PATTERNS) {
        if (regex.test(trimmed)) {
          return trimmed.replace(regex, replace);
        }
      }

      return defaultText || TRANSLATIONS.en[keyOrText] || keyOrText;
    };
  }, [language]);

  const getQuote = useMemo(() => {
    return (date = new Date()): MotivationalQuote => {
      const startOfYear = new Date(date.getFullYear(), 0, 0);
      const diff = date.getTime() - startOfYear.getTime();
      const oneDay = 1000 * 60 * 60 * 24;
      const dayOfYear = Math.floor(diff / oneDay);

      const quotesList = language === 'ta' ? TAMIL_QUOTES : ENGLISH_QUOTES;
      const index = Math.abs(dayOfYear) % quotesList.length;
      return quotesList[index];
    };
  }, [language]);

  const getWinnerWhatsAppMessage = useMemo(() => {
    return (): string => {
      return appendTamilMessageFooter(
        TRANSLATIONS[language]?.whatsapp_winner_msg || TRANSLATIONS.en.whatsapp_winner_msg
      );
    };
  }, [language]);

  // Universal Bi-directional DOM Scanner & Dynamic Transformer
  useEffect(() => {
    document.documentElement.lang = language;
    if (typeof window === 'undefined') return;

    let isTranslating = false;

    const translateDomNodes = () => {
      if (isTranslating) return;
      const root = document.getElementById('root');
      if (!root) return;

      isTranslating = true;
      try {
        const walker = document.createTreeWalker(
          root,
          NodeFilter.SHOW_TEXT,
          {
            acceptNode: (node) => {
              const parent = node.parentElement;
              if (!parent) return NodeFilter.FILTER_REJECT;
              const tag = parent.tagName.toLowerCase();
              if (tag === 'script' || tag === 'style' || tag === 'textarea' || tag === 'code') {
                return NodeFilter.FILTER_REJECT;
              }
              if (parent.closest('[data-no-translate="true"]')) {
                return NodeFilter.FILTER_REJECT;
              }
              return NodeFilter.FILTER_ACCEPT;
            },
          }
        );

        let currentNode = walker.nextNode();
        while (currentNode) {
          const textNode = currentNode as any;
          if (language === 'en') {
            if (textNode.__origText !== undefined) {
              if (currentNode.nodeValue === textNode.__translatedText) {
                currentNode.nodeValue = textNode.__origText;
              }
              delete textNode.__origText;
              delete textNode.__translatedText;
            }
            const raw = currentNode.nodeValue || '';
            const target = translateText(raw, language);
            if (currentNode.nodeValue !== target) currentNode.nodeValue = target;
          } else {
            if (
              textNode.__origText === undefined ||
              (textNode.__translatedText !== undefined &&
                currentNode.nodeValue !== textNode.__translatedText)
            ) {
              textNode.__origText = currentNode.nodeValue || '';
            }
            const raw = textNode.__origText as string;
            const target = translateText(raw, language);
            if (currentNode.nodeValue !== target) currentNode.nodeValue = target;
            textNode.__translatedText = target;
          }
          currentNode = walker.nextNode();
        }

        const syncAttribute = (element: HTMLElement, attribute: string, cacheKey: string) => {
          const translatedKey = `${cacheKey}Translated`;
          if (language === 'en') {
            if ((element as any)[cacheKey] !== undefined) {
              if (element.getAttribute(attribute) === (element as any)[translatedKey]) {
                element.setAttribute(attribute, (element as any)[cacheKey]);
              }
              delete (element as any)[cacheKey];
              delete (element as any)[translatedKey];
            }
            const value = element.getAttribute(attribute) || '';
            const translated = translateText(value, language);
            if (translated !== value) element.setAttribute(attribute, translated);
            return;
          }

          if (
            (element as any)[cacheKey] === undefined ||
            ((element as any)[translatedKey] !== undefined &&
              element.getAttribute(attribute) !== (element as any)[translatedKey])
          ) {
            (element as any)[cacheKey] = element.getAttribute(attribute) || '';
          }
          const value = (element as any)[cacheKey] as string;
          const translated = translateText(value, language);
          if (translated !== element.getAttribute(attribute)) {
            element.setAttribute(attribute, translated);
          }
          (element as any)[translatedKey] = translated;
        };

        root.querySelectorAll<HTMLElement>(
          'input[placeholder], textarea[placeholder], [title], [aria-label], [alt]'
        ).forEach((element) => {
          if (element.closest('[data-no-translate="true"]')) return;
          if (element.hasAttribute('placeholder')) syncAttribute(element, 'placeholder', '__origPlaceholder');
          if (element.hasAttribute('title')) syncAttribute(element, 'title', '__origTitle');
          if (element.hasAttribute('aria-label')) syncAttribute(element, 'aria-label', '__origAriaLabel');
          if (element.hasAttribute('alt')) syncAttribute(element, 'alt', '__origAlt');
        });
      } finally {
        isTranslating = false;
      }
    };

    // Run translation pass
    translateDomNodes();

    // Only observe structural changes (childList), never observe characterData to prevent recursion
    const observer = new MutationObserver(() => {
      translateDomNodes();
    });

    const rootEl = document.getElementById('root');
    if (rootEl) {
      observer.observe(rootEl, {
        childList: true,
        subtree: true,
      });
    }

    return () => {
      observer.disconnect();
    };
  }, [language]);

  return (
    <LanguageContext.Provider
      value={{
        language,
        setLanguage,
        t,
        getQuote,
        getWinnerWhatsAppMessage,
        translateStatus: (s) => translateStatus(s, language),
        translateRole: (r) => translateRole(r, language),
        translatePaymentMethod: (m) => translatePaymentMethod(m, language),
        translateMonthName: (m) => translateMonthName(m, language),
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = (): LanguageContextType => useContext(LanguageContext);
