const KEY = "openkogama-for-game";
const TAKEN = "openkogama-taken";

function wanted() {
  if (new URLSearchParams(location.search).get("for") === "play") {
    try { sessionStorage.setItem(KEY, "1"); } catch {}
    return true;
  }
  if (matchMedia("(pointer: coarse)").matches) return true;
  try { return sessionStorage.getItem(KEY) === "1"; } catch { return false; }
}

// Phones have no launcher, so there everything goes to the game in the browser.
export const forGame = Boolean(window.caches) && wanted();

export async function takeToGame(kind, name, body, scale) {
  const cache = await caches.open(TAKEN);
  const about = encodeURIComponent(JSON.stringify({ kind, name, scale: scale || null }));
  await cache.put(new URL("/__taken/" + Date.now(), location.origin).href, new Response(body, { headers: { "x-taken": about } }));
  location.href = new URL("../play/?tab=" + kind, import.meta.url).href;
}
