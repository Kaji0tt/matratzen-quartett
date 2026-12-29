/** German text for errors from Supabase Auth. */
export function getAuthErrorMessage(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined
  switch (code) {
    case 'invalid_credentials': return 'E-Mail-Adresse oder Passwort ist falsch.'
    case 'email_not_confirmed': return 'Dieser Account ist noch nicht freigeschaltet. Setze dein Passwort zurück, dann kannst du dich anmelden.'
    case 'user_already_exists': return 'Für diese E-Mail-Adresse besteht bereits ein Account. Bitte melde dich an.'
    case 'signup_disabled':
    case 'email_provider_disabled': return 'Die Registrierung per E-Mail ist derzeit deaktiviert.'
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit': return 'Zu viele Anfragen. Bitte versuche es später erneut.'
    case 'email_address_not_authorized': return 'Der E-Mail-Versand ist noch auf Testadressen beschränkt. Bitte kontaktiere den Betreiber.'
    case 'weak_password': return 'Das Passwort erfüllt die Sicherheitsanforderungen nicht. Bitte wähle ein stärkeres Passwort.'
    case 'same_password': return 'Das ist dein bisheriges Passwort. Bitte wähle ein neues.'
    case 'otp_expired': return 'Der Link ist abgelaufen oder ungültig. Bitte fordere eine neue E-Mail an.'
    default: return error instanceof Error ? error.message : 'Ein unbekannter Fehler ist aufgetreten.'
  }
}
