import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Header } from "@/components/Header";
import { ESimProfileCard } from "@/components/ESimProfileCard";
import { ESimProfileDialog } from "@/components/ESimProfileDialog";
import { ShareDialog } from "@/components/ShareDialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { RefreshCw, Search, Grid3x3, List, Loader2 } from "lucide-react";
import { ParsedESimProfile, mapDatabaseToUI, isActiveStatus, isEndedStatus } from "@/lib/esimDataMapper";
import { toast } from "sonner";
import { useShopifyProduct } from "@/hooks/useShopifyProduct";
import { useShopifyProductBySearch } from "@/hooks/useShopifyProductBySearch";
import { getProductImage } from "@/lib/shopifyProductUtils";

const MyESims = () => {
  const { user } = useAuth();
  const [esims, setEsims] = useState<ParsedESimProfile[]>([]);
  const [filteredEsims, setFilteredEsims] = useState<ParsedESimProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshing, setRefreshing] = useState<string | null>(null);
  const [selectedEsim, setSelectedEsim] = useState<ParsedESimProfile | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const [shareEsimId, setShareEsimId] = useState<string>("");
  const [shareProductTitle, setShareProductTitle] = useState<string>("");
  
  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<string>("newest");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

  useEffect(() => {
    if (user) {
      loadEsims();
      subscribeToUpdates();
    }
  }, [user]);

  useEffect(() => {
    applyFilters();
  }, [esims, searchQuery, statusFilter, sortBy]);

  const loadEsims = async () => {
    if (!user) return;

    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('esim_profiles')
        .select(`
          *,
          orders!inner(shopify_order_number, items)
        `)
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (error) throw error;

      const mapped = data.map(record => mapDatabaseToUI(record));
      setEsims(mapped);
    } catch (error) {
      console.error('Error loading eSIMs:', error);
      toast.error('Failed to load eSIMs');
    } finally {
      setLoading(false);
    }
  };

  const subscribeToUpdates = () => {
    if (!user) return;

    const channel = supabase
      .channel('esim_profiles_changes')
      .on(
        'postgres_changes',
        { 
          event: '*', 
          schema: 'public', 
          table: 'esim_profiles',
          filter: `user_id=eq.${user.id}`
        },
        () => {
          console.log('eSIM updated, reloading...');
          loadEsims();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  };

  const applyFilters = () => {
    let filtered = [...esims];

    // Search filter
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(esim => 
        esim.iccid.toLowerCase().includes(query) ||
        esim.productTitle.toLowerCase().includes(query) ||
        esim.region.toLowerCase().includes(query)
      );
    }

    // Status filter
    if (statusFilter !== "all") {
      if (statusFilter === "active") {
        filtered = filtered.filter(esim => isActiveStatus(esim.status));
      } else if (statusFilter === "pending") {
        filtered = filtered.filter(esim => esim.status.toLowerCase() === 'new');
      } else if (statusFilter === "expired") {
        filtered = filtered.filter(esim => isEndedStatus(esim.status));
      }
    }

    // Sort
    filtered.sort((a, b) => {
      switch (sortBy) {
        case "newest":
          return new Date(b.purchasedAt).getTime() - new Date(a.purchasedAt).getTime();
        case "oldest":
          return new Date(a.purchasedAt).getTime() - new Date(b.purchasedAt).getTime();
        case "expiring":
          if (!a.expiresAt) return 1;
          if (!b.expiresAt) return -1;
          return new Date(a.expiresAt).getTime() - new Date(b.expiresAt).getTime();
        case "data":
          const aRemaining = a.dataRemainingBytes || 0;
          const bRemaining = b.dataRemainingBytes || 0;
          return bRemaining - aRemaining;
        default:
          return 0;
      }
    });

    setFilteredEsims(filtered);
  };

  const handleRefresh = async (esimId: string) => {
    setRefreshing(esimId);
    try {
      const { data, error } = await supabase.functions.invoke('refresh-esim-status', {
        body: { esimProfileId: esimId }
      });

      if (error) throw error;

      if (data.success) {
        toast.success('eSIM status refreshed!');
        await loadEsims();
      } else {
        toast.error(data.error || 'Failed to refresh status');
      }
    } catch (error) {
      console.error('Error refreshing eSIM:', error);
      toast.error('Failed to refresh eSIM status');
    } finally {
      setRefreshing(null);
    }
  };

  const handleRefreshAll = async () => {
    setRefreshing('all');
    
    try {
      toast.info('🔄 Syncing your eSIMs...', { duration: 2000 });
      
      const { data, error } = await supabase.functions.invoke('sync-and-refresh-esims');
      
      if (error) throw error;
      
      if (data.success) {
        const { migrated, refreshed, skipped, failed } = data.summary;
        
        // Reload eSIMs
        await loadEsims();
        
        // Show detailed results
        if (migrated > 0 || refreshed > 0) {
          toast.success(
            `✅ Sync complete! ${migrated > 0 ? `Imported ${migrated} eSIM(s). ` : ''}${refreshed > 0 ? `Refreshed ${refreshed} eSIM(s).` : ''}${skipped > 0 ? ` Skipped ${skipped} (too recent).` : ''}`,
            { duration: 5000 }
          );
        } else if (skipped > 0) {
          toast.info(`All ${skipped} eSIM(s) are up to date (synced within last 5 minutes)`, { duration: 4000 });
        } else {
          toast.success('All eSIMs are up to date!');
        }
        
        if (failed > 0) {
          toast.error(`⚠️ ${failed} eSIM(s) failed to sync. Please try again later.`);
        }
      } else {
        toast.error(data.error || 'Failed to sync eSIMs');
      }
    } catch (error) {
      console.error('Error syncing eSIMs:', error);
      toast.error('Failed to sync eSIMs');
    } finally {
      setRefreshing(null);
    }
  };

  const handleViewDetails = (esim: ParsedESimProfile) => {
    setSelectedEsim(esim);
    setDialogOpen(true);
  };

  const handleShare = (esim: ParsedESimProfile) => {
    setShareEsimId(esim.id);
    setShareProductTitle(esim.productTitle);
    setShareDialogOpen(true);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <div className="container mx-auto px-4 py-8">
          <div className="space-y-6">
            <Skeleton className="h-12 w-64" />
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3, 4, 5, 6].map(i => (
                <Skeleton key={i} className="h-64" />
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary/5 via-background to-secondary/5">
      <Header />
      
      <div className="container mx-auto px-4 py-8">
        <div className="space-y-6">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold">My eSIMs</h1>
              <p className="text-muted-foreground">
                Manage and view all your eSIM profiles ({esims.length} total)
              </p>
            </div>
            <Button 
              variant="outline" 
              onClick={handleRefreshAll}
              disabled={isRefreshing || refreshing === 'all'}
            >
              {isRefreshing || refreshing === 'all' ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4 mr-2" />
              )}
              Refresh All
            </Button>
          </div>

          {/* Filters */}
          <div className="flex flex-col md:flex-row gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by ICCID, product, or region..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>

            <Tabs value={statusFilter} onValueChange={setStatusFilter} className="w-auto">
              <TabsList>
                <TabsTrigger value="all">All</TabsTrigger>
                <TabsTrigger value="active">Active</TabsTrigger>
                <TabsTrigger value="pending">Ready</TabsTrigger>
                <TabsTrigger value="expired">Ended</TabsTrigger>
              </TabsList>
            </Tabs>

            <Select value={sortBy} onValueChange={setSortBy}>
              <SelectTrigger className="w-[180px]">
                <SelectValue placeholder="Sort by..." />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="newest">Newest First</SelectItem>
                <SelectItem value="oldest">Oldest First</SelectItem>
                <SelectItem value="expiring">Expiring Soon</SelectItem>
                <SelectItem value="data">Data Remaining</SelectItem>
              </SelectContent>
            </Select>

            <div className="flex gap-2">
              <Button
                variant={viewMode === "grid" ? "default" : "outline"}
                size="icon"
                onClick={() => setViewMode("grid")}
              >
                <Grid3x3 className="h-4 w-4" />
              </Button>
              <Button
                variant={viewMode === "list" ? "default" : "outline"}
                size="icon"
                onClick={() => setViewMode("list")}
              >
                <List className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* eSIM Grid/List */}
          {filteredEsims.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-muted-foreground">
                {searchQuery || statusFilter !== "all" 
                  ? "No eSIMs match your filters" 
                  : "You don't have any eSIMs yet"}
              </p>
              {(searchQuery || statusFilter !== "all") && (
                <Button 
                  variant="outline" 
                  className="mt-4"
                  onClick={() => {
                    setSearchQuery("");
                    setStatusFilter("all");
                  }}
                >
                  Clear Filters
                </Button>
              )}
            </div>
          ) : (
            <div className={
              viewMode === "grid" 
                ? "grid md:grid-cols-2 lg:grid-cols-3 gap-4"
                : "space-y-3"
            }>
              {filteredEsims.map(esim => {
                const ESimCardWithImage = () => {
                  const directProduct = useShopifyProduct(esim.orderItems?.product_id);
                  const skuSearchQuery = !directProduct?.data?.node && esim.orderItems?.variant_sku 
                    ? `sku:${esim.orderItems.variant_sku}` 
                    : null;
                  const skuProduct = useShopifyProductBySearch(skuSearchQuery);
                  
                  const product = directProduct?.data?.node ? directProduct.data : skuProduct?.data;
                  const productImage = getProductImage(product);

                  return (
                    <ESimProfileCard
                    key={esim.id}
                    esim={esim}
                    onViewDetails={() => handleViewDetails(esim)}
                    onShare={() => handleShare(esim)}
                    onRefresh={() => handleRefresh(esim.id)}
                      isRefreshing={refreshing === esim.id}
                      productImage={productImage}
                    />
                  );
                };

                return <ESimCardWithImage key={esim.id} />;
              })}
            </div>
          )}
        </div>
      </div>

      {/* Dialogs */}
      {selectedEsim && (() => {
        const ESimDialogWithImage = () => {
          const directProduct = useShopifyProduct(selectedEsim.orderItems?.product_id);
          const skuSearchQuery = !directProduct?.data?.node && selectedEsim.orderItems?.variant_sku 
            ? `sku:${selectedEsim.orderItems.variant_sku}` 
            : null;
          const skuProduct = useShopifyProductBySearch(skuSearchQuery);
          
          const product = directProduct?.data?.node ? directProduct.data : skuProduct?.data;
          const productImage = getProductImage(product);

          return (
            <ESimProfileDialog
              esim={selectedEsim}
              open={dialogOpen}
              onOpenChange={setDialogOpen}
              onShare={() => {
                if (selectedEsim) {
                  handleShare(selectedEsim);
                  setDialogOpen(false);
                }
              }}
              onRefresh={() => {
                if (selectedEsim) {
                  handleRefresh(selectedEsim.id);
                }
              }}
              isRefreshing={selectedEsim ? refreshing === selectedEsim.id : false}
              productImage={productImage}
            />
          );
        };
        return <ESimDialogWithImage />;
      })()}

      <ShareDialog
        esimProfileId={shareEsimId}
        productTitle={shareProductTitle}
        open={shareDialogOpen}
        onOpenChange={setShareDialogOpen}
      />
    </div>
  );
};

export default MyESims;