import type { Metadata } from 'next';
import './globals.css';
import './forms.css';

export const metadata: Metadata = {
  title: {
    default: 'Blue Ocean Academy — formation IA appliquée',
    template: '%s · Blue Ocean Academy',
  },
  description:
    'Cohortes de deux demi-journées en IA appliquée pour équipes produit et data. Petits groupes, tâches réelles, garde-fous mesurés.',
  metadataBase: new URL(process.env.PUBLIC_BASE_URL ?? 'https://academy.apps.blueocean.monster'),
  alternates: { languages: { fr: '/', en: '/en' } },
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
