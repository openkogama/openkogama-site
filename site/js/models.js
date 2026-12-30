import { buildMesh, buildParts, createRenderer, fetchRange, loadBlob, loadModel } from "./cube-renderer.js";
import { tint } from "./tint.js";
import { createViewer } from "./viewer.js";
import { closeInspector, inspect } from "./inspect.js";
import { LAUNCHER_ICON, openInLauncher } from "./launcher.js";
import { forGame, takeToGame } from "./take.js";
import { liked, likedList, mapKey, toggle } from "./likes.js";

const SOURCES = { map: 1, build: 2, class: 4, world: 8, placed: 16 };
const CATEGORIES = { gun: 1, melee: 2, costume: 3, door: 4, hovercraft: 5, jetpack: 6, fuel: 7 };
const KINDS = {
  models: {
    data: "https://cdn.openkogama.org/models/v2/",
    extension: ".kgmodel",
    noun: "models",
    matches: (row, value) => row.scale === Number(value),
    word: value => "zzscale" + value.replace(".", ""),
    detail: row => i18n.t("models.detail", { scale: String(row.scale) }),
    summary: latest => i18n.t("models.summary", { models: latest.models, maps: latest.maps }),
  },
  avatars: {
    data: "https://cdn.openkogama.org/avatars/v1/",
    extension: ".kgavatar",
    noun: "avatars",
    matches: (row, value) => Boolean(row.sources & SOURCES[value]),
    word: value => "zzsource" + value,
    detail: row => i18n.t(row.sources & 4 ? "avatars.details.class" : row.sources & 8 ? "avatars.details.world" : row.sources & 16 ? "avatars.details.placed"
      : row.sources & 2 ? "avatars.details.build" : "avatars.details.avatar"),
    summary: latest => i18n.t("avatars.summary", { avatars: latest.avatars, maps: latest.maps }),
  },
  items: {
    data: "https://cdn.openkogama.org/items/v1/",
    extension: ".kgitem",
    noun: "items",
    matches: (row, value) => row.sources === CATEGORIES[value],
    word: value => "zzcategory" + value,
    detail: row => i18n.t(`items.details.${Object.keys(CATEGORIES).find(name => CATEGORIES[name] === row.sources) || "gun"}`),
    summary: latest => i18n.t("items.summary", { items: latest.items, maps: latest.maps }),
  },
};
const KIND = KINDS[document.body.dataset.kind] || KINDS.models;
const phrase = (key, vars) => i18n.t(`${KIND.noun}.${key}`, vars);
const DATA = new URL(new URLSearchParams(location.search).get("data") || KIND.data, location.href).href;
const NAME_REPORTS = "https://accounts.openkogama.org/names/report";
const PAGE = 48;
const PARALLEL = 4;
const GAP = 64;
const PREFIX_LENGTH = 3;
const SOURCE_PAGE = 100;
const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, "0"));
const BONES = ["Head", "Torso", "LArm", "RArm", "LUpLeg", "LLowLeg", "RUpLeg", "RLowLeg"];
const VENDOR = new URL("./vendor/sql.js-httpvfs/", import.meta.url);
const MAPS = "https://cdn.openkogama.org/maps/v1/";
const DOWNLOAD_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" fill="none" stroke="currentColor" stroke-width="2.5"/></svg>';
const RUN_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="15" cy="4" r="2.3" fill="currentColor"/><path d="M13.5 7.5 11 13M13 8.6l-3.6 1.6M13 8.6l3.4 3M11 13l3 3-.6 4.6M11 13l-2.6 3.4H4.6" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const HEART_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.3 4.4 12.9a4.8 4.8 0 0 1 6.8-6.8l.8.8.8-.8a4.8 4.8 0 0 1 6.8 6.8z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg>';
const OPEN_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-8 8M18 14v6H4V6h6" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const FLAG_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4h13l-3 4.5L18 13H5" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const MAP_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7l6-3 6 3 6-3v13l-6 3-6-3-6 3zM9 4v13M15 7v13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/></svg>';
const CUBE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/></svg>';

const grid = document.getElementById("grid");
const status = document.getElementById("status");
const summary = document.getElementById("summary");
const search = document.getElementById("search");
const filter = document.getElementById("filter");
const favoritesButton = document.getElementById("favorites");
const colorSelect = document.getElementById("color");
const typeSelect = document.getElementById("type");
const adultButton = document.getElementById("adult");
const mapButton = document.getElementById("map");
const ADULT = "openkogama-adult";
let adult = (() => { try { return localStorage.getItem(ADULT) === "1"; } catch { return false; } })();
const reviewRating = ["mature", "hidden"].includes(new URLSearchParams(location.search).get("rating")) ? new URLSearchParams(location.search).get("rating") : null;
let colors = null, meta = null, listPage = null, names = null, catalog = null;
const metaInfos = new Map(), metaLists = new Map();
let onMap = (new URLSearchParams(location.search).get("map") || "").split(",").map(Number).filter(map => map > 0);
const favoritesCount = favoritesButton.querySelector(".count");
const sentinel = document.createElement("div");
sentinel.className = "sentinel";
grid.after(sentinel);

let latest, base, titles, previews, viewer;
let lastId = 0, loading = false, finished = false, generation = 0, active = 0;
let favorites = location.hash === "#liked", favoritePage = null;
const near = new Set();
const databases = new Map();
const resolved = new Map();

