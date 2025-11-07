import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ESimProfileDialog } from "@/components/ESimProfileDialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertCircle, ArrowLeft, Share2 } from "lucide-react";
import { ParsedESimProfile, mapRoamItemToProfile } from "@/lib/esimDataMapper";
import { format } from "date-fns";
import roamLogo from "@/assets/roam-logo.png";

const PublicESimProfile = () => {
  const { token } = useParams();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [esim, setEsim] = useState<ParsedESimProfile | null>(null);
  const [shareInfo, setShareInfo] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (token) {
      loadSharedEsim();
    }
  }, [token]);

  const loadSharedEsim = async () => {
    setLoading(true);
    setError(null);

    try {
      const { data, error: invokError } = await supabase.functions.invoke('get-shared-esim', {
        body: { shareToken: token }
      });

      if (invokError) throw invokError;

      if (!data.success) {
        setError(data.error || 'Failed to load shared eSIM');
        return;
      }

      const profile = data.profile;
      const mapped = mapRoamItemToProfile(
        profile,
        profile.order_id,
        profile.user_id,
        profile.purchased_at
      );
      setEsim(mapped);
      setShareInfo(data.share);
    } catch (err) {
      console.error('Error loading shared eSIM:', err);
      setError('This share link is invalid or has expired');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-primary/5 via-background to-secondary/5">
        <div className="container mx-auto px-4 py-8">
          <Skeleton className="h-12 w-64 mb-6" />
          <Skeleton className="h-96 w-full max-w-2xl mx-auto" />
        </div>
      </div>
    );
  }

  if (error || !esim) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-primary/5 via-background to-secondary/5">
        <header className="border-b border-border bg-background">
          <div className="container mx-auto px-4 py-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <img src={roamLogo} alt="Roam" className="h-8 w-auto" />
              <span className="text-xl font-semibold">Roam</span>
            </div>
            <Button variant="outline" onClick={() => navigate('/')}>
              Browse eSIMs
            </Button>
          </div>
        </header>

        <div className="container mx-auto px-4 py-12">
          <Alert variant="destructive" className="max-w-2xl mx-auto">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Unable to Load Shared eSIM</AlertTitle>
            <AlertDescription>
              {error || 'This share link is invalid or has expired.'}
            </AlertDescription>
          </Alert>

          <div className="text-center mt-6">
            <Button onClick={() => navigate('/')}>
              <ArrowLeft className="h-4 w-4 mr-2" />
              Go to Home
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary/5 via-background to-secondary/5">
      {/* Simple Header */}
      <header className="border-b border-border bg-background">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src={roamLogo} alt="Roam" className="h-8 w-auto" />
            <span className="text-xl font-semibold">Roam</span>
          </div>
          <Button variant="default" onClick={() => navigate('/')}>
            Get Your Own eSIM
          </Button>
        </div>
      </header>

      {/* Content */}
      <div className="container mx-auto px-4 py-8">
        <div className="max-w-2xl mx-auto space-y-6">
          {/* Share Badge */}
          <div className="flex items-center justify-center gap-2">
            <Badge variant="secondary" className="text-base px-4 py-2">
              <Share2 className="h-4 w-4 mr-2" />
              Shared eSIM Profile
            </Badge>
          </div>

          {/* Always-open Dialog View */}
          <ESimProfileDialog
            esim={esim}
            open={true}
            onOpenChange={() => {}}
            readOnly={true}
          />

          {/* Share Info */}
          {shareInfo && (
            <div className="text-center text-sm text-muted-foreground space-y-1">
              <p>
                Expires: {format(new Date(shareInfo.expiresAt), 'PPP')}
              </p>
              <p>
                Accessed {shareInfo.accessCount} {shareInfo.accessCount === 1 ? 'time' : 'times'}
              </p>
            </div>
          )}

          {/* CTA */}
          <div className="text-center p-6 bg-muted/30 rounded-lg">
            <h3 className="font-semibold text-lg mb-2">Want Your Own eSIM?</h3>
            <p className="text-muted-foreground mb-4">
              Get instant eSIM connectivity for your travels
            </p>
            <Button size="lg" onClick={() => navigate('/')}>
              Browse eSIM Plans
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PublicESimProfile;