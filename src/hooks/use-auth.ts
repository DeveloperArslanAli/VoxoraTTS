/**
 * Auth Hook
 *
 * Re-exports useAuth from the AuthProvider for convenient imports.
 *
 * @example
 *   import { useAuth } from '@/hooks/use-auth';
 *   const { user, profile, isAuthenticated } = useAuth();
 *
 * Sprint: S1.06 — Auth Flow Integration
 */

export { useAuth, type AuthContextValue } from '@/components/providers/auth-provider';