const visible = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (entry.isIntersecting) near.add(entry.target);
    else near.delete(entry.target);
  }
  drain();
}, { rootMargin: "1200px 0px" });

const more = new IntersectionObserver(entries => {
  if (entries.some(entry => entry.isIntersecting)) loadMore();
}, { rootMargin: "2500px 0px" });

function packUrl(pack) {
  return `${base}packs/${pack.toString(16).padStart(3, "0")}.bin`;
}

function openDatabase(source = latest.search || latest.database) {
  if (!databases.has(source.path)) {
    databases.set(source.path, createDbWorker(
      [{ from: "inline", config: { serverMode: "full", url: base + source.path, requestChunkSize: source.pageSize } }],
      new URL("sqlite.worker.js", VENDOR).href,
      new URL("sql-wasm.wasm", VENDOR).href,
    ).then(worker => worker.db).catch(error => {
      databases.delete(source.path);
      throw error;
    }));
  }
  return databases.get(source.path);
}

function total() {
  return latest[kindName()];
}

function matchQuery() {
  const words = search.value.trim().split(/\s+/).filter(word => /[\p{L}\p{N}]/u.test(word))
    .map(word => `"${word.replace(/"/g, '""')}"${word.length >= PREFIX_LENGTH ? "*" : ""}`);
  if (filter.value) words.push(KIND.word(filter.value));
  return words.join(" ");
}

async function nextIds() {
  const match = matchQuery();
  if (!match) {
    const ids = [];
    for (let id = lastId + 1; id <= Math.min(lastId + PAGE, total()); id++) ids.push(id);
    return ids;
  }
  const db = await openDatabase();
  const table = latest.search?.table || "model_search";
  const rows = await db.query(`SELECT rowid AS id FROM ${table} WHERE ${table} MATCH ? AND rowid > ? ORDER BY rowid LIMIT ?`, [match, lastId, PAGE]);
  return rows.map(row => row.id);
}

function hexAt(view, at) {
  let sha256 = "";
  for (let i = 0; i < 32; i++) sha256 += HEX[view.getUint8(at + i)];
  return sha256;
}

function record(view, at, id) {
  const row = { id, sha256: hexAt(view, at), maps: view.getUint32(at + 32, true), cubes: view.getUint32(at + 36, true) };
  if (latest.kind === "avatars" || latest.kind === "items") {
    return {
      ...row,
      sources: view.getUint8(at + 40),
      image: view.getUint8(at + 41),
      pack: view.getUint16(at + 42, true),
      offset: view.getUint32(at + 44, true),
      length: view.getUint32(at + 48, true),
      map: view.getUint16(at + 52, true),
    };
  }
  return {
    ...row,
    scale: Math.round(view.getFloat32(at + 40, true) * 10000) / 10000,
    image: view.getUint8(at + 44),
    pack: view.getUint16(at + 45, true),
    offset: view.getUint32(at + 47, true),
    length: view.getUint32(at + 51, true),
    map: view.getUint16(at + 55, true),
  };
}

function cardFile(id) {
  const { perFile } = latest.cards;
  return perFile ? Math.floor((id - 1) / perFile) : 0;
}

function cardPlace(id) {
  const { path, record, perFile } = latest.cards;
  if (!perFile) return { url: base + path, offset: (id - 1) * record };
  return { url: `${base}${path}${cardFile(id).toString(16).padStart(3, "0")}.bin`, offset: ((id - 1) % perFile) * record };
}

async function rowsFor(ids) {
  const size = latest.cards.record;
  const ranges = [];
  for (const id of [...new Set(ids)].sort((a, b) => a - b)) {
    const last = ranges[ranges.length - 1];
    if (last && id - last.end <= GAP && cardFile(id) === cardFile(last.start)) last.end = id;
    else ranges.push({ start: id, end: id });
  }
  const views = await Promise.all(ranges.map(range => {
    const { url, offset } = cardPlace(range.start);
    return fetchRange(url, offset, (range.end - range.start + 1) * size).then(buffer => new DataView(buffer));
  }));
  const rows = new Map();
  ranges.forEach((range, i) => {
    for (let id = range.start; id <= range.end; id++) rows.set(id, record(views[i], (id - range.start) * size, id));
  });
  return ids.map(id => rows.get(id));
}

async function lookupIds(shas) {
  const db = await openDatabase(latest.database);
  const ids = new Map();
  for (let i = 0; i < shas.length; i += 500) {
    const part = shas.slice(i, i + 500);
    const rows = await db.query(`SELECT id, sha256 FROM models WHERE sha256 IN (${part.map(() => "?").join(",")})`, part);
    for (const row of rows) ids.set(row.sha256, row.id);
  }
  return ids;
}

async function scanIds(shas) {
  const wanted = new Set(shas);
  const ids = new Map();
  const { record: size, perFile } = latest.cards;
  for (let first = 1; first <= total() && ids.size < wanted.size; first += perFile) {
    const { url } = cardPlace(first);
    const view = new DataView(await fetchRange(url, 0, Math.min(perFile, total() - first + 1) * size));
    for (let at = 0; at + size <= view.byteLength; at += size) {
      const sha = hexAt(view, at);
      if (wanted.has(sha)) ids.set(sha, first + at / size);
    }
  }
  return ids;
}

