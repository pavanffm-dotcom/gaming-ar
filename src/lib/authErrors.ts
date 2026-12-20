export interface FormattedAuthError {
  code: string;
  title: string;
  message: string;
  needsPopupPermission?: boolean;
  needsAuthorizedDomain?: boolean;
}

export function extractAuthErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    if (typeof code === 'string' && code.trim().length > 0) {
      return code.trim();
    }
  }

  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : '';

  const match = raw.match(/\b(auth\/[a-z0-9-]+)\b/i);
  if (match) {
    return match[1].toLowerCase();
  }
  return 'auth/unknown';
}

export function formatGoogleAuthError(
  err: unknown,
  hostname?: string
): FormattedAuthError {
  const code = extractAuthErrorCode(err);
  const host = hostname || 'this domain';

  switch (code) {
    case 'auth/popup-closed-by-user':
      return {
        code,
        title: 'Sign-In Cancelled',
        message: 'Google sign-in window was closed before finishing. Tap Sign In again to connect.',
      };
    case 'auth/cancelled-popup-request':
      return {
        code,
        title: 'Sign-In In Progress',
        message: 'Another Google sign-in window is already open. Complete it or try again.',
      };
    case 'auth/popup-blocked':
      return {
        code,
        title: 'Popup Blocked',
        message:
          'Your browser blocked the Google sign-in popup. Allow popups for this site (or open it in Chrome/Safari), then tap Sign In again.',
        needsPopupPermission: true,
      };
    case 'auth/unauthorized-domain':
      return {
        code,
        title: 'Domain Not Authorized',
        message: `Google Sign-In is not enabled for "${host}". Open the official app URL or add "${host}" in Firebase Auth Authorized Domains.`,
        needsAuthorizedDomain: true,
      };
    case 'auth/operation-not-allowed':
      return {
        code,
        title: 'Google Sign-In Disabled',
        message: 'Google authentication is turned off in Firebase Authentication settings.',
      };
    case 'auth/network-request-failed':
      return {
        code,
        title: 'Network Error',
        message: 'Could not reach Google Sign-In. Check your internet connection and retry.',
      };
    case 'auth/web-storage-unsupported':
      return {
        code,
        title: 'Storage Blocked',
        message:
          'Your browser blocked cookies or storage required for Google Sign-In. Disable strict private mode and retry.',
      };
    case 'auth/operation-not-supported-in-this-environment':
      return {
        code,
        title: 'Browser Not Supported',
        message:
          'This embedded viewer cannot open Google Sign-In popups. Open this link in Chrome or Safari to sign in.',
        needsPopupPermission: true,
      };
    case 'auth/account-exists-with-different-credential':
      return {
        code,
        title: 'Account Conflict',
        message: 'An account already exists with this email using a different sign-in method.',
      };
    case 'auth/internal-error':
      return {
        code,
        title: 'Google Sign-In Error',
        message: 'Google returned an internal error. Refresh the page and tap Sign In again.',
      };
    default:
      return {
        code,
        title: 'Sign-In Failed',
        message: `Could not complete Google sign-in (${code}). Please allow popups and try again.`,
      };
  }
}
