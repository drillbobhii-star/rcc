import ids from "./lib/catalog-ids.json";
import { parseYouTubeResults } from "./lib/youtube-search";

function normalize(value: string) {
  return value.toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function matchVideos(
  videos: ReturnType<typeof parseYouTubeResults>,
  name: string,
  game: string,
) {
  const ignored = new Set(
    "script scripts roblox the a an in of for and with no key keys working new best free auto farm all most features feature open source games game update version gui hub".split(" "),
  );
  const gameWords = normalize(game).split(" ").filter(
    word => word.length > 2 && !ignored.has(word),
  );
  const identity = normalize(name).split(" ").filter(
    word => word.length > 2 && !ignored.has(word) && !gameWords.includes(word),
  ).slice(0, 12);
  const hub = normalize(name).match(/\b([a-z0-9]+)\s*hub\b/)?.[1];

  return videos.map(video => {
    const title = normalize(video.title);
    const compact = title.replaceAll(" ", "");
    const gameHit = gameWords.length > 0 &&
      gameWords.filter(word => title.includes(word)).length >= Math.min(2, gameWords.length);
    const hits = identity.filter(word => title.includes(word)).length;
    const hubHit = !!hub && hub !== "script" && compact.includes(hub + "hub");
    const exact = identity.length >= 2 && hits >= Math.max(2, Math.ceil(identity.length * 0.65));
    return {
      video,
      score: (hubHit ? 20 : 0) + hits,
      match: gameHit && (hub && hub !== "script" ? hubHit : exact),
    };
  }).filter(item => item.match)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(item => item.video);
}

export async function onRequest({ request }: { request: Request }) {
  const headers = { "Cache-Control": "no-store" };
  if (request.method !== "GET") {
    return new Response(null, { status: 405, headers: { ...headers, Allow: "GET" } });
  }

  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  const name = url.searchParams.get("name")?.trim();
  const game = url.searchParams.get("game")?.trim();

  if (!id || !(ids as string[]).includes(id) || !name || name.length > 300 || !game || game.length > 150) {
    return Response.json({ error: "Ficha inválida." }, { status: 400, headers });
  }

  const query = name.slice(0, 180) + " " + game + " script showcase";
  try {
    const target = new URL("https://www.youtube.com/results");
    target.searchParams.set("search_query", query);
    target.searchParams.set("hl", "en");

    const response = await fetch(target, {
      signal: AbortSignal.timeout(8000),
      headers: {
        "User-Agent": "Mozilla/5.0",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });

    if (!response.ok || !response.body) throw new Error("YouTube unavailable");

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let size = 0;
    let html = "";

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 4 * 1024 * 1024) throw new Error("Search too large");
        html += decoder.decode(value, { stream: true });
      }
      html += decoder.decode();
    } finally {
      await reader.cancel().catch(() => {});
    }

    const videos = matchVideos(parseYouTubeResults(html), name, game);
    return Response.json({ videos, query, source: "YouTube", matching: "title" }, { headers });
  } catch {
    return Response.json(
      { error: "No se pudo consultar YouTube. Puedes reintentar o buscar en YouTube.", query },
      { status: 502, headers },
    );
  }
}
