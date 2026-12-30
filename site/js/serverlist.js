(() => {
  const REFRESH = 30000;
  const tiles = document.getElementById("tiles");
  const search = document.getElementById("search");
  const empty = document.getElementById("empty");
  const bar = document.getElementById("bar");
  const chosen = document.getElementById("chosen");
  const address = document.getElementById("address");
  const join = document.getElementById("join");
  const codeForm = document.getElementById("code-form");
  const code = document.getElementById("code");
  const about = new Map();
  let servers = null;
  let failed = false;
  let selected = null;

  function link(target) {
    const page = OpenKogamaServers.browser(about.get(target)) ? "../play/?" : "../join/?";
    return page + new URLSearchParams({ server: target });
  }

  function details(server) {
    const players = i18n.t("join.players", { count: server.players });
    return server.clients?.length ? players + " · " + server.clients.join(", ") : players;
  }

  function tile(server) {
    const item = document.createElement("a");
    item.className = "world";
    item.href = link(server.address);
    item.dataset.address = server.address;
    const picture = document.createElement("img");
    picture.alt = "";
    picture.width = 350;
    picture.height = 194;
    picture.addEventListener("error", () => picture.removeAttribute("src"));
    if (server.thumbnail) picture.src = OpenKogamaServers.thumbnail(server.address);
    const title = document.createElement("b");
    title.textContent = server.title;
    const text = document.createElement("span");
    text.textContent = details(server);
    item.append(picture, title, text);
    item.addEventListener("click", event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      select(server);
    });
    item.addEventListener("dblclick", () => { location.href = link(server.address); });
    item.addEventListener("keydown", event => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      location.href = link(server.address);
    });
    return item;
  }

  function showSelected() {
    bar.hidden = !selected;
    for (const item of tiles.children) {
      const current = item.dataset.address === selected?.address;
      item.classList.toggle("selected", current);
      if (current) item.setAttribute("aria-current", "true");
      else item.removeAttribute("aria-current");
      item.href = link(item.dataset.address);
    }
    if (!selected) return;
    chosen.textContent = selected.title;
    const ready = OpenKogamaServers.browser(about.get(selected.address));
    address.textContent = about.has(selected.address) && !ready
      ? i18n.t("servers.launcherOnly") : OpenKogamaServers.shown(selected.address);
    join.href = link(selected.address);
    join.textContent = i18n.t(about.has(selected.address) && !ready ? "common.openLauncher" : "servers.join");
  }

  function select(server) {
    selected = server;
    showSelected();
  }

  async function ask(server) {
    if (about.has(server.address)) return;
    about.set(server.address, await OpenKogamaServers.info(server.address).catch(() => null));
    showSelected();
  }

  function render() {
    const term = search.value.trim().toLocaleLowerCase();
    const found = (servers ?? []).filter(server => (server.title + " " + OpenKogamaServers.shown(server.address)).toLocaleLowerCase().includes(term));
    tiles.replaceChildren(...found.map(tile));
    if (!found.some(server => server.address === selected?.address)) selected = found[0] ?? null;
    else selected = found.find(server => server.address === selected.address);
    empty.hidden = found.length > 0;
    if (!found.length) empty.textContent = i18n.t(servers?.length ? "servers.noMatch" : servers ? "servers.none" : failed ? "servers.failed" : "servers.loading");
    showSelected();
  }

  async function refresh() {
    try {
      servers = await OpenKogamaServers.list();
    } catch {
      failed = true;
    }
    render();
    servers?.forEach(ask);
  }

  search.addEventListener("input", render);
  document.getElementById("with-code").addEventListener("click", () => {
    codeForm.hidden = !codeForm.hidden;
    if (!codeForm.hidden) code.focus();
  });
  code.addEventListener("input", () => code.setCustomValidity(""));
  codeForm.addEventListener("submit", async event => {
    event.preventDefault();
    const target = OpenKogamaServers.clean(code.value);
    if (!target) {
      code.setCustomValidity(i18n.t("servers.badCode"));
      code.reportValidity();
      return;
    }
    about.set(target, await OpenKogamaServers.info(target).catch(() => null));
    location.href = link(target);
  });

  i18n.ready.then(() => {
    render();
    refresh();
    setInterval(() => { if (!document.hidden) refresh(); }, REFRESH);
  });
})();
