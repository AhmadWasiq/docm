-- Safe AI Call System Migration - Handles existing tables
-- Run this in Supabase Dashboard → SQL Editor

-- Create remaining tables that might not exist
CREATE TABLE IF NOT EXISTS ai_call_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  configuration_id UUID REFERENCES ai_call_configurations(id) ON DELETE CASCADE,
  twilio_call_sid TEXT UNIQUE NOT NULL,
  patient_phone_number TEXT,
  call_duration INTEGER DEFAULT 0,
  conversation_summary TEXT,
  conversation_transcript JSONB,
  transferred_to_human BOOLEAN DEFAULT false,
  transfer_reason TEXT,
  call_status TEXT DEFAULT 'in_progress' CHECK (call_status IN ('in_progress', 'completed', 'transferred', 'failed', 'abandoned')),
  started_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  ended_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_call_faqs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  configuration_id UUID REFERENCES ai_call_configurations(id) ON DELETE CASCADE,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  category TEXT DEFAULT 'general',
  keywords TEXT[],
  is_active BOOLEAN DEFAULT true,
  usage_count INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes if they don't exist
DO $$ 
BEGIN
  -- ai_call_configurations indexes
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_ai_call_configurations_doctor_id') THEN
    CREATE INDEX idx_ai_call_configurations_doctor_id ON ai_call_configurations(doctor_id);
  END IF;
  
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_ai_call_configurations_twilio_phone') THEN
    CREATE INDEX idx_ai_call_configurations_twilio_phone ON ai_call_configurations(twilio_phone_number);
  END IF;
  
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_ai_call_configurations_status') THEN
    CREATE INDEX idx_ai_call_configurations_status ON ai_call_configurations(status);
  END IF;

  -- ai_call_sessions indexes
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_ai_call_sessions_configuration_id') THEN
    CREATE INDEX idx_ai_call_sessions_configuration_id ON ai_call_sessions(configuration_id);
  END IF;
  
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_ai_call_sessions_call_sid') THEN
    CREATE INDEX idx_ai_call_sessions_call_sid ON ai_call_sessions(twilio_call_sid);
  END IF;
  
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_ai_call_sessions_started_at') THEN
    CREATE INDEX idx_ai_call_sessions_started_at ON ai_call_sessions(started_at);
  END IF;

  -- ai_call_faqs indexes
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_ai_call_faqs_configuration_id') THEN
    CREATE INDEX idx_ai_call_faqs_configuration_id ON ai_call_faqs(configuration_id);
  END IF;
  
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_ai_call_faqs_category') THEN
    CREATE INDEX idx_ai_call_faqs_category ON ai_call_faqs(category);
  END IF;
  
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_ai_call_faqs_active') THEN
    CREATE INDEX idx_ai_call_faqs_active ON ai_call_faqs(is_active);
  END IF;
END $$;

-- Enable RLS on all tables
ALTER TABLE ai_call_configurations ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_call_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_call_faqs ENABLE ROW LEVEL SECURITY;

-- Create policies (DROP IF EXISTS first to avoid conflicts)
DROP POLICY IF EXISTS "Users can view own AI call configurations" ON ai_call_configurations;
CREATE POLICY "Users can view own AI call configurations" ON ai_call_configurations
  FOR SELECT USING (auth.uid() = doctor_id);

DROP POLICY IF EXISTS "Users can insert own AI call configurations" ON ai_call_configurations;
CREATE POLICY "Users can insert own AI call configurations" ON ai_call_configurations
  FOR INSERT WITH CHECK (auth.uid() = doctor_id);

DROP POLICY IF EXISTS "Users can update own AI call configurations" ON ai_call_configurations;
CREATE POLICY "Users can update own AI call configurations" ON ai_call_configurations
  FOR UPDATE USING (auth.uid() = doctor_id);

DROP POLICY IF EXISTS "Users can view own call sessions" ON ai_call_sessions;
CREATE POLICY "Users can view own call sessions" ON ai_call_sessions
  FOR SELECT USING (
    configuration_id IN (
      SELECT id FROM ai_call_configurations WHERE doctor_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "System can insert call sessions" ON ai_call_sessions;
CREATE POLICY "System can insert call sessions" ON ai_call_sessions
  FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "System can update call sessions" ON ai_call_sessions;
CREATE POLICY "System can update call sessions" ON ai_call_sessions
  FOR UPDATE WITH CHECK (true);

DROP POLICY IF EXISTS "Users can manage own FAQs" ON ai_call_faqs;
CREATE POLICY "Users can manage own FAQs" ON ai_call_faqs
  FOR ALL USING (
    configuration_id IN (
      SELECT id FROM ai_call_configurations WHERE doctor_id = auth.uid()
    )
  );

-- Create function for timestamps
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Create triggers (DROP IF EXISTS first)
DROP TRIGGER IF EXISTS update_ai_call_configurations_updated_at ON ai_call_configurations;
CREATE TRIGGER update_ai_call_configurations_updated_at 
  BEFORE UPDATE ON ai_call_configurations 
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_ai_call_faqs_updated_at ON ai_call_faqs;
CREATE TRIGGER update_ai_call_faqs_updated_at 
  BEFORE UPDATE ON ai_call_faqs 
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Verify tables exist
SELECT 
  'ai_call_configurations' as table_name,
  count(*) as row_count
FROM ai_call_configurations
UNION ALL
SELECT 
  'ai_call_sessions' as table_name,
  count(*) as row_count  
FROM ai_call_sessions
UNION ALL
SELECT 
  'ai_call_faqs' as table_name,
  count(*) as row_count
FROM ai_call_faqs;
