-- Test users (development only). Create these four users first in
-- Supabase: Authentication > Users > Add user (password Password123!),
-- then run this to set their names and roles.
update public.profiles p
set name = v.name,
  role = v.role
from auth.users u,
  (
    values ('admin@conezone.test', 'Alex Kim', 'admin'),
      (
        'dispatcher@conezone.test',
        'Dana Cole',
        'dispatcher'
      ),
      (
        'supervisor@conezone.test',
        'Sam Ruiz',
        'supervisor'
      ),
      (
        'worker@conezone.test',
        'Jo Tran',
        'field_worker'
      ),
      (
        'worker2@conezone.test',
        'Pat Lee',
        'field_worker'
      ),
      (
        'worker3@conezone.test',
        'Riley Chen',
        'field_worker'
      )
  ) as v(email, name, role)
where u.id = p.id
  and u.email = v.email;
-- Two sample announcements (F11). Run after the test users exist.
insert into public.messages (author_id, body, is_announcement, created_at)
select u.id,
  v.body,
  true,
  now() - v.age
from (
    values (
        'dispatcher@conezone.test',
        'Safety meeting Friday at 6:30 AM at the office. All field crews should attend.',
        interval '1 day'
      ),
      (
        'admin@conezone.test',
        'New high-visibility vests are available at the office. Pick one up before your next shift.',
        interval '3 days'
      )
  ) as v(email, body, age)
  join auth.users u on u.email = v.email;
