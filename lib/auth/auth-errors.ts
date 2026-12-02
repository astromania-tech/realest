/** Convert Supabase sign-in failures into the messages shown on the login form. */
export function formatAuthError(error: string): string {
  const errorMappings: Record<string, string> = {
    "Invalid login credentials": "Invalid email or password",
    "Email not confirmed": "Email not verified. Check your inbox",
    "Too many requests": "Too many attempts. Wait a few minutes",
    "User not found": "No account found for this email",
    "Invalid email": "Enter valid email",
    "Password is too short": "Password needs 8+ characters",
    "Signup is disabled": "Signups temporarily disabled",
    "Email already registered": "Email already in use. Sign in instead",
  };

  return errorMappings[error] || error;
}
