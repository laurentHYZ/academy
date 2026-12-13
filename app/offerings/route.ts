import { listOfferings } from '@/lib/catalog';
import { errorResponse, okJson } from '@/lib/errors';
import type { Lang } from '@/lib/i18n';

export const dynamic = 'force-dynamic';

const CORS = { 'access-control-allow-origin': '*' };

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const langParam = url.searchParams.get('lang');
    const lang: Lang = langParam === 'en' ? 'en' : 'fr';
    const offerings = await listOfferings({
      lang,
      q: url.searchParams.get('q') ?? undefined,
      courseId: url.searchParams.get('course_id') ?? undefined,
    });

    return okJson(
      {
        offerings: offerings.map((o) => ({
          course_id: o.id,
          slug: o.slug,
          title: o.title,
          summary: o.summary,
          level: o.level,
          price_cents: o.price_cents,
          tax_note: 'VAT not applicable, art. 261-4-4° CGI',
          lang,
          cohorts: o.cohorts.map((c) => ({
            id: c.id,
            start_date: c.start_date,
            end_date: c.end_date,
            price_cents: c.price_cents,
            seats_left: c.available,
            capacity: c.capacity,
            _links: { availability: `/cohorts/${c.id}/availability`, quote: '/quotes' },
          })),
        })),
        _links: { self: `/offerings?lang=${lang}`, spec: '/openapi.json', agents: '/llms.txt' },
      },
      { headers: CORS },
    );
  } catch (err) {
    return errorResponse(err);
  }
}

export function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: { ...CORS, 'access-control-allow-methods': 'GET,OPTIONS', 'access-control-allow-headers': 'content-type,authorization' },
  });
}
