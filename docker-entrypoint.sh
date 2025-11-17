#!/bin/sh
set -e

# Extract host from VITE_SUPABASE_URL if not provided
if [ -z "$SUPABASE_HOST" ]; then
  # Remove protocol and path, keep only the host
  SUPABASE_HOST=$(echo "$VITE_SUPABASE_URL" | sed -E 's|https?://([^/]+).*|\1|')
  export SUPABASE_HOST
fi

echo "Configuring Nginx with:"
echo "  VITE_SUPABASE_URL: $VITE_SUPABASE_URL"
echo "  SUPABASE_HOST: $SUPABASE_HOST"

# Substitute environment variables in nginx config template
envsubst '${VITE_SUPABASE_URL} ${SUPABASE_HOST}' < /etc/nginx/nginx.conf.template > /etc/nginx/nginx.conf

echo "Nginx configuration generated successfully"

# Start nginx
exec nginx -g 'daemon off;'