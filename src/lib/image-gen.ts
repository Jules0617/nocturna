/**
 * Génération d'images via Pollinations (public, sans clé).
 * Vérifié : GET https://image.pollinations.ai/prompt/<prompt>?width&height&nologo=true
 * → JPEG binaire. 503/500 fréquents au 1er essai → retry ×3 avec backoff 3s.
 */

const IMAGE_TIMEOUT_MS = 60_000;
const IMAGE_RETRIES = 3;
const IMAGE_BACKOFF_MS = 3_000;

/** Génère une image → dataURL base64 (ou null si échec après retries). */
export async function generateImage(
  prompt: string,
  width = 512,
  height = 512
): Promise<string | null> {
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${width}&height=${height}&nologo=true`;

  for (let attempt = 1; attempt <= IMAGE_RETRIES; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), IMAGE_TIMEOUT_MS);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (res.ok) {
        const contentType = res.headers.get("content-type") ?? "image/jpeg";
        if (contentType.startsWith("image/")) {
          // Le timeout couvre aussi la lecture du corps (arrayBuffer).
          const buf = Buffer.from(await res.arrayBuffer());
          return `data:${contentType};base64,${buf.toString("base64")}`;
        }
        // Réponse JSON d'erreur du service → réessayer.
      }
    } catch {
      /* réseau / timeout → réessayer */
    } finally {
      clearTimeout(timer);
    }
    if (attempt < IMAGE_RETRIES) {
      await new Promise((r) => setTimeout(r, IMAGE_BACKOFF_MS));
    }
  }
  return null;
}
