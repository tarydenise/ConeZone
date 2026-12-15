-- F5: Store private contact details separately from profiles because
-- office and crew members can read other users' public profile rows.
create policy "Users can update their own profile" on public.profiles for
update to authenticated using (
    (
      select auth.uid()
    ) = id
  ) with check (
    (
      select auth.uid()
    ) = id
  );
revoke
update on public.profiles
from authenticated,
  anon;
grant
update (name) on public.profiles to authenticated;

create table public.profile_details (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  phone text check (
    phone is null
    or (
      char_length(phone) <= 20
      and phone ~ '^[0-9+() -]*$'
    )
  ),
  certifications text check (
    certifications is null
    or char_length(certifications) <= 500
  )
);
alter table public.profile_details enable row level security;
grant select on public.profile_details to authenticated;
create policy "Users can read their own private profile details" on public.profile_details for
select to authenticated using (
    (
      select auth.uid()
    ) = user_id
  );

create function public.update_my_profile(
  p_name text,
  p_phone text,
  p_certifications text
) returns void language plpgsql security definer
set search_path = '' as $$
declare v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if p_name is null or char_length(btrim(p_name)) not between 1 and 100 then
    raise exception 'Name must be between 1 and 100 characters';
  end if;
  if p_phone is not null
    and (char_length(p_phone) > 20 or p_phone !~ '^[0-9+() -]*$') then
    raise exception 'Enter a valid phone number';
  end if;
  if p_certifications is not null and char_length(p_certifications) > 500 then
    raise exception 'Certifications must be 500 characters or fewer';
  end if;

  update public.profiles
  set name = btrim(p_name)
  where id = v_user_id;

  if not found then
    raise exception 'Profile not found';
  end if;

  insert into public.profile_details (user_id, phone, certifications)
  values (
    v_user_id,
    nullif(btrim(p_phone), ''),
    nullif(btrim(p_certifications), '')
  )
  on conflict (user_id) do update
  set phone = excluded.phone,
      certifications = excluded.certifications;
end;
$$;
revoke execute on function public.update_my_profile(text, text, text)
from public,
  anon;
grant execute on function public.update_my_profile(text, text, text) to authenticated;
