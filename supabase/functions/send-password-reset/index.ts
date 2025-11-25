import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { Resend } from "https://esm.sh/resend@4.0.0";

const resend = new Resend(Deno.env.get("RESEND_API_KEY"));
const fromAddress = Deno.env.get("EMAIL_FROM_ADDRESS") || "noreply@enterprise.weroam.xyz";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface PasswordResetRequest {
  email: string;
}

const generatePasswordResetEmail = (resetUrl: string, email: string) => {
  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Reset Your Roam eSIM Password</title>
      </head>
      <body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f5f5f5;">
        <table role="presentation" style="width: 100%; border-collapse: collapse;">
          <tr>
            <td align="center" style="padding: 40px 0;">
              <table role="presentation" style="width: 600px; max-width: 100%; background-color: #ffffff; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
                <!-- Header -->
                <tr>
                  <td style="padding: 40px 40px 20px; text-align: center; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 8px 8px 0 0;">
                    <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 700;">
                      Reset Your Password
                    </h1>
                  </td>
                </tr>
                
                <!-- Content -->
                <tr>
                  <td style="padding: 40px;">
                    <h2 style="margin: 0 0 16px; color: #1a1a1a; font-size: 20px; font-weight: 600;">
                      Password Reset Request
                    </h2>
                    
                    <p style="margin: 0 0 16px; color: #4a5568; font-size: 16px; line-height: 1.6;">
                      We received a request to reset the password for your Roam eSIM account associated with <strong>${email}</strong>.
                    </p>
                    
                    <p style="margin: 0 0 24px; color: #4a5568; font-size: 16px; line-height: 1.6;">
                      Click the button below to reset your password. This link will expire in 1 hour for security reasons.
                    </p>
                    
                    <div style="text-align: center; margin: 32px 0;">
                      <a href="${resetUrl}" 
                         style="display: inline-block; padding: 14px 32px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: #ffffff; text-decoration: none; border-radius: 6px; font-weight: 600; font-size: 16px;">
                        Reset Password
                      </a>
                    </div>
                    
                    <p style="margin: 24px 0 16px; color: #718096; font-size: 14px; line-height: 1.6;">
                      Or copy and paste this link into your browser:
                    </p>
                    
                    <div style="padding: 12px; background-color: #f7fafc; border-radius: 6px; border: 1px solid #e2e8f0; word-break: break-all;">
                      <a href="${resetUrl}" style="color: #667eea; text-decoration: none; font-size: 14px;">
                        ${resetUrl}
                      </a>
                    </div>
                    
                    <p style="margin: 24px 0 0; color: #718096; font-size: 14px; line-height: 1.6;">
                      If you didn't request this password reset, you can safely ignore this email. Your password will remain unchanged.
                    </p>
                  </td>
                </tr>
                
                <!-- Footer -->
                <tr>
                  <td style="padding: 24px 40px; background-color: #f7fafc; border-radius: 0 0 8px 8px; text-align: center;">
                    <p style="margin: 0 0 8px; color: #718096; font-size: 14px;">
                      © ${new Date().getFullYear()} Roam eSIM. All rights reserved.
                    </p>
                    <p style="margin: 0; font-size: 14px;">
                      <a href="https://esim.weroam.xyz" style="color: #667eea; text-decoration: none;">Visit our website</a>
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
    </html>
  `;
};

const handler = async (req: Request): Promise<Response> => {
  // Handle CORS preflight requests
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { email }: PasswordResetRequest = await req.json();
    
    console.log(`Processing password reset request for: ${email}`);

    // Create Supabase admin client with service role key
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    // Get the origin from the request headers
    const origin = req.headers.get("origin") || "https://esim.weroam.xyz";
    const redirectTo = `${origin}/reset-password`;

    console.log(`Generating reset link with redirect to: ${redirectTo}`);

    // Generate password reset link using admin API
    const { data, error } = await supabaseAdmin.auth.admin.generateLink({
      type: "recovery",
      email: email,
      options: {
        redirectTo: redirectTo,
      },
    });

    if (error) {
      console.error("Error generating reset link:", error);
      throw error;
    }

    if (!data?.properties?.action_link) {
      throw new Error("Failed to generate reset link");
    }

    const resetUrl = data.properties.action_link;
    console.log("Reset link generated successfully");

    // Send password reset email via Resend
    const emailResponse = await resend.emails.send({
      from: `Roam eSIM <${fromAddress}>`,
      to: [email],
      subject: "Reset Your Roam eSIM Password",
      html: generatePasswordResetEmail(resetUrl, email),
    });

    console.log("Password reset email sent successfully:", emailResponse);

    return new Response(
      JSON.stringify({ 
        success: true,
        message: "Password reset email sent successfully" 
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          ...corsHeaders,
        },
      }
    );
  } catch (error: any) {
    console.error("Error in password reset flow:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      }
    );
  }
};

serve(handler);
