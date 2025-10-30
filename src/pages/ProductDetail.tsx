import { useParams, useNavigate } from "react-router-dom";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2, ArrowLeft } from "lucide-react";
import { getProducts, formatPrice, formatDataSize, formatDuration, getBestNetworkType, getFlagUrl, getShopifyHandle } from "@/lib/productDataUtils";
import { storefrontApiRequest, PRODUCT_BY_HANDLE_QUERY, type ShopifyProduct } from "@/lib/shopify";
import { useCartStore } from "@/stores/cartStore";
import { toast } from "sonner";
import type { Product } from "@/types/product";
import { Header } from "@/components/Header";

export default function ProductDetail() {
  const { productCode } = useParams<{ productCode: string }>();
  const navigate = useNavigate();
  const [product, setProduct] = useState<Product | null>(null);
  const [shopifyProduct, setShopifyProduct] = useState<ShopifyProduct | null>(null);
  const [loading, setLoading] = useState(true);
  const addItem = useCartStore(state => state.addItem);

  useEffect(() => {
    const loadProduct = async () => {
      if (!productCode) return;
      
      const products = getProducts();
      const jsonProduct = products.find(p => p.code === productCode);
      
      if (!jsonProduct) {
        navigate('/');
        return;
      }
      
      setProduct(jsonProduct);
      
      const handle = getShopifyHandle(jsonProduct.name);
      
      try {
        const data = await storefrontApiRequest(PRODUCT_BY_HANDLE_QUERY, { handle });
        if (data?.data?.productByHandle) {
          setShopifyProduct({ node: data.data.productByHandle });
        }
      } catch (error) {
        console.error('Error loading Shopify product:', error);
      }
      
      setLoading(false);
    };
    
    loadProduct();
  }, [productCode, navigate]);

  const handleAddToCart = () => {
    if (!product || !shopifyProduct) {
      toast.error("Unable to add to cart", {
        description: "Product information is incomplete"
      });
      return;
    }
    
    const variant = shopifyProduct.node.variants.edges[0]?.node;
    if (!variant) {
      toast.error("Product unavailable");
      return;
    }
    
    const cartItem = {
      product: shopifyProduct,
      variantId: variant.id,
      variantTitle: variant.title,
      variantSku: variant.sku || '',
      price: variant.price,
      quantity: 1,
      selectedOptions: variant.selectedOptions || []
    };
    
    addItem(cartItem);
    toast.success("Added to cart!", {
      description: `${product.name} has been added to your cart`
    });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!product) {
    return (
      <div className="container py-16 text-center">
        <h1 className="text-2xl font-bold mb-4">Product not found</h1>
        <Button onClick={() => navigate('/')}>
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to Home
        </Button>
      </div>
    );
  }

  const bestNetwork = getBestNetworkType(product.locationNetworkList);
  const isDailyPlan = product.duration.amount === 1;

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <div className="border-b bg-background">
        <div className="container py-4">
          <Button variant="ghost" onClick={() => navigate(-1)}>
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back
          </Button>
        </div>
      </div>
      
      <div className="container py-8">
        <div className="grid md:grid-cols-2 gap-8 max-w-5xl mx-auto">
          <div>
            <div className="flex items-center gap-3 mb-4">
              <img 
                src={getFlagUrl(product.locationNetworkList[0].locationCode)}
                alt={product.locationNetworkList[0].locationName}
                className="w-12 h-12 rounded-full object-cover"
              />
              <h1 className="text-3xl font-bold">{product.name}</h1>
            </div>
            
            <div className="flex flex-wrap gap-2 mb-6">
              {product.locationNetworkList.map(location => (
                <Badge key={location.locationCode} variant="secondary" className="gap-1">
                  <img src={getFlagUrl(location.locationCode)} className="w-4 h-4" alt="" />
                  {location.locationName}
                </Badge>
              ))}
            </div>
            
            <div className="space-y-4 mb-6">
              <div className="border rounded-lg p-4">
                <h3 className="font-semibold text-sm text-muted-foreground mb-1">Data Allowance</h3>
                <p className="text-2xl font-bold">{formatDataSize(product.dataBytes)}</p>
              </div>
              
              <div className="border rounded-lg p-4">
                <h3 className="font-semibold text-sm text-muted-foreground mb-1">Validity Period</h3>
                <p className="text-2xl font-bold">{formatDuration(product.duration)}</p>
              </div>
              
              <div className="border rounded-lg p-4">
                <h3 className="font-semibold text-sm text-muted-foreground mb-1">Network Type</h3>
                <p className="text-2xl font-bold">{bestNetwork}</p>
              </div>
            </div>
            
            <div className="bg-accent p-6 rounded-lg">
              <p className="text-sm text-muted-foreground mb-2">Total Price</p>
              <p className="text-3xl font-bold text-primary mb-4">
                USD ${formatPrice(product.price)}
                {isDailyPlan && <span className="text-lg"> / Day</span>}
              </p>
              <Button 
                size="lg" 
                className="w-full" 
                onClick={handleAddToCart}
                disabled={!shopifyProduct}
              >
                {shopifyProduct ? 'Add to Cart' : 'Unavailable in Store'}
              </Button>
              {!shopifyProduct && (
                <p className="text-xs text-muted-foreground text-center mt-2">
                  This product needs to be added to your Shopify store
                </p>
              )}
            </div>
          </div>
          
          <div>
            <h2 className="text-2xl font-bold mb-4">Network Coverage</h2>
            <div className="space-y-6">
              {product.locationNetworkList.map(location => (
                <div key={location.locationCode} className="border rounded-lg p-4">
                  <div className="flex items-center gap-2 mb-3">
                    <img 
                      src={getFlagUrl(location.locationCode)} 
                      className="w-6 h-6 rounded"
                      alt=""
                    />
                    <h3 className="font-semibold">{location.locationName}</h3>
                  </div>
                  <div className="space-y-2">
                    {location.operatorList.map((operator, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <Badge variant="outline">{operator.networkType}</Badge>
                        <span className="text-sm">{operator.operatorName}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