function colorTable() {
  colors ??= fetch("colors.json").then(response => response.ok ? response.json() : null).catch(() => null);
  return colors.then(table => table && latest && table.build === latest.build ? table : null);
}

function metaTable() {
  if (!latest) return Promise.resolve(null);
  meta ??= fetch("meta.json").then(response => response.ok ? response.json() : null).catch(() => null);
  return meta.then(table => table && latest && table.build === latest.build ? table : null);
}

function metaList(path) {
  if (!metaLists.has(path)) {
    metaLists.set(path, fetch(base + path).then(response => response.json()).catch(error => {
      console.warn(error);
      metaLists.delete(path);
      return null;
    }));
  }
  return metaLists.get(path);
}

async function metaRows(ids) {
  if (!latest) return {};
  if (!latest.meta) return (await metaTable())?.rows || {};
  const missing = [...new Set(ids)].filter(id => !metaInfos.has(id));
  if (missing.length) {
    try {
      const db = await openDatabase(latest.meta.database);
      const found = await db.query(`SELECT id, name, type, desc, flags, rating, tags FROM meta WHERE id IN (${missing.map(() => "?").join(",")})`, missing);
      for (const row of found) metaInfos.set(row.id, [row.name, row.type, row.desc, row.flags, row.rating, row.tags]);
      for (const id of missing) if (!metaInfos.has(id)) metaInfos.set(id, null);
    } catch (error) {
      console.warn(error);
    }
  }
  return Object.fromEntries(ids.filter(id => metaInfos.get(id)).map(id => [id, metaInfos.get(id)]));
}

async function adultIds() {
  return new Set([...await ratingIds("mature"), ...await ratingIds("hidden")]);
}

async function hasMeta() {
  return Boolean(latest?.meta || await metaTable());
}

async function typeIds(type) {
  if (latest.meta) {
    let id = 0;
    return ((await metaList(`${latest.meta.types}${type}.json`)) || []).map(step => id += step);
  }
  const table = await metaTable();
  return table ? Object.keys(table.rows).filter(id => table.rows[id][1] === type).map(Number) : [];
}

async function ratingIds(rating) {
  if (latest.meta) return (await metaList(latest.meta.ratings))?.[rating] || [];
  const table = await metaTable();
  return table ? Object.keys(table.rows).filter(id => table.rows[id][4] === rating).map(Number) : [];
}

function mapNames() {
  names ??= fetch(base + latest.links.names).then(response => response.json()).catch(error => {
    console.warn(error);
    names = null;
    return [];
  });
  return names;
}

function mapName(list, map) {
  return /[^\s\p{Cf}]/u.test(list[map] || "") ? list[map] : "";
}

function mapCatalog() {
  catalog ??= (async () => {
    const info = await (await fetch(MAPS + "latest.json", { cache: "no-cache" })).json();
    if (!info.rows || info.files !== latest.maps) return null;
    const root = `${MAPS}builds/${info.build}/`;
    const [rows, index] = await Promise.all([info.rows, info.index.path].map(path => fetch(root + path).then(response => response.json())));
    const [id, site, name] = ["id", "site", "name"].map(field => index.fields.indexOf(field));
    const keys = index.rows.map(row => mapKey({ id: row[id], site: row[site], name: row[name] || "Untitled map" }));
    return map => keys[rows[map - 1]] || "";
  })().catch(error => {
    console.warn(error);
    catalog = null;
    return null;
  });
  return catalog;
}

async function mapItems(maps) {
  const db = await openDatabase(latest.links);
  return (await db.query(`SELECT DISTINCT item FROM links WHERE map IN (${maps.map(() => "?").join(",")}) ORDER BY item`, maps)).map(row => row.item);
}

async function mapsOf(row) {
  const [db, list, keyOf] = await Promise.all([openDatabase(latest.links), mapNames(), mapCatalog()]);
  const maps = (await db.query("SELECT map FROM links WHERE item = ?", [row.id])).map(({ map }) => ({ id: map, name: mapName(list, map), key: keyOf ? keyOf(map) : "" }));
  return maps.sort((a, b) => !a.name - !b.name || a.name.localeCompare(b.name));
}

function searchWords() {
  return search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
}

function hasWord(text, word) {
  const at = text.indexOf(word);
  if (at < 0) return false;
  return at === 0 || !/[\p{L}\p{N}]/u.test(text[at - 1]) || hasWord(text.slice(at + 1), word);
}

function listMode() {
  return Boolean(reviewRating || onMap.length || colorSelect?.value || typeSelect?.value || searchWords().length);
}

function ftsWord(word) {
  return `"${word.replace(/"/g, '""')}"`;
}

async function metaSearch(words) {
  words = words.filter(word => /[\p{L}\p{N}]/u.test(word));
  if (!words.length) return [];
  const db = await openDatabase(latest.meta.database);
  const exact = words.map(word => `(${ftsWord(word)} OR ${ftsWord(word + "s")})`).join(" ");
  const prefix = words.map(word => ftsWord(word) + (word.length >= PREFIX_LENGTH ? "*" : "")).join(" ");
  const ids = [];
  for (const [table, match] of [["meta_names", exact], ["meta_search", prefix]]) {
    ids.push(...(await db.query(`SELECT rowid AS id FROM ${table} WHERE ${table} MATCH ? ORDER BY rowid LIMIT 5000`, [match])).map(row => row.id));
  }
  return [...new Set(ids)];
}

