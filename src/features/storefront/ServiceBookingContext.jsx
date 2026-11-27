import { createContext, useContext } from 'react';

export const ServiceBookingContext = createContext(null);

export function useServiceBooking() {
  const context = useContext(ServiceBookingContext);
  if (!context) {
    throw new Error('useServiceBooking must be used inside a service booking route.');
  }
  return context;
}
