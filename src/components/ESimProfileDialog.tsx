import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Copy, Download, Share2, RefreshCw, Loader2, Info } from "lucide-react";
import { ParsedESimProfile, getStatusBadgeVariant, getStatusDisplayText, formatDataDisplay, formatDurationDisplay, formatBytes, getRegionFlagUrl, getStatusDescription, isActiveStatus } from "@/lib/esimDataMapper";
import { format } from "date-fns";
import { toast } from "sonner";
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

interface ESimProfileDialogProps {
  esim: ParsedESimProfile | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onShare?: () => void;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  readOnly?: boolean;
}

export const ESimProfileDialog = ({ 
  esim, 
  open, 
  onOpenChange, 
  onShare, 
  onRefresh,
  isRefreshing = false,
  readOnly = false 
}: ESimProfileDialogProps) => {
  if (!esim) return null;

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copied to clipboard!`);
  };

  const downloadQR = () => {
    if (!esim.qrCodeUrl) return;
    const link = document.createElement('a');
    link.href = esim.qrCodeUrl;
    link.download = `esim-qr-${esim.iccid}.png`;
    link.click();
    toast.success('QR Code downloaded!');
  };

  // Calculate total data in bytes
  const totalDataBytes = esim.dataUnit === 'GB' 
    ? esim.dataAmount * 1024 * 1024 * 1024 
    : esim.dataAmount * 1024 * 1024;
  
  const dataPercentage = esim.dataRemainingBytes && totalDataBytes 
    ? Math.max(0, Math.min(100, (esim.dataRemainingBytes / totalDataBytes) * 100))
    : 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <img 
              src={getRegionFlagUrl(esim.regionCode || esim.region)} 
              alt={esim.region}
              className="w-12 h-9 rounded object-cover"
            />
            <div className="flex-1">
              <DialogTitle className="text-xl">{esim.productTitle}</DialogTitle>
              <p className="text-sm text-muted-foreground">{esim.region}</p>
            </div>
            <Badge variant={getStatusBadgeVariant(esim.status) as any}>
              {getStatusDisplayText(esim.status)}
            </Badge>
          </div>
        </DialogHeader>

        <div className="space-y-6">
          {/* QR Code Section */}
          {esim.qrCodeUrl && (
            <div className="flex flex-col items-center space-y-3 bg-muted/30 p-6 rounded-lg">
              <img 
                src={esim.qrCodeUrl} 
                alt="eSIM QR Code" 
                className="w-64 h-64 bg-white p-4 rounded-lg"
              />
              <Button variant="outline" onClick={downloadQR}>
                <Download className="h-4 w-4 mr-2" />
                Download QR Code
              </Button>
            </div>
          )}

          {/* Manual Installation */}
          <div className="space-y-3">
            <h3 className="font-semibold">Manual Installation Details</h3>
            
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-sm text-muted-foreground">LPA String</span>
                <Button 
                  variant="ghost" 
                  size="sm"
                  onClick={() => copyToClipboard(esim.lpaString, 'LPA String')}
                >
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
              <div className="bg-muted p-3 rounded font-mono text-xs break-all">
                {esim.lpaString}
              </div>
            </div>

            {esim.smdpAddress && (
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">SM-DP+ Address</span>
                  <Button 
                    variant="ghost" 
                    size="sm"
                    onClick={() => copyToClipboard(esim.smdpAddress!, 'SM-DP+ Address')}
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
                <div className="bg-muted p-3 rounded font-mono text-xs break-all">
                  {esim.smdpAddress}
                </div>
              </div>
            )}

            {esim.iosActivationCode && (
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">iOS Activation Code</span>
                  <Button 
                    variant="ghost" 
                    size="sm"
                    onClick={() => copyToClipboard(esim.iosActivationCode!, 'iOS Activation Code')}
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
                <div className="bg-muted p-3 rounded font-mono text-xs break-all">
                  {esim.iosActivationCode}
                </div>
              </div>
            )}
          </div>

          <Separator />

          {/* Technical Details */}
          <div className="space-y-3">
            <h3 className="font-semibold">Technical Details</h3>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-muted-foreground">ICCID</p>
                <p className="font-mono">{esim.iccid}</p>
              </div>
              {esim.shopifyOrderNumber && (
                <div>
                  <p className="text-muted-foreground">Order Number</p>
                  <p className="font-mono">#{esim.shopifyOrderNumber}</p>
                </div>
              )}
              <div>
                <p className="text-muted-foreground">Status</p>
                <div className="flex items-center gap-2">
                  <span>{getStatusDisplayText(esim.status)}</span>
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Info className="h-3 w-3 text-muted-foreground cursor-help" />
                      </TooltipTrigger>
                      <TooltipContent>
                        <p className="text-xs max-w-xs">{getStatusDescription(esim.status)}</p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </div>
              </div>
              {esim.lastSyncedAt && (
                <div>
                  <p className="text-muted-foreground">Last Synced</p>
                  <p>{format(new Date(esim.lastSyncedAt), 'PPp')}</p>
                </div>
              )}
            </div>
          </div>

          <Separator />

          {/* Usage Information */}
          <div className="space-y-3">
            <h3 className="font-semibold">Usage Information</h3>
            <div className="space-y-3">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Data Package</span>
                <span className="font-medium">
                  {formatDataDisplay(esim.dataAmount, esim.dataUnit)} / {formatDurationDisplay(esim.durationAmount, esim.durationUnit)}
                </span>
              </div>

              {esim.dataRemainingBytes !== null && (
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Data Remaining</span>
                    <span className="font-medium">
                      {formatBytes(esim.dataRemainingBytes)} ({dataPercentage.toFixed(0)}%)
                    </span>
                  </div>
                  <Progress value={dataPercentage} className="h-2" />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-muted-foreground">Purchased</p>
                  <p>{format(new Date(esim.purchasedAt), 'PPp')}</p>
                </div>
                {esim.activatedAt && (
                  <div>
                    <p className="text-muted-foreground">Activated</p>
                    <p>{format(new Date(esim.activatedAt), 'PPp')}</p>
                  </div>
                )}
                {esim.expiresAt && (
                  <div>
                    <p className="text-muted-foreground">
                      {esim.status.toLowerCase() === 'new' ? 'Activate By' : 'Expires'}
                    </p>
                    <p>{format(new Date(esim.expiresAt), 'PPp')}</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          <Separator />

          {/* Installation Instructions */}
          <Tabs defaultValue="ios" className="w-full">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="ios">iOS Instructions</TabsTrigger>
              <TabsTrigger value="android">Android Instructions</TabsTrigger>
            </TabsList>
            <TabsContent value="ios" className="space-y-2 text-sm">
              <ol className="list-decimal list-inside space-y-2">
                <li>Open <strong>Settings</strong> on your iPhone</li>
                <li>Tap <strong>Cellular</strong> or <strong>Mobile Data</strong></li>
                <li>Tap <strong>Add eSIM</strong></li>
                <li>Choose <strong>Use QR Code</strong></li>
                <li>Scan the QR code above or tap <strong>Enter Details Manually</strong></li>
                <li>If entering manually, use the SM-DP+ Address and Activation Code above</li>
                <li>Follow the on-screen instructions to complete activation</li>
              </ol>
            </TabsContent>
            <TabsContent value="android" className="space-y-2 text-sm">
              <ol className="list-decimal list-inside space-y-2">
                <li>Open <strong>Settings</strong> on your Android device</li>
                <li>Tap <strong>Network & Internet</strong> or <strong>Connections</strong></li>
                <li>Tap <strong>Mobile Network</strong> or <strong>SIM Manager</strong></li>
                <li>Tap <strong>Add</strong> or <strong>Add eSIM</strong></li>
                <li>Choose <strong>Scan QR Code</strong></li>
                <li>Scan the QR code above or enter the LPA string manually</li>
                <li>Follow the on-screen instructions to complete activation</li>
              </ol>
              <p className="text-muted-foreground text-xs mt-2">
                Note: Steps may vary slightly depending on your Android device manufacturer.
              </p>
            </TabsContent>
          </Tabs>

          {/* Actions */}
          {!readOnly && (
            <div className="flex gap-2 pt-2">
              {onShare && (
                <Button variant="outline" onClick={onShare} className="flex-1">
                  <Share2 className="h-4 w-4 mr-2" />
                  Share eSIM
                </Button>
              )}
              {onRefresh && (
                <Button 
                  variant="outline" 
                  onClick={onRefresh}
                  disabled={isRefreshing}
                  className="flex-1"
                >
                  {isRefreshing ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Refreshing...
                    </>
                  ) : (
                    <>
                      <RefreshCw className="h-4 w-4 mr-2" />
                      Refresh Status
                    </>
                  )}
                </Button>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};