async function searchIds(words) {
  const table = latest.meta ? null : await metaTable();
  const exact = latest.meta ? await metaSearch(words) : [], partial = [];
  for (const id of table ? Object.keys(table.rows) : []) {
    const [title, type, desc, , , tags] = table.rows[id];
    const text = `${title} ${type} ${desc} ${tags}`.toLowerCase();
    if (!title || !words.every(word => hasWord(text, word))) continue;
    const terms = new Set(text.split(/[^\p{L}\p{N}]+/u));
    (words.every(word => terms.has(word) || terms.has(word + "s")) ? exact : partial).push(Number(id));
  }
  const byId = (a, b) => a - b;
  const named = latest.meta ? exact : [...exact.sort(byId), ...partial.sort(byId)];
  if (latest.kind === "avatars") return named;
  const match = matchQuery();
  if (!match) return named;
  const db = await openDatabase();
  const name = latest.search?.table || "model_search";
  const found = (await db.query(`SELECT rowid AS id FROM ${name} WHERE ${name} MATCH ? ORDER BY rowid LIMIT 5000`, [match])).map(row => row.id);
  return [...named, ...found];
}

async function filteredIds(withSearch) {
  const parts = [];
  if (onMap.length) parts.push(await mapItems(onMap));
  if (colorSelect?.value) {
    const table = await colorTable();
    parts.push(table ? table.colors[colorSelect.value] || [] : []);
  }
  if (typeSelect?.value) parts.push(await typeIds(typeSelect.value));
  if (reviewRating) parts.push(await ratingIds(reviewRating));
  const words = searchWords();
  const ranked = withSearch && words.length ? await searchIds(words) : null;
  if (!parts.length && !ranked) return null;
  let ids = ranked ?? [...parts.shift()].sort((a, b) => a - b);
  for (const part of parts) {
    const keep = new Set(part);
    ids = ids.filter(id => keep.has(id));
  }
  return [...new Set(ids)];
}

async function likedRows() {
  const allowedIds = await filteredIds(false);
  const allowed = allowedIds ? new Set(allowedIds) : null;
  const shas = likedList(kindName());
  const missing = shas.filter(sha => !resolved.has(sha));
  if (missing.length) {
    const ids = await (latest.database ? lookupIds(missing) : scanIds(missing));
    const rows = ids.size ? await rowsFor([...ids.values()]) : [];
    for (const row of rows) resolved.set(row.sha256, row);
    for (const sha of missing) if (!resolved.has(sha)) resolved.set(sha, null);
  }
  const names = await titles;
  const infos = await metaRows(shas.map(sha => resolved.get(sha)?.id).filter(Boolean));
  const words = searchWords();
  return shas.map(sha => resolved.get(sha)).filter(row => row
    && (!allowed || allowed.has(row.id))
    && (!filter.value || KIND.matches(row, filter.value))
    && words.every(word => {
      const info = infos[row.id];
      return latest.kind === "avatars"
        ? Boolean(info) && hasWord(`${info[0]} ${info[1]} ${info[2]} ${info[5]}`.toLowerCase(), word)
        : hasWord(`${names[row.map] || ""} ${info?.[0] || ""}`.toLowerCase(), word);
    }));
}

function within(promise, ms, message) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function connect(worker) {
  const pending = new Map();
  let next = 0;
  worker.addEventListener("message", ({ data }) => {
    const request = pending.get(data.id);
    if (!request) return;
    pending.delete(data.id);
    if (data.error) request.reject(new Error(data.error));
    else request.resolve(data);
  });
  worker.addEventListener("error", event => {
    for (const request of pending.values()) request.reject(new Error(event.message || "preview worker failed"));
    pending.clear();
  });
  return (type, message = {}) => new Promise((resolve, reject) => {
    const id = ++next;
    pending.set(id, { resolve, reject });
    worker.postMessage({ ...message, type, id });
  });
}

async function workerPreviews() {
  const worker = new Worker(new URL("./preview-worker.js", import.meta.url), { type: "module" });
  try {
    const call = connect(worker);
    const { ready } = await within(call("setup", { atlas: base + "atlas.png", materials: latest.materials }), 15000, "preview worker did not start");
    if (!ready) throw new Error("WebGL 2 is not available in workers");
    return {
      async render(row, target) {
        const result = await call("render", { url: packUrl(row.pack), offset: row.offset, length: row.length });
        if (result.bitmap) {
          target.getContext("2d").drawImage(result.bitmap, 0, 0, target.width, target.height);
          result.bitmap.close();
        }
        return result;
      },
      geometry(row) {
        return call("geometry", { url: packUrl(row.pack), offset: row.offset, length: row.length });
      },
      async colors(image) {
        return (await call("colors", { url: image.src })).colors;
      },
    };
  } catch (error) {
    worker.terminate();
    throw error;
  }
}

async function pagePreviews() {
  const renderer = await createRenderer(base + "atlas.png", latest.materials);
  if (!renderer) throw new Error("WebGL 2 is not available");
  return {
    async render(row, target) {
      const mesh = buildMesh(await loadModel(packUrl(row.pack), row.offset, row.length), latest.materials);
      if (!mesh) return { status: "too-big" };
      renderer.draw(mesh, target);
      return { status: "ok", colors: tint(target) };
    },
    async geometry(row) {
      const parsed = await loadModel(packUrl(row.pack), row.offset, row.length);
      if (parsed.parts && !parsed.item) {
        const avatar = buildParts(parsed, latest.materials);
        return avatar ? { status: "ok", avatar } : { status: "too-big" };
      }
      const mesh = buildMesh(parsed, latest.materials);
      return mesh ? { status: "ok", mesh } : { status: "too-big" };
    },
    async colors(image) {
      return tint(image);
    },
  };
}

