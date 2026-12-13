-- 0002_seed.sql — demo catalogue for the 2027 winter cohorts.
-- Idempotent: safe to re-run, and safe to leave in the image (no random ids).

INSERT INTO courses (id, slug, title_fr, title_en, level, summary_fr, summary_en,
                     price_cents, status)
VALUES
  ('crs_agents', 'agents-au-travail',
   'Agents IA au travail : automatiser sans casser',
   'AI agents at work: automate without breaking things',
   'intermediaire',
   'Deux demi-journées pour passer d''un chatbot occasionnel à des agents qui font un vrai travail : périmètre, garde-fous, coût par tâche, et ce qu''il ne faut pas leur confier.',
   'Two half-days to move from an occasional chatbot to agents that do real work: scope, guardrails, cost per task, and what not to hand them.',
   69000, 'published'),
  ('crs_mesure', 'mesurer-l-ia',
   'Mesurer l''IA : ce qui compte vraiment',
   'Measuring AI: what actually counts',
   'fondamentaux',
   'Une demi-journée de méthode pour choisir trois indicateurs utiles, éviter les tableaux de bord décoratifs, et décider quand arrêter un projet.',
   'Half a day of method to pick three useful metrics, avoid decorative dashboards, and decide when to stop a project.',
   69000, 'published')
ON CONFLICT (id) DO NOTHING;

INSERT INTO cohorts (id, course_id, start_date, end_date, capacity, price_cents,
                     status, trainer)
VALUES
  ('coh_jan', 'crs_agents', '2027-01-19', '2027-01-20', 10, 69000, 'open', 'Laurent Lyoha'),
  ('coh_feb', 'crs_agents', '2027-02-09', '2027-02-10', 10, 69000, 'open', 'Laurent Lyoha'),
  ('coh_mar', 'crs_mesure', '2027-03-02', '2027-03-02', 10, 69000, 'open', 'Laurent Lyoha')
ON CONFLICT (id) DO NOTHING;

INSERT INTO call_slots (id, starts_at, duration_min, price_cents, status)
VALUES
  ('slot_0113_0900', '2027-01-13 09:00+01', 90, 19000, 'open'),
  ('slot_0113_1400', '2027-01-13 14:00+01', 90, 19000, 'open'),
  ('slot_0114_0900', '2027-01-14 09:00+01', 90, 19000, 'open'),
  ('slot_0114_1600', '2027-01-14 16:00+01', 90, 19000, 'open'),
  ('slot_0120_0900', '2027-01-20 09:00+01', 90, 19000, 'open'),
  ('slot_0121_1100', '2027-01-21 11:00+01', 90, 19000, 'open'),
  ('slot_0127_0900', '2027-01-27 09:00+01', 90, 19000, 'open'),
  ('slot_0128_1400', '2027-01-28 14:00+01', 90, 19000, 'open')
ON CONFLICT (id) DO NOTHING;

INSERT INTO lessons (id, course_id, position, title_fr, title_en, body_md)
VALUES
  ('les_agents_1', 'crs_agents', 1,
   'Choisir une tâche, pas un outil',
   'Pick a task, not a tool',
   '## Le test des trois questions

Une tâche mérite un agent si elle est répétitive, vérifiable, et sans conséquence irréversible.'),
  ('les_agents_2', 'crs_agents', 2,
   'Les garde-fous qui tiennent',
   'Guardrails that hold',
   '## Périmètre, pas promesse

Un agent sans limite de périmètre n''est pas autonome, il est imprévisible.'),
  ('les_mesure_1', 'crs_mesure', 1,
   'Trois indicateurs, pas trente',
   'Three metrics, not thirty',
   '## Le coût par tâche réussie

C''est le seul chiffre qui survit à la démo.')
ON CONFLICT (id) DO NOTHING;
