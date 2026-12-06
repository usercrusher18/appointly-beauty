export function isNextImageOptimizableUrl(src: string): boolean {
  try {
    const configuredUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!configuredUrl) return false;
    const configured = new URL(configuredUrl);
    const url = new URL(src);
    return url.protocol === "https:"
      && url.origin === configured.origin
      && /^\/storage\/v1\/object\/public\/salon-assets\/[0-9a-f-]{36}\/(?:logos|covers|staff-avatars)\/[0-9a-f-]{36}\.(?:jpg|png|webp)$/i.test(url.pathname)
      && !url.search
      && !url.hash;
  } catch {
    return false;
  }
}
