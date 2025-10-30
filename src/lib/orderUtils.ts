import { supabase } from '@/integrations/supabase/client';
import type { CartItem } from '@/stores/cartStore';

export interface MockESIMCode {
  activation_code: string;
  qr_code: string;
}

/**
 * Generates a random alphanumeric string
 */
function generateRandomString(length: number): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

/**
 * Generates mock eSIM activation codes
 */
export function generateMockESIMCodes(itemCount: number): MockESIMCode[] {
  const codes: MockESIMCode[] = [];
  
  for (let i = 0; i < itemCount; i++) {
    const randomCode = generateRandomString(16);
    const activationCode = `LPA:1$shop.esim.roam$MOCK-${randomCode}`;
    
    // Generate a simple QR code data URL (placeholder - in production, use a QR code library)
    const qrCode = generateMockQRCode(activationCode);
    
    codes.push({
      activation_code: activationCode,
      qr_code: qrCode
    });
  }
  
  return codes;
}

/**
 * Generates a mock QR code as a data URL
 * In production, use a proper QR code library like qrcode or react-qr-code
 */
export function generateMockQRCode(data: string): string {
  // Create a simple placeholder SVG QR code pattern
  const svg = `
    <svg width="200" height="200" xmlns="http://www.w3.org/2000/svg">
      <rect width="200" height="200" fill="white"/>
      <rect x="20" y="20" width="20" height="20" fill="black"/>
      <rect x="60" y="20" width="20" height="20" fill="black"/>
      <rect x="100" y="20" width="20" height="20" fill="black"/>
      <rect x="140" y="20" width="20" height="20" fill="black"/>
      <rect x="20" y="60" width="20" height="20" fill="black"/>
      <rect x="140" y="60" width="20" height="20" fill="black"/>
      <rect x="20" y="100" width="20" height="20" fill="black"/>
      <rect x="60" y="100" width="20" height="20" fill="black"/>
      <rect x="100" y="100" width="20" height="20" fill="black"/>
      <rect x="140" y="100" width="20" height="20" fill="black"/>
      <rect x="20" y="140" width="20" height="20" fill="black"/>
      <rect x="60" y="140" width="20" height="20" fill="black"/>
      <rect x="100" y="140" width="20" height="20" fill="black"/>
      <rect x="140" y="140" width="20" height="20" fill="black"/>
      <text x="100" y="190" text-anchor="middle" font-size="10" fill="gray">TEST QR</text>
    </svg>
  `.trim();
  
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

/**
 * Creates a mock order in the database for testing
 */
export async function createMockOrder(
  userId: string,
  userEmail: string,
  userName: string | null,
  cartItems: CartItem[]
): Promise<string> {
  if (!userId || !userEmail || cartItems.length === 0) {
    throw new Error('Invalid order data');
  }

  // Calculate total
  const totalAmount = cartItems.reduce(
    (sum, item) => sum + parseFloat(item.price.amount) * item.quantity,
    0
  );

  // Generate mock eSIM codes (one per item)
  const totalItemCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const esimCodes = generateMockESIMCodes(totalItemCount);
  
  // Extract activation codes and QR codes
  const activationCodes = esimCodes.map(code => code.activation_code);
  const qrCodes = esimCodes.map(code => code.qr_code);

  // Format items for database
  const orderItems = cartItems.map(item => ({
    product_id: item.product.node.id,
    product_title: item.product.node.title,
    variant_id: item.variantId,
    variant_title: item.variantTitle,
    quantity: item.quantity,
    price: parseFloat(item.price.amount),
    currency: item.price.currencyCode,
    image_url: item.product.node.images?.edges?.[0]?.node?.url || null
  }));

  // Create order in database
  const { data, error } = await supabase
    .from('orders')
    .insert({
      user_id: userId,
      customer_email: userEmail,
      customer_name: userName,
      total_amount: totalAmount,
      currency: cartItems[0]?.price.currencyCode || 'USD',
      status: 'completed',
      items: orderItems,
      esim_activation_codes: activationCodes,
      esim_qr_codes: qrCodes,
      shopify_order_number: `TEST-${Date.now()}`,
      completed_at: new Date().toISOString()
    })
    .select('id')
    .single();

  if (error) {
    console.error('Error creating order:', error);
    throw new Error('Failed to create order');
  }

  return data.id;
}

/**
 * Creates a real Roam order via API
 */
export async function createRoamOrder(
  userId: string,
  userEmail: string,
  userName: string | null,
  cartItems: CartItem[]
): Promise<string> {
  if (!userId || !userEmail || cartItems.length === 0) {
    throw new Error('Invalid order data');
  }

  // Calculate total
  const totalAmount = cartItems.reduce(
    (sum, item) => sum + parseFloat(item.price.amount) * item.quantity,
    0
  );

  // Format items for database
  const orderItems = cartItems.map(item => ({
    product_id: item.product.node.id,
    product_title: item.product.node.title,
    variant_id: item.variantId,
    variant_title: item.variantTitle,
    quantity: item.quantity,
    price: parseFloat(item.price.amount),
    currency: item.price.currencyCode,
    image_url: item.product.node.images?.edges?.[0]?.node?.url || null
  }));

  // 1. Create order in database with status 'pending'
  const { data, error } = await supabase
    .from('orders')
    .insert({
      user_id: userId,
      customer_email: userEmail,
      customer_name: userName,
      total_amount: totalAmount,
      currency: cartItems[0]?.price.currencyCode || 'USD',
      status: 'pending',
      items: orderItems,
      shopify_order_number: `ORDER-${Date.now()}`,
    })
    .select('id')
    .single();

  if (error) {
    console.error('Error creating order:', error);
    throw new Error('Failed to create order');
  }

  const orderId = data.id;

  // 2. Call edge function to create Roam order
  try {
    const { data: roamData, error: roamError } = await supabase.functions.invoke(
      'roam-create-order',
      {
        body: { orderId }
      }
    );

    if (roamError) {
      throw new Error(roamError.message);
    }

    if (!roamData.success) {
      throw new Error(roamData.error || 'Failed to create Roam order');
    }

    // 3. Order created successfully with Roam
    // Status is now 'processing'
    // eSIM codes will come via webhook later
    
    return orderId;
    
  } catch (error) {
    console.error('Roam order creation failed:', error);
    
    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
    
    // Update order status to 'failed'
    await supabase
      .from('orders')
      .update({
        status: 'failed',
        last_fulfillment_error: errorMessage
      })
      .eq('id', orderId);
    
    throw new Error('Failed to create eSIM order. Please try again or contact support.');
  }
}

/**
 * Clears the user's cart from the database
 */
export async function clearUserCart(userId: string): Promise<void> {
  if (!userId) return;

  const { error } = await supabase
    .from('cart_items')
    .delete()
    .eq('user_id', userId);

  if (error) {
    console.error('Error clearing cart:', error);
  }
}
