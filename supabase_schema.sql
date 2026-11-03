-- ==============================================================================
-- BarberRuta - Esquema de Base de Datos para Supabase
-- SaaS PWA para Barberos a Domicilio con Cálculo de Tiempos de Traslado
-- ==============================================================================

-- Habilitar extensión para UUIDs si no está habilitada
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ------------------------------------------------------------------------------
-- 1. ENUMS
-- ------------------------------------------------------------------------------
DO $$ BEGIN
    CREATE TYPE appointment_status AS ENUM (
        'pendiente',
        'confirmada',
        'alistando',
        'en_camino',
        'en_sitio',
        'completada',
        'cancelada',
        'no_asistio'
    );

EXCEPTION WHEN duplicate_object THEN null;

END $$;

-- ------------------------------------------------------------------------------
-- 2. TABLA: barber_config
-- Configuración operativa de la base del barbero, horarios y tiempos de holgura
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS barber_config (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
    business_name TEXT NOT NULL DEFAULT 'BarberRuta',
    barber_name TEXT NOT NULL DEFAULT 'Barbero Pro',
    phone TEXT NOT NULL DEFAULT '+573000000000',
    base_address TEXT NOT NULL,
    base_lat DOUBLE PRECISION NOT NULL,
    base_lng DOUBLE PRECISION NOT NULL,
    work_start_time TIME WITHOUT TIME ZONE NOT NULL DEFAULT '08:00:00',
    work_end_time TIME WITHOUT TIME ZONE NOT NULL DEFAULT '19:00:00',
    buffer_minutes INTEGER NOT NULL DEFAULT 15,
    custom_banks JSONB DEFAULT '[
      {"id": "nequi", "label": "Nequi", "active": true},
      {"id": "bancolombia", "label": "Bancolombia", "active": true},
      {"id": "daviplata", "label": "Daviplata", "active": true},
      {"id": "bbva", "label": "BBVA", "active": true},
      {"id": "movii", "label": "Movii", "active": true},
      {"id": "otro", "label": "Otro Banco", "active": true}
    ]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------------------------