function setupPreviews() {
  return workerPreviews()
    .catch(error => {
      console.warn(error);
      return pagePreviews();
    })
    .catch(error => {
      console.warn(error);
      return null;
    });
}

function canvas() {
  const element = document.createElement("canvas");
  element.width = element.height = 256;
  return element;
}

function fileName(name, sha) {
  const title = Array.from((name || "").normalize("NFC").replace(/[\u0000-\u001f<>:"/\\|?*]+/g, " ").replace(/\s+/g, " ").trim())
    .slice(0, 60).join("").replace(/[. ]+$/, "");
  return `${title ? title + " " : ""}${sha.slice(0, 8)}${KIND.extension}`;
}

function base64(bytes) {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

function rounded(value) {
  return Math.round(value * 10000) / 10000;
}

function avatarFile(buffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const parts = [];
  let pos = 5;
  for (let i = 0; i < bytes[4]; i++) {
    if (!bytes[pos++]) continue;
    const scale = view.getFloat32(pos + 28);
    const size = view.getUint32(pos + 32);
    pos += 36;
    const cubes = bytes.subarray(pos, pos + size);
    if (size >= 4 && view.getInt32(pos) > 0) parts.push({ bone: BONES[i], scale: rounded(scale), cubes: base64(cubes) });
    pos += size;
  }
  const accessories = [];
  for (let count = bytes[pos++], i = 0; i < count; i++) {
    accessories.push({ item: view.getInt32(pos + 1), slot: bytes[pos], offset: rounded(view.getFloat32(pos + 5)), scale: rounded(view.getFloat32(pos + 9)) });
    pos += 15 + view.getUint16(pos + 13);
  }
  return JSON.stringify({ parts, accessories }, null, 2);
}

async function download(row, name, button) {
  button.disabled = true;
  button.classList.remove("error");
  try {
    const bytes = await loadBlob(packUrl(row.pack), row.offset, row.length);
    const link = document.createElement("a");
    const file = latest.kind === "avatars"
      ? new Blob([avatarFile(bytes)], { type: "application/json" })
      : new Blob([bytes], { type: "application/octet-stream" });
    link.href = URL.createObjectURL(file);
    link.download = fileName(name, row.sha256);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  } catch (error) {
    button.classList.add("error");
    console.warn(row.sha256, error);
  } finally {
    button.disabled = false;
  }
}

function recolor(article, colors) {
  if (!colors) return;
  article.style.setProperty("--tint", colors.background);
  article.style.setProperty("--tint-edge", colors.edge);
  article.style.setProperty("--tint-light", colors.light);
  article.style.setProperty("--tint-light-edge", colors.lightEdge);
}

function iconButton(className, label, icon) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "icon " + className;
  button.title = label;
  button.setAttribute("aria-label", label);
  button.innerHTML = icon;
  return button;
}

function saveButton(row, article) {
  const button = iconButton("save", i18n.t("common.downloadFile", { extension: KIND.extension }), DOWNLOAD_ICON);
  button.addEventListener("click", () => download(row, article.mapName, button));
  return button;
}

async function addToGame(row, name, button) {
  button.disabled = true;
  button.classList.remove("error");
  try {
    const avatar = latest.kind === "avatars";
    const bytes = await loadBlob(packUrl(row.pack), row.offset, row.length);
    await takeToGame(avatar ? "avatars" : "inventory", name, avatar ? avatarFile(bytes) : bytes, avatar || latest.kind === "items" ? 0 : row.scale);
  } catch (error) {
    button.classList.add("error");
    button.disabled = false;
    console.warn(row.sha256, error);
  }
}

function addButton(row, article) {
  const name = () => article.avatarInfo?.[0] || article.mapName || "";
  if (forGame) {
    const button = iconButton("import", i18n.t("play.addToGame"), LAUNCHER_ICON);
    button.addEventListener("click", () => addToGame(row, name(), button));
    return button;
  }
  const button = iconButton("import", i18n.t("common.addToLauncher"), LAUNCHER_ICON);
  button.addEventListener("click", () => openInLauncher({
    kind: latest.kind === "avatars" ? "avatar" : latest.kind === "items" ? "item" : "model",
    name: name(),
    urls: [packUrl(row.pack)],
    offset: row.offset,
    length: row.length,
    scale: latest.kind !== "avatars" && latest.kind !== "items" && row.scale > 0 ? row.scale : undefined,
    sha256: row.sha256,
  }));
  return button;
}

const reportedNames = new Set();

function showReported(button) {
  button.disabled = true;
  button.classList.add("on");
  button.title = i18n.t("common.wrongNameSent");
  button.setAttribute("aria-label", button.title);
}

async function reportName(row, given, button) {
  button.disabled = true;
  try {
    const reply = await fetch(NAME_REPORTS, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: kindName(), sha: row.sha256, name: given }),
    });
    if (!reply.ok) throw new Error(`report answered ${reply.status}`);
    reportedNames.add(row.sha256);
    for (const other of document.querySelectorAll(`.wrong-name[data-sha="${row.sha256}"]`)) showReported(other);
  } catch (error) {
    console.warn(error);
    button.disabled = false;
    button.title = i18n.t("common.wrongNameFailed");
  }
}

