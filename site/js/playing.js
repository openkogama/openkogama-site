(() => {
  const SHOWN = 4;
  const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" fill="currentColor"/></svg>';
  const box = document.getElementById("playing");

  async function row(server) {
    const about = await OpenKogamaServers.info(server.address).catch(() => null);
    const link = document.createElement("a");
    link.className = "server";
    link.href = (OpenKogamaServers.browser(about) ? "play/?" : "join/?") + new URLSearchParams({ server: server.address });
    const text = document.createElement("div");
    const title = document.createElement("b");
    title.textContent = server.title;
    text.append(title, i18n.t("join.players", { count: server.players }));
    link.append(text);
    link.insertAdjacentHTML("beforeend", ARROW);
    return link;
  }

  Promise.all([OpenKogamaServers.list(), i18n.ready])
    .then(async ([servers]) => {
      const busy = servers.filter(server => server.players > 0);
      if (!busy.length) return;
      const rows = await Promise.all(busy.slice(0, SHOWN).map(row));
      document.getElementById("playing-count").textContent = busy.reduce((sum, server) => sum + server.players, 0).toLocaleString(i18n.lang);
      document.getElementById("playing-list").replaceChildren(...rows);
      box.hidden = false;
    })
    .catch(() => {});
})();
