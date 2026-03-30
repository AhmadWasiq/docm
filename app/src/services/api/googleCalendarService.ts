import { supabase } from "@/integrations/supabase/client";

// Define the interface for calendar events locally or import from a shared types file
export interface CalendarEvent {
  id?: string;
  summary: string;
  description?: string;
  start: {
    dateTime: string;
    timeZone?: string;
  };
  end: {
    dateTime: string;
    timeZone?: string;
  };
  attendees?: Array<{
    email: string;
    displayName?: string;
  }>;
  location?: string;
  colorId?: string;
  status?: 'confirmed' | 'tentative' | 'cancelled';
  sendUpdates?: 'all' | 'externalOnly' | 'none';
}

// Helper function to handle Supabase function invocation
async function invokeCalendarFunction(action: string, payload?: any) {
  const { data, error } = await supabase.functions.invoke('google-calendar-proxy', {
    body: { action, payload },
  });

  if (error) {
    console.error(`Error invoking google-calendar-proxy for action ${action}:`, error);
    let errorMessage = error.message || 'Failed to call calendar proxy function.';
    
    try {
        const errorDetails = JSON.parse(error.context?.responseText || '{}');
        errorMessage = errorDetails.error || errorMessage;
        
        // Handle specific authentication/authorization errors
        if (errorMessage.includes('Google account not connected') || 
            errorMessage.includes('token not found') ||
            errorMessage.includes('Please reconnect your Google account') ||
            errorMessage.includes('access has been revoked')) {
          throw new Error('CALENDAR_AUTH_REQUIRED: Your Google account connection has expired or been revoked. Please reconnect using the Google authentication button in Settings.');
        }
        
        if (errorMessage.includes('refresh token') && errorMessage.includes('available')) {
          throw new Error('CALENDAR_AUTH_EXPIRED: Your Google authentication session has expired. This can happen after long periods of inactivity or if you changed your Google password. Please reconnect your Google account.');
        }
        
        if (errorMessage.includes('No refresh token available')) {
          throw new Error('CALENDAR_REFRESH_TOKEN_MISSING: Your Google account connection is incomplete. This usually happens when reconnecting without proper permissions. Please disconnect and reconnect your Google account with full Calendar access.');
        }
        
    } catch (parseError) {
        // If JSON parsing fails, check if the original error indicates auth issues
        if (error.context?.status === 401) {
          throw new Error('CALENDAR_AUTH_REQUIRED: Your Google account authentication has expired. Please reconnect your Google account.');
        }
    }
    
    throw new Error(errorMessage);
  }
  
  // The function might return specific error structures from Google API
  if (data && data.error) {
     console.error(`Google API Error via proxy for action ${action}:`, data.error, data.details);
     
     // Handle Google API specific errors
     if (data.error.includes && (
         data.error.includes('invalid_grant') || 
         data.error.includes('invalid_token') ||
         data.error.includes('unauthorized') ||
         data.error.includes('access has been revoked'))) {
       throw new Error('CALENDAR_AUTH_REVOKED: Your Google account access has been revoked. Please reconnect your Google account.');
     }
     
     throw new Error(data.error);
  }

  return data;
}

class GoogleCalendarService {
  constructor() {
    // No constructor logic needed now
  }

  /**
   * List user's calendars - Note: This might need its own proxy action if required
   * Keeping the old implementation commented out for reference, but it should use the proxy.
   */
  public async listCalendars(): Promise<any> {
     console.warn("listCalendars might need a dedicated proxy action or is not implemented via proxy yet.");
     // TODO: Implement via invokeCalendarFunction if needed
     // Example structure:
     // return invokeCalendarFunction('listCalendars'); 
     throw new Error('listCalendars not implemented via proxy.');
    /* Old implementation:
    try {
      const accessToken = await googleAuthService.ensureAccessToken(); // Removed
      // ... fetch call ...
    } catch (error) { ... }
    */
  }

  /**
   * Create a new calendar event via Edge Function
   */
  public async createEvent(event: CalendarEvent, calendarId: string = 'primary'): Promise<any> {
    // Construct the payload to match what the Edge Function expects for 'createEvent'
    // The Edge Function expects the event details under an 'eventData' key in the payload.
    return invokeCalendarFunction('createEvent', { eventData: event, calendarId });
  }

  /**
   * List events from a calendar via Edge Function
   */
  public async listEvents(
    calendarId: string = 'primary',
    timeMin?: Date,
    timeMax?: Date,
    maxResults: number = 50
  ): Promise<any> {
    // Convert dates to ISO strings for the proxy
    const payload = {
      calendarId,
      timeMin: timeMin?.toISOString(),
      timeMax: timeMax?.toISOString(),
      maxResults,
    };
    return invokeCalendarFunction('listEvents', payload);
  }

  /**
   * Update an existing calendar event via Edge Function
   */
  public async updateEvent(
    eventId: string,
    event: CalendarEvent,
    calendarId: string = 'primary'
  ): Promise<any> {
    return invokeCalendarFunction('updateEvent', { eventId, event, calendarId });
  }

  /**
   * Update the status of an existing calendar event via Edge Function
   * Note: The proxy function needs to implement this logic (fetch event, update status, PUT back)
   */
  public async updateEventStatus(
    eventId: string,
    status: 'confirmed' | 'tentative' | 'cancelled',
    calendarId: string = 'primary'
  ): Promise<any> {
     console.warn("updateEventStatus requires specific implementation in the Edge Function.");
     // TODO: Implement via invokeCalendarFunction if proxy supports it
     // Example:
     // return invokeCalendarFunction('updateEventStatus', { eventId, status, calendarId });
     throw new Error('updateEventStatus not implemented via proxy.');
  }

  /**
   * Delete a calendar event via Edge Function
   */
  public async deleteEvent(eventId: string, calendarId: string = 'primary'): Promise<any> { // Return type might change
    return invokeCalendarFunction('deleteEvent', { eventId, calendarId });
  }
}

export default new GoogleCalendarService();
