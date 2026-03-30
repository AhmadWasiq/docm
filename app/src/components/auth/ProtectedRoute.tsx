"use client";

import { useState, useEffect, ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Loader2 } from 'lucide-react';

interface ProtectedRouteProps {
  children: ReactNode;
}

// localStorage-based auth check to prevent unnecessary loading states
const getStoredAuthSession = () => {
  try {
    const sessionStr = localStorage.getItem('docm_auth_session');
    const timestamp = localStorage.getItem('docm_auth_timestamp');

    // Check if stored data is recent (within 24 hours)
    if (sessionStr && timestamp && Date.now() - parseInt(timestamp) < 24 * 60 * 60 * 1000) {
      return JSON.parse(sessionStr);
    }
  } catch (error) {
    console.error('Error reading stored auth session:', error);
  }
  return null;
};

export default function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { session, loading } = useAuth();
  const location = useLocation();

  // Use localStorage to get immediate auth state and prevent loading flicker
  const storedSession = getStoredAuthSession();
  const hasValidAuth = session || storedSession;

  // Only show loading if we have no stored session AND auth is still loading
  if (loading && !storedSession) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!hasValidAuth) {
    // User not logged in, redirect to login page
    // Pass the original location trying to be accessed
    console.log("No session found, redirecting to login");
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // User is logged in (either from React state or localStorage), render the requested component
  return <>{children}</>;
}