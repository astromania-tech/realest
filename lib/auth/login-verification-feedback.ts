export const EMAIL_NOT_CONFIRMED = "Email not confirmed";

export const EMAIL_NOT_CONFIRMED_MESSAGE =
  "Your email is not verified yet. Resend a verification link below to continue.";

export function canResendLoginVerification(
  authError: string | null | undefined,
  email: string,
): boolean {
  return authError === EMAIL_NOT_CONFIRMED && Boolean(email.trim());
}

export type VerificationResendResult = {
  success: boolean;
  localConfirmed?: boolean;
  error?: string | null;
};

export type VerificationResendFeedback = {
  type: "success" | "error";
  message: string;
  clearVerificationPrompt: boolean;
};

export function verificationResendFeedback(
  result: VerificationResendResult,
): VerificationResendFeedback {
  if (!result.success) {
    return {
      type: "error",
      message:
        result.error ||
        "We could not process the verification request. Try again later.",
      clearVerificationPrompt: false,
    };
  }

  if (result.localConfirmed) {
    return {
      type: "success",
      message:
        "Your email is confirmed in this local environment. No email was sent. Sign in with your password.",
      clearVerificationPrompt: true,
    };
  }

  return {
    type: "success",
    message:
      "Verification link sent. Open it to verify your email and sign in; it will return through /verify.",
    clearVerificationPrompt: false,
  };
}

export function verificationResendNetworkError(): VerificationResendFeedback {
  return {
    type: "error",
    message:
      "We could not process the verification request. Check your connection and try again.",
    clearVerificationPrompt: false,
  };
}
