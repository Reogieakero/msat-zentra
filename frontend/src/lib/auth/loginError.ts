/**
 * Turn a failed /api/auth/login response into copy a person can act on.
 *
 * The API answers `{ error: { code, message } }`; earlier forms only read
 * `message`, so a real explanation ("This account is waiting for school
 * approval.") was replaced by "Sign in failed (403). Check your credentials."
 * Never surface the status code — the caller has no use for it.
 */
export interface AuthErrorBody {
  error?: { message?: string };
  message?: string;
}

export function loginErrorMessage(status: number, body: AuthErrorBody): string {
  const fromServer = body.error?.message ?? body.message;
  if (fromServer) return fromServer;

  if (status === 0) return "Cannot reach the server. Check your connection.";
  if (status === 401 || status === 403) {
    return "We could not sign you in. Check your email and password, then try again.";
  }
  if (status === 429) return "Too many attempts. Wait a few minutes, then try again.";
  if (status >= 500) return "The server is having trouble right now. Try again in a moment.";
  return "We could not sign you in right now. Try again in a moment.";
}
