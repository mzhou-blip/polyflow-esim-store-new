import { useShopifyProduct } from "@/hooks/useShopifyProduct";
import { useShopifyProductBySearch } from "@/hooks/useShopifyProductBySearch";
import { getProductImage } from "@/lib/shopifyProductUtils";
import { ESimProfileDialog } from "@/components/ESimProfileDialog";
import { ParsedESimProfile } from "@/lib/esimDataMapper";

interface ESimDialogWithProductImageProps {
  esim: ParsedESimProfile;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onShare?: () => void;
  onRefresh?: () => void;
}

export function ESimDialogWithProductImage({
  esim,
  open,
  onOpenChange,
  onShare,
  onRefresh,
}: ESimDialogWithProductImageProps) {
  const directProduct = useShopifyProduct(esim.orderItems?.product_id);
  const skuSearchQuery = !directProduct?.data?.node && esim.orderItems?.variant_sku 
    ? `sku:${esim.orderItems.variant_sku}` 
    : null;
  const skuProduct = useShopifyProductBySearch(skuSearchQuery);
  
  const product = directProduct?.data?.node ? directProduct.data : skuProduct?.data;
  const productImage = getProductImage(product);

  return (
    <ESimProfileDialog
      esim={esim}
      open={open}
      onOpenChange={onOpenChange}
      onShare={onShare}
      onRefresh={onRefresh}
      productImage={productImage}
    />
  );
}
