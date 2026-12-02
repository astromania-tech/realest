"use client";

import { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui";
import { Input } from "@/components/ui/input";
import {
  signInWithPassword,
  formatAuthError,
  resendEmailVerification,
} from "@/lib/auth";
import { accountSignInClosed } from "@/lib/auth/account-closed";
import { loginDestinationPath } from "@/lib/auth/roles";
import {
  canResendLoginVerification,
  EMAIL_NOT_CONFIRMED,
  EMAIL_NOT_CONFIRMED_MESSAGE,
  verificationResendFeedback,
  verificationResendNetworkError,
} from "@/lib/auth/login-verification-feedback";
import {
  Eye,
  EyeOff,
  Mail,
  Lock,
  CheckCircle,
  AlertCircle,
  RefreshCw,
} from "lucide-react";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [formData, setFormData] = useState({
    email: "",
    password: "",
  });
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [canResendVerification, setCanResendVerification] = useState(false);
  const [isResendingVerification, setIsResendingVerification] = useState(false);
  const [resendFeedback, setResendFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  useEffect(() => {
    const verified = searchParams.get("verified");
    const reset = searchParams.get("reset");

    const emailParam = searchParams.get("email");
    if (emailParam) {
      setFormData((prev) => ({ ...prev, email: decodeURIComponent(emailParam) }));
    }
    if (searchParams.get("closed") === "1") {
      setError("This account is closed. An admin has to restore it.");
    } else if (searchParams.get("local") === "1") {
      setSuccessMessage("This PC confirmed the email. Sign in with the password you just set.");
    } else if (verified === "true") {
      setSuccessMessage("Email verification complete! Sign in to continue.");
    } else if (reset === "true") {
      setSuccessMessage(
        "Password reset successful. Please sign in.",
      );
    }
  }, [searchParams]);

  const handleInputChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (error) setError("");
    if (successMessage) setSuccessMessage("");
    setCanResendVerification(false);
    setResendFeedback(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError("");
    setSuccessMessage("");
    setCanResendVerification(false);
    setResendFeedback(null);

    try {
      const response = await signInWithPassword(
        formData.email,
        formData.password,
      );

      if (!response.success) {
        const needsEmailVerification = response.error === EMAIL_NOT_CONFIRMED;
        setCanResendVerification(canResendLoginVerification(response.error, formData.email));
        setError(
          needsEmailVerification
            ? EMAIL_NOT_CONFIRMED_MESSAGE
            : formatAuthError(response.error || "An unexpected error occurred"),
        );
        return;
      }

      if (response.user) {
        const supabase = (await import("@/lib/supabase/client")).createClient();
        // public.users.role is source of truth (JWT metadata can lag after invite).
        const { data: roleRow } = await supabase
          .from("users")
          .select("role, deleted_at")
          .eq("id", response.user.id)
          .single();
        if (accountSignInClosed(roleRow)) {
          await supabase.auth.signOut();
          setError("This account is closed. An admin has to restore it.");
          return;
        }
        const role =
          roleRow?.role ??
          response.user.app_metadata?.role ??
          response.user.user_metadata?.user_type ??
          "user";

        let onboardingRecordExists: boolean | undefined;
        if (role === "owner" || role === "agent") {
          const tableName = role === "owner" ? "owners" : "agents";
          const {
            data: onboardingComplete,
            error: onboardingLookupError,
          } = await supabase
            .from(tableName)
            .select("id")
            .eq("profile_id", response.user.id)
            .maybeSingle();

          if (onboardingLookupError) {
            await supabase.auth.signOut();
            setError("We couldn't check your account setup. Please try signing in again.");
            return;
          }
          onboardingRecordExists = Boolean(onboardingComplete);
        }

        router.push(loginDestinationPath(role, onboardingRecordExists));
        router.refresh();
      }
    } catch {
      setError("An unexpected error occurred");
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendVerification = async () => {
    const email = formData.email.trim();
    if (!email || isResendingVerification) return;

    setIsResendingVerification(true);
    setResendFeedback(null);

    try {
      const result = await resendEmailVerification(email);
      const feedback = verificationResendFeedback(result);
      if (feedback.clearVerificationPrompt) {
        setError("");
        setCanResendVerification(false);
      }
      setResendFeedback(feedback);
    } catch {
      setResendFeedback(verificationResendNetworkError());
    } finally {
      setIsResendingVerification(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl font-bold">Welcome Back</CardTitle>
          <CardDescription>Sign in to your RealEST account</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="email" className="text-sm font-medium">
                Email
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  id="email"
                  type="email"
                  placeholder="Enter your email"
                  value={formData.email}
                  onChange={(e) => handleInputChange("email", e.target.value)}
                  className="pl-10"
                  required
                />
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="password" className="text-sm font-medium">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Enter your password"
                  value={formData.password}
                  onChange={(e) =>
                    handleInputChange("password", e.target.value)
                  }
                  className="pl-10 pr-10"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 transform -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {successMessage && (
              <div
                role="status"
                aria-live="polite"
                aria-atomic="true"
                className="text-sm text-success bg-success-50 border border-success-200 rounded-md p-3 flex items-start gap-2"
              >
                <CheckCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{successMessage}</span>
              </div>
            )}

            {error && (
              <div
                role="alert"
                aria-live="assertive"
                aria-atomic="true"
                className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <p className="font-medium">{error}</p>
              </div>
            )}

            {canResendVerification && (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">
                  Hosted accounts receive a sign-in link that verifies your email. Local Docker confirms the account without sending email.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full min-h-11"
                  onClick={handleResendVerification}
                  disabled={isResendingVerification}
                  aria-busy={isResendingVerification}
                >
                  {isResendingVerification ? (
                    <>
                      <RefreshCw className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" />
                      Processing…
                    </>
                  ) : (
                    <>
                      <Mail className="w-4 h-4 mr-2" aria-hidden="true" />
                      Resend verification
                    </>
                  )}
                </Button>
              </div>
            )}

            {resendFeedback && (
              <div
                role={resendFeedback.type === "error" ? "alert" : "status"}
                aria-live={resendFeedback.type === "error" ? "assertive" : "polite"}
                aria-atomic="true"
                className={
                  resendFeedback.type === "error"
                    ? "rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive flex items-start gap-2"
                    : "rounded-md border border-success-200 bg-success-50 p-3 text-sm text-success flex items-start gap-2"
                }
              >
                {resendFeedback.type === "error" ? (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <CheckCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <span>{resendFeedback.message}</span>
              </div>
            )}

            <Button
              type="submit"
              variant="default"
              className="w-full"
              disabled={isLoading}
              aria-busy={isLoading}
              aria-live="polite"
            >
              {isLoading ? (
                <>
                  <RefreshCw className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" />
                  Signing in…
                </>
              ) : (
                "Sign In"
              )}
            </Button>
          </form>

          <div className="text-center space-y-2">
            <div className="text-sm text-muted-foreground">
              <Link href="/forgot-password" className="hover:underline">
                Forgot your password?
              </Link>
            </div>
            <div className="text-sm">
              Don't have an account?{" "}
              <Link href="/register" className="font-medium">
                Sign up
              </Link>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function LoginPageFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl font-bold">Welcome Back</CardTitle>
          <CardDescription>Sign in to your RealEST account</CardDescription>
        </CardHeader>
        <CardContent className="flex items-center justify-center py-8">
          <div className="text-muted-foreground">Loading...</div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginPageFallback />}>
      <LoginForm />
    </Suspense>
  );
}
