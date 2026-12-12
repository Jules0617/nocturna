import { NextRequest, NextResponse } from "next/server";
import { generateImage } from "@/lib/image-gen";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_PROMPT_CHARS = 500;

/** POST {prompt, width?, height?} → {ok, image: "data:image/jpeg;base64,...", prompt} */
export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Corps JSON invalide." }, { status: 400 });
  }

  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt) {
    return NextResponse.json({ error: "Prompt vide : décris l'image à générer." }, { status: 400 });
  }
  if (prompt.length > MAX_PROMPT_CHARS) {
    return NextResponse.json(
      { error: `Prompt trop long (max ${MAX_PROMPT_CHARS} caractères).` },
      { status: 400 }
    );
  }

  const clamp = (v: unknown, fallback: number) => {
    const n = typeof v === "number" ? Math.round(v) : fallback;
    return Math.min(1024, Math.max(256, n));
  };
  const width = clamp(body.width, 512);
  const height = clamp(body.height, 512);

  const image = await generateImage(prompt, width, height);
  if (!image) {
    return NextResponse.json(
      {
        error:
          "Le service de génération d'images est indisponible (après 3 essais). Réessaie dans quelques instants.",
      },
      { status: 502 }
    );
  }

  return NextResponse.json({ ok: true, image, prompt, width, height });
}
