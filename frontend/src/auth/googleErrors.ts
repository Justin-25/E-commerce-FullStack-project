/**
 * What the Google callback's `?error=` codes mean (the API's GoogleFlowError codes). Signing in lands on /sign-in,
 * connecting from Sign-in & security lands back there, so a few need different words.
 */
const SIGN_IN: Record<string, string> = {
  google_failed: "Google sign-in didn't work this time. Please try again.",
  google_cancelled: "You cancelled at Google, so you aren't signed in. You can try again whenever you like.",
  google_unavailable: "Google sign-in isn't available right now. Please use your email and password.",
  google_email_unverified: "Google hasn't verified the email on that Google account, so it can't be used to sign in.",
  google_account_mismatch: "This email's Vendora account is connected to a different Google account. Sign in with that Google account or with your password.",
  account_suspended: "This account is suspended. If you think that's a mistake, contact Vendora support."
};
const CONNECT: Record<string, string> = {
  google_failed: "Something went wrong between Vendora and Google. Please try again.",
  google_cancelled: "You cancelled at Google, so nothing changed.",
  google_unavailable: "Google sign-in isn't available right now. Please try again later.",
  google_email_unverified: "Google hasn't verified the email on that Google account, so it can't be connected.",
  google_already_used: "That Google account is already connected to another Vendora account.",
  reauth_required: "Your confirmation ran out before Google answered. Please try again.",
  sign_in_required: "Your sign-in ended before Google answered. Please sign in and try again."
};

export const googleSignInError = (code: string): string => SIGN_IN[code] ?? SIGN_IN.google_failed!;
export const googleConnectError = (code: string): string => CONNECT[code] ?? CONNECT.google_failed!;
