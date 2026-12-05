export function cloudConfig(url = "", key = "") {
  if (!url && !key) return undefined;
  if (
    !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) ||
    !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)
  ) {
    throw new Error(
      "Use a URL HTTPS do projeto Supabase e uma chave publicável.",
    );
  }
  return { url, key };
}
