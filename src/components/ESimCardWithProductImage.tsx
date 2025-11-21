import { useShopifyProduct } from "@/hooks/useShopifyProduct";
import { useShopifyProductBySearch } from "@/hooks/useShopifyProductBySearch";
import { getProductImage } from "@/lib/shopifyProductUtils";
import { ESimProfileCard } from "@/components/ESimProfileCard";
import { ParsedESimProfile } from "@/lib/esimDataMapper";

interface ESimCardWithProductImageProps {
  esim: ParsedESimProfile;
  onViewDetails: () => void;
  onShare: () => void;
  onRefresh: () => void;
  isRefreshing: boolean;
}

export function ESimCardWithProductImage({
  esim,
  onViewDetails,
  onShare,
  onRefresh,
  isRefreshing,
}: ESimCardWithProductImageProps) {
  const directProduct = useShopifyProduct(esim.orderItems?.product_id);
  const skuSearchQuery = !directProduct?.data?.node && esim.orderItems?.variant_sku 
    ? `sku:${esim.orderItems.variant_sku}` 
    : null;
  const skuProduct = useShopifyProductBySearch(skuSearchQuery);
  
  const product = directProduct?.data?.node ? directProduct.data : skuProduct?.data;
  const productImage = getProductImage(product);

  return (
    <ESimProfileCard
      esim={esim}
      onViewDetails={onViewDetails}
      onShare={onShare}
      onRefresh={onRefresh}
      isRefreshing={isRefreshing}
      productImage={productImage}
    />
  );
}
