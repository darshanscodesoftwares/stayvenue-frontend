import { get, query } from '@/services/api';
import type { Customer, Page } from '@/types/workspace';

export const sampleCustomer = {
  name: 'Sample Booking Guest',
  email: 'sample-booking@example.test',
};

export async function findSampleCustomer() {
  const result = await get<Page<Customer>>(
    query('/customers', { q: sampleCustomer.email }),
  );
  return result.items.find(
    (customer) => customer.email.toLowerCase() === sampleCustomer.email,
  );
}

export function sampleReference() {
  return 'DEMO-' + crypto.randomUUID().slice(0, 8).toUpperCase();
}
