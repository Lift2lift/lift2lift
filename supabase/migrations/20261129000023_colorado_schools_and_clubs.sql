-- Colorado schools with an active ski or snowboard club (researched Nov 2026), plus
-- CU Denver at the owner's request. Each school gets its email domains, pickup spots
-- and an auto-joined school community. Each ski club gets a named, code-only
-- community: only bcrypt hashes are here; the plaintext codes went to the Lift2Lift
-- team outside the repo. The first person to enter a club's code becomes its admin
-- and can make other members admins from the member list.
--
-- Adding a school later is the same three inserts plus the backfill at the end.

------------------------------------------------------------------------------
-- Schools and their email domains (subdomains like rams.colostate.edu match too)
------------------------------------------------------------------------------
insert into public.schools (id, name, short_name, sort) values
  ('mines', 'Colorado School of Mines', 'Mines', 20),
  ('csu', 'Colorado State University', 'CSU', 30),
  ('du', 'University of Denver', 'DU', 40),
  ('cc', 'Colorado College', 'CC', 50),
  ('usafa', 'United States Air Force Academy', 'USAFA', 60),
  ('western', 'Western Colorado University', 'Western', 70),
  ('cmu', 'Colorado Mesa University', 'CMU', 80),
  ('fort-lewis', 'Fort Lewis College', 'FLC', 90),
  ('cmc', 'Colorado Mountain College', 'CMC', 100),
  ('cu-denver', 'University of Colorado Denver', 'CU Denver', 110);

insert into public.school_email_domains (domain, school_id) values
  ('mines.edu', 'mines'),
  ('colostate.edu', 'csu'),
  ('du.edu', 'du'),
  ('coloradocollege.edu', 'cc'),
  ('afacademy.af.edu', 'usafa'),
  ('western.edu', 'western'),
  ('coloradomesa.edu', 'cmu'),
  ('fortlewis.edu', 'fort-lewis'),
  ('coloradomtn.edu', 'cmc'),
  ('ucdenver.edu', 'cu-denver');

------------------------------------------------------------------------------
-- Pickup spots. The general Golden spot moves into Mines' own list.
------------------------------------------------------------------------------
delete from public.pickup_spots where school_id is null and label = 'Golden – Mines campus';

insert into public.pickup_spots (school_id, label, lat, lon, sort) values
  ('cu-boulder', 'CU Boulder – UMC', 40.00673, -105.27155, 60),
  ('mines', 'Mines – Student Center', 39.74995, -105.22310, 10),
  ('mines', 'Mines – Mines Park', 39.74132, -105.22362, 20),
  ('csu', 'CSU – Lory Student Center', 40.57479, -105.08472, 10),
  ('csu', 'CSU – SkiSU stop (Plum & Meridian)', 40.57640, -105.08840, 20),
  ('csu', 'CSU – Moby Arena', 40.57568, -105.09322, 30),
  ('du', 'DU – Community Commons (ski bus)', 39.67889, -104.96328, 10),
  ('du', 'DU – Ritchie Center', 39.68195, -104.96193, 20),
  ('du', 'DU – Light Rail Station', 39.68526, -104.96479, 30),
  ('cc', 'CC – Worner Campus Center', 38.84718, -104.82543, 10),
  ('cc', 'CC – Tutt Library', 38.84894, -104.82367, 20),
  ('usafa', 'USAFA – Woodmen Rd Park-n-Ride', 38.93107, -104.81697, 10),
  ('western', 'Western – Paul Wright Gym', 38.55089, -106.92077, 10),
  ('cmu', 'CMU – University Center', 39.08054, -108.55351, 10),
  ('cmu', 'CMU – Maverick Center', 39.08312, -108.55446, 20),
  ('cmu', 'CMU – Stocker Stadium', 39.07639, -108.55076, 30),
  ('fort-lewis', 'FLC – Student Union', 37.27548, -107.86694, 10),
  ('fort-lewis', 'FLC – Durango Transit Center', 37.27211, -107.88308, 20),
  ('cmc', 'CMC – Steamboat Springs campus', 40.49331, -106.83969, 10),
  ('cmc', 'CMC – Breckenridge campus', 39.51396, -106.05108, 20),
  ('cmc', 'CMC – Vail Valley (Edwards)', 39.64565, -106.58787, 30),
  ('cmc', 'CMC – Leadville campus', 39.23549, -106.30164, 40),
  ('cu-denver', 'CU Denver – Tivoli Student Union', 39.74524, -105.00582, 10),
  ('cu-denver', 'CU Denver – Auraria West Station', 39.74169, -105.01083, 20),
  (null, 'Golden – Jeffco Gov''t Center Station', 39.72625, -105.19977, 30),
  (null, 'Fort Collins – Downtown Transit Center', 40.58993, -105.07823, 40),
  (null, 'Colorado Springs – Downtown Terminal', 38.83507, -104.82196, 50);

