import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Globe } from "lucide-react";
import { useNavigate, useLocation } from "react-router-dom";
import { formatPrice, formatDataSize, formatDuration, getBestNetworkType, getNetworkCoverage, getDataBytes, getDuration, getProductImageUrl, getProductImageAlt } from "@/lib/productDataUtils";
import type { ShopifyProduct } from "@/lib/shopify";

interface ProductCardProps {
  product: ShopifyProduct;
  variant?: 'default' | 'accent';
}

export const ProductCard = ({ product, variant = 'default' }: ProductCardProps) => {
  const navigate = useNavigate();
  const location = useLocation();
  const coverage = getNetworkCoverage(product);
  const dataBytes = getDataBytes(product);
  const duration = getDuration(product);
  const bestNetwork = getBestNetworkType(product);
  const isDailyPlan = duration.amount === 1 && duration.unit === 'DAY';
  const priceInCents = parseFloat(product.node.priceRange.minVariantPrice.amount) * 100;
  const productImageUrl = getProductImageUrl(product);
  const productImageAlt = getProductImageAlt(product);
  
  const handleDetailsClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigate(`/product/${product.node.handle}`, { state: { from: location.pathname } });
  };

  return (
    <Card 
      className={`group hover:shadow-md transition-all duration-300 border ${
        variant === 'accent' ? 'bg-accent' : 'bg-card'
      }`}
    >
      <CardContent className="p-4">
        <div className="flex gap-4 items-start">
          <div className="flex-shrink-0 w-16 h-16 rounded-lg overflow-hidden bg-muted flex items-center justify-center">
            {productImageUrl ? (
              <img 
                src={productImageUrl}
                alt={productImageAlt}
                className="w-full h-full object-cover"
                onError={(e) => {
                  const target = e.currentTarget;
                  target.style.display = 'none';
                  const parent = target.parentElement;
                  if (parent && !parent.querySelector('svg')) {
                    const globeIcon = document.createElement('div');
                    globeIcon.innerHTML = '<svg class="w-8 h-8 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>';
                    parent.appendChild(globeIcon.firstElementChild!);
                  }
                }}
              />
            ) : (
              <Globe className="w-8 h-8 text-primary" />
            )}
          </div>
          
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold text-lg mb-1 line-clamp-1">
              {product.node.title}
            </h3>
            
            <p className="text-sm font-medium text-foreground mb-1">
              {formatDataSize(dataBytes)} | {formatDuration(duration)}
            </p>
            
            <div className="flex items-center gap-2 mb-2">
              <Badge variant="outline" className="text-xs">
                {bestNetwork}
              </Badge>
              <span className="text-xs text-muted-foreground line-clamp-1">
                {coverage[0]?.operatorList[0]?.operatorName || ''}
              </span>
            </div>
            
            <p className="text-lg font-bold text-primary mb-3">
              USD ${formatPrice(priceInCents)}
              {isDailyPlan && <span className="text-sm font-normal"> / Day</span>}
            </p>
            
            <Button 
              variant="outline" 
              size="sm"
              onClick={handleDetailsClick}
              className="w-full"
            >
              Details →
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
