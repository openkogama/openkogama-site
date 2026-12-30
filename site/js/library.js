(() => {
  const { server, external, joining, prepare, loaded, launch, downloadSize, megabytes, onVersion } = OpenKogamaGame;
  if (joining) return;

  const CDN = "https://cdn.openkogama.org";
  const SCALE = 0.25;
  const FIRST_ITEM = 900000000;
  const TAKEN = "openkogama-taken";
  const IMPORTED = "openkogama-imported";
  const GAME_MODEL = "CubeModel";
  const element = id => document.getElementById(id);
  const tiles = element("tiles"), find = element("find"), note = element("note"), blank = element("blank"), bar = element("actions");
  const more = element("more"), menu = element("menu"), first = element("first"), second = element("second"), file = element("file"), ask = element("ask");
  const query = new URLSearchParams(location.search);
  const pictures = new Map();
  let entries = null;
  let selected = null;
  let size = 0;
  let round = 0;

  const kinds = {
    worlds: {
      path: "worlds", picture: 0, accept: ".kgmap,.kgm,.json,.bin", extension: ".kgmap", export: "worlds/export",
      search: "play.searchWorlds", blank: "play.noWorlds", archive: "../maps/",
      name: entry => entry.name,
      detail: entry => size ? i18n.t("play.firstDownload", { size: megabytes(size) })
        : entry.playedAt ? i18n.t("play.lastPlayed", { date: date(entry.playedAt) }) : "",
      first: { label: "common.play", run: entry => open("play", entry) },
      second: { label: "play.build", run: entry => open("edit", entry) },
      menu: entry => [
        ["play.export", save], ["play.rename", rename],
        [entry.platformer ? "play.to3d" : "play.to2d", () => change("worlds/platformer", { on: entry.platformer ? 0 : 1 }, "play.changeFailed")],
        ["play.delete", remove],
      ],
    },
    avatars: {
      path: "avatars", picture: 1, accept: ".kgavatar,.json,.bin", extension: ".kgavatar", export: "avatars/export",
      search: "play.searchAvatars", blank: "play.noAvatars", archive: "../avatars/?for=play",
      name: entry => entry.name || i18n.t("play.avatarName", { id: String(entry.id) }),
      detail: entry => entry.active ? i18n.t("play.inUse") : "",
      first: { label: "play.use", run: () => change("avatars/active", {}, "play.changeFailed") },
      second: { label: "play.edit", run: edit },
      only: entry => entry.active ? { label: "play.edit", run: edit } : null,
      menu: () => [["play.export", save], ["play.rename", rename], ["play.delete", remove]],
    },
    inventory: {
      path: "inventory", accept: ".kgmodel,.kgitem,.kscubes,.json,.bin", extension: ".kgmodel", export: "inventory/model",
      search: "play.searchItems", blank: "play.noItems", archive: "../models/?for=play",
      name: entry => !entry.name || entry.name === GAME_MODEL ? i18n.t("play.modelName", { id: String(entry.id >= FIRST_ITEM ? entry.id - FIRST_ITEM + 1 : entry.id) }) : entry.name,
      detail: () => i18n.t("play.placeIt"),
      first: { label: "play.build", run: buildWithItem },
      menu: entry => [["play.export", save], ["play.rename", rename], ...(isItem(entry) ? [] : [["play.scale", rescale]]), ["play.delete", remove]],
    },
  };
  let tab = Object.hasOwn(kinds, query.get("tab") ?? "") ? query.get("tab") : "worlds";
  const kind = () => kinds[tab];

  function isItem(entry) {
    return entry.category === 7 || entry.category === 8;
  }

  function stored(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  }

  function store(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  }

  function date(value) {
    return new Date(value).toLocaleString(i18n.lang, { dateStyle: "short", timeStyle: "short" });
  }

  async function api(path, values, options) {
    const response = await fetch(`${server}/api/${path}${values ? "?" + new URLSearchParams(values) : ""}`, options);
    if (options?.method === "POST" && !external) await OpenKogamaServer.save();
    return response;
  }

  function say(text) {
    note.textContent = text;
  }

  async function open(mode, entry) {
    store("openkogama-world", entry.id);
    navigator.storage?.persist?.().catch(() => {});
    launch(mode, entry.id, entry.name);
  }

  async function edit(entry) {
    if (!entry.active) await api("avatars/active", { id: entry.id }, { method: "POST" });
    navigator.storage?.persist?.().catch(() => {});
    launch("avatar", 0, i18n.t("play.avatarEditor"));
  }

  async function buildWithItem() {
    const worlds = await api("worlds").then(response => response.json());
    const world = worlds.find(entry => entry.id === stored("openkogama-world")) ?? worlds[0];
    if (world) open("edit", world);
    else show("worlds");
  }

  async function change(path, values, failure) {
    const response = await api(path, { id: selected.id, ...values }, { method: "POST" });
    say(response.ok ? "" : i18n.t(failure));
    await load(selected.id);
  }

  function question({ title, text = "", fields = [], ok, danger = false }) {
    element("ask-title").textContent = title;
    element("ask-text").textContent = text;
    element("ask-ok").textContent = ok;
    element("ask-ok").className = "button " + (danger ? "donate" : "accent");
    const inputs = fields.map(({ label, options, ...rest }) => {
      const row = document.createElement("label");
      const caption = document.createElement("span");
      caption.textContent = label;
      const input = document.createElement(options ? "select" : "input");
      if (options) input.append(...options.map(({ id, name }) => new Option(name, id)));
      Object.assign(input, rest);
      row.append(caption, input);
      return [row, input];
    });
    element("fields").replaceChildren(...inputs.map(([row]) => row));
    ask.returnValue = "";
    ask.showModal();
    if (inputs.length) {
      inputs[0][1].focus();
      inputs[0][1].select?.();
    } else element("ask-cancel").focus();
    return new Promise(resolve => ask.addEventListener("close", () => resolve(ask.returnValue === "ok" ? inputs.map(([, input]) => input.value.trim()) : null), { once: true }));
  }

  async function create() {
    const templates = await api("templates").then(response => response.json()).catch(() => []);
    const answer = await question({
      title: i18n.t("play.newWorld"),
      ok: i18n.t("play.create"),
      fields: [
        { label: i18n.t("play.worldName"), value: i18n.t("play.newWorldName"), maxLength: 64, required: true },
        { label: i18n.t("play.template"), options: templates },
        { label: i18n.t("play.type"), options: [{ id: "0", name: "3D" }, { id: "1", name: "2D" }] },
      ],
    });
    if (!answer?.[0]) return;
    const created = await api("worlds", { name: answer[0], template: answer[1], platformer: answer[2] }, { method: "POST" }).then(response => response.json());
    find.value = "";
    await load(created.id);
  }

  async function rename() {
    const answer = await question({
      title: i18n.t("play.rename"), ok: i18n.t("play.saveName"),
      fields: [{ label: i18n.t("play.name"), value: kind().name(selected), maxLength: 64, required: true }],
    });
    if (answer?.[0]) await change(kind().path + "/rename", { name: answer[0] }, "play.renameFailed");
  }

  async function askScale(value, ok) {
    const answer = await question({
      title: i18n.t("play.scale"), text: i18n.t("play.scaleHint"), ok,
      fields: [{ label: i18n.t("play.scale"), type: "number", min: "0.01", max: "100", step: "any", value: String(value), required: true }],
    });
    return answer?.[0] || null;
  }

  async function rescale() {
    const model = await api("inventory/model", { id: selected.id }).then(response => response.arrayBuffer());
    const scale = await askScale(Math.round(new DataView(model).getFloat32(4) * 10000) / 10000, i18n.t("play.saveName"));
    if (scale) {
      forget(selected.id);
      await change("inventory/scale", { scale }, "play.changeFailed");
    }
  }

  async function remove() {
    if (tab === "avatars" && selected.active) {
      say(i18n.t("play.avatarInUse"));
      return;
    }
    const answer = await question({ title: i18n.t("play.deleteAsk", { name: kind().name(selected) }), text: i18n.t("play.deleteHint"), ok: i18n.t("play.delete"), danger: true });
    if (!answer) return;
    const at = shown().indexOf(selected);
    const next = shown()[at + 1] ?? shown()[at - 1];
    const response = await api(kind().path + "/delete", { id: selected.id }, { method: "POST" });
    say(response.ok ? "" : i18n.t("play.deleteFailed"));
    if (response.ok) forget(selected.id);
    await load(response.ok ? next?.id : selected.id);
  }

  async function save() {
    const name = kind().name(selected);
    const extension = tab === "inventory" && isItem(selected) ? ".kgitem" : kind().extension;
    const response = await api(kind().export, { id: selected.id });
    if (!response.ok) {
      say(i18n.t("play.exportFailed", { name }));
      return;
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await response.blob());
    link.download = name.replace(/[\\/:*?"<>|]/g, "_") + extension;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }

  async function add(target, name, body, scale) {
    const values = { ...(target === "avatars" ? {} : { name }), ...(target === "worlds" ? { client: OpenKogamaGame.version?.version ?? "" } : {}), ...(scale ? { scale } : {}) };
    const response = await api(kinds[target].path + "/import", values, { method: "POST", body });
    const reply = await response.json().catch(() => ({}));
    if (reply.needsScale && !scale) {
      const chosen = await askScale(SCALE, i18n.t("play.import"));
      return chosen ? add(target, name, body, chosen) : null;
    }
    if (!response.ok || !reply.id) throw new Error(`import answered ${response.status}`);
    if (target === "avatars" && name) await api("avatars/rename", { id: reply.id, name }, { method: "POST" });
    return reply.id;
  }

  async function addFiles(files) {
    const failed = [];
    let last = null;
    for (const item of files) {
      say(i18n.t("play.importing", { name: item.name }));
      try {
        last = await add(tab, item.name.replace(/\.[^.]+$/, ""), item) ?? last;
      } catch (error) {
        console.log("openkogama: import", error);
        failed.push(item.name);
      }
    }
    find.value = "";
    await load(last ?? selected?.id);
    say(failed.length ? i18n.t("play.importFailed", { name: failed.join(", ") }) : "");
  }

  async function takeFromArchive() {
    if (!window.caches) return null;
    const cache = await caches.open(TAKEN);
    let last = null;
    for (const request of await cache.keys()) {
      const taken = await cache.match(request);
      await cache.delete(request);
      const { kind: target, name, scale } = JSON.parse(decodeURIComponent(taken.headers.get("x-taken")));
      if (!Object.hasOwn(kinds, target)) continue;
      last = { tab: target, id: await add(target, name, await taken.blob(), scale) };
    }
    return last;
  }

  async function dress(id, url) {
    if (!url || new URL(url, location.href).origin !== CDN) return;
    try {
      const picture = await createImageBitmap(await fetch(url).then(response => response.blob()));
      const canvas = document.createElement("canvas");
      canvas.width = picture.width;
      canvas.height = picture.height;
      canvas.getContext("2d").drawImage(picture, 0, 0);
      await api("worlds/thumbnail", { id }, { method: "POST", body: await new Promise(resolve => canvas.toBlob(resolve, "image/png")) });
    } catch (error) {
      console.log("openkogama: map picture", error);
    }
  }

  async function importMap() {
    const url = query.get("import");
    if (!url || new URL(url, location.href).origin !== CDN) return null;
    const name = query.get("name") || i18n.t("play.importedMap");
    const worlds = await api("worlds").then(response => response.json());
    const imported = stored(IMPORTED) ?? {};
    const known = worlds.find(entry => entry.id === imported[url]?.id && entry.name === imported[url].name);
    if (known) return known;
    say(i18n.t("play.importing", { name }));
    try {
      const map = await fetch(url).then(response => {
        if (!response.ok) throw new Error(response.status);
        return response.blob();
      });
      const id = await add("worlds", name, map);
      await dress(id, query.get("image"));
      store(IMPORTED, { ...imported, [url]: { id, name } });
      say("");
      return { id, name };
    } catch (error) {
      console.log("openkogama: import", error);
      say(i18n.t("play.importFailed", { name }));
      return null;
    }
  }

  function forget(id) {
    pictures.delete(tab + id);
  }

  async function drawn(entry, target) {
    const response = await api(kinds[target].export, { id: entry.id });
    if (!response.ok) return target === "avatars" ? "../img/avatar.webp" : null;
    const { picture } = await import("./pictures.js");
    return picture(await response.arrayBuffer(), target === "avatars");
  }

  async function pictureOf(entry, target) {
    if (kinds[target].picture !== undefined) {
      const response = await fetch(`${server}/images/${kinds[target].picture}/${entry.id}.png?v=${Date.now()}`).catch(() => null);
      if (response?.ok) return URL.createObjectURL(await response.blob());
    }
    return target === "worlds" ? null : drawn(entry, target);
  }

  function tile(entry) {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "world";
    item.dataset.id = entry.id;
    const frame = document.createElement("span");
    frame.className = "frame";
    const key = tab + entry.id;
    if (!pictures.has(key)) pictures.set(key, pictureOf(entry, tab).catch(() => null));
    pictures.get(key).then(url => {
      if (!url) return;
      frame.style.backgroundImage = `url("${url}")`;
      frame.classList.add("ready");
    });
    const title = document.createElement("b");
    title.textContent = kind().name(entry);
    item.append(frame, title);
    if (entry.active) {
      const mark = document.createElement("span");
      mark.className = "mark";
      mark.textContent = i18n.t("play.inUse");
      item.append(mark);
    }
    item.addEventListener("click", () => {
      selected = entry;
      closeMenu();
      showSelected();
    });
    const start = () => {
      selected = entry;
      showSelected();
      if (!selected.active) first.click();
    };
    item.addEventListener("dblclick", start);
    item.addEventListener("keydown", event => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      start();
    });
    return item;
  }

  function shown() {
    const term = find.value.trim().toLocaleLowerCase();
    return (entries ?? []).filter(entry => kind().name(entry).toLocaleLowerCase().includes(term));
  }

  function showSelected() {
    bar.hidden = !selected;
    for (const item of tiles.children) {
      const current = Number(item.dataset.id) === selected?.id;
      item.classList.toggle("selected", current);
      item.setAttribute("aria-pressed", String(current));
    }
    if (!selected) return;
    const { name, detail } = kind();
    const only = kind().only?.(selected);
    const main = only ?? kind().first, other = only ? null : kind().second;
    element("chosen").textContent = name(selected);
    element("detail").textContent = detail(selected);
    first.textContent = i18n.t(main.label);
    second.hidden = !other;
    if (other) second.textContent = i18n.t(other.label);
  }

  function render() {
    closeMenu();
    const found = shown();
    if (!found.includes(selected)) selected = found[0] ?? null;
    tiles.replaceChildren(...found.map(tile));
    tiles.classList.toggle("square", tab !== "worlds");
    tiles.dataset.kind = tab;
    const nothing = entries && !entries.length;
    blank.hidden = !nothing;
    blank.querySelector("p").textContent = i18n.t(kind().blank);
    blank.querySelector("a").href = kind().archive;
    element("archive").hidden = nothing;
    element("kept").hidden = !entries?.length || Boolean(external);
    if (entries?.length && !found.length) say(i18n.t("play.noMatch"));
    showSelected();
  }

  async function load(id) {
    const own = ++round, target = tab;
    const list = await api(kind().path).then(response => {
      if (!response.ok) throw new Error(`${target} answered ${response.status}`);
      return response.json();
    });
    if (own !== round) return;
    entries = list;
    const wanted = id ?? (tab === "avatars" ? list.find(entry => entry.active)?.id : tab === "worlds" ? stored("openkogama-world") : null);
    selected = list.find(entry => entry.id === wanted) ?? list[0] ?? null;
    render();
    tiles.querySelector(".selected")?.scrollIntoView({ block: "nearest" });
  }

  async function show(next, id) {
    tab = next;
    entries = null;
    selected = null;
    find.value = "";
    say("");
    for (const name of Object.keys(kinds)) {
      const button = element("tab-" + name);
      button.setAttribute("aria-selected", String(name === tab));
      button.tabIndex = name === tab ? 0 : -1;
    }
    element("shelf").setAttribute("aria-labelledby", "tab-" + tab);
    find.placeholder = i18n.t(kind().search);
    find.setAttribute("aria-label", find.placeholder);
    element("new").hidden = tab !== "worlds";
    element("archive").href = kind().archive;
    file.accept = kind().accept;
    render();
    const rest = new URLSearchParams(external ? { server: external } : {});
    if (tab !== "worlds") rest.set("tab", tab);
    history.replaceState(null, "", rest.size ? "?" + rest : location.pathname);
    await load(id).catch(failed);
  }

  function failed(error) {
    console.log("openkogama: list", error);
    say(i18n.t("play.worldsFailed"));
  }

  function closeMenu() {
    menu.hidden = true;
    more.setAttribute("aria-expanded", "false");
  }

  more.addEventListener("click", () => {
    if (!menu.hidden) {
      closeMenu();
      return;
    }
    menu.replaceChildren(...kind().menu(selected).map(([label, run]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("role", "menuitem");
      button.textContent = i18n.t(label);
      button.addEventListener("click", () => {
        closeMenu();
        run(selected);
      });
      return button;
    }));
    menu.hidden = false;
    more.setAttribute("aria-expanded", "true");
    menu.firstChild.focus();
  });
  menu.addEventListener("keydown", event => {
    const items = [...menu.children], at = items.indexOf(document.activeElement);
    if (event.key === "ArrowDown") items[(at + 1) % items.length].focus();
    else if (event.key === "ArrowUp") items[(at + items.length - 1) % items.length].focus();
    else if (event.key === "Escape") {
      closeMenu();
      more.focus();
    } else return;
    event.preventDefault();
  });
  document.addEventListener("click", event => { if (!menu.contains(event.target) && !more.contains(event.target)) closeMenu(); });

  first.addEventListener("click", () => (kind().only?.(selected) ?? kind().first).run(selected));
  second.addEventListener("click", () => kind().second.run(selected));
  element("new").addEventListener("click", create);
  element("import").addEventListener("click", () => file.click());
  element("ask-cancel").addEventListener("click", () => ask.close());
  file.addEventListener("change", () => {
    const files = [...file.files];
    file.value = "";
    if (files.length) addFiles(files);
  });
  find.addEventListener("input", () => {
    say("");
    render();
  });

  const names = Object.keys(kinds);
  for (const name of names) {
    const button = element("tab-" + name);
    button.addEventListener("click", () => { if (name !== tab) opened.then(() => show(name)); });
    button.addEventListener("keydown", event => {
      const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      if (!step) return;
      const next = element("tab-" + names[(names.indexOf(name) + step + names.length) % names.length]);
      next.focus();
      next.click();
    });
  }

  async function measure(entry) {
    size = 0;
    await prepared;
    const found = await downloadSize(entry).catch(() => 0);
    if (OpenKogamaGame.version !== entry) return;
    size = found;
    if (selected) showSelected();
  }

  // Runs behind the list, so that Play has only the game itself left to download.
  const prepared = new Promise(resolve => setTimeout(() => opened.then(() => loaded).then(prepare).catch(() => {}).then(resolve)));
  onVersion(measure);

  // One tab at a time: every tab saves its own copy of all worlds.
  function onlyTab() {
    if (external || !navigator.locks) return Promise.resolve();
    return new Promise(resolve => {
      const hold = () => {
        resolve();
        return new Promise(() => {});
      };
      navigator.locks.request("openkogama-server", { ifAvailable: true }, lock => {
        if (lock) return hold();
        say(i18n.t("play.otherTab"));
        navigator.locks.request("openkogama-server", hold);
      });
    });
  }

  const opened = i18n.ready.then(async () => {
    say(i18n.t("play.loadingList"));
    await onlyTab();
    say(i18n.t("play.loadingList"));
    if (!external) await OpenKogamaServer.start();
  });

  opened.then(async () => {
    const map = await importMap();
    if (map) {
      await show("worlds", map.id);
      await loaded;
      open("play", map);
      return;
    }
    const failure = query.has("import") ? note.textContent : "";
    const taken = await takeFromArchive().catch(error => {
      console.log("openkogama: archive", error);
      return { failed: true };
    });
    await show(taken?.tab ?? tab, taken?.id);
    if (taken?.failed) say(i18n.t("play.importFailed", { name: "" }));
    else if (failure) say(failure);
  }).catch(failed);
})();
