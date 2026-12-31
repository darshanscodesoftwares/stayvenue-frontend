import type { CancellationPreview } from '@/utils/cancellation';

export type Page<T> = {
  items: T[];
  total: number;
  page: number;
  limit: number;
};
export type Settings = {
  name: string;
  logo: string;
  address: string;
  phone: string;
  email: string;
  gstin: string;
  bank_details: string;
  currency: string;
  timezone: string;
  invoice_prefix: string;
  rental_invoice_prefix?: string;
  booking_prefix: string;
  tax_rate: string;
  check_in: string;
  check_out: string;
  payment_methods: string[];
  invoice_footer: string;
  cancellation_policy: string;
  updated_at?: string;
  today: string;
};
export type RecordData = { id: string } & Record<string, unknown>;
export type Customer = {
  id: string;
  /** Set while this device still has changes to send. */
  sync?: 'pending' | 'attention';
  name: string;
  mobile: string;
  email: string;
  address: string;
  gstin?: string;
  kind?: CustomerKind;
};
/** Booking customers and shop tenants are listed separately. */
export type CustomerKind = 'customer' | 'tenant';
export type Resource = {
  id: string;
  label: string;
  capacity: number;
  default_price: string;
  pricing_type: string;
  kind: 'lodging' | 'venue';
  available: boolean;
};
export type Service = {
  id: string;
  name: string;
  default_price: string | number;
  active: boolean;
};
export type BookingStatus =
  'pending' | 'confirmed' | 'in_progress' | 'completed' | 'cancelled';
export type Kind = 'lodging' | 'venue' | 'service' | 'rent';
export type Payment = {
  id: string;
  booking_id?: string | null;
  request_id?: string;
  /** Set while only this device has it. */
  sync?: 'pending' | 'attention';
  receipt_number: string;
  kind?: 'payment' | 'deposit';
  method: string;
  amount: string | number;
  net: string | number;
  refunded: string | number;
  refundable_amount?: number;
  reference: string;
  notes: string;
  received_at: string;
  currency: string;
  target_reference?: string;
  customer_name?: string;
};
export type GstRow = {
  rate: number;
  taxable: number;
  cgst: number;
  sgst: number;
};

type Financials = {
  gst_breakdown?: GstRow[];
  total: string | number;
  subtotal: string | number;
  priced_subtotal: string | number;
  package_price: string | number | null;
  discount: string | number;
  discount_type: 'fixed' | 'percent';
  discount_value: string | number;
  tax_rate: string | number;
  tax: string | number;
  taxable: string | number;
  paid: string | number;
  balance: string | number;
  currency: string;
  payment_status: string;
};
export type Item = {
  id: string;
  kind: Kind;
  description: string;
  quantity: string | number;
  unit: string;
  unit_price: string | number;
  hsn?: string;
  amount: string | number;
  room_id?: string;
  hall_id?: string;
  service_id?: string;
  start?: string;
  end?: string;
  /** False once a cancelled booking has freed the room or venue. */
  reserved?: boolean;
};
export type Booking = Financials & {
  id: string;
  reference: string;
  customer_id: string;
  customer_name: string;
  kind: 'lodging' | 'venue' | 'combined';
  status: BookingStatus;
  starts_local: string;
  ends_local: string;
  guests: number;
  lodging_guests?: number | null;
  event_name: string;
  event_type: string;
  notes: string;
  cancelled_reason: string;
  cancellation?: CancellationPreview;
  cancellation_policy?: string;
  created_at?: string;
  updated_at?: string;
  /** Set while this device still has changes to send. */
  sync?: 'pending' | 'attention';
  /** The rooms or details themselves are still unsent. */
  unsent_details?: boolean;
  deposit: string | number;
  invoice_id: string | null;
  invoice_status?: 'draft' | 'issued' | null;
  invoice_total?: number | string | null;
  invoice_balance?: string | number | null;
  items: Item[];
  payments: Payment[];
};
export type Invoice = Financials & {
  id: string;
  /** Set while this device still has changes to send. */
  sync?: 'pending' | 'attention';
  number: string | null;
  booking_id: string | null;
  booking_reference: string | null;
  rental?: {
    lease_id?: string;
    shop: string;
    month: string;
    month_label: string;
    period_start?: string | null;
    period_end?: string | null;
    rental_ends?: string | null;
  };
  /** In lists, set for a shop rental invoice. */
  shop?: string | null;
  rental_month?: string | null;
  period_start?: string | null;
  period_end?: string | null;
  customer_id: string;
  customer_name: string;
  invoice_day: string;
  created_at?: string;
  updated_at?: string;
  status: 'draft' | 'issued' | 'cancelled';
  cancelled_reason: string;
  items: Item[];
  payments: Payment[];
  customer: Customer;
  business: Settings;
  cancellation_reason?: string;
  cancellation?: CancellationPreview;
};
