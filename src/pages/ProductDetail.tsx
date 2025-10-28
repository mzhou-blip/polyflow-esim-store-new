import { useParams, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { storefrontApiRequest, PRODUCT_BY_HANDLE_QUERY, type ShopifyProduct } from "@/lib/shopify";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ShoppingCart, ArrowLeft, Loader2, Globe } from "lucide-react";
import { useCartStore } from "@/stores/cartStore";
import { toast } from "sonner";

export default function ProductDetail() {
  const { handle } = useParams();
  const navigate = useNavigate();
  const addItem = useCartStore(state => state.addItem);
  const [product, setProduct] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [selectedVariant, setSelectedVariant] = useState<any>(null);

  useEffect(() => {
    const fetchProduct = async () => {
      if (!handle) return;
      
      setLoading(true);
      try {
        const data = await storefrontApiRequest(PRODUCT_BY_HANDLE_QUERY, { handle });
        const productData = data.data.productByHandle;
        
        if (productData) {
          setProduct(productData);
          setSelectedVariant(productData.variants.edges[0]?.node);
        }
      } catch (error) {
        console.error('Error fetching product:', error);
        toast.error("Failed to load product");
      } finally {
        setLoading(false);
      }
    };

    fetchProduct();
  }, [handle]);

  const handleAddToCart = () => {
    if (!product || !selectedVariant) return;

    const cartItem = {
      product: { node: product },
      variantId: selectedVariant.id,
      variantTitle: selectedVariant.title,
      price: selectedVariant.price,
      quantity: 1,
      selectedOptions: selectedVariant.selectedOptions || []
    };
    
    addItem(cartItem);
    toast.success("Added to cart!", {
      description: product.title,
    });
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!product) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold mb-4">Product not found</h1>
          <Button onClick={() => navigate('/')}>
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back to Home
          </Button>
        </div>
      </div>
    );
  }

  const imageUrl = product.images.edges[0]?.node.url;
  const price = parseFloat(selectedVariant?.price.amount || "0");
  const currencyCode = selectedVariant?.price.currencyCode || "USD";

  return (
    <div className="min-h-screen bg-gradient-hero">
      <div className="container mx-auto px-4 py-8">
        <Button 
          variant="ghost" 
          onClick={() => navigate('/')}
          className="mb-6"
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to Products
        </Button>

        <div className="grid md:grid-cols-2 gap-8 max-w-6xl mx-auto">
          <div className="aspect-square rounded-2xl overflow-hidden bg-gradient-accent">
            {imageUrl ? (
              <img
                src={imageUrl}
                alt={product.title}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <Globe className="w-32 h-32 text-primary/20" />
              </div>
            )}
          </div>

          <div className="flex flex-col justify-center">
            <Badge className="bg-secondary text-secondary-foreground w-fit mb-4 text-lg px-4 py-2">
              {currencyCode} ${price.toFixed(2)}
            </Badge>
            
            <h1 className="text-4xl font-bold mb-4 bg-gradient-primary bg-clip-text text-transparent">
              {product.title}
            </h1>
            
            {product.description && (
              <p className="text-lg text-muted-foreground mb-6">
                {product.description}
              </p>
            )}

            {product.variants.edges.length > 1 && (
              <div className="mb-6">
                <h3 className="font-semibold mb-3">Select Option:</h3>
                <div className="flex flex-wrap gap-2">
                  {product.variants.edges.map(({ node }: any) => (
                    <Button
                      key={node.id}
                      variant={selectedVariant?.id === node.id ? "default" : "outline"}
                      onClick={() => setSelectedVariant(node)}
                      className={selectedVariant?.id === node.id ? "bg-gradient-primary" : ""}
                    >
                      {node.title}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            <Button 
              size="lg"
              className="w-full bg-gradient-primary hover:opacity-90 text-lg font-bold py-6"
              onClick={handleAddToCart}
              disabled={!selectedVariant?.availableForSale}
            >
              <ShoppingCart className="w-5 h-5 mr-2" />
              {selectedVariant?.availableForSale ? 'Add to Cart' : 'Out of Stock'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
