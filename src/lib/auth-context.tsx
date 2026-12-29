import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { claimGuestOrders } from "@/lib/orders-api";
import { localStore, sessionStore } from "@/lib/storage";

type AdminRole = "viewer" | "manager" | "admin";

// Debug mode tracking
let isDebugMode = false;
const roleSourceRef: { current: 'cache' | 'api' | 'db' | 'none' | null } = { current: null };
const roleResolutionStartRef: { current: number | null } = { current: null };
const debugMessagesRef: { current: string[] } = { current: [] };

type AuthContextValue = {
  user: User | null;
  session: Session | null;
  loading: boolean;
  roleResolved: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  adminRole: AdminRole | null;
  signUpWithPassword: (
    email: string,
    password: string,
    fullName: string,
    phone: string
  ) => Promise<{ error?: string; message?: string }>;
  signInWithPassword: (email: string, password: string) => Promise<{ error?: string; role?: AdminRole | null }>;
  signInWithProvider: (provider: "google") => Promise<{ error?: string }>;
  requestPasswordReset: (email: string) => Promise<{ error?: string }>;
  updatePassword: (newPassword: string) => Promise<{ error?: string }>;
  signOut: () => Promise<void>;
  refreshRole: () => Promise<AdminRole | null>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);
const ADMIN_ROLE_CACHE_KEY = "3d-print-it-admin-role-cache";
/** A remembered role this recent is used as it is, without asking the server. */
const ADMIN_ROLE_FRESH_MS = 10 * 60 * 1000;
/**
 * An older one still opens the admin at once while the server is asked again in the background.
 * It only decides which screens show: the server checks the role itself on every admin request.
 */
const ADMIN_ROLE_CACHE_MS = 24 * 60 * 60 * 1000;
const ROLE_REQUEST_TIMEOUT_MS = 8000;
/** How long signing in waits for the role before moving on; the lookup itself carries on. */
const SIGN_IN_ROLE_WAIT_MS = 1500;

type AdminRoleCache = {
  userId: string;
  role: AdminRole;
  expiresAt: number;
};

function readAdminRoleCache(userId: string): { role: AdminRole; fresh: boolean } | null {
  try {
    const raw = localStore.getItem(ADMIN_ROLE_CACHE_KEY);
    if (!raw) return null;

    const cached = JSON.parse(raw) as AdminRoleCache;
    if (!cached || cached.userId !== userId) return null;
    if (Date.now() > cached.expiresAt) return null;
    const savedAt = cached.expiresAt - ADMIN_ROLE_CACHE_MS;
    return { role: cached.role, fresh: Date.now() - savedAt < ADMIN_ROLE_FRESH_MS };
  } catch {
    return null;
  }
}

function writeAdminRoleCache(userId: string, role: AdminRole | null) {
  try {
    if (!role) {
      localStore.removeItem(ADMIN_ROLE_CACHE_KEY);
      return;
    }

    const cached: AdminRoleCache = {
      userId,
      role,
      expiresAt: Date.now() + ADMIN_ROLE_CACHE_MS,
    };
    localStore.setItem(ADMIN_ROLE_CACHE_KEY, JSON.stringify(cached));
  } catch {
    // Ignore storage failures.
  }
}

async function fetchAdminRoleAttempt(userId: string): Promise<{ role: AdminRole | null; hadError: boolean }> {
  if (!supabase || !userId) return { role: null, hadError: true };
  
  logDebugMessage('DB', 'Querying admin_users table', { userId });
  const { data, error } = await supabase
    .from("admin_users")
    .select("role")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    logDebugMessage('DB', 'DB query error', { error: String(error) });
    return { role: null, hadError: true };
  }
  
  if (!data?.role) {
    logDebugMessage('DB', 'No admin row in DB', { userId });
    return { role: null, hadError: false };
  }
  
  const role = data.role as AdminRole;
  logDebugMessage('DB', 'DB query returned role', { role });
  if (role) roleSourceRef.current = 'db';
  
  return { role, hadError: false };
}

/** `answered` is false when the server couldn't say, so "no role" isn't mistaken for an answer. */
async function fetchAdminRoleFromToken(token: string): Promise<{ role: AdminRole | null; answered: boolean }> {
  try {
    logDebugMessage('API', 'Calling /api/user-role endpoint with token');
    const response = await fetch("/api/user-role", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      // Browsers from before 2022 have no such timer; they just wait.
      signal: AbortSignal.timeout?.(ROLE_REQUEST_TIMEOUT_MS),
    });

    const data = await response.json().catch(() => null);
    if (!response.ok || !data) {
      logDebugMessage('API', 'API call failed', { status: response.status });
      return { role: null, answered: false };
    }
    
    const role = (data?.role as AdminRole | null) || null;
    logDebugMessage('API', 'API returned role', { role });
    if (role) roleSourceRef.current = 'api';
    
    return { role, answered: true };
  } catch (err) {
    logDebugMessage('API', 'API call error', { error: String(err) });
    return { role: null, answered: false };
  }
}

