import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { toast } from 'sonner';
import { Loader2, Mail, ArrowLeft } from 'lucide-react';
import { Header } from '@/components/Header';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp';

const VerifyEmail = () => {
  const { verifyOTP, resendOTP } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  
  const [otpValue, setOtpValue] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [canResend, setCanResend] = useState(false);
  const [countdown, setCountdown] = useState(60);

  // Get user data from navigation state
  const { userId, email, fullName } = location.state || {};

  useEffect(() => {
    // Redirect if no user data
    if (!userId || !email) {
      toast.error('Missing verification data');
      navigate('/auth');
      return;
    }

    // Countdown timer for resend
    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          setCanResend(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [userId, email, navigate]);

  const handleVerify = async () => {
    if (otpValue.length !== 6) {
      toast.error('Please enter the complete 6-digit code');
      return;
    }

    setLoading(true);

    try {
      const { data, error } = await verifyOTP(userId, otpValue);

      if (error) {
        if (error.message?.includes('remaining')) {
          toast.error('Invalid code', { description: error.message });
        } else if (error.message?.includes('expired')) {
          toast.error('Code expired', { 
            description: 'Please request a new verification code' 
          });
          setCanResend(true);
          setCountdown(0);
        } else if (error.message?.includes('Too many')) {
          toast.error('Too many attempts', { 
            description: 'Please request a new verification code' 
          });
          setCanResend(true);
          setCountdown(0);
        } else {
          toast.error('Verification failed', { description: error.message });
        }
        setOtpValue('');
      } else {
        toast.success('Email verified!', {
          description: 'You can now sign in to your account'
        });
        navigate('/auth');
      }
    } catch (error) {
      console.error('Verification error:', error);
      toast.error('Verification failed');
      setOtpValue('');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setResending(true);
    
    try {
      const { error } = await resendOTP(userId, email, fullName);
      
      if (error) {
        toast.error('Failed to resend code', { description: error.message });
      } else {
        toast.success('New code sent!', {
          description: 'Please check your email'
        });
        setCanResend(false);
        setCountdown(60);
        setOtpValue('');
      }
    } catch (error) {
      console.error('Resend error:', error);
      toast.error('Failed to resend code');
    } finally {
      setResending(false);
    }
  };

  // Auto-submit when 6 digits entered
  useEffect(() => {
    if (otpValue.length === 6 && !loading) {
      handleVerify();
    }
  }, [otpValue]);

  return (
    <>
      <Header />
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-primary/20 via-background to-secondary/20 p-4">
        <Card className="w-full max-w-md">
          <CardHeader className="space-y-1">
            <div className="flex items-center gap-2">
              <Button 
                variant="ghost" 
                size="icon"
                onClick={() => navigate('/auth')}
              >
                <ArrowLeft className="h-4 w-4" />
              </Button>
              <CardTitle className="text-2xl font-bold">Verify Your Email</CardTitle>
            </div>
            <CardDescription>
              We sent a 6-digit code to <strong>{email}</strong>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex flex-col items-center gap-4">
              <Mail className="h-12 w-12 text-primary" />
              
              <div className="space-y-2 w-full">
                <div className="flex justify-center">
                  <InputOTP
                    maxLength={6}
                    value={otpValue}
                    onChange={setOtpValue}
                    disabled={loading}
                  >
                    <InputOTPGroup>
                      <InputOTPSlot index={0} />
                      <InputOTPSlot index={1} />
                      <InputOTPSlot index={2} />
                      <InputOTPSlot index={3} />
                      <InputOTPSlot index={4} />
                      <InputOTPSlot index={5} />
                    </InputOTPGroup>
                  </InputOTP>
                </div>
                <p className="text-xs text-center text-muted-foreground">
                  Enter the 6-digit code from your email
                </p>
              </div>

              <Button 
                onClick={handleVerify}
                disabled={loading || otpValue.length !== 6}
                className="w-full"
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Verifying...
                  </>
                ) : (
                  'Verify Email'
                )}
              </Button>
            </div>

            <div className="text-center space-y-2">
              <p className="text-sm text-muted-foreground">
                Didn't receive the code?
              </p>
              {canResend ? (
                <Button
                  variant="outline"
                  onClick={handleResend}
                  disabled={resending}
                  className="w-full"
                >
                  {resending ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Sending...
                    </>
                  ) : (
                    'Resend Code'
                  )}
                </Button>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Resend available in {countdown}s
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
};

export default VerifyEmail;
