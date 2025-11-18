import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Eye, Share2, RefreshCw, Loader2, Globe } from "lucide-react";
import { ParsedESimProfile, getStatusBadgeVariant, getStatusDisplayText, formatDataDisplay, formatDurationDisplay, isActiveStatus } from "@/lib/esimDataMapper";
import { format } from "date-fns";

interface ESimProfileCardProps {
  esim: ParsedESimProfile;
  onViewDetails: () => void;
  onShare: () => void;
  onRefresh: () => void;
  isRefreshing?: boolean;
  productImage?: string | null;
}

export const ESimProfileCard = ({ esim, onViewDetails, onShare, onRefresh, isRefreshing = false, productImage }: ESimProfileCardProps) => {
  // Calculate total data in bytes
  const totalDataBytes = esim.dataUnit === 'GB' 
    ? esim.dataAmount * 1024 * 1024 * 1024 
    : esim.dataAmount * 1024 * 1024;
  
  const dataPercentage = esim.dataRemainingBytes && totalDataBytes 
    ? Math.max(0, Math.min(100, (esim.dataRemainingBytes / totalDataBytes) * 100))
    : 0;

  return (
    <Card className="hover:shadow-lg transition-shadow duration-200">
      <CardContent className="p-4 space-y-3">
        {/* Header: Region + Status */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            {productImage ? (
              <img 
                src={productImage}
                alt={esim.productTitle}
                className="w-8 h-6 rounded object-cover flex-shrink-0"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            ) : (
              <Globe className="w-8 h-6 text-muted-foreground flex-shrink-0" />
            )}
            <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-sm truncate">{esim.productTitle}</h3>
          <p className="text-xs text-muted-foreground truncate">{esim.region}</p>
            </div>
          </div>
          <Badge variant={getStatusBadgeVariant(esim.status) as any}>
            {getStatusDisplayText(esim.status)}
          </Badge>
        </div>

        {/* Data Package Info */}
        <div className="space-y-1">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Package</span>
            <span className="font-medium">
              {formatDataDisplay(esim.dataAmount, esim.dataUnit)} / {formatDurationDisplay(esim.durationAmount, esim.durationUnit)}
            </span>
          </div>
          
          {/* Data Remaining Progress Bar (only for active status) */}
          {isActiveStatus(esim.status) && esim.dataRemainingBytes !== null && (
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">Data Remaining</span>
                <span className={dataPercentage < 20 ? "text-destructive font-medium" : "text-foreground"}>
                  {dataPercentage.toFixed(0)}%
                </span>
              </div>
              <Progress value={dataPercentage} className="h-2" />
            </div>
          )}
        </div>

        {/* Order Number and Expiry */}
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>Order #{esim.shopifyOrderNumber || 'N/A'}</span>
          {esim.expiresAt && (
            <span>
              {esim.status.toLowerCase() === 'new' ? 'Activate By' : 'Expires'}: {format(new Date(esim.expiresAt), 'MMM d, yyyy')}
            </span>
          )}
        </div>

        {/* Actions */}
        <div className="flex gap-2 pt-2">
          <Button variant="outline" size="sm" onClick={onViewDetails} className="flex-1">
            <Eye className="h-4 w-4 mr-2" />
            View
          </Button>
          <Button variant="outline" size="sm" onClick={onShare}>
            <Share2 className="h-4 w-4" />
          </Button>
          <Button 
            variant="outline" 
            size="sm" 
            onClick={onRefresh}
            disabled={isRefreshing}
          >
            {isRefreshing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};