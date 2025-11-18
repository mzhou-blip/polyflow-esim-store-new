import { useShopifyProduct } from "@/hooks/useShopifyProduct";
import { getProductImage } from "@/lib/shopifyProductUtils";
import { Package } from "lucide-react";

interface OrderItemWithImageProps {
  item: {
    product_id?: string;
    product_title: string;
    variant_title?: string;
  };
}

export function OrderItemWithImage({ item }: OrderItemWithImageProps) {
  const productId = item.product_id || null;
  const { data: productData } = useShopifyProduct(productId);
  const productImage = getProductImage(productData);

  return (
    <div className="flex items-center gap-2 text-sm bg-muted/50 px-3 py-2 rounded-md">
      {productImage ? (
        <img 
          src={productImage}
          alt={item.product_title}
          className="w-6 h-4 rounded object-cover"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
        />
      ) : (
        <Package className="w-4 h-4 text-muted-foreground" />
      )}
      <span className="font-medium">{item.product_title}</span>
      {item.variant_title && <span className="text-muted-foreground">- {item.variant_title}</span>}
    </div>
  );
}
