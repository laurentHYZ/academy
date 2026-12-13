import { Catalogue } from '@/components/Catalogue';
import { Shell } from '@/components/chrome';
import { listOfferings } from '@/lib/catalog';
import { dict } from '@/lib/i18n';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const t = dict.fr;
  const offerings = await listOfferings({ lang: 'fr' });

  return (
    <Shell lang="fr">
      <section className="hero">
        <span className="kicker">{t.hero.kicker}</span>
        <h1>{t.hero.title}</h1>
        <p>{t.hero.body}</p>
      </section>
      <Catalogue lang="fr" offerings={offerings} />
    </Shell>
  );
}
