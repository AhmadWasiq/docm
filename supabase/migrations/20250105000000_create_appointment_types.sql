-- Create appointment_types table
CREATE TABLE IF NOT EXISTS appointment_types (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    duration_minutes INTEGER NOT NULL DEFAULT 60,
    color VARCHAR(7) DEFAULT '#3B82F6', -- Hex color for calendar display
    description TEXT,
    is_active BOOLEAN DEFAULT true,
    sort_order INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    
    -- Ensure unique names per user
    UNIQUE(user_id, name)
);

-- Add RLS policies
ALTER TABLE appointment_types ENABLE ROW LEVEL SECURITY;

-- Policy: Users can only see their own appointment types
CREATE POLICY "Users can view own appointment types" ON appointment_types
    FOR SELECT USING (auth.uid() = user_id);

-- Policy: Users can insert their own appointment types
CREATE POLICY "Users can insert own appointment types" ON appointment_types
    FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Policy: Users can update their own appointment types
CREATE POLICY "Users can update own appointment types" ON appointment_types
    FOR UPDATE USING (auth.uid() = user_id);

-- Policy: Users can delete their own appointment types
CREATE POLICY "Users can delete own appointment types" ON appointment_types
    FOR DELETE USING (auth.uid() = user_id);

-- Add appointment_type_id to appointments table
ALTER TABLE appointments 
ADD COLUMN IF NOT EXISTS appointment_type_id UUID REFERENCES appointment_types(id) ON DELETE SET NULL;

-- Create index for better performance
CREATE INDEX IF NOT EXISTS idx_appointment_types_user_id ON appointment_types(user_id);
CREATE INDEX IF NOT EXISTS idx_appointment_types_active ON appointment_types(user_id, is_active);
CREATE INDEX IF NOT EXISTS idx_appointments_type_id ON appointments(appointment_type_id);

-- Insert default appointment types for existing users
INSERT INTO appointment_types (user_id, name, duration_minutes, color, description, sort_order)
SELECT 
    id as user_id,
    'Consultation générale' as name,
    60 as duration_minutes,
    '#3B82F6' as color,
    'Consultation standard' as description,
    1 as sort_order
FROM auth.users
WHERE id NOT IN (SELECT DISTINCT user_id FROM appointment_types WHERE name = 'Consultation générale')
ON CONFLICT (user_id, name) DO NOTHING;

INSERT INTO appointment_types (user_id, name, duration_minutes, color, description, sort_order)
SELECT 
    id as user_id,
    'Consultation de suivi' as name,
    30 as duration_minutes,
    '#10B981' as color,
    'Visite de contrôle rapide' as description,
    2 as sort_order
FROM auth.users
WHERE id NOT IN (SELECT DISTINCT user_id FROM appointment_types WHERE name = 'Consultation de suivi')
ON CONFLICT (user_id, name) DO NOTHING;

INSERT INTO appointment_types (user_id, name, duration_minutes, color, description, sort_order)
SELECT 
    id as user_id,
    'Consultation esthétique' as name,
    45 as duration_minutes,
    '#8B5CF6' as color,
    'Consultation spécialisée esthétique' as description,
    3 as sort_order
FROM auth.users
WHERE id NOT IN (SELECT DISTINCT user_id FROM appointment_types WHERE name = 'Consultation esthétique')
ON CONFLICT (user_id, name) DO NOTHING;

-- Add function to automatically update updated_at
CREATE OR REPLACE FUNCTION update_appointment_types_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger for updated_at
DROP TRIGGER IF EXISTS trigger_update_appointment_types_updated_at ON appointment_types;
CREATE TRIGGER trigger_update_appointment_types_updated_at
    BEFORE UPDATE ON appointment_types
    FOR EACH ROW
    EXECUTE FUNCTION update_appointment_types_updated_at();