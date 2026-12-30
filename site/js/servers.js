const OpenKogamaServers = (() => {
  const LIST = "https://list.openkogama.org";
  const TIMEOUT = 8000;

  function clean(text) {
    text = (text || "").trim();
    const code = /^(?:p2p:)?([A-HJ-NP-Z2-9]{6})$/i.exec(text.replace(/[-\s]/g, ""));
    if (code) return "p2p:" + code[1].toUpperCase();
    try {
      const url = new URL(/^https?:\/\//i.test(text) ? text : text.includes(".") ? "https://" + text : text);
      if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== "/") return null;
      return url.origin;
    } catch {
      return null;
    }
  }

  function hosted(address) {
    return address.startsWith("p2p:");
  }

  function shown(address) {
    return hosted(address) ? address.slice(4, 7) + "-" + address.slice(7) : new URL(address).host;
  }

  function numbers(version) {
    return /^\d+(\.\d+)+$/.test(version) ? version.split(".").map(Number) : null;
  }

  function compare(a, b) {
    for (let i = 0; i < Math.max(a.length, b.length); i++)
      if ((a[i] ?? -1) !== (b[i] ?? -1)) return (a[i] ?? -1) - (b[i] ?? -1);
    return 0;
  }

  function accepts(clients, version) {
    if (!clients?.length) return true;
    return clients.some(entry => {
      const [low, high] = entry.split("-").map(part => numbers(part.trim()));
      const own = numbers(version);
      return low && high && own ? compare(own, low) >= 0 && compare(own, high) <= 0 : entry.trim() === version;
    });
  }

  function json(url, options) {
    return fetch(url, { signal: AbortSignal.timeout(TIMEOUT), ...options })
      .then(response => response.ok ? response.json() : Promise.reject(new Error(response.status)));
  }

  function list() {
    return json(LIST + "/servers").then(servers => (Array.isArray(servers) ? servers : [])
      .filter(server => server && clean(server.address) === server.address)
      .map(server => ({ ...server, title: (server.title || "").trim() || shown(server.address), players: Number(server.players) || 0 }))
      .sort((a, b) => b.players - a.players));
  }

  function thumbnail(address) {
    return LIST + "/thumbnail?" + new URLSearchParams({ address });
  }

  function info(address) {
    return hosted(address) ? Promise.resolve(null) : json(address + "/api/server");
  }

  function rules(address) {
    return json(address + "/api/server/rules").then(reply => Array.isArray(reply.rules) ? reply.rules : []).catch(() => []);
  }

  function browser(info) {
    return Boolean(info?.features?.includes("websocket"));
  }

  return { clean, hosted, shown, accepts, list, thumbnail, info, rules, browser };
})();
