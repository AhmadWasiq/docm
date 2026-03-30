"use client";

import React, { createContext, useContext, useEffect, useState, ReactNode, useRef, useMemo, useCallback } from 'react';
import { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { useNavigate } from 'react-router-dom';

interface AuthContextType {
  session: Session | null;
  user: User | null;
  loading: boolean;
  signInWithPassword: typeof supabase.auth.signInWithPassword;
  signUp: typeof supabase.auth.signUp;
  signOut: typeof supabase.auth.signOut;
  sendPasswordResetEmail: typeof supabase.auth.resetPasswordForEmail;
  // Add other auth methods as needed, e.g., signInWithOAuth
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// localStorage keys for auth state caching
const AUTH_SESSION_KEY = 'docm_auth_session';
const AUTH_USER_KEY = 'docm_auth_user';
const AUTH_TIMESTAMP_KEY = 'docm_auth_timestamp';

// Helper functions for localStorage auth state
const getStoredAuthState = () => {
  try {
    const sessionStr = localStorage.getItem(AUTH_SESSION_KEY);
    const userStr = localStorage.getItem(AUTH_USER_KEY);
    const timestamp = localStorage.getItem(AUTH_TIMESTAMP_KEY);

    // Check if stored data is recent (within 24 hours)
    if (timestamp && Date.now() - parseInt(timestamp) < 24 * 60 * 60 * 1000) {
      return {
        session: sessionStr ? JSON.parse(sessionStr) : null,
        user: userStr ? JSON.parse(userStr) : null
      };
    }
  } catch (error) {
    console.error('Error reading stored auth state:', error);
  }
  return { session: null, user: null };
};

const storeAuthState = (session: Session | null, user: User | null) => {
  try {
    if (session && user) {
      localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
      localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
      localStorage.setItem(AUTH_TIMESTAMP_KEY, Date.now().toString());
    } else {
      localStorage.removeItem(AUTH_SESSION_KEY);
      localStorage.removeItem(AUTH_USER_KEY);
      localStorage.removeItem(AUTH_TIMESTAMP_KEY);
    }
  } catch (error) {
    console.error('Error storing auth state:', error);
  }
};

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // Initialize state from localStorage to prevent initial loading flicker
  const storedAuth = getStoredAuthState();
  const [session, setSession] = useState<Session | null>(storedAuth.session);
  const [user, setUser] = useState<User | null>(storedAuth.user);
  const [loading, setLoading] = useState(!storedAuth.session); // Don't show loading if we have cached auth
  const navigate = useNavigate();
  const authUpdateTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastAuthStateRef = useRef<string>(''); // Track last auth state to prevent duplicates

  useEffect(() => {
    const getInitialSession = async () => {
      const { data: { session: currentSession } } = await supabase.auth.getSession();
      setSession(currentSession);
      setUser(currentSession?.user ?? null);
      setLoading(false);
    };

    getInitialSession();

    const { data: authListener } = supabase.auth.onAuthStateChange(async (_event, currentSession) => {
      console.log('Auth state changed in AuthContext:', _event, currentSession);

      // Create a stable identifier for the current auth state
      const currentAuthState = currentSession ?
        `${currentSession.user?.id}-${currentSession.access_token?.substring(0, 20)}-${currentSession.expires_at}` :
        'no-session';

      // Skip update if this is the exact same auth state we just processed
      if (lastAuthStateRef.current === currentAuthState) {
        console.log('Skipping duplicate auth state update');
        return;
      }

      lastAuthStateRef.current = currentAuthState;

      // Debounce auth state changes to prevent rapid successive updates that cause blinking
      if (authUpdateTimeoutRef.current) {
        clearTimeout(authUpdateTimeoutRef.current);
      }

      authUpdateTimeoutRef.current = setTimeout(() => {
        const newUser = currentSession?.user ?? null;

        // Store in localStorage for persistence and faster loading
        storeAuthState(currentSession, newUser);

        // For token refresh events, only update localStorage but skip React state updates
        // to prevent unnecessary re-renders that cause blinking
        if (_event === 'TOKEN_REFRESHED' && currentSession && session) {
          console.log('Token refreshed - updating localStorage only, skipping React state update');
          return;
        }

        // Only update React state if actually different
        setSession(prevSession => {
          if (!prevSession && !currentSession) return prevSession;
          if (!prevSession || !currentSession) return currentSession;
          if (prevSession.access_token !== currentSession.access_token ||
              prevSession.expires_at !== currentSession.expires_at ||
              prevSession.user?.id !== currentSession.user?.id) {
            console.log('Updating session state due to significant change');
            return currentSession;
          }
          return prevSession;
        });

        setUser(prevUser => {
          if (!prevUser && !newUser) return prevUser;
          if (!prevUser || !newUser) return newUser;
          if (prevUser.id !== newUser.id) {
            console.log('Updating user state due to user change');
            return newUser;
          }
          return prevUser;
        });
      }, 50); // Reduced to 50ms for faster response while still batching
      
      if (_event === 'PASSWORD_RECOVERY') {
        // User has clicked the password recovery link in their email
        // Supabase has set a recovery session. Navigate to reset password page.
        console.log('Password recovery event detected, navigating to /reset-password');
        navigate('/reset-password');
      }
      
      // If it was a sign-out event, or session becomes null
      if (_event === 'SIGNED_OUT' || !currentSession) {
        // Optionally navigate to login or home page on sign out
        // navigate('/login'); 
      }
      // If it's a sign-in event and we were on the login page, redirect
      // This might need more sophisticated handling based on current route
      // if (_event === 'SIGNED_IN' && window.location.pathname === '/login') {
      //   navigate('/dashboard');
      // }

      // setLoading(false) should only be after initial load.
      // If not loading initially, subsequent changes don't affect global "initial loading" state.
      if (loading) {
        setLoading(false);
      }
    });

    return () => {
      authListener.subscription.unsubscribe();
      // Clean up any pending auth update timeout
      if (authUpdateTimeoutRef.current) {
        clearTimeout(authUpdateTimeoutRef.current);
      }
    };
  }, [navigate]); // Removed loading from dependencies to prevent infinite loop

  // Create stable auth functions that don't change reference
  const signInWithPassword = useCallback((credentials) => supabase.auth.signInWithPassword(credentials), []);
  const signUp = useCallback(async (credentials) => {
    console.log('AuthContext: Checking Supabase client options before signUp:', supabase.auth);
    return supabase.auth.signUp(credentials);
  }, []);
  const signOut = useCallback(async () => {
    const result = await supabase.auth.signOut();
    if (result.error) {
      console.error('Error signing out:', result.error);
    }
    navigate('/login');
    return result;
  }, [navigate]);
  const sendPasswordResetEmail = useCallback((email, options) => supabase.auth.resetPasswordForEmail(email, options), []);

  // Create a stable context value that doesn't change reference unless data actually changes
  const value = useMemo(() => ({
    session,
    user,
    loading,
    signInWithPassword,
    signUp,
    signOut,
    sendPasswordResetEmail,
  }), [session, user, loading, signInWithPassword, signUp, signOut, sendPasswordResetEmail]);

  // Render children only after initial auth check is complete
  if (loading) {
    // You can return a global loading spinner/component here if you have one
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', backgroundColor: '#f0f0f0' }}>
        <p style={{ fontSize: '1.2em', color: '#333' }}>Chargement de l\'authentification...</p>
        {/* Or a more sophisticated spinner component */}
      </div>
    );
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}; 