function wrongNameButton(row, given) {
  const button = iconButton("wrong-name", i18n.t("common.wrongName"), FLAG_ICON);
  button.dataset.sha = row.sha256;
  if (reportedNames.has(row.sha256)) showReported(button);
  button.addEventListener("click", () => reportName(row, given, button));
  return button;
}

function kindName() {
  return latest.kind || "models";
}

function showLiked(button, on) {
  button.classList.toggle("on", on);
  button.setAttribute("aria-pressed", String(on));
  button.title = i18n.t(on ? "common.unlike" : "common.like");
  button.setAttribute("aria-label", button.title);
}

function likeButton(row) {
  const button = iconButton("like", i18n.t("common.like"), HEART_ICON);
  button.dataset.sha = row.sha256;
  showLiked(button, liked(kindName(), row.sha256));
  button.addEventListener("click", () => toggle(kindName(), row.sha256));
  return button;
}

document.addEventListener("liked", ({ detail }) => {
  const field = detail.kind === "maps" ? "map" : "sha";
  for (const button of document.querySelectorAll(`.like[data-${field}="${CSS.escape(detail.sha)}"]`)) showLiked(button, detail.liked);
});

function mapCount(row) {
  return i18n.t("common.mapCount", { count: row.maps });
}

function counts(row) {
  return `${i18n.t("common.cubes", { count: row.cubes })} · ${KIND.detail(row)}`;
}

function mapLink(text, map) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "link";
  button.textContent = text;
  button.title = phrase("showFromMap");
  if (onMap.includes(map)) button.setAttribute("aria-current", "true");
  button.addEventListener("click", () => openMap(map));
  return button;
}

function mapLike(key) {
  const button = iconButton("like", i18n.t("common.like"), HEART_ICON);
  button.dataset.map = key;
  showLiked(button, liked("maps", key));
  button.addEventListener("click", () => toggle("maps", key));
  return button;
}

function mapPage(map) {
  const link = document.createElement("a");
  link.className = "icon";
  link.href = `../maps/?map=${map}`;
  link.title = i18n.t("common.openInMaps");
  link.setAttribute("aria-label", link.title);
  link.innerHTML = OPEN_ICON;
  return link;
}

function sourceList(row) {
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "link";
  toggle.textContent = mapCount(row);
  toggle.title = i18n.t("common.showMapsFoundOn");
  toggle.setAttribute("aria-expanded", "false");
  const list = document.createElement("ul");
  list.className = "sources";
  list.hidden = true;
  const more = document.createElement("li");
  const moreButton = document.createElement("button");
  moreButton.type = "button";
  moreButton.className = "link";
  moreButton.textContent = i18n.t("common.moreMaps");
  more.append(moreButton);
  const note = text => {
    const item = document.createElement("li");
    item.className = "note";
    item.textContent = text;
    return item;
  };
  let entries = null, shown = 0, loading = null;
  const fill = () => {
    const items = entries.slice(shown, shown + SOURCE_PAGE).map(({ id, name, key }) => {
      const item = document.createElement("li");
      item.append(mapLink(name || i18n.t("common.untitledMap"), id));
      if (key) {
        item.prepend(mapLike(key));
        item.append(mapPage(id));
      }
      return item;
    });
    shown += items.length;
    more.before(...items);
    more.hidden = shown >= entries.length;
  };
  moreButton.addEventListener("click", fill);
  toggle.addEventListener("click", () => {
    list.hidden = !list.hidden;
    toggle.setAttribute("aria-expanded", String(!list.hidden));
    if (list.hidden || entries || loading) return;
    list.replaceChildren(note(i18n.t("common.loading")));
    loading = mapsOf(row).then(found => {
      entries = found;
      list.replaceChildren(more);
      fill();
    }, error => {
      list.replaceChildren(note(i18n.t("common.couldNotLoadMaps")));
      console.warn(error);
    }).finally(() => {
      loading = null;
    });
  });
  return { toggle, list };
}

function openInspector(row, article, opener) {
  const save = document.createElement("button");
  save.type = "button";
  save.className = "button primary";
  save.textContent = i18n.t("common.downloadFile", { extension: KIND.extension });
  save.addEventListener("click", () => download(row, article.mapName, save));
  const sources = latest.links ? sourceList(row) : null;
  const meta = [sources ? sources.toggle : mapCount(row), ` · ${counts(row)}`];
  if (article.avatarInfo && article.mapName) meta.unshift(...i18n.parts("common.fromMap", { map: latest.links ? mapLink(article.mapName, row.map) : article.mapName }), " · ");
  inspect({
    row,
    title: article.avatarInfo?.[0] || article.mapName || i18n.t("common.untitledMap"),
    meta,
    description: article.avatarInfo?.[2] || "",
    tints: Object.fromEntries(["--tint", "--tint-edge", "--tint-light", "--tint-light-edge"].map(name => [name, article.style.getPropertyValue(name)])),
    actions: [likeButton(row), ...(article.avatarInfo?.[0] ? [wrongNameButton(row, article.avatarInfo[0])] : []), addButton(row, article), save],
    sources: sources?.list,
    atlas: base + "atlas.png",
    materials: latest.materials,
    geometry: item => previews.then(engine => engine ? engine.geometry(item) : { status: "failed" }),
    animated: latest.kind === "avatars",
    opener,
  });
}

