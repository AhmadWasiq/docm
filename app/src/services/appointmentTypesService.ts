import { supabase } from '@/integrations/supabase/client';
import { AppointmentType, AppointmentTypeInsert, AppointmentTypeUpdate } from '@/types/appointmentTypes';

export class AppointmentTypesService {
  // Get all appointment types for the current user
  static async getAppointmentTypes(): Promise<AppointmentType[]> {
    const { data, error } = await supabase
      .from('appointment_types')
      .select('*')
      .order('sort_order', { ascending: true });

    if (error) {
      console.error('Error fetching appointment types:', error);
      throw error;
    }

    return data || [];
  }

  // Get all appointment types (including inactive ones) for settings
  static async getAllAppointmentTypes(): Promise<AppointmentType[]> {
    const { data, error } = await supabase
      .from('appointment_types')
      .select('*')
      .order('sort_order', { ascending: true });

    if (error) {
      console.error('Error fetching all appointment types:', error);
      throw error;
    }

    return data || [];
  }

  // Create a new appointment type
  static async createAppointmentType(appointmentType: AppointmentTypeInsert): Promise<AppointmentType> {
    const { data, error } = await supabase
      .from('appointment_types')
      .insert(appointmentType)
      .select()
      .single();

    if (error) {
      console.error('Error creating appointment type:', error);
      throw error;
    }

    return data;
  }

  // Update an appointment type
  static async updateAppointmentType(id: string, updates: AppointmentTypeUpdate): Promise<AppointmentType> {
    const { data, error } = await supabase
      .from('appointment_types')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('Error updating appointment type:', error);
      throw error;
    }

    return data;
  }

  // Delete an appointment type (hard delete with cleanup)
  static async deleteAppointmentType(id: string): Promise<void> {
    // First, update any appointments using this type to remove the reference
    const { error: updateError } = await supabase
      .from('appointments')
      .update({ appointment_type_id: null })
      .eq('appointment_type_id', id);

    if (updateError) {
      console.error('Error updating appointments before deleting type:', updateError);
      throw updateError;
    }

    // Now delete the appointment type
    const { error } = await supabase
      .from('appointment_types')
      .delete()
      .eq('id', id);

    if (error) {
      console.error('Error deleting appointment type:', error);
      throw error;
    }
  }



  // Reorder appointment types
  static async reorderAppointmentTypes(orderedIds: string[]): Promise<void> {
    const updates = orderedIds.map((id, index) => ({
      id,
      sort_order: index + 1,
    }));

    for (const update of updates) {
      const { error } = await supabase
        .from('appointment_types')
        .update({ sort_order: update.sort_order })
        .eq('id', update.id);

      if (error) {
        console.error('Error reordering appointment types:', error);
        throw error;
      }
    }
  }

  // Get appointment type by ID
  static async getAppointmentTypeById(id: string): Promise<AppointmentType | null> {
    const { data, error } = await supabase
      .from('appointment_types')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        return null; // Not found
      }
      console.error('Error fetching appointment type:', error);
      throw error;
    }

    return data;
  }
}

export default AppointmentTypesService;