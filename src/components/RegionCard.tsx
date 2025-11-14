import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Globe } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { formatPrice, getProductImageUrl, getProductImageAlt } from "@/lib/productDataUtils";
import type { RegionGroup } from "@/types/product";

interface RegionCardProps {
  region: RegionGroup;
  variant?: 'default' | 'accent';
}

export const RegionCard = ({ region, variant = 'default' }: RegionCardProps) => {
  const navigate = useNavigate();
  
  // Use collection image if available, otherwise get from first product
  const regionImageUrl = region.image || (region.products[0] ? getProductImageUrl(region.products[0]) : null);
  const regionImageAlt = region.displayName;
  
  // Use collection bestNetwork if available, otherwise calculate from coverage
  const getBestNetworkFromCoverage = () => {
    const networkTypes = new Set<string>();
    region.coverage.forEach(loc => {
      loc.operatorList.forEach(op => networkTypes.add(op.networkType));
    });
    if (networkTypes.has('5G')) return '5G';
    if (networkTypes.has('4G')) return '4G';
    if (networkTypes.has('3G')) return '3G';
    return 'Network';
  };
  
  const bestNetwork = region.bestNetwork || getBestNetworkFromCoverage();
  
  const handleClick = () => {
    navigate(`/region/${region.regionKey}`);
  };
  
  return (
    <Card 
      className={`group cursor-pointer hover:shadow-md transition-all duration-300 border ${
        variant === 'accent' ? 'bg-accent' : 'bg-card'
      }`}
      onClick={handleClick}
    >
      <CardContent className="p-4">
        <div className="flex gap-4 items-start">
          <div className="flex-shrink-0 w-16 h-16 rounded-lg overflow-hidden bg-muted flex items-center justify-center">
            {regionImageUrl ? (
              <img 
                src={regionImageUrl}
                alt={regionImageAlt}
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
            <div className="flex items-center gap-2 mb-1">
              <h3 className="font-semibold text-lg line-clamp-1 group-hover:text-primary transition-colors">
                {region.displayName}
              </h3>
              {region.isMultiRegion && (
                <Badge variant="secondary" className="text-xs">
                  {region.countryCount} areas
                </Badge>
              )}
            </div>
            
            <p className="text-sm text-muted-foreground mb-2">
              From USD ${formatPrice(region.minPrice)}
            </p>
            
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Badge variant="outline" className="text-xs">
                {bestNetwork}
              </Badge>
              <span>{region.productCount} plans available</span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
