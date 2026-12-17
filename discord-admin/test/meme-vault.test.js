import assert from "node:assert/strict";
import {
  isMemeVaultMessage,
  memeImageUrl,
  normalizeMemeTags,
  pickRandomMeme,
  searchMemeMessages
} from "../src/meme-vault.js";

const sample = {
  id: "100",
  content: "😂 #gato #xd",
  embeds: [{ footer: { text: "RCC Meme Vault · guardado" } }],
  attachments: [{
    filename: "gato-meme.webp",
    content_type: "image/webp",
    url: "https://cdn.discordapp.com/attachments/1/2/gato-meme.webp"
  }]
};

assert.deepEqual(normalizeMemeTags("Gatitos, XD reacción"), ["gatitos", "xd", "reaccion"]);
assert.deepEqual(normalizeMemeTags(" , "), ["sin-etiqueta"]);
assert.equal(isMemeVaultMessage(sample), true);
assert.equal(memeImageUrl(sample), sample.attachments[0].url);
assert.equal(searchMemeMessages([sample], "GATO").length, 1);
assert.equal(searchMemeMessages([sample], "perro").length, 0);
assert.equal(pickRandomMeme([sample], () => 0).message.id, "100");
assert.equal(pickRandomMeme([], () => 0), null);
assert.equal(memeImageUrl({
  embeds: [{ footer: { text: "RCC Meme Vault" }, image: { url: "https://example.com/fake.png" } }]
}), null);

console.log("RCC Meme Vault helpers: OK");
