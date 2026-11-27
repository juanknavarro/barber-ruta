export type AppointmentStatus =
  | 'pendiente'
  | 'confirmada'
  | 'alistando'
  | 'en_camino'
  | 'en_sitio'
  | 'completada'
  | 'cancelada'
  | 'no_asistio';

export type PaymentMethod = 'efectivo' | 'transferencia' | 'mixto';

export type OperationMode = 'domicilio' | 'local' | 'hibrido';

export type ServiceMode = 'domicilio' | 'local';

export type SubscriptionStatus = 'active' | 'trial' | 'suspended';

export type AdminRole = 'superadmin' | 'barber' | 'admin';

export type BankEntity = 'nequi' | 'bancolombia' | 'daviplata' | 'bbva' | 'movii' | 'otro' | (string & {});

export interface CustomBankConfig {
  id: string;
  label: string;
  active: boolean;
}

export interface TransferItem {
  id: string;
  bank: BankEntity;
  amount: number;
  reference?: string;
}

export interface BarberConfig {
  id: string;
  barber_id?: string;
  business_name: string;
  barber_name: string;
  phone: string;
  base_address: string;
  base_lat: number;
  base_lng: number;
  work_start_time: string; // e.g., "08:00:00"
  work_end_time: string;   // e.g., "19:00:00"
  buffer_minutes: number;
  operation_mode?: OperationMode;
  logo_url?: string | null;
  custom_banks?: CustomBankConfig[] | null;
  created_at: string;
  updated_at: string;
}

export interface Admin {
  id: string;
  username: string;
  identification: string;
  email: string;
  password_hash: string;
  full_name: string;
  role: AdminRole | string;
  slug?: string | null;
  subscription_status?: SubscriptionStatus;
  subscription_expires_at?: string | null;
  plan_name?: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Service {
  id: string;
  barber_id?: string;
  name: string;
  description: string | null;
  duration_minutes: number;
  price: number;
  active: boolean;
  created_at: string;
}

export interface Client {
  id: string;
  barber_id?: string;
  phone: string;
  full_name: string;
  address_text: string;
  address_reference: string | null;
  lat: number;
  lng: number;
  total_visits: number;
  no_shows: number;
  last_visit_date: string | null;
  created_at: string;
}

export interface Appointment {
  id: string;
  barber_id?: string;
  tracking_token: string;
  client_id: string;
  service_id: string;
  appointment_date: string; // YYYY-MM-DD
  start_time: string;       // HH:mm:ss
  end_time: string;         // HH:mm:ss
  travel_time_minutes: number;
  service_mode?: ServiceMode;
  price: number;
  status: AppointmentStatus;
  whatsapp_notified: boolean;
  barber_current_lat: number | null;
  barber_current_lng: number | null;
  payment_method?: PaymentMethod | null;
  cash_amount?: number | null;
  transfer_amount?: number | null;
  transfer_breakdown?: TransferItem[] | null;
  cancellation_reason?: string | null;
  notes?: string | null;
  created_at: string;
  updated_at: string;
}

// Joined representation for dashboard and tracking views
export interface AppointmentWithDetails extends Appointment {
  client: Client;
  service: Service;
}

// Routing types for OSRM calculations
export interface RouteCalculationResult {
  distanceKm: number;
  durationMinutes: number;
  isFallback: boolean;
  geometry?: string;
}

// Database schema definition for Supabase client typing
export interface Database {
  public: {
    Tables: {
      barber_config: {
        Row: BarberConfig;
        Insert: Omit<BarberConfig, 'id' | 'created_at' | 'updated_at'> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Omit<BarberConfig, 'id'>>;
      };
      services: {
        Row: Service;
        Insert: Omit<Service, 'id' | 'created_at'> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<Omit<Service, 'id'>>;
      };
      clients: {
        Row: Client;
        Insert: Omit<Client, 'id' | 'total_visits' | 'no_shows' | 'created_at'> & {
          id?: string;
          total_visits?: number;
          no_shows?: number;
          created_at?: string;
        };
        Update: Partial<Omit<Client, 'id'>>;
      };
      appointments: {
        Row: Appointment;
        Insert: Omit<Appointment, 'id' | 'created_at' | 'updated_at'> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Omit<Appointment, 'id'>>;
      };
    };
  };
}