type RoleLookup = { role: AdminRole | null; answered: boolean };

async function resolveAdminRole(userId: string, token?: string | null, retries = 5, delayMs = 250): Promise<RoleLookup> {
  roleResolutionStartRef.current = Date.now();
  logDebugMessage('Resolve', 'Starting admin role resolution', { userId, hasToken: Boolean(token), retries, delayMs });

  for (let attempt = 0; attempt < retries; attempt += 1) {
    logDebugMessage('Resolve', `Attempt ${attempt + 1}/${retries}`);

    // The server reads the same table and also knows the admin email list, so its answer is final.
    if (token) {
      const fromApi = await fetchAdminRoleFromToken(token);
      if (fromApi.answered) {
        if (!fromApi.role) roleSourceRef.current = 'none';
        return fromApi;
      }
    }

    const fromDb = await fetchAdminRoleAttempt(userId);
    if (fromDb.role) return { role: fromDb.role, answered: true };
    // No row only settles it when there was no server answer to wait for.
    if (!fromDb.hadError && !token) {
      roleSourceRef.current = 'none';
      return { role: null, answered: true };
    }

    if (attempt < retries - 1) await new Promise((resolve) => window.setTimeout(resolve, delayMs));
  }

  logDebugMessage('Resolve', 'All retries exhausted');
  return { role: null, answered: false };
}

let roleLookup: { key: string; promise: Promise<RoleLookup> } | null = null;

/** Finds the role once per sign-in: anyone asking while it's on its way gets the same answer. */
function lookUpAdminRole(userId: string, token: string | null): Promise<RoleLookup> {
  const key = `${userId}:${token}`;
  if (roleLookup?.key === key) return roleLookup.promise;
  const promise = resolveAdminRole(userId, token)
    .catch((): RoleLookup => ({ role: null, answered: false }))
    .finally(() => {
      if (roleLookup?.promise === promise) roleLookup = null;
    });
  roleLookup = { key, promise };
  return promise;
}

function clearStoredSupabaseTokens() {
  for (const key of localStore.keys()) {
    if (key.startsWith("sb-") && key.endsWith("-auth-token")) {
      localStore.removeItem(key);
    }
  }

  for (const key of sessionStore.keys()) {
    if (key.startsWith("sb-") && key.endsWith("-auth-token")) {
      sessionStore.removeItem(key);
    }
  }
}

function getOAuthRedirectTo() {
  const fallback = `${window.location.origin}/auth/callback`;
  const configured = (import.meta.env.VITE_AUTH_REDIRECT_URL as string | undefined)?.trim();

  if (!configured) return fallback;

  const isProductionHost = !["localhost", "127.0.0.1"].includes(window.location.hostname);
  const configuredIsLocal = configured.includes("localhost") || configured.includes("127.0.0.1");

  // Prevent production builds from accidentally redirecting users to local dev callback URLs.
  if (isProductionHost && configuredIsLocal) return fallback;

  return configured;
}

function getPasswordResetRedirectTo() {
  const fallback = `${window.location.origin}/reset-password`;
  const configured = (import.meta.env.VITE_AUTH_REDIRECT_URL as string | undefined)?.trim();

  if (!configured) return fallback;

  const isProductionHost = !["localhost", "127.0.0.1"].includes(window.location.hostname);
  const configuredIsLocal = configured.includes("localhost") || configured.includes("127.0.0.1");
  if (isProductionHost && configuredIsLocal) return fallback;

  try {
    const url = new URL(configured);
    url.pathname = "/reset-password";
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return fallback;
  }
}


// Debug utilities
function initializeDebugMode() {
  try {
    const params = new URLSearchParams(window.location.search);
    isDebugMode = params.has('debug') && params.get('debug') === 'auth';
  } catch {
    isDebugMode = false;
  }
}

function logDebugMessage(category: string, message: string, data?: Record<string, unknown>) {
  if (!isDebugMode) return;
  
  const timestamp = new Date().toISOString().split('T')[1].split('.')[0];
  const dataStr = data ? ` | ${JSON.stringify(data)}` : '';
  const fullMessage = `[AUTH-DEBUG ${timestamp}] ${category}: ${message}${dataStr}`;
  
  console.log(fullMessage);
  if (debugMessagesRef.current.length < 100) {
    debugMessagesRef.current.push(fullMessage);
  }
}

