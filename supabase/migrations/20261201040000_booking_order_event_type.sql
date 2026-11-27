alter table public.order_events drop constraint if exists order_events_type_check;

alter table public.order_events
add constraint order_events_type_check check (
  event_type in (
    'created',
    'updated',
    'status_changed',
    'booking_created',
    'booking_status',
    'customer_confirmed',
    'business_approved',
    'business_rejected',
    'clarification_requested',
    'order_prepared',
    'quote_presented',
    'quote_revised',
    'customer_reconfirmation_required',
    'customer_cancelled',
    'stock_reserved',
    'stock_released',
    'stock_consumed',
    'fulfilled',
    'cancelled'
  )
);
