export type Locale = 'ar' | 'fr';
export type UserRole = 'client' | 'barber' | 'admin';
export type SalonMemberRole = 'owner' | 'manager' | 'employee';

export type AppointmentStatus =
  | 'pending'
  | 'confirmed'
  | 'refused'
  | 'cancelled_by_client'
  | 'cancelled_by_barber'
  | 'completed'
  | 'no_show';

export type PaymentStatus = 'unpaid' | 'paid' | 'refunded';
export type WaitlistStatus = 'waiting' | 'notified' | 'booked' | 'expired' | 'cancelled';
export type SubscriptionPlanCode = '2m' | '6m' | '12m';

export interface Profile {
  id: string;
  role: UserRole;
  first_name: string;
  last_name: string;
  full_name: string;
  phone: string | null;
  preferred_locale: Locale;
  avatar_url: string | null;
  is_active: boolean;
  created_at: string;
}

export interface BarberLocation {
  id: string;
  barber_id: string;
  latitude: number;
  longitude: number;
  full_address: string;
  city: string;
  region: string;
  provider: string;
  updated_at: string;
}

export interface BarberPhoto {
  id: string;
  barber_id: string;
  storage_path: string;
  public_url: string;
  caption: string | null;
  slot_index: 1 | 2;
  created_at: string;
}

export interface Service {
  id: string;
  barber_id: string;
  salon_id: string | null;
  name: string;
  name_ar: string | null;
  name_fr: string | null;
  category: string;
  description: string | null;
  price: number;
  currency: string;
  duration_minutes: number;
  is_active: boolean;
  sort_order: number;
}

export interface WorkingHour {
  id?: string;
  barber_id: string;
  day_of_week: number; // 0 = Sun, 6 = Sat
  is_working: boolean;
  start_time: string | null; // HH:MM:SS
  end_time: string | null;
  slot_interval_minutes: number;
}

export interface BarberBreak {
  id?: string;
  barber_id: string;
  day_of_week: number | null;
  label: string;
  start_time: string;
  end_time: string;
}

export interface SpecialAvailability {
  id?: string;
  barber_id: string;
  date: string; // YYYY-MM-DD
  is_closed: boolean;
  start_time: string | null;
  end_time: string | null;
  reason: string | null;
}

export interface Barber {
  id: string;
  profile_id: string;
  salon_id: string | null;
  slug: string;
  first_name: string;
  last_name: string;
  display_name: string;
  bio: string | null;
  phone: string;
  whatsapp_number: string;
  salon_name: string;
  address: string;
  city: string;
  region: string;
  cancellation_min_hours: number;
  timezone: string;
  is_profile_complete: boolean;
  is_validated: boolean;
  is_published: boolean;
  accepts_bookings: boolean;
  rating_avg: number;
  rating_count: number;
  location?: BarberLocation | null;
  photos?: BarberPhoto[];
  services?: Service[];
}

export interface Appointment {
  id: string;
  reference_code: string;
  salon_id: string | null;
  barber_id: string;
  service_id: string | null;
  client_id: string | null;
  client_profile_id: string | null;
  is_guest: boolean;
  client_name_snapshot: string;
  client_phone_snapshot: string;
  whatsapp_opt_in: boolean;
  service_name_snapshot: string;
  price_snapshot: number;
  duration_snapshot: number;
  currency_snapshot: string;
  appointment_date: string;
  start_time: string;
  end_time: string;
  starts_at: string;
  ends_at: string;
  status: AppointmentStatus;
  payment_status: PaymentStatus;
  paid_amount: number;
  notes: string | null;
  cancellation_reason: string | null;
  cancelled_at: string | null;
  completed_at: string | null;
  created_at: string;
  barber?: Pick<Barber, 'id' | 'slug' | 'display_name' | 'salon_name' | 'city' | 'region' | 'address' | 'phone' | 'cancellation_min_hours'>;
}

export interface Review {
  id: string;
  appointment_id: string;
  barber_id: string;
  client_id: string;
  rating: number;
  comment: string | null;
  is_visible: boolean;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  type: string;
  title_ar: string;
  title_fr: string;
  body_ar: string;
  body_fr: string;
  appointment_id: string | null;
  is_read: boolean;
  created_at: string;
}

export const SUBSCRIPTION_PLANS: Record<
  SubscriptionPlanCode,
  { months: number; priceTnd: number; labelAr: string; labelFr: string }
> = {
  '2m': { months: 2, priceTnd: 20, labelAr: 'شهران (2 mois)', labelFr: '2 mois' },
  '6m': { months: 6, priceTnd: 40, labelAr: '6 أشهر (6 mois)', labelFr: '6 mois' },
  '12m': { months: 12, priceTnd: 80, labelAr: 'سنة كاملة (1 an)', labelFr: '1 an' },
};

export const TUNISIA_REGIONS = [
  'Tunis',
  'Ariana',
  'Ben Arous',
  'Manouba',
  'Nabeul',
  'Zaghouan',
  'Bizerte',
  'Béja',
  'Jendouba',
  'Le Kef',
  'Siliana',
  'Sousse',
  'Monastir',
  'Mahdia',
  'Sfax',
  'Kairouan',
  'Kasserine',
  'Sidi Bouzid',
  'Gabès',
  'Médenine',
  'Tataouine',
  'Gafsa',
  'Tozeur',
  'Kébili',
] as const;

export const TECHNICAL_SERVICE_PRESETS = [
  { key: 'degrade', labelAr: 'Dégradé', labelFr: 'Dégradé', category: 'coupe' },
  { key: 'fade', labelAr: 'Skin Fade', labelFr: 'Skin Fade', category: 'coupe' },
  { key: 'taper', labelAr: 'Taper Fade', labelFr: 'Taper Fade', category: 'coupe' },
  { key: 'brushing', labelAr: 'Brushing', labelFr: 'Brushing', category: 'styling' },
  { key: 'barbe', labelAr: 'Barbe & Line-up', labelFr: 'Barbe & Line-up', category: 'barbe' },
  { key: 'pack', labelAr: 'Pack Dégradé + Barbe + Brushing', labelFr: 'Pack Dégradé + Barbe + Brushing', category: 'pack' },
  { key: 'soin', labelAr: 'Soin visage', labelFr: 'Soin visage', category: 'soin' },
  { key: 'keratine', labelAr: 'Kératine / Protéine', labelFr: 'Kératine / Protéine', category: 'soin' },
] as const;
