import { useState, useEffect, createContext, useContext, ReactNode } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { useCartStore } from '@/stores/cartStore';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signUp: (email: string, password: string, fullName: string) => Promise<{ error: any }>;
  signIn: (email: string, password: string) => Promise<{ error: any }>;
  signOut: () => Promise<void>;
  resendVerificationEmail: (email: string) => Promise<{ error: any }>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const { syncCartWithUser, setUserId } = useCartStore();

  useEffect(() => {
    // Set up auth state listener FIRST
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        setSession(session);
        setUser(session?.user ?? null);
        
        // Sync cart when user logs in
        if (event === 'SIGNED_IN' && session?.user) {
          if (import.meta.env.DEV) console.log('👤 User signed in, checking cart state...');
          
          // Defer backend calls to avoid deadlock
          setTimeout(async () => {
            try {
              // First, let setUserId run to check DB cart
              await setUserId(session.user!.id);
              
              // Then, only sync if we have a local cart and DB didn't have one
              const { cartId, items } = useCartStore.getState();
              
              // Only sync if:
              // 1. We have a cartId locally (anonymous cart)
              // 2. We have items in cart (not already cleared)
              if (cartId && items.length > 0) {
                const { data: profile } = await supabase
                  .from('profiles')
                  .select('email')
                  .eq('id', session.user!.id)
                  .single();
                
                if (profile?.email) {
                  if (import.meta.env.DEV) console.log('🔄 Syncing anonymous cart with user');
                  await syncCartWithUser(session.user!.id, profile.email);
                }
              } else {
                if (import.meta.env.DEV) console.log('ℹ️ No cart to sync (already cleared or loaded from DB)');
              }
            } catch (e) {
              console.error('Error in cart sync flow:', e);
            }
          }, 0);
        }
        
        // Clear user cart reference when signing out
        if (event === 'SIGNED_OUT') {
          if (import.meta.env.DEV) console.log('👋 User signed out');
          setTimeout(() => {
            setUserId(null);
          }, 0);
        }
      }
    );

    // THEN check for existing session
    supabase.auth.getSession()
      .then(({ data: { session } }) => {
        setSession(session);
        setUser(session?.user ?? null);
        
        // Load cart for existing session
        if (session?.user) {
          if (import.meta.env.DEV) console.log('👤 Existing session found, setting user...');
          
          // Defer to avoid blocking
          setTimeout(() => {
            setUserId(session.user!.id);
          }, 0);
        }
      })
      .catch((err) => {
        console.error('getSession error:', err);
      })
      .finally(() => {
        setLoading(false);
      });

    return () => subscription.unsubscribe();
  }, []);

  const signUp = async (email: string, password: string, fullName: string) => {
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName
        }
      }
    });
    
    if (!error) {
      // Send custom welcome email
      try {
        await supabase.functions.invoke('send-welcome-notification', {
          body: { email, fullName }
        });
      } catch (emailError) {
        console.error('Error sending welcome email:', emailError);
        // Don't fail signup if email fails
      }
    }
    
    return { error };
  };

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password
    });
    
    return { error };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setSession(null);
  };

  const resendVerificationEmail = async (email: string) => {
    const redirectUrl = `${window.location.origin}/`;
    
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: {
        emailRedirectTo: redirectUrl
      }
    });
    
    return { error };
  };

  return (
    <AuthContext.Provider value={{ user, session, loading, signUp, signIn, signOut, resendVerificationEmail }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
