revoke all on function public.image_intelligence_search(uuid, jsonb, integer) from public, anon;
revoke all on function public.image_intelligence_list_jobs(uuid, integer) from public, anon;
revoke all on function public.commerce_create_service_offer(uuid, text, text, text, integer, integer, integer, numeric, boolean, jsonb, integer, integer) from public, anon;
revoke all on function public.commerce_create_booking_resource(uuid, uuid, text, text, jsonb) from public, anon;
revoke all on function public.commerce_list_service_offers(uuid) from public, anon;
revoke all on function public.commerce_available_slots(uuid, date) from public, anon;
revoke all on function public.commerce_create_service_booking(uuid, uuid, timestamptz, integer, uuid, text, text) from public, anon;
revoke all on function public.commerce_update_booking_status(uuid, text, text) from public, anon;
revoke all on function public.commerce_list_bookings(uuid, timestamptz, timestamptz, integer) from public, anon;

grant execute on function public.image_intelligence_search(uuid, jsonb, integer) to authenticated, service_role;
grant execute on function public.image_intelligence_list_jobs(uuid, integer) to authenticated, service_role;
grant execute on function public.commerce_create_service_offer(uuid, text, text, text, integer, integer, integer, numeric, boolean, jsonb, integer, integer) to authenticated, service_role;
grant execute on function public.commerce_create_booking_resource(uuid, uuid, text, text, jsonb) to authenticated, service_role;
grant execute on function public.commerce_list_service_offers(uuid) to authenticated, service_role;
grant execute on function public.commerce_available_slots(uuid, date) to authenticated, service_role;
grant execute on function public.commerce_create_service_booking(uuid, uuid, timestamptz, integer, uuid, text, text) to authenticated, service_role;
grant execute on function public.commerce_update_booking_status(uuid, text, text) to authenticated, service_role;
grant execute on function public.commerce_list_bookings(uuid, timestamptz, timestamptz, integer) to authenticated, service_role;
