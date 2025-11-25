import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { Resend } from 'https://esm.sh/resend@4.0.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const resend = new Resend(Deno.env.get('RESEND_API_KEY'));

// Generate 6-digit OTP
function generateOTP(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

const generateOTPEmail = (fullName: string, otpCode: string) => `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', 'Oxygen', 'Ubuntu', 'Cantarell', 'Fira Sans', 'Droid Sans', 'Helvetica Neue', sans-serif; background-color: #ffffff; margin: 0; padding: 0;">
  <div style="max-width: 600px; margin: 0 auto; padding: 40px 20px;">
    <h1 style="color: #333; font-size: 24px; font-weight: bold; margin: 0 0 24px 0;">Welcome to Roam eSIM</h1>
    
    <p style="color: #333; font-size: 14px; line-height: 1.5; margin: 0 0 16px 0;">
      Hi ${fullName},
    </p>
    
    <p style="color: #333; font-size: 14px; line-height: 1.5; margin: 0 0 24px 0;">
      Thank you for signing up! To complete your registration, please enter the verification code below:
    </p>
    
    <div style="text-align: center; margin: 32px 0;">
      <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; display: inline-block;">
        <div style="color: #6b7280; font-size: 12px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px;">
          Your Verification Code
        </div>
        <div style="color: #2563eb; font-size: 36px; font-weight: bold; letter-spacing: 8px; font-family: 'Courier New', monospace;">
          ${otpCode}
        </div>
      </div>
    </div>
    
    <p style="color: #333; font-size: 14px; line-height: 1.5; margin: 24px 0 8px 0;">
      This code will expire in <strong>15 minutes</strong>.
    </p>
    
    <p style="color: #ababab; font-size: 14px; line-height: 1.5; margin: 24px 0;">
      If you didn't create an account with us, you can safely ignore this email.
    </p>
    
    <div style="margin-top: 48px; padding-top: 24px; border-top: 1px solid #eee;">
      <p style="color: #898989; font-size: 12px; margin: 0;">
        <a href="https://esim.weroam.xyz" style="color: #898989; text-decoration: none;">Roam eSIM</a> — Stay connected worldwide
      </p>
    </div>
  </div>
</body>
</html>
`;

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { email, fullName, userId } = await req.json();

    if (!email || !userId) {
      return new Response(
        JSON.stringify({ error: 'Email and userId are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Initialize Supabase client with service role
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    // Generate OTP
    const otpCode = generateOTP();
    console.log('Generated OTP for user:', userId);

    // Store OTP in database
    const { error: dbError } = await supabase
      .from('email_verification_otps')
      .insert({
        user_id: userId,
        otp_code: otpCode,
        expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(), // 15 minutes
      });

    if (dbError) {
      console.error('Database error:', dbError);
      throw new Error('Failed to store OTP');
    }

    // Send email with OTP
    const html = generateOTPEmail(fullName || 'there', otpCode);

    const { data: emailData, error: emailError } = await resend.emails.send({
      from: 'Roam eSIM <noreply@enterprise.weroam.xyz>',
      to: [email],
      subject: 'Verify Your Email - Roam eSIM',
      html,
    });

    if (emailError) {
      console.error('Resend error:', emailError);
      throw emailError;
    }

    console.log('OTP email sent successfully to:', email);

    return new Response(
      JSON.stringify({ success: true }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Error in send-otp-email:', error);
    return new Response(
      JSON.stringify({ 
        error: error instanceof Error ? error.message : 'Unknown error' 
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