------------------------------------------------------------------------------
-- School communities (auto-joined, no code, unlisted, no admin until the team names one)
------------------------------------------------------------------------------
insert into public.communities (name, description, school_id, listed, set_up_at) values
  ('Mines', 'Everyone with a confirmed Mines email.', 'mines', false, now()),
  ('CSU', 'Everyone with a confirmed CSU email.', 'csu', false, now()),
  ('DU', 'Everyone with a confirmed DU email.', 'du', false, now()),
  ('CC', 'Everyone with a confirmed CC email.', 'cc', false, now()),
  ('USAFA', 'Everyone with a confirmed USAFA email.', 'usafa', false, now()),
  ('Western', 'Everyone with a confirmed Western email.', 'western', false, now()),
  ('CMU', 'Everyone with a confirmed CMU email.', 'cmu', false, now()),
  ('FLC', 'Everyone with a confirmed FLC email.', 'fort-lewis', false, now()),
  ('CMC', 'Everyone with a confirmed CMC email.', 'cmc', false, now()),
  ('CU Denver', 'Everyone with a confirmed CU Denver email.', 'cu-denver', false, now());

-- Everyone already confirmed at one of these schools joins its community.
insert into public.community_members (community_id, user_id, role)
select c.id, u.id, 'member'
from auth.users u
join public.profiles p on p.id = u.id
join public.communities c on c.school_id = public.school_for_email(u.email)
where u.email_confirmed_at is not null
on conflict do nothing;

------------------------------------------------------------------------------
-- Ski club communities (code-only, like CU Freeride and CU Freeski)
------------------------------------------------------------------------------
insert into public.communities (code_hash, name) values
  ('$2a$12$9tMiPfwSsueWwymDksShIeAwvxHLQb3ch2qN9Vcq5VlsWKCQm6PsW', 'CU Snowboard Team'),
  ('$2a$12$9tMiPfwSsueWwymDksShIejzs8DXl3Q98CnDbC.qSK8hVqYj54tlC', 'CU Ski Racing'),
  ('$2a$12$9tMiPfwSsueWwymDksShIeFwdseNXnBk6SINUPThvf0ulCeH3D.Om', 'Mines Ski Team'),
  ('$2a$12$9tMiPfwSsueWwymDksShIeHWNxX7X6eGcj4il.r1tSN/cnSXSgUFi', 'Mines Freeride'),
  ('$2a$12$9tMiPfwSsueWwymDksShIeXZkUj6lmg.kATF1akNwPg42vcM3AX1e', 'CSU Snowriders'),
  ('$2a$12$9tMiPfwSsueWwymDksShIe0Qa8Dfj4egsnBvDE/paIyh.fVYUlPAS', 'CSU Alpine Ski Club'),
  ('$2a$12$9tMiPfwSsueWwymDksShIeQLiVXS6dCfwe/qo.VQDkqjiyMWl.ddK', 'CSU Nordic Ski Club'),
  ('$2a$12$9tMiPfwSsueWwymDksShIeS4p4knf3XGbTjtLfRGvzQ96c2hO4FUq', 'CSU Snowboard Team'),
  ('$2a$12$9tMiPfwSsueWwymDksShIegJCKhAFocUWVqDJmKD3xbu4.rlrVbuW', 'DU Alpine Club'),
  ('$2a$12$9tMiPfwSsueWwymDksShIeqOjOSOLvVyu53Hc8zvi/LxQglAn/dA.', 'DU Ski Racing'),
  ('$2a$12$9tMiPfwSsueWwymDksShIebFZDc3MJSQma066qf99PRcPAPGoGyou', 'DU Freeride'),
  ('$2a$12$9tMiPfwSsueWwymDksShIevytGKpo7jvW7fpC5sqeU5EFVFapt.fu', 'Freeriders Union of CC'),
  ('$2a$12$9tMiPfwSsueWwymDksShIeBpKUzf6IKBxPtDo5rbRD1drauNP8xbK', 'CC Freeride'),
  ('$2a$12$9tMiPfwSsueWwymDksShIesCeXC.VyBx0y/27zKQCXYZ/Vv9snlEa', 'USAFA Alpine Ski Team'),
  ('$2a$12$9tMiPfwSsueWwymDksShIe/w8aaksWzccZlePeGjuJKALVByGNTjm', 'Western Freeride Team'),
  ('$2a$12$9tMiPfwSsueWwymDksShIemqQHt8VTd1WhlTKNhUE9/awSJuOdfeW', 'Western Alpine Ski Team'),
  ('$2a$12$9tMiPfwSsueWwymDksShIeT6DiFMlBnUAr95.ComWUiK2cfbsSwIu', 'CMU Alpine Ski Team'),
  ('$2a$12$9tMiPfwSsueWwymDksShIebUxr7sDuSAsSYOKK/stWg3LmgtwcO2e', 'CMU Nordic Ski Team'),
  ('$2a$12$9tMiPfwSsueWwymDksShIefo4cAgKeov2NSWDWyCbx1h88q7IpKem', 'FLC Ski & Snowboard Team'),
  ('$2a$12$9tMiPfwSsueWwymDksShIeGa6YAJbWvOhj4ZY/2lTO8o2IjlohJDO', 'CMC Alpine Ski Team');
