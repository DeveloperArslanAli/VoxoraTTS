'use client';

/**
 * Auth Context Provider
 *
 * Provides authentication state throughout the application.
 * Subscribes to Supabase auth state changes and loads user profile.
 *
 * Usage:
 *   1. Wrap the app in <AuthProvider> (root layout)
 *   2. Access state via useAuth() in any client component
 *
 * Sprint: S1.06 — Auth Flow Integration
 * @see docs/11-SECURITY-DESIGN.md Section 2
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { User } from '@supabase/supabase-js';

import { createClient } from '@/lib/supabase/client';
import type { Profile } from '@/types/tables';

// ---------------------------------------------------------------------------
// Context type
// ---------------------------------------------------------------------------

/** Values exposed by the auth context */
export interface AuthContextValue {
  /** Supabase Auth user (null when signed out) */
  user: User | null;
  /** User profile from the profiles table (null when signed out or loading) */
  profile: Profile | null;
  /** Whether auth state is still being determined */
  isLoading: boolean;
  /** Convenience boolean — true when a user session exists */
  isAuthenticated: boolean;
  /** Navigate to the login page to begin sign-in */
  signIn: () => void;
  /** Sign out: clears Supabase + Firebase sessions and redirects to login */
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

// ---------------------------------------------------------------------------
// Provider component
// ---------------------------------------------------------------------------

interface AuthProviderProps {
  children: ReactNode;
}

/**
 * Wraps the application to provide auth state via React context.
 * Must be placed inside the root layout's `<body>`.
 */
export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Browser-side Supabase singleton (cookie-backed via @supabase/ssr)
  const supabase = useMemo(() => createClient(), []);

  // ------ Profile fetcher ---------------------------------------------------
  const fetchProfile = useCallback(
    async (userId: string) => {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).single();

      if (error) {
        console.error('[AuthProvider] Failed to fetch profile:', error.message);
        setProfile(null);
        return;
      }

      setProfile(data);
    },
    [supabase],
  );

  // ------ Initialise auth + subscribe to changes ----------------------------
  useEffect(() => {
    let mounted = true;
    let initialised = false;

    // Safety timeout: if auth never resolves in 8 s, stop showing skeleton.
    const timer = setTimeout(() => {
      if (mounted && !initialised) {
        console.warn('[AuthProvider] Auth init timed out — clearing loading state');
        setIsLoading(false);
      }
    }, 8000);

    const handleSession = async (session: { user: User } | null) => {
      if (!mounted) return;
      if (session?.user) {
        setUser(session.user);
        await fetchProfile(session.user.id);
      } else {
        setUser(null);
        setProfile(null);
      }
    };

    // 1. Subscribe to auth state changes (including INITIAL_SESSION)
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!mounted) return;

      if (
        event === 'INITIAL_SESSION' ||
        event === 'SIGNED_IN' ||
        event === 'TOKEN_REFRESHED' ||
        event === 'USER_UPDATED'
      ) {
        await handleSession(session);
        if (!initialised && mounted) {
          initialised = true;
          setIsLoading(false);
          clearTimeout(timer);
        }
      } else if (event === 'SIGNED_OUT') {
        setUser(null);
        setProfile(null);
        if (!initialised && mounted) {
          initialised = true;
          setIsLoading(false);
          clearTimeout(timer);
        }
      }
    });

    // 2. Fallback: if INITIAL_SESSION doesn't fire (older versions),
    //    read the session from cookies manually.
    const initAuth = async () => {
      // Give onAuthStateChange time to fire INITIAL_SESSION first
      await new Promise((r) => setTimeout(r, 100));
      if (initialised || !mounted) return;

      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!mounted || initialised) return;
        await handleSession(session);
      } catch (error) {
        console.error('[AuthProvider] Failed to initialise auth:', error);
        if (mounted) {
          setUser(null);
          setProfile(null);
        }
      } finally {
        if (mounted && !initialised) {
          initialised = true;
          setIsLoading(false);
          clearTimeout(timer);
        }
      }
    };

    initAuth();

    return () => {
      mounted = false;
      clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, [supabase, fetchProfile]);

  // ------ signIn (navigate to login page) -----------------------------------
  const signIn = useCallback(() => {
    window.location.href = '/login';
  }, []);

  // ------ signOut (server logout → Firebase logout → local cleanup) ---------
  const signOut = useCallback(async () => {
    try {
      // Server-side: invalidate session & clear cookies
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch (error) {
      console.error('[AuthProvider] Logout API error:', error);
    }

    try {
      // Firebase: clear the Firebase session
      const { signOutFirebase } = await import('@/lib/firebase/auth');
      await signOutFirebase();
    } catch (error) {
      console.error('[AuthProvider] Firebase sign-out error:', error);
    }

    // Browser client: clear local Supabase state
    await supabase.auth.signOut();

    setUser(null);
    setProfile(null);

    // Hard redirect to login — ensures all cached state is dropped
    window.location.href = '/login';
  }, [supabase]);

  // ------ Memoised context value -------------------------------------------
  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      isLoading,
      isAuthenticated: !!user,
      signIn,
      signOut,
    }),
    [user, profile, isLoading, signIn, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

/**
 * Access authentication state from any client component.
 * Must be rendered inside an `<AuthProvider>`.
 *
 * @example
 *   const { user, profile, isAuthenticated, signOut } = useAuth();
 */
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an <AuthProvider>.');
  }
  return context;
}
