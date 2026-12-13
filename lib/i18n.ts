export type Lang = 'fr' | 'en';

export const money = (cents: number, lang: Lang = 'fr') =>
  new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : 'en-GB', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(cents / 100);

const frDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' });
const enDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' });

export const date = (iso: string, lang: Lang = 'fr') =>
  (lang === 'fr' ? frDate : enDate).format(new Date(`${iso}T12:00:00Z`));

export const range = (start: string, end: string, lang: Lang = 'fr') => {
  if (start === end) return date(start, lang);
  const a = new Date(`${start}T12:00:00Z`);
  const b = new Date(`${end}T12:00:00Z`);
  const dayOnly = new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'en-GB', {
    day: 'numeric',
    timeZone: 'Europe/Paris',
  });
  if (a.getUTCFullYear() === b.getUTCFullYear() && a.getUTCMonth() === b.getUTCMonth()) {
    return `${dayOnly.format(a)}–${date(end, lang)}`;
  }
  return `${date(start, lang)} — ${date(end, lang)}`;
};

export const dict = {
  fr: {
    nav: { courses: 'Formations', calls: 'Appels', company: 'Entreprise', account: 'Mon compte' },
    hero: {
      kicker: 'Formation IA appliquée · cohortes de 10',
      title: 'Former vos équipes à l’IA qui sert vraiment',
      body:
        'Deux demi-journées en petit comité. Pas de démonstration spectaculaire : des tâches réelles, des garde-fous qui tiennent, et un coût par tâche mesuré.',
    },
    catalogue: { title: 'Catalogue', seats: 'places restantes', full: 'complet', cta: 'Voir la formation' },
    detail: {
      programme: 'Programme',
      cohorts: 'Prochaines sessions',
      price: 'Prix',
      vat: 'TVA non applicable, art. 261-4-4° du CGI.',
      soon: 'Ouverture des ventes le 1er janvier 2027.',
      back: '← Retour au catalogue',
      seats: 'places restantes',
    },
    footer: {
      note: 'Organisme de formation — données de démonstration.',
      legal: 'Mentions légales',
      terms: 'CGV',
      privacy: 'Confidentialité',
      agents: 'Pour les agents : /llms.txt',
    },
    lang: 'English',
  },
  en: {
    nav: { courses: 'Courses', calls: 'Calls', company: 'Company', account: 'Account' },
    hero: {
      kicker: 'Applied AI training · cohorts of 10',
      title: 'Teach your team the AI that actually ships',
      body:
        'Two half-days, small group. No spectacle: real tasks, guardrails that hold, and a measured cost per task.',
    },
    catalogue: { title: 'Catalogue', seats: 'seats left', full: 'full', cta: 'View course' },
    detail: {
      programme: 'Programme',
      cohorts: 'Upcoming sessions',
      price: 'Price',
      vat: 'VAT not applicable, art. 261-4-4° CGI (French tax code).',
      soon: 'Sales open on 1 January 2027.',
      back: '← Back to catalogue',
      seats: 'seats left',
    },
    footer: {
      note: 'Training organisation — demonstration data.',
      legal: 'Legal notice',
      terms: 'Terms',
      privacy: 'Privacy',
      agents: 'For agents: /llms.txt',
    },
    lang: 'Français',
  },
} as const;
