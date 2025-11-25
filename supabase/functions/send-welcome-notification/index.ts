import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { Resend } from "https://esm.sh/resend@4.0.0";

const resend = new Resend(Deno.env.get("RESEND_API_KEY"));
const fromAddress = Deno.env.get("EMAIL_FROM_ADDRESS") || "noreply@enterprise.weroam.xyz";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface WelcomeEmailRequest {
  email: string;
  fullName: string;
}

const generateWelcomeEmail = (fullName: string) => {
  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Welcome to Roam eSIM</title>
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
                      Welcome to Roam eSIM
                    </h1>
                  </td>
                </tr>
                
                <!-- Content -->
                <tr>
                  <td style="padding: 40px;">
                    <h2 style="margin: 0 0 16px; color: #1a1a1a; font-size: 20px; font-weight: 600;">
                      Hello ${fullName}!
                    </h2>
                    
                    <p style="margin: 0 0 16px; color: #4a5568; font-size: 16px; line-height: 1.6;">
                      Thank you for creating your Roam eSIM account. Your account has been successfully activated and you're ready to start exploring our global connectivity solutions.
                    </p>
                    
                    <p style="margin: 0 0 24px; color: #4a5568; font-size: 16px; line-height: 1.6;">
                      With Roam eSIM, you can:
                    </p>
                    
                    <ul style="margin: 0 0 24px; padding-left: 20px; color: #4a5568; font-size: 16px; line-height: 1.8;">
                      <li>Stay connected in over 190 countries</li>
                      <li>Activate eSIMs instantly</li>
                      <li>Manage your profiles easily</li>
                      <li>Top up data whenever you need</li>
                    </ul>
                    
                    <div style="text-align: center; margin: 32px 0;">
                      <a href="https://esim.weroam.xyz" 
                         style="display: inline-block; padding: 14px 32px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: #ffffff; text-decoration: none; border-radius: 6px; font-weight: 600; font-size: 16px;">
                        Get Started
                      </a>
                    </div>
                    
                    <p style="margin: 24px 0 0; color: #718096; font-size: 14px; line-height: 1.6;">
                      If you have any questions, feel free to reach out to our support team.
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
    const { email, fullName }: WelcomeEmailRequest = await req.json();
    
    console.log(`Sending welcome email to: ${email}`);

    const emailResponse = await resend.emails.send({
      from: `Roam eSIM <${fromAddress}>`,
      to: [email],
      subject: "Welcome to Roam eSIM - Your Account is Ready!",
      html: generateWelcomeEmail(fullName),
    });

    console.log("Welcome email sent successfully:", emailResponse);

    return new Response(JSON.stringify(emailResponse), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        ...corsHeaders,
      },
    });
  } catch (error: any) {
    console.error("Error sending welcome email:", error);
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