-- 3. TABLA: services
-- Catálogo de servicios ofrecidos con duración estimada y tarifas en COP
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS services (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
    name TEXT NOT NULL,
    description TEXT,
    duration_minutes INTEGER NOT NULL CHECK (duration_minutes > 0),
    price NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
    active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------------------------
-- 4. TABLA: clients
-- Clientes identificados rápidamente por teléfono sin requerir contraseñas
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS clients (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
    phone TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    address_text TEXT NOT NULL,
    address_reference TEXT,
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    total_visits INTEGER NOT NULL DEFAULT 0 CHECK (total_visits >= 0),
    no_shows INTEGER NOT NULL DEFAULT 0 CHECK (no_shows >= 0),
    last_visit_date TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Índice rápido para búsqueda instantánea por número de teléfono
CREATE INDEX IF NOT EXISTS idx_clients_phone ON clients (phone);

-- ------------------------------------------------------------------------------
-- 5. TABLA: appointments
-- Citas agendadas con cálculo de traslado, token único de tracking y coordenadas
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS appointments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
    tracking_token TEXT NOT NULL UNIQUE,
    client_id UUID NOT NULL REFERENCES clients (id) ON DELETE RESTRICT,
    service_id UUID NOT NULL REFERENCES services (id) ON DELETE RESTRICT,
    appointment_date DATE NOT NULL,
    start_time TIME WITHOUT TIME ZONE NOT NULL,
    end_time TIME WITHOUT TIME ZONE NOT NULL,
    travel_time_minutes INTEGER NOT NULL DEFAULT 0 CHECK (travel_time_minutes >= 0),
    price NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
    status appointment_status NOT NULL DEFAULT 'pendiente',
    whatsapp_notified BOOLEAN NOT NULL DEFAULT false,
    barber_current_lat DOUBLE PRECISION,
    barber_current_lng DOUBLE PRECISION,
    payment_method VARCHAR(30) CHECK (payment_method IN ('efectivo', 'transferencia', 'mixto')),
    cash_amount NUMERIC(12, 2) DEFAULT 0 CHECK (cash_amount >= 0),
    transfer_amount NUMERIC(12, 2) DEFAULT 0 CHECK (transfer_amount >= 0),
    transfer_breakdown JSONB DEFAULT '[]'::jsonb,
    cancellation_reason TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Asegurar columnas en caso de bases de datos existentes
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS payment_method VARCHAR(30) CHECK (payment_method IN ('efectivo', 'transferencia', 'mixto'));
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS cash_amount NUMERIC(12, 2) DEFAULT 0 CHECK (cash_amount >= 0);
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS transfer_amount NUMERIC(12, 2) DEFAULT 0 CHECK (transfer_amount >= 0);
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS transfer_breakdown JSONB DEFAULT '[]'::jsonb;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS cancellation_reason TEXT;

ALTER TABLE barber_config ADD COLUMN IF NOT EXISTS custom_banks JSONB DEFAULT '[
  {"id": "nequi", "label": "Nequi", "active": true},
  {"id": "bancolombia", "label": "Bancolombia", "active": true},
  {"id": "daviplata", "label": "Daviplata", "active": true},
  {"id": "bbva", "label": "BBVA", "active": true},
  {"id": "movii", "label": "Movii", "active": true},
  {"id": "otro", "label": "Otro Banco", "active": true}
]'::jsonb;

-- Recargar caché de PostgREST para reflejar nuevas columnas
NOTIFY pgrst, 'reload schema';

-- Índices estratégicos para performance en consultas de agenda y tracking
CREATE INDEX IF NOT EXISTS idx_appointments_tracking_token ON appointments (tracking_token);

CREATE INDEX IF NOT EXISTS idx_appointments_date_time ON appointments (appointment_date, start_time);

CREATE INDEX IF NOT EXISTS idx_appointments_client_id ON appointments (client_id);

CREATE INDEX IF NOT EXISTS idx_appointments_status ON appointments (status);

-- ------------------------------------------------------------------------------
-- 6. TABLA: admins
-- Administradores y barberos autorizados para el acceso al panel de control
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS admins (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
    username VARCHAR(50) UNIQUE NOT NULL,
    identification VARCHAR(30) UNIQUE NOT NULL, -- Cédula de ciudadanía
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    role VARCHAR(50) NOT NULL DEFAULT 'admin',
    active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admins_username ON admins (username);
CREATE INDEX IF NOT EXISTS idx_admins_identification ON admins (identification);
CREATE INDEX IF NOT EXISTS idx_admins_email ON admins (email);

-- ------------------------------------------------------------------------------
-- 7. FUNCIÓN Y TRIGGERS PARA UPDATED_AT
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_barber_config_updated_at ON barber_config;

CREATE TRIGGER trigger_barber_config_updated_at
    BEFORE UPDATE ON barber_config
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS trigger_appointments_updated_at ON appointments;

CREATE TRIGGER trigger_appointments_updated_at
    BEFORE UPDATE ON appointments
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS trigger_admins_updated_at ON admins;

CREATE TRIGGER trigger_admins_updated_at
    BEFORE UPDATE ON admins
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- ------------------------------------------------------------------------------
-- 8. HABILITACIÓN DE REALTIME PARA SEGUIMIENTO EN VIVO (ESTILO DELIVERY)
-- ------------------------------------------------------------------------------
-- Añadir tabla appointments a la publicación de realtime de Supabase
ALTER PUBLICATION supabase_realtime ADD TABLE appointments;

-- ------------------------------------------------------------------------------
-- 9. POLÍTICAS DE ACCESO (ROW LEVEL SECURITY)
-- Permite agendamiento público, consulta por tracking_token y gestión general
-- ------------------------------------------------------------------------------
ALTER TABLE barber_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE services ENABLE ROW LEVEL SECURITY;
ALTER TABLE clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE admins ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Permitir lectura de admins para auth" ON admins FOR SELECT USING (true);
CREATE POLICY "Permitir modificacion de admins" ON admins FOR ALL USING (true) WITH CHECK (true);

-- Configuración: Lectura pública para obtener ubicación base y horarios
CREATE POLICY "Permitir lectura publica de barber_config" ON barber_config FOR
SELECT USING (true);

-- Configuración: Modificación permitida (para el barbero)
CREATE POLICY "Permitir modificacion de barber_config" ON barber_config FOR ALL USING (true)
WITH
    CHECK (true);

-- Servicios: Lectura pública de servicios activos
CREATE POLICY "Permitir lectura publica de services" ON services FOR
SELECT USING (true);

-- Servicios: Gestión completa
CREATE POLICY "Permitir gestion de services" ON services FOR ALL USING (true)
WITH
    CHECK (true);

-- Clientes: Lectura y registro público (por teléfono/agendamiento)
CREATE POLICY "Permitir lectura y registro publico de clients" ON clients FOR ALL USING (true)
WITH
    CHECK (true);

-- Citas: Lectura pública (usado por el tracking y el calendario del día)
CREATE POLICY "Permitir acceso a appointments" ON appointments FOR ALL USING (true)
WITH
    CHECK (true);

-- ------------------------------------------------------------------------------
-- 9. DATOS SEMILLA (SEED DATA)
-- Configuración base en Bogotá (Chapinero/Zona Rosa) y 4 servicios típicos en COP
-- ------------------------------------------------------------------------------

-- Configuración inicial del Barbero
INSERT INTO
    barber_config (
        business_name,
        barber_name,
        phone,
        base_address,
        base_lat,
        base_lng,
        work_start_time,
        work_end_time,
        buffer_minutes
    )
VALUES (
        'BarberRuta VIP Domicilios',
        'Carlos "El Mago" Mendoza',
        '+573001234567',
        'Calle 41 # 15-20, Centro, Montería',
        8.7509,
        -75.8814,
        '08:00:00',
        '19:00:00',
        15
    )
ON CONFLICT DO NOTHING;

-- Catálogo de 4 servicios típicos en pesos colombianos (COP)
INSERT INTO
    services (
        name,
        description,
        duration_minutes,
        price,
        active
    )
VALUES (
        'Corte Clásico & Fade Urbano',
        'Corte moderno con degradado a navaja o máquina, lavado express y peinado con pomada mate.',
        45,
        28000.00,
        true
    ),
    (
        'Barba Spa & Toalla Caliente',
        'Perfilado con navaja higiénica, tratamiento de aceites esenciales hidratantes y toalla caliente relajante.',
        30,
        20000.00,
        true
    ),
    (
        'Combo VIP: Corte + Barba + Mascarilla',
        'Experiencia completa a domicilio: Fade pulido, diseño de barba, mascarilla negra exfoliante y toalla tibia.',
        60,
        45000.00,
        true
    ),
    (
        'Corte Infantil / Joven',
        'Corte paciente y con estilo para niños y adolescentes en la comodidad de su hogar.',
        35,
        22000.00,
        true
    )
ON CONFLICT DO NOTHING;

-- Administrador por defecto para acceso al panel
-- Usuario: barbero | Cédula: 123456789 | Correo: admin@barberruta.com
-- Contraseña inicial: BarberRuta2026! (o barbero123)
INSERT INTO admins (
    username,
    identification,
    email,
    password_hash,
    full_name,
    role
) VALUES (
    'barbero',
    '123456789',
    'admin@barberruta.com',
    '3526d715181acb9431c71f2f1d689233abffc2064c1abdd1380178d482bb55d3', -- SHA-256 de 'BarberRuta2026!'
    'Carlos "El Mago" Mendoza',
    'admin'
) ON CONFLICT (username) DO NOTHING;


-- Administrador por defecto para acceso al panel
-- Usuario: barbero | Cédula: 123456789 | Correo: admin@barberruta.com
-- Contraseña inicial: BarberRuta2026! (o barbero123)
INSERT INTO admins (
    username,
    identification,
    email,
    password_hash,
    full_name,
    role
) VALUES (
    'barbero',
    '123456789',
    'admin@barberruta.com',
    '3526d715181acb9431c71f2f1d689233abffc2064c1abdd1380178d482bb55d3', -- SHA-256 de 'BarberRuta2026!'
    'Carlos "El Mago" Mendoza',
    'admin'
) ON CONFLICT (username) DO NOTHING;