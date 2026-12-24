const SECRET_KEY = /password|passwd|token|secret|authorization|cookie|api[-_]?key/i;
/** JSON web tokens, and keys that the service that made them marked as keys. */
const TOKEN = /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*|\b(?:[srp]k_(?:live|test)_\w{8,}|sk-[\w-]{16,}|gh[a-z]_\w{20,}|xox[a-z]-[\w-]{8,}|AKIA[A-Z\d]{16}|AIza[\w-]{30,})/g;

export const MASK = '••••••';

export const isSecretKey = (key: string): boolean => SECRET_KEY.test(key);
export const maskText = (text: string): string => text.replace(TOKEN, MASK)
  .replace(/([?&;#])([^=&;#\s]+)=([^&;#\s"'<>]*)/g, (all, lead: string, key: string) => (isSecretKey(key) ? `${lead}${key}=${MASK}` : all));

/** `path` is a field path such as `$.user.apiKey`. A secret name anywhere in it hides the value. */
export const maskRaw = (path: string, raw: unknown): unknown =>
  isSecretKey(path) ? MASK : typeof raw === 'string' ? maskText(raw) : raw;

export const maskUrl = (url: string): string => maskText(url).replace(/^(\w+:\/\/)[^/@?#]+@/, `$1${MASK}@`);
