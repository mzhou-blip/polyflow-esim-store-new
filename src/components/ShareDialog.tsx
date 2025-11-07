import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Copy, QrCode, Mail, MessageSquare, Check, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { QRCodeSVG } from 'qrcode.react';

interface ShareDialogProps {
  esimProfileId: string;
  productTitle: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const ShareDialog = ({ esimProfileId, productTitle, open, onOpenChange }: ShareDialogProps) => {
  const [loading, setLoading] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [expiryDays, setExpiryDays] = useState<number>(90);
  const [copied, setCopied] = useState(false);
  const [showQR, setShowQR] = useState(false);

  const createShare = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('create-esim-share', {
        body: { esimProfileId, expiresInDays: expiryDays }
      });

      if (error) throw error;

      const url = `${window.location.origin}/esim-profile/${data.shareToken}`;
      setShareUrl(url);
      toast.success('Share link created!');
    } catch (error) {
      console.error('Error creating share:', error);
      toast.error('Failed to create share link');
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = () => {
    if (!shareUrl) return;
    navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    toast.success('Link copied to clipboard!');
    setTimeout(() => setCopied(false), 2000);
  };

  const shareViaEmail = () => {
    if (!shareUrl) return;
    const subject = encodeURIComponent(`Shared eSIM: ${productTitle}`);
    const body = encodeURIComponent(`I'm sharing an eSIM profile with you:\n\n${productTitle}\n\nAccess it here: ${shareUrl}`);
    window.location.href = `mailto:?subject=${subject}&body=${body}`;
  };

  const shareViaWhatsApp = () => {
    if (!shareUrl) return;
    const text = encodeURIComponent(`Check out this eSIM: ${productTitle}\n${shareUrl}`);
    window.open(`https://wa.me/?text=${text}`, '_blank');
  };

  const shareViaSMS = () => {
    if (!shareUrl) return;
    const text = encodeURIComponent(`Check out this eSIM: ${productTitle}\n${shareUrl}`);
    window.location.href = `sms:?body=${text}`;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Share eSIM Profile</DialogTitle>
          <DialogDescription>
            Create a secure share link for: {productTitle}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {!shareUrl ? (
            <>
              <div className="space-y-2">
                <Label htmlFor="expiry">Link Expiry</Label>
                <Select 
                  value={expiryDays.toString()} 
                  onValueChange={(val) => setExpiryDays(parseInt(val))}
                >
                  <SelectTrigger id="expiry">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="7">7 days</SelectItem>
                    <SelectItem value="30">30 days</SelectItem>
                    <SelectItem value="90">90 days (recommended)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <Button 
                onClick={createShare} 
                disabled={loading}
                className="w-full"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Creating Share Link...
                  </>
                ) : (
                  'Create Share Link'
                )}
              </Button>
            </>
          ) : (
            <>
              <div className="space-y-2">
                <Label>Share URL</Label>
                <div className="flex gap-2">
                  <Input 
                    value={shareUrl} 
                    readOnly 
                    className="flex-1 font-mono text-xs"
                  />
                  <Button 
                    variant="outline" 
                    size="icon"
                    onClick={copyToClipboard}
                  >
                    {copied ? (
                      <Check className="h-4 w-4 text-green-600" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Link expires in {expiryDays} days
                </p>
              </div>

              {/* QR Code */}
              <div className="space-y-2">
                <Button 
                  variant="outline" 
                  onClick={() => setShowQR(!showQR)}
                  className="w-full"
                >
                  <QrCode className="h-4 w-4 mr-2" />
                  {showQR ? 'Hide' : 'Show'} QR Code
                </Button>
                
                {showQR && (
                  <div className="flex justify-center p-4 bg-white rounded-lg">
                    <QRCodeSVG value={shareUrl} size={200} />
                  </div>
                )}
              </div>

              {/* Share Methods */}
              <div className="space-y-2">
                <Label>Share via</Label>
                <div className="grid grid-cols-3 gap-2">
                  <Button 
                    variant="outline" 
                    onClick={shareViaEmail}
                    className="flex-col h-auto py-3"
                  >
                    <Mail className="h-5 w-5 mb-1" />
                    <span className="text-xs">Email</span>
                  </Button>
                  <Button 
                    variant="outline" 
                    onClick={shareViaWhatsApp}
                    className="flex-col h-auto py-3"
                  >
                    <MessageSquare className="h-5 w-5 mb-1" />
                    <span className="text-xs">WhatsApp</span>
                  </Button>
                  <Button 
                    variant="outline" 
                    onClick={shareViaSMS}
                    className="flex-col h-auto py-3"
                  >
                    <MessageSquare className="h-5 w-5 mb-1" />
                    <span className="text-xs">SMS</span>
                  </Button>
                </div>
              </div>

              <Button 
                variant="outline" 
                onClick={() => {
                  setShareUrl(null);
                  setShowQR(false);
                }}
                className="w-full"
              >
                Create Another Link
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};