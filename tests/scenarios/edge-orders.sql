-- Test orders for the P4 edge cases (scenarios 11-15 in scenarios.json).
-- Dates are relative to the run day; re-running refreshes them (upsert), so run it on the test day.
-- n8n compares in Europe/Sofia, Postgres current_date is UTC: do not run between 22:00 and 24:00 UTC.
insert into public.orders (order_number, customer_name, customer_email, product, purchase_date, amount_eur, delivery_status) values
  ('HT-10431', 'Тест Трийсети',   'edge.day30@example.com',     'HT Plug Mini', current_date - 30,                                          19.90, 'Доставена'),
  ('HT-10432', 'Тест Трийсет-и-първи', 'edge.day31@example.com', 'HT Plug Mini', current_date - 31,                                          19.90, 'Доставена'),
  ('HT-10433', 'Тест Гаранция',   'edge.warranty23@example.com', 'HT Thermo 2', (current_date - interval '23 months 15 days')::date,         129.00, 'Доставена'),
  ('HT-10434', 'Тест Последен',   'edge.warranty24@example.com', 'HT Cam Indoor', (current_date - interval '24 months')::date,               59.00, 'Доставена'),
  ('HT-10435', 'Тест Изтекла',    'edge.warranty24p1@example.com', 'HT Cam Indoor', (current_date - interval '24 months' - interval '1 day')::date, 59.00, 'Доставена')
on conflict (order_number) do update set purchase_date = excluded.purchase_date;
