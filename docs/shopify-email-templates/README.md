# Shopify Email Templates

This directory contains documentation for our custom Shopify email templates used for eSIM order fulfillment.

## Template: Order Fulfillment Email

**File:** `order-fulfillment.liquid`

This template is used for the Shopify order fulfillment notification email that customers receive when their eSIM order is ready.

### Key Features

- ✅ Beautiful, responsive design with gradient backgrounds
- ✅ QR code display for easy eSIM installation
- ✅ Activation codes for manual entry
- ✅ Step-by-step installation instructions for iPhone, Samsung, and Pixel devices
- ✅ Support for both single and multiple eSIM orders
- ✅ Order summary with line items

### How to Update This Template in Shopify

1. **Access Shopify Admin:**
   - Go to your Shopify admin dashboard
   - Navigate to **Settings → Notifications**

2. **Find the Order Confirmation Template:**
   - Click on **"Order confirmation"** or **"Fulfillment request"** (the email that's sent when orders are fulfilled)

3. **Edit the Template:**
   - Click **"Edit code"** button
   - Copy the entire contents of `order-fulfillment.liquid` from this directory
   - Paste it into the Shopify template editor

4. **Save Changes:**
   - Click **"Save"** in the top right
   - Test by viewing a preview or placing a test order

### Metafield Mapping

Our backend automatically uploads these metafields to Shopify orders **before** fulfillment:

#### Order-Level Metafields

| Metafield Namespace/Key | Description | Liquid Template Access |
|-------------------------|-------------|------------------------|
| `custom.esim_profiles` | JSON array of all eSIM profiles in order | `{{ order.metafields.custom.esim_profiles }}` |
| `custom.esim_qr_code_url` | QR code URL (single eSIM orders) | `{{ order.metafields.custom.esim_qr_code_url }}` |
| `custom.esim_activation_code` | Activation code (single eSIM orders) | `{{ order.metafields.custom.esim_activation_code }}` |
| `custom.internal_order_id` | UUID from our internal database | `{{ order.metafields.custom.internal_order_id }}` |

#### eSIM Profile Structure (in `esim_profiles` array)

```json
[
  {
    "iccid": "89012345678901234567",
    "qr_code_url": "https://example.com/qr-code.png",
    "activation_code": "LPA:1$smdp.example.com$ACTIVATION_CODE",
    "product_title": "USA - 1GB - 7 Days",
    "status": "active"
  }
]
```

### Product Metafields (REMOVED from Display)

These metafields are still uploaded to products but are **NOT displayed** in the email template as per current requirements:

- `custom.region_display_name` - Region name (e.g., "United States")
- `custom.data_size` - Data plan size (e.g., "1GB")
- `custom.duration` - Validity period (e.g., "7 Days")

If you need to add these back, search for comments in the template that say `<!-- Product Details -->`.

### Domain Configuration

The email template uses a hardcoded domain for the "View Order Details" link. You need to update this in the template:

**Location:** Line ~204 in `order-fulfillment.liquid`

**Replace `YOUR_DOMAIN_HERE` with:**
- Production custom domain: `yourstore.com` (or whatever your custom domain is)
- OR Lovable staging: `your-project-name.lovable.app`

**Example:**
```liquid
<a href="https://myesimstore.com/order/{{ order.metafields.custom.internal_order_id }}">
```

**Important Notes:**
- Old orders without the `internal_order_id` metafield will fallback to Shopify's order status page
- The link directs customers to your custom order detail page at `/order/:id`
- Make sure your domain is correct or customers won't be able to access their order details

### Order Lookup Route

The order confirmation email cannot use the internal UUID because the order record doesn't exist yet when the email is sent. Instead, we use a redirect route:

**Route:** `/order-lookup/:shopifyOrderNumber`

**How it works:**
1. User clicks link in order confirmation email
2. URL contains Shopify order number (e.g., `/order-lookup/1002`)
3. Frontend queries database for matching internal UUID
4. Redirects to `/order/:uuid` (custom order detail page)
5. User sees loading state during lookup (~1 second)

**Email template usage (Order Confirmation):**
```liquid
<a href="https://your-domain.com/order-lookup/{{ order.name | remove: '#' }}">
  View your order
</a>
```

**Edge cases handled:**
- Order not found: Shows error, redirects to /orders after 3 seconds
- Order still processing: Shows helpful message
- Authentication: User will be prompted to log in when redirected to /order/:uuid
- Handles both `#1002` and `1002` formats

**Why two different approaches:**
- **Order confirmation email:** Uses `/order-lookup/:shopifyOrderNumber` (Shopify number available immediately)
- **Fulfillment email:** Uses `/order/:uuid` directly (internal UUID available as metafield)

This approach ensures both emails link to your custom site with no dead links.

### Backend Implementation

The metafields are uploaded by these backend functions:

**File:** `supabase/functions/_shared/add-esim-order-metafields.ts`
- Called automatically during order fulfillment
- Fetches eSIM profiles from database
- Uploads metafields to Shopify via Admin API
- **Now includes internal order UUID** for linking back to our app

**Fulfillment Flow:**
1. Order placed → Roam API creates eSIM
2. eSIM data stored in `esim_profiles` table
3. Backend function uploads metafields to Shopify (including `internal_order_id`)
4. Shopify fulfillment created
5. **Email sent** (with metafields already attached)

### Common Issues & Fixes

#### Issue 1: Wrong Price Displayed in Email

**Problem:** Email shows `$5.00` but order total is `$3.57`

**Cause:** Template uses `line_item.price` instead of `line_item.final_price`

**Fix:** 
- Change all instances of `{{ line_item.price | money }}` 
- To: `{{ line_item.final_price | money }}`

#### Issue 2: Product Details (Region/Data/Validity) Still Showing

**Problem:** Email displays region, data plan, and validity despite requirement to remove them

**Fix:** The current template has these **already removed**. If you see them, look for code blocks like:
```liquid
<p>Region: {{ line_item.product.metafields.custom.region_display_name }}</p>
<p>Data Plan: {{ line_item.product.metafields.custom.data_size }}</p>
<p>Validity: {{ line_item.product.metafields.custom.duration }}</p>
```
And delete them.

#### Issue 3: Total Amount Not Showing

**Fix:** This is **intentional**. The total row was removed from the order summary as per requirements. If you need to add it back:
```liquid
<tr>
  <td style="color: #6B7280; font-size: 14px; padding: 8px 0;">Total:</td>
  <td style="color: #1F2937; font-size: 14px; font-weight: 600; padding: 8px 0; text-align: right;">{{ order.total_price | money }}</td>
</tr>
```

### Testing the Template

1. **Preview in Shopify:**
   - In Shopify admin, go to Settings → Notifications
   - Click on the notification template
   - Click **"Preview"** button
   - Select a recent order to preview

2. **Test Order:**
   - Place a test order on your store
   - Complete the order and mark as fulfilled
   - Check the email sent to the customer

3. **Verify These Elements:**
   - ✅ QR code displays correctly
   - ✅ Activation code is present and copyable
   - ✅ Installation instructions are clear
   - ✅ Product metafields (region/data/validity) are NOT shown
   - ✅ Price uses `final_price` not `price`
   - ✅ Total is NOT displayed in order summary

### Template Maintenance

When updating the template:

1. **Always backup:** Save the current template before making changes
2. **Test thoroughly:** Preview with real order data
3. **Update documentation:** Keep this README in sync with template changes
4. **Version control:** Save updated template to this directory

### Contact

For technical questions about this template or the metafield implementation, contact the development team.

---

**Last Updated:** 2025-11-19
**Template Version:** 2.0
**Changes:** 
- Removed product metafield display (region, data plan, validity)
- Removed total from order summary
- Fixed price display to use `final_price`
