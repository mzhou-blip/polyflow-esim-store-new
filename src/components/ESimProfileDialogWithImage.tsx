import { useShopifyProduct } from "@/hooks/useShopifyProduct";
import { getProductImage } from "@/lib/shopifyProductUtils";
import { ESimProfileDialog } from "./ESimProfileDialog";
import { ParsedESimProfile } from "@/lib/esimDataMapper";

interface ESimProfileDialogWithImageProps {
  esim: ParsedESimProfile | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onShare?: () => void;
  onRefresh?: () => void;
  isRefreshing?: boolean;
}

export function ESimProfileDialogWithImage({
  esim,
  open,
  onOpenChange,
  onShare,
  onRefresh,
  isRefreshing
}: ESimProfileDialogWithImageProps) {
  // Extract product ID from order items (orderItems is a single object, not an array)
  const productId = esim?.orderItems?.product_id ?? null;
  
  // Fetch single product
  const { data: productData } = useShopifyProduct(productId);
  
  // Get image URL
  const productImage = getProductImage(productData);

  return (
    <ESimProfileDialog
      esim={esim}
      open={open}
      onOpenChange={onOpenChange}
      onShare={onShare}
      onRefresh={onRefresh}
      isRefreshing={isRefreshing}
      productImage={productImage}
    />
  );
}
