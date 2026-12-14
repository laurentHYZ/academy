import type { CSSProperties, ReactNode } from 'react';
import Link from 'next/link';
import { dict, type Lang } from '@/lib/i18n';

export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="1.2" opacity="0.5" />
      <path d="M4 13c2.5-2 4.5-2 7 0s4.5 2 7 0" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M5 17c2.2-1.6 4-1.6 6.2 0s4 1.6 6.2 0" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.6" />
    </svg>
  );
}

export function Header({ lang }: { lang: Lang }) {
  const t = dict[lang];
  const other = lang === 'fr' ? '/en' : '/';
  return (
    <header className="site-header">
      <Link href={lang === 'fr' ? '/' : '/en'} className="brand">
        <Logo />
        <span>Blue Ocean <em>Academy</em></span>
      </Link>
      <nav aria-label="Main">
        <Link href={lang === 'fr' ? '/#catalogue' : '/en#catalogue'}>{t.nav.courses}</Link>
        <Link href={lang === 'fr' ? '/#appels' : '/en#appels'}>{t.nav.calls}</Link>
        <Link href={lang === 'fr' ? '/#entreprise' : '/en#entreprise'}>{t.nav.company}</Link>
        <Link href="/mon-compte">{t.nav.account}</Link>
        <Link href={other} className="lang-switch" lang={lang === 'fr' ? 'en' : 'fr'}>
          {t.lang}
        </Link>
      </nav>
    </header>
  );
}

export function Footer({ lang }: { lang: Lang }) {
  const t = dict[lang];
  return (
    <footer className="site-footer">
      <p>{t.footer.note}</p>
      <p className="footer-links">
        <Link href={lang === 'fr' ? '/legal' : '/en/legal'}>{t.footer.legal}</Link>
        <Link href={lang === 'fr' ? '/cgv' : '/en/terms'}>{t.footer.terms}</Link>
        <Link href={lang === 'fr' ? '/confidentialite' : '/en/privacy'}>{t.footer.privacy}</Link>
        <a href="/llms.txt">{t.footer.agents}</a>
      </p>
    </footer>
  );
}

export function Shell({ lang, children }: { lang: Lang; children: ReactNode }) {
  const style = {} as CSSProperties;
  return (
    <div className="page" lang={lang} style={style}>
      <Header lang={lang} />
      {children}
      <Footer lang={lang} />
    </div>
  );
}