function animateButton(article) {
  const button = iconButton("animate", i18n.t("common.changeAnimation"), RUN_ICON);
  button.addEventListener("click", () => viewer.cycle(article.querySelector(".picture")));
  return button;
}

function card(row) {
  const article = document.createElement("article");
  article.className = "card";
  const picture = document.createElement("div");
  picture.className = "picture";
  if (row.image) {
    const image = new Image();
    image.alt = "";
    image.decoding = "async";
    image.draggable = false;
    image.crossOrigin = "anonymous";
    image.addEventListener("load", () => {
      image.classList.add("shown");
      previews.then(engine => engine && engine.colors(image)).then(colors => recolor(article, colors)).catch(error => console.warn(error));
    }, { once: true });
    image.src = `${base}${latest.imagePath || "images/"}${row.sha256}.png`;
    image.addEventListener("error", () => {
      image.replaceWith(canvas());
      visible.observe(article);
    }, { once: true });
    picture.append(image);
  } else {
    picture.append(canvas());
    visible.observe(article);
  }
  const tools = document.createElement("div");
  tools.className = "tools";
  if (latest.kind === "avatars") tools.append(animateButton(article));
  tools.append(addButton(row, article), saveButton(row, article));
  picture.tabIndex = 0;
  picture.setAttribute("role", "button");
  picture.setAttribute("aria-label", i18n.t("common.openFullView"));
  picture.addEventListener("keydown", event => {
    if (event.target === picture && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      openInspector(row, article, picture);
    }
  });
  picture.append(likeButton(row), tools, stats(row));
  const caption = document.createElement("div");
  caption.className = "caption";
  const title = document.createElement("p");
  title.className = "name";
  title.textContent = " ";
  caption.append(title);
  const meta = document.createElement("p");
  meta.className = "meta";
  meta.textContent = KIND.detail(row);
  article.append(picture, caption, meta);
  article.model = row;
  return article;
}

function short(value) {
  if (value >= 1e6) return `${(value / 1e6).toFixed(value >= 1e7 ? 0 : 1)}M`;
  if (value >= 1e3) return `${(value / 1e3).toFixed(value >= 1e4 ? 0 : 1)}K`;
  return String(value);
}

function stat(icon, value, title) {
  const item = document.createElement("span");
  item.innerHTML = icon;
  item.append(short(value));
  item.title = title;
  return item;
}

function stats(row) {
  const box = document.createElement("div");
  box.className = "stats";
  box.append(stat(MAP_ICON, row.maps, mapCount(row)), stat(CUBE_ICON, row.cubes, i18n.t("common.cubes", { count: row.cubes })));
  return box;
}

function drain() {
  while (active < PARALLEL && near.size) {
    const article = near.values().next().value;
    near.delete(article);
    visible.unobserve(article);
    if (!article.isConnected) continue;
    active++;
    show(article).finally(() => {
      active--;
      drain();
    });
  }
}

async function show(article) {
  const row = article.model;
  try {
    const engine = await previews;
    if (!engine) throw new Error("WebGL 2 is not available");
    const target = article.querySelector("canvas");
    const result = await engine.render(row, target);
    if (result.status === "too-big") {
      article.classList.add("too-big");
    } else {
      recolor(article, result.colors);
      target.classList.add("shown");
    }
  } catch (error) {
    article.classList.add("failed");
    console.warn(row.sha256, error);
  }
}

function name(article, text) {
  article.mapName = text || "";
  article.querySelector(".name").textContent = text || i18n.t("common.untitledMap");
}

async function nextPage() {
  if (favorites) {
    const all = await (favoritePage ??= likedRows());
    return { rows: all.slice(lastId, lastId + PAGE), next: Math.min(lastId + PAGE, all.length), done: lastId + PAGE >= all.length };
  }
  if (listMode()) {
    const ids = await (listPage ??= filteredIds(true));
    const slice = ids.slice(lastId, lastId + PAGE);
    const rows = slice.length ? (await rowsFor(slice)).filter(row => row && (!filter.value || KIND.matches(row, filter.value))) : [];
    return { rows, next: lastId + PAGE, done: lastId + PAGE >= ids.length };
  }
  const ids = await nextIds();
  const rows = ids.length ? await rowsFor(ids) : [];
  return { rows, next: ids.length ? ids[ids.length - 1] : lastId, done: ids.length < PAGE };
}

function emptyText() {
  if (!favorites) return phrase("noneFound");
  return phrase(likedList(kindName()).length ? "noLikedFound" : "noLikedYet");
}

