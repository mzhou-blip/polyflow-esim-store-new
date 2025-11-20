# Build stage
FROM node:18-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci

# Copy source code
COPY . .

# Build arguments for Supabase configuration
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_ANON_KEY
ARG VITE_SHOPIFY_STORE_PERMANENT_DOMAIN
ARG VITE_SHOPIFY_STOREFRONT_TOKEN

# Set environment variables for build
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL
ENV VITE_SUPABASE_ANON_KEY=$VITE_SUPABASE_ANON_KEY
ENV VITE_SHOPIFY_STORE_PERMANENT_DOMAIN=$VITE_SHOPIFY_STORE_PERMANENT_DOMAIN
ENV VITE_SHOPIFY_STOREFRONT_TOKEN=$VITE_SHOPIFY_STOREFRONT_TOKEN

# Build the application
RUN npm run build

# Production stage
FROM nginx:alpine

# Copy built assets from builder stage
COPY --from=builder /app/dist /usr/share/nginx/html

# Copy nginx configuration template
COPY nginx.conf.template /etc/nginx/nginx.conf.template

# Copy and configure entrypoint script
COPY docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh

# Build argument for Supabase URL (passed at build time)
ARG VITE_SUPABASE_URL

# Set as environment variable (available at runtime for nginx config)
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL

# Expose port 8080 (Cloud Run requirement)
EXPOSE 8080

# Use entrypoint script to configure nginx at runtime
ENTRYPOINT ["/docker-entrypoint.sh"]