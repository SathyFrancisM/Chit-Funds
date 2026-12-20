export interface DailyInspiration {
  dateKey: string;
  english: string;
  tamil: string;
  authorEnglish: string;
  authorTamil: string;
  index: number;
}

export type DailyInspirationEntry = Omit<DailyInspiration, 'dateKey' | 'index'>;

/**
 * Single canonical catalog. English and Tamil translations for a quote and
 * its author live on the same object so they can never be selected
 * independently of each other.
 */
export const DAILY_INSPIRATIONS: DailyInspirationEntry[] = [
  {
    english: 'A small saving today is the cornerstone of great security tomorrow.',
    tamil: 'சிறுகச் சேமித்து முறைப்படி முதலீடு செய்வதே பெருஞ்செல்வத்தின் தொடக்கம்.',
    authorEnglish: 'Chanakya (Arthashastra)',
    authorTamil: 'சாணக்கியர் (அர்த்தசாஸ்திரம்)',
  },
  {
    english: 'Discipline in financial record-keeping builds the foundation of trust and prosperity.',
    tamil: 'துல்லியமான கணக்குப் பதிவேடு தேவையற்ற குழப்பங்களைத் தவிர்த்து வாடிக்கையாளர் நம்பிக்கையை வளர்க்கும்.',
    authorEnglish: 'Warren Buffett',
    authorTamil: 'வாரன் பஃபெட்',
  },
  {
    english: 'Trust is earned when actions meet commitments every single month.',
    tamil: 'வாக்குறுதிகளை மாதாந்தோறும் தவறாமல் நிறைவேற்றுவதே நம்பிக்கையின் அடித்தளம்.',
    authorEnglish: 'Financial Wisdom',
    authorTamil: 'நிதி ஞானம்',
  },
  {
    english: 'Mutual credit and community trust turn collective savings into empowered growth.',
    tamil: 'பரஸ்பர நம்பிக்கையும் கூட்டுச் சேமிப்பும் சமுதாயத்தை வலிமைப்படுத்தும் மூலதனம்.',
    authorEnglish: 'Indian Chit Fund Heritage',
    authorTamil: 'சீட்டு நிதி பாரம்பரியம்',
  },
  {
    english: 'He who looks after the small pennies will never have to worry about the millions.',
    tamil: 'சிறு துளி பெரு வெள்ளம்; முறையான சிறு சேமிப்பே எதிர்காலத்தைப் பாதுகாக்கும் கவசம்.',
    authorEnglish: 'Proverb',
    authorTamil: 'தமிழ் பழமொழி',
  },
  {
    english: 'Consistency in collection is the lifeblood of a healthy chit fund company.',
    tamil: 'ஒழுங்கான மாதாந்திர வசூலே கூட்டு நிதியின் நிலைத்தன்மைக்கு உயிர்நாடி.',
    authorEnglish: 'Operations Rule',
    authorTamil: 'நிதி மேலாண்மை விதி',
  },
  {
    english: 'Integrity in accounts is the highest virtue of an entrepreneur.',
    tamil: 'கணக்கில் நேர்மையும் ஒழுக்கமும் கொண்ட வணிகமே தலைமுறை கடந்து நிலைத்து நிற்கும்.',
    authorEnglish: 'M. K. Gandhi',
    authorTamil: 'அண்ணல் காந்தியடிகள்',
  },
  {
    english: 'A rupee saved and pooled systematically compounds into life-changing opportunities.',
    tamil: 'கூட்டாகச் சேர்க்கும் சிறு சேமிப்பும் பெரும் வாழ்க்கை வாய்ப்புகளை உருவாக்கித் தரும்.',
    authorEnglish: 'Financial Principle',
    authorTamil: 'பொருளாதாரத் தத்துவம்',
  },
  {
    english: 'Punctuality in payments creates an unshakeable reputation in business.',
    tamil: 'தவணைத் தொகையை உரிய நாளில் செலுத்துவது சமூகத்தில் நன்மதிப்பை உருவாக்கும்.',
    authorEnglish: 'Commerce Adage',
    authorTamil: 'வணிக நெறி',
  },
  {
    english: 'Clarity in financial ledgers dispels all ambiguity and preserves long-term harmony.',
    tamil: 'தெளிவான கணக்கு வழக்குகளே நீண்டகால நல்லுறவுக்கும் வளர்ச்சிக்கும் அடிப்படை.',
    authorEnglish: 'Accounting Canon',
    authorTamil: 'கணக்கியல் மரபு',
  },
  {
    english: 'The secret to financial success is simple: track every single transaction with diligence.',
    tamil: 'நாள்தோறும் வரவு செலவுகளைத் துல்லியமாகக் கண்காணிப்பதே நிதி வெற்றியின் ரகசியம்.',
    authorEnglish: 'B. Franklin',
    authorTamil: 'பெஞ்சமின் பிராங்க்ளின்',
  },
  {
    english: 'Community-driven finance is the oldest and most resilient form of cooperative prosperity.',
    tamil: 'சமுதாயம் சார்ந்த கூட்டு நிதி முறையே மக்கள் பொருளாதாரத்தின் மிகச் சிறந்த வடிவம்.',
    authorEnglish: 'Economic Thought',
    authorTamil: 'பொருளாதார சிந்தனை',
  },
];

/** Local calendar date key in YYYY-MM-DD form. */
export function getDailyInspirationDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getDailyInspirationIndex(dateKey: string, catalogLength = DAILY_INSPIRATIONS.length): number {
  if (catalogLength <= 0) return 0;
  const [year, month, day] = dateKey.split('-').map(Number);
  const utcDays = Math.floor(Date.UTC(year, (month || 1) - 1, day || 1) / 86_400_000);
  return ((utcDays % catalogLength) + catalogLength) % catalogLength;
}

/**
 * Returns the single canonical inspiration for the given calendar date.
 * The same dateKey always maps to the same catalog entry on every device.
 */
export function getDailyInspiration(date = new Date()): DailyInspiration {
  const dateKey = getDailyInspirationDateKey(date);
  const index = getDailyInspirationIndex(dateKey);
  const entry = DAILY_INSPIRATIONS[index];
  return {
    dateKey,
    index,
    english: entry.english,
    tamil: entry.tamil,
    authorEnglish: entry.authorEnglish,
    authorTamil: entry.authorTamil,
  };
}
