import { ShopifyProduct } from "@/lib/shopify";
import { Card, CardContent } from "@/components/ui/card";
import { Globe } from "lucide-react";
import { useNavigate } from "react-router-dom";

interface ProductCardProps {
  product: ShopifyProduct;
}

export const ProductCard = ({ product }: ProductCardProps) => {
  const navigate = useNavigate();
  const { node } = product;
  
  const price = parseFloat(node.priceRange.minVariantPrice.amount);
  const currencyCode = node.priceRange.minVariantPrice.currencyCode;

  const handleCardClick = () => {
    navigate(`/product/${node.handle}`);
  };

  // Alternate card background (some with accent, some with white)
  const hasAccentBg = Math.random() > 0.5;

  return (
    <Card 
      className={`group cursor-pointer hover:shadow-md transition-all duration-300 border ${
        hasAccentBg ? 'bg-accent' : 'bg-card'
      }`}
      onClick={handleCardClick}
    >
      <CardContent className="p-4">
        <div className="flex gap-4 items-start">
          {/* Icon Circle */}
          <div className="flex-shrink-0 w-16 h-16 rounded-full bg-muted flex items-center justify-center">
            <Globe className="w-8 h-8 text-primary" />
          </div>
          
          {/* Content */}
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold text-lg mb-1 line-clamp-1 group-hover:text-primary transition-colors">
              {node.title}
            </h3>
            <p className="text-sm text-muted-foreground mb-2">
              From {currencyCode} {price.toFixed(2)}
            </p>
            {node.description && (
              <p className="text-xs text-muted-foreground line-clamp-2">
                {node.description}
              </p>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
