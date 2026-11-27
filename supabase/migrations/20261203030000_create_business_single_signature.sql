drop function if exists public.create_business(text, text, text, text, text, text);

revoke all on function public.create_business(text, text, text, text, text, text, text) from public, anon;
grant execute on function public.create_business(text, text, text, text, text, text, text) to authenticated, service_role;
