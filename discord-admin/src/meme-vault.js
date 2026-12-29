const VAULT_MARKER = "RCC Meme Vault";
const IMAGE_EXTENSIONS = /\.(?:png|jpe?g|webp|gif|avif)$/i;

function normalizeSearchText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

export function normalizeMemeTags(input) {
  if (input == null || String(input).trim() === "") return ["sin-etiqueta"];
  if (typeof input !== "string") throw new TypeError("Las etiquetas deben ser texto.");
  const tags = [...new Set(input.split(/[\s,;]+/)
    .map(value => normalizeSearchText(value.trim()).replace(/[^a-z0-9_-]/g, "").slice(0, 24))
    .filter(Boolean))].slice(0, 8);
  return tags.length ? tags : ["sin-etiqueta"];
}

export function isMemeVaultMessage(message) {
  return Array.isArray(message?.embeds) && message.embeds.some(embed =>
    typeof embed?.footer?.text === "string" && embed.footer.text.startsWith(VAULT_MARKER)
  );
}

export function memeImageUrl(message) {
  const attachment = message?.attachments?.find(item => {
    const type = String(item?.content_type || "").toLowerCase();
    const name = String(item?.filename || "");
    return type.startsWith("image/") || IMAGE_EXTENSIONS.test(name);
  });
  const candidate = attachment?.url || message?.embeds?.find(embed => embed?.image?.url)?.image?.url;
  if (typeof candidate !== "string") return null;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:" || !["cdn.discordapp.com", "media.discordapp.net"].includes(url.hostname)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function searchMemeMessages(messages, query) {
  const terms = normalizeSearchText(query).trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  return messages.filter(message => {
    if (!isMemeVaultMessage(message)) return false;
    const fields = [
      message.content,
      ...(message.embeds || []).flatMap(embed => [embed.title, embed.description, embed.footer?.text]),
      ...(message.attachments || []).map(item => item.filename)
    ];
    const haystack = normalizeSearchText(fields.filter(Boolean).join(" "));
    return terms.every(term => haystack.includes(term));
  });
}

export function pickRandomMeme(messages, random = Math.random) {
  const candidates = messages
    .filter(isMemeVaultMessage)
    .map(message => ({ message, imageUrl: memeImageUrl(message) }))
    .filter(item => item.imageUrl);
  if (!candidates.length) return null;
  const rawIndex = Number(random());
  const index = Number.isFinite(rawIndex)
    ? Math.min(candidates.length - 1, Math.max(0, Math.floor(rawIndex * candidates.length)))
    : 0;
  return candidates[index];
}

export { VAULT_MARKER };
