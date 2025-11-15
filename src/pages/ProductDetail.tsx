import { useParams, useNavigate } from "react-router-dom";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2, ArrowLeft } from "lucide-react";
import { formatPrice, formatDataSize, formatDuration, getBestNetworkType, getFlagUrl, getNetworkCoverage, getDataBytes, getDuration, getRegionCodes } from "@/lib/productDataUtils";
import { storefrontApiRequest, PRODUCT_BY_HANDLE_QUERY, type ShopifyProduct } from "@/lib/shopify";
import { useCartStore } from "@/stores/cartStore";
import { toast } from "sonner";
import { Header } from "@/components/Header";

export default function ProductDetail() {
  const { handle } = useParams<{ handle: string }>();
  const navigate = useNavigate();
  const [shopifyProduct, setShopifyProduct] = useState<ShopifyProduct | null>(null);
  const [loading, setLoading] = useState(true);
  const addItem = useCartStore(state => state.addItem);

  useEffect(() => {
    const loadProduct = async () => {
      if (!handle) return;
      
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
  }, [handle, navigate]);

  const handleAddToCart = async () => {
    if (!shopifyProduct) {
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
    
    try {
      // New API - pass product and variant ID
      await addItem(shopifyProduct, variant.id, 1);
      
      toast.success("Added to cart!", {
        description: `${shopifyProduct.node.title} has been added to your cart`,
        position: "top-center" // Don't block checkout button
      });
    } catch (error) {
      toast.error("Failed to add to cart", {
        description: "Please try again"
      });
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!shopifyProduct) {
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

  const coverage = getNetworkCoverage(shopifyProduct);
  const dataBytes = getDataBytes(shopifyProduct);
  const duration = getDuration(shopifyProduct);
  const regionCodes = getRegionCodes(shopifyProduct);
  const bestNetwork = getBestNetworkType(shopifyProduct);
  const isDailyPlan = duration.amount === 1;
  const priceInCents = parseFloat(shopifyProduct.node.priceRange.minVariantPrice.amount) * 100;

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <div className="border-b bg-background">
        <div className="container py-4">
          <Button variant="ghost" onClick={() => {
            // Intelligent back navigation
            const productCollections = shopifyProduct?.node.collections?.edges;
            console.log('🔙 Back button clicked - Collections:', productCollections);
            
            if (productCollections && productCollections.length > 0) {
              const targetPath = `/region/${productCollections[0].node.handle}`;
              console.log('🔙 Navigating to collection:', targetPath);
              navigate(targetPath);
              return;
            }
            
            // Fallback: Construct from region codes (single region only)
            if (regionCodes.length === 1) {
              const fallbackPath = `/region/esim-${regionCodes[0].toLowerCase()}`;
              console.log('🔙 Navigating to region fallback:', fallbackPath);
              navigate(fallbackPath);
              return;
            }
            
            // Multi-region fallback - go home
            navigate('/');
          }}>
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back
          </Button>
        </div>
      </div>
      
      <div className="container py-8">
        <div className="grid md:grid-cols-2 gap-8 max-w-5xl mx-auto">
          <div>
            <div className="flex items-center gap-3 mb-4">
              {coverage[0] && (
                <img 
                  src={getFlagUrl(coverage[0].locationCode)}
                  alt={coverage[0].locationName}
                  className="w-12 h-12 rounded-full object-cover"
                />
              )}
              <h1 className="text-3xl font-bold">{shopifyProduct.node.title}</h1>
            </div>
            
            <div className="flex flex-wrap gap-2 mb-6">
              {coverage.map(location => (
                <Badge key={location.locationCode} variant="secondary" className="gap-1">
                  <img src={getFlagUrl(location.locationCode)} className="w-4 h-4" alt="" />
                  {location.locationName}
                </Badge>
              ))}
            </div>
            
            <div className="space-y-4 mb-6">
              <div className="border rounded-lg p-4">
                <h3 className="font-semibold text-sm text-muted-foreground mb-1">Data Allowance</h3>
                <p className="text-2xl font-bold">{formatDataSize(dataBytes)}</p>
              </div>
              
              <div className="border rounded-lg p-4">
                <h3 className="font-semibold text-sm text-muted-foreground mb-1">Validity Period</h3>
                <p className="text-2xl font-bold">{formatDuration(duration)}</p>
              </div>
              
              <div className="border rounded-lg p-4">
                <h3 className="font-semibold text-sm text-muted-foreground mb-1">Network Type</h3>
                <p className="text-2xl font-bold">{bestNetwork}</p>
              </div>
            </div>
            
            <div className="bg-accent p-6 rounded-lg">
              <p className="text-sm text-muted-foreground mb-2">Total Price</p>
              <p className="text-3xl font-bold text-primary mb-4">
                USD ${formatPrice(priceInCents)}
                {isDailyPlan && <span className="text-lg"> / Day</span>}
              </p>
              <Button 
                size="lg" 
                className="w-full" 
                onClick={handleAddToCart}
              >
                Add to Cart
              </Button>
            </div>
          </div>
          
          <div>
            <h2 className="text-2xl font-bold mb-4">Network Coverage</h2>
            <div className="space-y-6">
              {coverage.map(location => (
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
