import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.76.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface Database {
  public: {
    Tables: {
      shopify_carts: {
        Row: {
          id: string;
          user_id: string;
          shopify_cart_id: string;
          created_at: string;
          updated_at: string;
        };
      };
    };
  };
}

Deno.serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient<Database>(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    console.log('🧹 Starting cart cleanup job...');

    // Get carts older than 7 days
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const { data: oldCarts, error: selectError } = await supabase
      .from('shopify_carts')
      .select('*')
      .lt('updated_at', sevenDaysAgo.toISOString());

    if (selectError) {
      throw selectError;
    }

    console.log(`📋 Found ${oldCarts?.length || 0} carts older than 7 days`);

    if (oldCarts && oldCarts.length > 0) {
      // Delete old carts from database
      const { error: deleteError } = await supabase
        .from('shopify_carts')
        .delete()
        .lt('updated_at', sevenDaysAgo.toISOString());

      if (deleteError) {
        throw deleteError;
      }

      console.log(`✅ Deleted ${oldCarts.length} old cart records`);
    }

    return new Response(
      JSON.stringify({
        success: true,
        cartsDeleted: oldCarts?.length || 0,
        message: `Cleaned up ${oldCarts?.length || 0} old cart records`
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    );
  } catch (error) {
    console.error('❌ Error in cart cleanup:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
    return new Response(
      JSON.stringify({
        success: false,
        error: errorMessage
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500,
      }
    );
  }
});