async function loadMore() {
  if (loading || finished || !latest) return;
  loading = true;
  const current = generation;
  status.textContent = i18n.t("common.loading");
  try {
    const page = await nextPage();
    const { next, done } = page;
    const rated = adult ? null : await adultIds();
    if (current !== generation) return;
    const rows = page.rows.filter(row => !rated?.has(row.id));
    const cards = rows.map(card);
    grid.append(...cards);
    lastId = next;
    finished = done;
    status.textContent = finished ? (grid.children.length ? "" : emptyText()) : "";
    Promise.all([titles, metaRows(rows.map(row => row.id))]).then(([list, infos]) => cards.forEach((article, i) => {
      name(article, list[rows[i].map]);
      const info = infos[rows[i].id];
      if (!info) return;
      const title = article.querySelector(".name");
      if (info[0]) {
        article.avatarInfo = info;
        title.textContent = info[0];
        title.title = list[rows[i].map] || "";
        article.querySelector(".tools").prepend(wrongNameButton(rows[i], info[0]));
      }
      if (info[4]) {
        const badge = document.createElement("span");
        badge.className = "badge";
        badge.textContent = "18+";
        title.prepend(badge);
      }
    }));
  } catch (error) {
    status.textContent = phrase("couldNotLoad");
    console.error(error);
  } finally {
    if (current === generation) loading = false;
  }
  if (!finished && current === generation) {
    more.unobserve(sentinel);
    more.observe(sentinel);
  }
}

function restart() {
  generation++;
  viewer?.reset();
  visible.disconnect();
  near.clear();
  grid.replaceChildren();
  lastId = 0;
  finished = false;
  loading = false;
  favoritePage = null;
  listPage = null;
  loadMore();
}

function showFavorites() {
  favoritesButton.setAttribute("aria-pressed", String(favorites));
  favoritesCount.textContent = latest ? likedList(kindName()).length || "" : "";
}

favoritesButton.addEventListener("click", () => {
  favorites = !favorites;
  history.replaceState(null, "", favorites ? "#liked" : location.pathname + location.search);
  showFavorites();
  restart();
});

document.addEventListener("liked", showFavorites);

function showMap() {
  mapButton.hidden = !onMap.length;
  if (onMap.length) mapNames().then(list => {
    mapButton.querySelector(".label").textContent = i18n.t("common.fromMap", { map: onMap.map(map => mapName(list, map)).find(Boolean) || i18n.t("common.untitledMap") });
  });
}

function writeMap() {
  const query = new URLSearchParams(location.search);
  if (onMap.length) query.set("map", onMap.join(","));
  else query.delete("map");
  const text = query.toString();
  history.replaceState(null, "", (text ? "?" + text : location.pathname) + location.hash);
}

function openMap(map) {
  closeInspector();
  onMap = [map];
  search.value = "";
  filter.value = "";
  if (colorSelect) colorSelect.value = "";
  if (typeSelect) typeSelect.value = "";
  if (favorites) {
    favorites = false;
    history.replaceState(null, "", location.pathname + location.search);
    showFavorites();
  }
  writeMap();
  showMap();
  restart();
  window.scrollTo({ top: 0 });
}

mapButton.addEventListener("click", () => {
  onMap = [];
  writeMap();
  showMap();
  restart();
});

let typing;
search.addEventListener("input", () => {
  clearTimeout(typing);
  typing = setTimeout(restart, 350);
});
filter.addEventListener("change", restart);
colorSelect?.addEventListener("change", restart);
typeSelect?.addEventListener("change", restart);
function showAdult() {
  if (!adultButton) return;
  adultButton.setAttribute("aria-pressed", String(adult));
  adultButton.querySelector("span").textContent = i18n.t(adult ? "common.adultOn" : "common.adultOff");
  adultButton.title = phrase(adult ? "matureShown" : "matureHidden");
}
adultButton?.addEventListener("click", () => {
  if (!adult && !confirm(phrase("matureConfirm"))) return;
  adult = !adult;
  try { localStorage.setItem(ADULT, adult ? "1" : "0"); } catch {}
  showAdult();
  restart();
});
document.getElementById("filters").addEventListener("submit", event => {
  event.preventDefault();
  clearTimeout(typing);
  restart();
});

async function start() {
  await i18n.ready;
  try {
    latest = await (await fetch(DATA + "latest.json", { cache: "no-cache" })).json();
    base = `${DATA}builds/${latest.build}/`;
    previews = setupPreviews();
    viewer = createViewer(grid, {
      animated: latest.kind === "avatars",
      atlas: base + "atlas.png",
      materials: latest.materials,
      geometry: row => previews.then(engine => engine ? engine.geometry(row) : { status: "failed" }),
      row: picture => picture.closest(".card")?.model,
      open: picture => openInspector(picture.closest(".card").model, picture.closest(".card"), picture),
    });
    summary.textContent = KIND.summary(latest);
    showFavorites();
    if (!latest.links) onMap = [];
    showMap();
    if (colorSelect) colorTable().then(table => { colorSelect.hidden = !table; });
    if (reviewRating && !adult && confirm(phrase("reviewConfirm", { rating: reviewRating }))) {
      adult = true;
      try { localStorage.setItem(ADULT, "1"); } catch {}
    }
    if (reviewRating) ratingIds(reviewRating).then(ids => {
      summary.textContent = phrase("review", { count: ids.length, rating: reviewRating });
    });
    if (typeSelect) Promise.all([hasMeta(), ratingIds("mature"), ratingIds("hidden")]).then(([available, mature, hidden]) => {
      typeSelect.hidden = !available;
      if (adultButton) adultButton.hidden = !available || !(mature.length || hidden.length);
      showAdult();
    });
    titles = fetch(base + latest.titles).then(response => response.json()).catch(error => {
      console.warn(error);
      return [];
    });
    more.observe(sentinel);
    loadMore();
    setTimeout(() => openDatabase().catch(error => console.warn(error)), 2000);
  } catch (error) {
    summary.textContent = phrase("unavailable");
    console.error(error);
  }
}

start();