function dumpAuthState(userId?: string | null, currentAdminRole?: AdminRole | null, roleResolved?: boolean) {
  try {
    const cachedRaw = localStore.getItem(ADMIN_ROLE_CACHE_KEY);
    let cachedRoleExpiry: string | null = null;
    
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw) as AdminRoleCache;
      const timeUntilExpiry = parsed.expiresAt - Date.now();
      cachedRoleExpiry = timeUntilExpiry > 0 ? `${Math.round(timeUntilExpiry / 1000)}s remaining` : 'expired';
    }
    
    const state = {
      userId: userId || null,
      adminRole: currentAdminRole || null,
      roleResolved: roleResolved ?? false,
      roleSource: roleSourceRef.current,
      cachedRoleExpiry,
      resolutionDurationMs: roleResolutionStartRef.current ? Date.now() - roleResolutionStartRef.current : null,
    };
    
    console.log('[AUTH-STATE-DUMP]', state);
    console.log('[AUTH-DEBUG-MESSAGES]', debugMessagesRef.current.slice(-20));
    
    return state;
  } catch (err) {
    console.error('Error dumping auth state:', err);
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [adminRole, setAdminRole] = useState<AdminRole | null>(null);
  const [loading, setLoading] = useState(true);
  const [roleResolved, setRoleResolved] = useState(false);
  const latestUserIdRef = useRef<string | null>(null);
  /** The sign-in whose role was last looked up, so hearing about the same one again asks nothing. */
  const checkedSignInRef = useRef<string | null>(null);

  // Initialize debug mode on mount
  useEffect(() => {
    initializeDebugMode();
    logDebugMessage('Init', 'Debug mode initialized', { isDebugMode });
  }, []);

  // Another tab looked the role up or signed out: take over what it found.
  useEffect(() => {
    const handleStorageChange = (event: StorageEvent) => {
      if (event.key !== ADMIN_ROLE_CACHE_KEY || !latestUserIdRef.current) return;
      logDebugMessage('CrossTab', 'Admin role changed in another tab');
      setAdminRole(readAdminRoleCache(latestUserIdRef.current)?.role ?? null);
      setRoleResolved(true);
    };

    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  useEffect(() => {
    latestUserIdRef.current = user?.id || null;

    // Dump auth state when it changes (debug mode only)
    if (isDebugMode && user?.id) {
      dumpAuthState(user.id, adminRole, roleResolved);
    }
  }, [user?.id, adminRole, roleResolved]);

  const refreshRole = async () => {
    if (!user?.id) {
      setAdminRole(null);
      setRoleResolved(true);
      return null;
    }
    const { role } = await lookUpAdminRole(user.id, session?.access_token || null);
    setAdminRole(role);
    setRoleResolved(true);
    return role;
  };

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;
    const applySession = async (nextSession: Session | null) => {
      if (!mounted) return;

      const previousUserId = latestUserIdRef.current;
      const nextUserId = nextSession?.user?.id || null;
      const nextToken = nextSession?.access_token || null;
      latestUserIdRef.current = nextUserId;

      logDebugMessage('Session', 'applySession called', { previousUserId, nextUserId, hasSession: Boolean(nextSession) });

      setSession(nextSession ?? null);
      setUser(nextSession?.user ?? null);
      setLoading(false);

      if (!nextUserId) {
        checkedSignInRef.current = null;
        setAdminRole(null);
        setRoleResolved(true);
        return;
      }

      // Supabase announces the same sign-in again, for example each time the tab is looked at.
      const signIn = `${nextUserId}:${nextToken}`;
      if (checkedSignInRef.current === signIn) return;
      const renewed = checkedSignInRef.current?.startsWith(`${nextUserId}:`) ?? false;
      checkedSignInRef.current = signIn;

      void claimGuestOrders().catch(() => {
        // Non-blocking: user can still proceed even if claim fails.
      });

      const cached = readAdminRoleCache(nextUserId);
      logDebugMessage('Session', 'Cache read', { nextUserId, cached, renewed });
      // A renewed token for the same person keeps the screen as it is while the role is checked again.
      if (!renewed) {
        setAdminRole(cached?.role ?? null);
        setRoleResolved(Boolean(cached));
        if (cached?.fresh) {
          roleSourceRef.current = 'cache';
          return;
        }
      }

      const { role, answered } = await lookUpAdminRole(nextUserId, nextToken);
      // Someone else signed in, or this person signed out, while the answer was on its way.
      if (!mounted || latestUserIdRef.current !== nextUserId) return;

      if (answered) {
        setAdminRole(role);
        writeAdminRoleCache(nextUserId, role);
      } else {
        // Nobody could say, so keep what's on screen and ask again next time.
        checkedSignInRef.current = null;
      }
      setRoleResolved(true);
    };

    // Supabase also calls this once at the start with the saved session. It must not be made to wait
    // here: it holds its lock until this returns, and every other database call waits for that lock.
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      window.setTimeout(() => void applySession(nextSession ?? null), 0);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      session,
      loading,
      roleResolved,
      isAuthenticated: Boolean(user),
      isAdmin: Boolean(adminRole),
      adminRole,
      signUpWithPassword: async (
        email: string,
        password: string,
        fullName: string,
        phone: string
      ) => {
        if (!supabase) return { error: "Supabase is not configured." };
        const normalizedPhone = phone.trim();
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              full_name: fullName,
              phone: normalizedPhone || null,
            },
          },
        });
        if (error) return { error: error.message };

        if (data.user?.id) {
          await supabase.from("customer_profiles").upsert({
            id: data.user.id,
            full_name: fullName,
            phone: normalizedPhone || null,
          });
        }

        return {};
      },
      signInWithPassword: async (email: string, password: string) => {
        if (!supabase) return { error: "Supabase is not configured." };
        logDebugMessage('SignIn', 'Attempting password sign-in', { email });
        
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          logDebugMessage('SignIn', 'Sign-in failed', { error: error.message });
          return { error: error.message };
        }

        const userId = data?.user?.id || null;
        const token = data?.session?.access_token || null;
        logDebugMessage('SignIn', 'Sign-in successful, resolving role', { userId, hasToken: Boolean(token) });
        
        if (!userId) return { role: null };

        // The sign-in listener above shares this lookup and fills in the role when it lands late.
        const role = await Promise.race([
          lookUpAdminRole(userId, token).then((found) => found.role),
          new Promise<null>((resolve) => window.setTimeout(() => resolve(null), SIGN_IN_ROLE_WAIT_MS)),
        ]);
        logDebugMessage('SignIn', 'Role resolved on sign-in', { role, userId });
        if (role) {
          setAdminRole(role);
          setRoleResolved(true);
          writeAdminRoleCache(userId, role);
        }

        return { role };
      },
      signInWithProvider: async (provider: "google") => {
        if (!supabase) return { error: "Supabase is not configured." };
        const redirectTo = getOAuthRedirectTo();
        const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo } });
        if (error) {
          const isUnsupportedProvider =
            error.message?.toLowerCase().includes("unsupported provider") ||
            error.message?.toLowerCase().includes("provider is not enabled");

          if (isUnsupportedProvider) {
            return {
              error: `Google sign-in is not enabled in Supabase yet. Enable it in Authentication > Providers, then add ${window.location.origin}/auth/callback as an allowed redirect URL.`,
            };
          }

          return { error: error.message };
        }
        return {};
      },
      requestPasswordReset: async (email: string) => {
        if (!supabase) return { error: "Supabase is not configured." };

        const redirectTo = getPasswordResetRedirectTo();
        const response = await fetch("/api/auth-password-reset", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, redirectTo }),
        }).catch(() => null);

        if (!response) {
          return { error: "Unable to reach password reset service. Please try again." };
        }

        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          const message = String(payload?.error || "Password reset failed");
          const lower = message.toLowerCase();
          const isRateLimited =
            lower.includes("rate limit") ||
            lower.includes("too many") ||
            (response.status === 429);

          if (isRateLimited) {
            return {
              error:
                "Too many reset attempts. Please wait about 60 seconds and try again, or use the last reset email already sent.",
            };
          }

          return { error: message };
        }

        return {};
      },
      updatePassword: async (newPassword: string) => {
        if (!supabase) return { error: "Supabase is not configured." };

        const { error } = await supabase.auth.updateUser({ password: newPassword });
        if (error) return { error: error.message };

        return {};
      },
      signOut: async () => {
        setSession(null);
        setUser(null);
        setAdminRole(null);
        setRoleResolved(true);
        clearStoredSupabaseTokens();

        if (!supabase) {
          try {
            localStore.removeItem(ADMIN_ROLE_CACHE_KEY);
          } catch {
            // Ignore storage failures.
          }
          return;
        }

        try {
          const { error } = await supabase.auth.signOut({ scope: "local" });
          if (error) clearStoredSupabaseTokens();
        } catch {
          clearStoredSupabaseTokens();
        }

        try {
          localStore.removeItem(ADMIN_ROLE_CACHE_KEY);
        } catch {
          // Ignore storage failures.
        }
      },
      refreshRole,
    }),
    [adminRole, loading, roleResolved, session, user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
