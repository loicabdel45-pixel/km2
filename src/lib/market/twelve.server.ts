/** Server-only Twelve Data key. Never import from client code. */
export function twelveApiKey(): string {
  return process.env.TWELVE_DATA_API_KEY || "c06f4d5b73bb41e59b771fa6ab62cdde";
}
