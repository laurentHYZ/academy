import { handleOp } from '@/lib/api';
import { q } from '@/lib/db';
import { priceQuote, type ProductType } from '@/lib/pricing';
import type { Lang } from '@/lib/i18n';

export const dynamic = 'force-dynamic';

export function POST(request: Request) {
  return handleOp('quote_order', request, async (ctx) => {
    const body = ctx.body as { product_type: ProductType; ref_id: string; seats?: number; lang?: Lang };
    const computed = await priceQuote({
      product_type: body.product_type,
      ref_id: body.ref_id,
      seats: body.seats,
      lang: body.lang,
    });

    const expiresAt = new Date(Date.now() + 20 * 60_000).toISOString();

    if (ctx.dryRun) {
      return {
        body: {
          quote: {
            id: null,
            lines: computed.lines,
            subtotal_cents: computed.subtotal_cents,
            vat_cents: computed.vat_cents,
            total_cents: computed.total_cents,
            vat_note: computed.vat_note,
            available: computed.available,
            next_cohort_id: computed.next_cohort_id ?? null,
            expires_at: expiresAt,
          },
        },
      };
    }

    const { rows } = await q<{ id: string; expires_at: Date; catalog_version: string }>(
      'SELECT * FROM create_quote($1, $2, $3, $4, $5, $6)',
      [
        ctx.actor.type,
        ctx.actor.key,
        JSON.stringify({ input: body, lines: computed.lines }),
        computed.subtotal_cents,
        computed.vat_cents,
        computed.total_cents,
      ],
    );
    const quote = rows[0];

    return {
      status: 201,
      headers: ctx.idempotencyKey ? {} : {},
      body: {
        quote: {
          id: quote.id,
          lines: computed.lines,
          subtotal_cents: computed.subtotal_cents,
          vat_cents: computed.vat_cents,
          total_cents: computed.total_cents,
          vat_note: computed.vat_note,
          available: computed.available ?? null,
          next_cohort_id: computed.next_cohort_id ?? null,
          expires_at: quote.expires_at,
          catalog_version: Number(quote.catalog_version),
        },
        _links: { next: '/holds', hold: '/holds', checkout: '/checkouts' },
      },
    };
  });
}
