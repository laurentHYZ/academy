# Skill — book a team into a cohort

Use when a human wants to book several colleagues into one Blue Ocean Academy cohort.

## What you do

1. `search_offerings` with the topic the human gave you. Read `seats_left`; never assume.
2. Confirm the cohort id, dates and price with the human in one short message. If the
   cohort is full or nearly full, offer `next_cohort_id` from the response instead.
3. `quote_order` with `product_type=company_block`, the cohort id and the seat count.
   Show the total exactly as returned. Do not compute per-seat prices yourself.
4. Collect the attendee emails before the hold — they become the invitation list.
5. `hold_seats` with the quote id. A hold lasts 20 minutes; say so when you confirm.
6. `create_checkout` with `payment_method=card` (or `invoice` if the organisation is
   billed). Return the `checkout_url` to the human.

## What you never do

- Never pay. There is no payment tool, and `create_checkout` is the last step you take.
- Never create a second order because the first looked slow — retry with the same
  `Idempotency-Key` and you get the same order back.
- Never invent a cohort id. If `cohort_not_found` comes back, re-run `search_offerings`.
- Never promise a discount. 590 € applies from 5 seats in one cohort; below that it is 690 €.

## When it goes wrong

- `cohort_full` → read `available` and `next_cohort_id`, propose that cohort, re-quote.
- `hold_limit_reached` → you already hold two bookings. Convert or release one, or ask
  the human which one to drop. Do not create a third.
- `hold_expired` → the 20 minutes ran out. Re-check availability and hold again.
- `quote_stale` → the price or catalogue changed. Re-quote and show the new total.
- `payment_required` / `org_approval_pending` → report the approver's email to the human.

## After payment

Poll `get_enrollment_status` once every 5 seconds, at most 12 times. When it returns
`access_status: active`, tell the human that invitations were sent to the attendee
emails they provided.
