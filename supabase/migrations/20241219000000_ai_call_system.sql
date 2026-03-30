-- AI Call System Database Schema
-- Creates tables for multi-clinic AI call management

-- AI Call Configuration for each doctor/clinic
CREATE TABLE IF NOT EXISTS ai_call_configurations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  clinic_name TEXT NOT NULL,
  original_phone_number TEXT NOT NULL,
  twilio_phone_number TEXT UNIQUE,
  greeting_message TEXT DEFAULT 'Bonjour, je suis l''assistant IA. Comment puis-je vous aider?',
  ai_instructions TEXT DEFAULT 'You are a helpful medical receptionist assistant. Be polite and professional.',
  availability_hours JSONB DEFAULT '{"monday": "09:00-17:00", "tuesday": "09:00-17:00", "wednesday": "09:00-17:00", "thursday": "09:00-17:00", "friday": "09:00-17:00", "saturday": "closed", "sunday": "closed"}',
  transfer_keywords TEXT[] DEFAULT ARRAY['urgence', 'emergency', 'rendez-vous', 'appointment', 'prescription', 'docteur'],
  status TEXT DEFAULT 'inactive' CHECK (status IN ('active', 'inactive', 'setup')),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Call Sessions and Logs
CREATE TABLE IF NOT EXISTS ai_call_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  configuration_id UUID REFERENCES ai_call_configurations(id) ON DELETE CASCADE,
  twilio_call_sid TEXT UNIQUE NOT NULL,
  patient_phone_number TEXT,
  call_duration INTEGER DEFAULT 0, -- seconds
  conversation_summary TEXT,
  conversation_transcript JSONB, -- Store full conversation
  transferred_to_human BOOLEAN DEFAULT false,
  transfer_reason TEXT,
  call_status TEXT DEFAULT 'in_progress' CHECK (call_status IN ('in_progress', 'completed', 'transferred', 'failed', 'abandoned')),
  started_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  ended_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- FAQ Management for each clinic
CREATE TABLE IF NOT EXISTS ai_call_faqs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  configuration_id UUID REFERENCES ai_call_configurations(id) ON DELETE CASCADE,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  category TEXT DEFAULT 'general', -- 'appointments', 'general', 'emergency', 'hours', 'services'
  keywords TEXT[], -- Keywords that trigger this FAQ
  is_active BOOLEAN DEFAULT true,
  usage_count INTEGER DEFAULT 0, -- Track how often this FAQ is used
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes for better performance
CREATE INDEX idx_ai_call_configurations_doctor_id ON ai_call_configurations(doctor_id);
CREATE INDEX idx_ai_call_configurations_twilio_phone ON ai_call_configurations(twilio_phone_number);
CREATE INDEX idx_ai_call_configurations_status ON ai_call_configurations(status);

CREATE INDEX idx_ai_call_sessions_configuration_id ON ai_call_sessions(configuration_id);
CREATE INDEX idx_ai_call_sessions_call_sid ON ai_call_sessions(twilio_call_sid);
CREATE INDEX idx_ai_call_sessions_started_at ON ai_call_sessions(started_at);

CREATE INDEX idx_ai_call_faqs_configuration_id ON ai_call_faqs(configuration_id);
CREATE INDEX idx_ai_call_faqs_category ON ai_call_faqs(category);
CREATE INDEX idx_ai_call_faqs_active ON ai_call_faqs(is_active);

-- RLS Policies for security
ALTER TABLE ai_call_configurations ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_call_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_call_faqs ENABLE ROW LEVEL SECURITY;

-- Doctors can only see their own configurations
CREATE POLICY "Users can view own AI call configurations" ON ai_call_configurations
  FOR SELECT USING (auth.uid() = doctor_id);

CREATE POLICY "Users can insert own AI call configurations" ON ai_call_configurations
  FOR INSERT WITH CHECK (auth.uid() = doctor_id);

CREATE POLICY "Users can update own AI call configurations" ON ai_call_configurations
  FOR UPDATE USING (auth.uid() = doctor_id);

-- Doctors can only see their own call sessions
CREATE POLICY "Users can view own call sessions" ON ai_call_sessions
  FOR SELECT USING (
    configuration_id IN (
      SELECT id FROM ai_call_configurations WHERE doctor_id = auth.uid()
    )
  );

-- Call sessions are inserted by the system (Edge Functions)
CREATE POLICY "System can insert call sessions" ON ai_call_sessions
  FOR INSERT WITH CHECK (true);

CREATE POLICY "System can update call sessions" ON ai_call_sessions
  FOR UPDATE WITH CHECK (true);

-- Doctors can manage their own FAQs
CREATE POLICY "Users can manage own FAQs" ON ai_call_faqs
  FOR ALL USING (
    configuration_id IN (
      SELECT id FROM ai_call_configurations WHERE doctor_id = auth.uid()
    )
  );

-- Functions to automatically update timestamps
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Triggers for auto-updating timestamps
CREATE TRIGGER update_ai_call_configurations_updated_at 
  BEFORE UPDATE ON ai_call_configurations 
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_ai_call_faqs_updated_at 
  BEFORE UPDATE ON ai_call_faqs 
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Default FAQs will be added by the twilio-management function when doctors set up their configurations
-- This ensures proper foreign key relationships
