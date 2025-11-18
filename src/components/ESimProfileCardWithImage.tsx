import { useShopifyProduct } from "@/hooks/useShopifyProduct";
import { getProductImage } from "@/lib/shopifyProductUtils";
import { ESimProfileCard } from "./ESimProfileCard";
import { ParsedESimProfile } from "@/lib/esimDataMapper";

interface ESimProfileCardWithImageProps {
  esim: ParsedESimProfile;
  onViewDetails: () => void;
  onShare: () => void;
  onRefresh: () => void;
  isRefreshing?: boolean;
}

export function ESimProfileCardWithImage({
  esim,
  onViewDetails,
  onShare,
  onRefresh,
  isRefreshing
}: ESimProfileCardWithImageProps) {
  // Extract product ID from order items (orderItems is a single object, not an array)
  const productId = esim.orderItems?.product_id ?? null;
  
  // Fetch single product
  const { data: productData } = useShopifyProduct(productId);
  
  // Get image URL
  const productImage = getProductImage(productData);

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
