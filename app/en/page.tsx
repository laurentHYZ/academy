import type { Metadata } from 'next';
import { Catalogue } from '@/components/Catalogue';
import { Shell } from '@/components/chrome';
import { listOfferings } from '@/lib/catalog';
import { dict } from '@/lib/i18n';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Applied AI training',
  alternates: { languages: { fr: '/', en: '/en' }, canonical: '/en' },
};

export default async function HomeEn() {
  const t = dict.en;
  const offerings = await listOfferings({ lang: 'en' });

  return (
    <Shell lang="en">
      <section className="hero">
        <span className="kicker">{t.hero.kicker}</span>
        <h1>{t.hero.title}</h1>
        <p>{t.hero.body}</p>
      </section>
      <Catalogue lang="en" offerings={offerings} />
    </Shell>
  );
}
