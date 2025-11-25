import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { Webhook } from "https://esm.sh/standardwebhooks@1.0.0";
import { Resend } from "https://esm.sh/resend@4.0.0";

const resend = new Resend(Deno.env.get("RESEND_API_KEY") as string);
const hookSecret = Deno.env.get("SEND_EMAIL_HOOK_SECRET") as string;

const generateMagicLinkEmail = (email: string, magicUrl: string, token: string) => `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', 'Oxygen', 'Ubuntu', 'Cantarell', 'Fira Sans', 'Droid Sans', 'Helvetica Neue', sans-serif; background-color: #ffffff; margin: 0; padding: 0;">
  <div style="max-width: 600px; margin: 0 auto; padding: 40px 20px;">
    <h1 style="color: #333; font-size: 24px; font-weight: bold; margin: 0 0 24px 0;">Sign In to Roam eSIM</h1>
    
    <p style="color: #333; font-size: 14px; line-height: 1.5; margin: 0 0 24px 0;">
      Click the button below to sign in to your Roam eSIM account:
    </p>
    
    <div style="text-align: center; margin: 32px 0;">
      <a href="${magicUrl}" 
         style="background-color: #2563eb; color: #fff; text-decoration: none; padding: 12px 32px; border-radius: 6px; font-size: 16px; font-weight: bold; display: inline-block;">
        Sign In to Roam eSIM
      </a>
    </div>
    
    <p style="color: #333; font-size: 14px; line-height: 1.5; margin: 24px 0 8px 0;">
      Or copy and paste this URL into your browser:
    </p>
    
    <p style="color: #2563eb; font-size: 12px; word-break: break-all; margin: 0 0 16px 0;">
      ${magicUrl}
    </p>
    
    <p style="color: #333; font-size: 14px; line-height: 1.5; margin: 24px 0 8px 0;">
      You can also use this one-time code:
    </p>
    
    <div style="background-color: #f4f4f4; border: 1px solid #eee; border-radius: 5px; padding: 16px; margin: 0 0 24px 0; text-align: center;">
      <code style="font-size: 24px; font-weight: bold; color: #333; letter-spacing: 2px;">${token}</code>
    </div>
    
    <p style="color: #ababab; font-size: 14px; line-height: 1.5; margin: 24px 0;">
      This link will expire in 1 hour. If you didn't request this sign-in link, you can safely ignore this email.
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
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  const payload = await req.text();
  const headers = Object.fromEntries(req.headers);

  try {
    // Verify webhook signature if secret is configured
    if (hookSecret) {
      const wh = new Webhook(hookSecret);
      wh.verify(payload, headers);
    }

    const data = JSON.parse(payload);
    const {
      user,
      email_data: { token, token_hash, redirect_to, email_action_type },
    } = data;

    if (!user?.email) {
      throw new Error("User email not found in webhook payload");
    }

    // Construct the magic link URL
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const magicUrl = `${supabaseUrl}/auth/v1/verify?token=${token_hash}&type=${email_action_type}&redirect_to=${redirect_to}`;

    console.log("Sending magic link email to:", user.email);

    const html = generateMagicLinkEmail(user.email, magicUrl, token);

    // Send the email
    const { data: emailData, error } = await resend.emails.send({
      from: "Roam eSIM <noreply@enterprise.weroam.xyz>",
      to: [user.email],
      subject: "Your Roam eSIM Sign-In Link",
      html,
    });

    if (error) {
      console.error("Resend error:", error);
      throw error;
    }

    console.log("Magic link email sent successfully:", emailData);

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Error sending magic link email:", error);
    return new Response(
      JSON.stringify({
        error: {
          message: error instanceof Error ? error.message : "Unknown error",
        },
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      }
    );
  }
});
