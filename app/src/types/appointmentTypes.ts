export interface AppointmentType {
  id: string;
  user_id: string;
  name: string;
  duration_minutes: number;
  color: string;
  description?: string;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface AppointmentTypeInsert {
  user_id: string;
  name: string;
  duration_minutes: number;
  color?: string;
  description?: string;
  is_active?: boolean;
  sort_order?: number;
}

export interface AppointmentTypeUpdate {
  name?: string;
  duration_minutes?: number;
  color?: string;
  description?: string;
  is_active?: boolean;
  sort_order?: number;
}

// Default appointment types for new users
export const DEFAULT_APPOINTMENT_TYPES: Omit<AppointmentTypeInsert, 'user_id'>[] = [
  {
    name: 'Consultation générale',
    duration_minutes: 60,
    color: '#3B82F6',
    description: 'Consultation standard',
    sort_order: 1,
  },
  {
    name: 'Consultation de suivi',
    duration_minutes: 30,
    color: '#10B981',
    description: 'Visite de contrôle rapide',
    sort_order: 2,
  },
  {
    name: 'Consultation esthétique',
    duration_minutes: 45,
    color: '#8B5CF6',
    description: 'Consultation spécialisée esthétique',
    sort_order: 3,
  },
  {
    name: 'Consultation cheveux',
    duration_minutes: 60,
    color: '#F59E0B',
    description: 'Consultation capillaire spécialisée',
    sort_order: 4,
  },
  {
    name: 'Injection',
    duration_minutes: 30,
    color: '#DC2626',
    description: 'Séance d\'injection',
    sort_order: 5,
  },
];