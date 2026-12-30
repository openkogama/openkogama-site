const OpenKogamaGame = (() => {
  const query = new URLSearchParams(location.search);
  const external = query.has("server") ? OpenKogamaServers.clean(query.get("server")) : null;
  if (query.has("server") && (!external || OpenKogamaServers.hosted(external))) location.replace("../join/?" + new URLSearchParams({ server: query.get("server") }));
  const server = external || "http://127.0.0.1:8080";
  const joining = Boolean(external) && !/^(127\.0\.0\.1|localhost)$/.test(new URL(server).hostname);
  if (!external) OpenKogamaServer.install();
  const status = document.getElementById("status");
  const launch = document.getElementById("launch");
  const currentVersion = document.getElementById("current-version");
  const change = document.getElementById("change");
  const panel = document.getElementById("versions");
  const back = document.getElementById("back");
  const heading = document.getElementById("heading");
  const versionSearch = document.getElementById("version-search");
  const buttons = document.getElementById("buttons");
  const errorText = document.getElementById("error");
  const list = document.getElementById("list");
  const play = document.getElementById("play");
  const progress = document.getElementById("progress");
  const fill = document.getElementById("fill");
  const progressText = document.getElementById("progress-text");
  const ready = OpenKogamaOffline.register();
  const SCRIPT_REQUESTS = 6;
  const DEFAULT_VERSION = "1.47.4";
  let versions = [];
  let selected = null;
  let about = null;
  let title = "";
  let sessionReply = null;
  let sessionMode = joining ? "play" : null;
  let sessionWorld = "0";
  const listeners = [];

  function remembered() {
    try { return localStorage.getItem("openkogama-version"); } catch { return null; }
  }

  function remember(version) {
    try { localStorage.setItem("openkogama-version", version); } catch {}
  }

  function sendToGame(target, method, value) {
    if (window.gameInstance) gameInstance.SendMessage(target, method, value);
    else SendMessage(target, method, value);
  }

  function reply(request, data, error) {
    const callbackId = JSON.parse(request).callbackId;
    const message = JSON.stringify(error ? { callbackId, error } : { callbackId, data });
    setTimeout(() => sendToGame("BrowserComm", "ExternalCallback", message), 0);
  }

  const sessionKey = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
  let themes = null;

  function sessionUrl(ticket) {
    const session = new URLSearchParams({
      mode: sessionMode || "edit",
      world: sessionWorld || "0",
      client: selected.version,
      unity: selected.unity,
      transport: joining ? "web" : "ws",
      language: i18n.lang,
    });
    if (joining) {
      if (account()?.name || nickname.value.trim()) session.set("name", account()?.name || nickname.value.trim());
      if (ticket) session.set("ticket", ticket);
    } else session.set("profile", query.get("profile") || "1");
    if (selected.own) {
      session.set("key", sessionKey);
      session.set("patches", "world-switch,teleport,camera" + (themes ? ",themes" : ""));
      if (themes) session.set("themes", themes);
    }
    return server + "/session?" + session;
  }

  function account() {
    try {
      const saved = JSON.parse(localStorage.getItem("openkogama-account"));
      return saved?.token && saved.name ? saved : null;
    } catch {
      return null;
    }
  }

  async function ticketFor(required) {
    if (!account() || !about.features.includes("accounts")) return null;
    const reply = await fetch("https://accounts.openkogama.org/ticket", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: account().token, server }),
    }).then(response => response.json()).catch(() => ({}));
    if (!reply.ticket && required) throw new Error(i18n.t("play.signInFailed", { error: reply.error || "" }));
    return reply.ticket || null;
  }

  async function openSession() {
    if (selected.own) themes = await fetch(server + "/api/content?client=" + selected.version).then(response => response.json()).then(content => content.themesVersion).catch(() => null);
    const url = sessionUrl(joining ? await ticketFor(about.features.includes("accounts-required")) : null);
    const response = await fetch(url).catch(() => { throw new Error(joining ? i18n.t("play.serverDown") : i18n.t("play.unreachable", { server })); });
    const text = await response.text();
    if (!response.ok) {
      let reason = "";
      try { reason = JSON.parse(text).error; } catch {}
      throw new Error(reason || i18n.t("play.serverDown"));
    }
    sessionReply = { url, text };
  }

  window.UNITY_sendPlayerParams = request => {
    clearInterval(creeping);
    launch.hidden = true;
    status.textContent = "";
    reply(request, sessionReply.text);
  };
  window.UNITY_sendSessionUrl = request => reply(request, sessionReply.url);
  window.UNITY_unityDebugLog = (...args) => console.log("openkogama: game", ...args);
  window.UNITY_sendLoadStats = request => reply(request, JSON.stringify({ DOMReady: 0, PluginInit: 0 }));
  window.get_browser_version = () => {
    const chrome = navigator.userAgent.match(/Chrome\/(\d+)/);
    setTimeout(() => sendToGame("BrowserComm", "GiveBrowserInfo", (chrome ? "Chrome," + chrome[1] : "Other,0")), 0);
  };
  for (const name of ["gotoConvertToSilver", "gotoDisconnectedPage", "gotoIdlePage", "gotoLogin", "gotoPurchaseGold",
    "gotoSignout", "gotoSignup", "gotoSignupWithXP", "increaseXP", "readyForAd", "refreshCredentials",
    "gotoLogin_v2", "gotoSignup_v2", "gotoPurchaseGold_v2", "gotoPlayerProfile_v2", "goToEliteUpgrade_v2", "requestGoldVideoAd", "requestVideoAd", "resetAFKtimer", "showGoldVideoAd", "showVideoAd", "sendStatHatCount", "sendStatHatValue", "requestDomain", "requestRewardedVideoAd"]) {
    window["UNITY_" + name] = () => {};
  }

  const stages = { download: [0, 60], server: [60, 65], data: [65, 80], prepare: [80, 95], launch: [95, 100] };
  let shown = 0;
  let creeping = null;

  function show(value) {
    shown = Math.max(shown, Math.min(value, 100));
    fill.style.width = shown + "%";
  }

  function step(stage, fraction, text) {
    const [from, to] = stages[stage];
    clearInterval(creeping);
    show(from + (to - from) * Math.min(Math.max(fraction, 0), 1));
    if (text) progressText.textContent = text;
  }

  function creep(stage, text) {
    step(stage, 0, text);
    const to = stages[stage][1];
    creeping = setInterval(() => show(shown + (to - shown) * 0.04), 200);
  }

  function UnityProgress() {
    const labels = [["Downloading", "data", i18n.t("play.loadingData")], ["Preparing", "prepare", i18n.t("play.preparing")], ["All downloads complete", "launch", i18n.t("play.starting")]];
    let current = null;
    return {
      SetMessage: message => {
        const label = labels.find(([prefix]) => message.startsWith(prefix));
        if (!label || label[1] === current) return;
        current = label[1];
        if (current === "data") step(current, 0, label[2]);
        else creep(current, label[2]);
      },
      SetProgress: value => { if (current === "data") step(current, value); },
      Clear: () => {
        current = "launch";
        creep("launch", i18n.t("play.starting"));
      },
    };
  }

  function script(src) {
    return new Promise((resolve, reject) => {
      const element = document.createElement("script");
      element.src = src;
      element.onload = resolve;
      element.onerror = () => reject(new Error(i18n.t("play.cannotLoad", { file: src })));
      document.body.appendChild(element);
    });
  }

  function canvas() {
    const element = document.createElement("canvas");
    element.id = "canvas";
    element.className = "emscripten";
    element.width = 940;
    element.height = 482;
    element.oncontextmenu = event => event.preventDefault();
    document.getElementById("unity").appendChild(element);
    requestAnimationFrame(fitCanvas);
    return element;
  }

  async function start() {
    document.body.classList.add("playing");
    document.title = title + " - OpenKogama";
    const base = OpenKogamaOffline.buildUrl(selected.id, "");
    creep("data", i18n.t("play.loading"));
    if (selected.family === "5.3") {
      canvas();
      window.Module = {
        TOTAL_MEMORY: 536870912,
        errorhandler: null,
        compatibilitycheck: null,
        dataUrl: base + "Release/WebGLBuild.data",
        codeUrl: base + "Release/WebGLBuild.js",
        memUrl: base + "Release/WebGLBuild.mem",
      };
      await script(base + "Release/UnityLoader.js");
    } else if (selected.family === "5.2") {
      const element = canvas();
      const progressView = UnityProgress();
      window.Module = {
        TOTAL_MEMORY: 536870912,
        filePackagePrefixURL: base + "Release/",
        memoryInitializerPrefixURL: base + "Release/",
        preRun: [],
        postRun: [],
        print: text => console.log(text),
        printErr: text => console.error(text),
        canvas: element,
        setStatus: text => {
          progressView.SetMessage(text);
          const match = text.match(/([^(]+)\((\d+(\.\d+)?)\/(\d+)\)/);
          if (match) progressView.SetProgress(parseInt(match[2]) / parseInt(match[4]));
          if (text === "") progressView.Clear();
        },
        totalDependencies: 0,
        monitorRunDependencies(left) {
          this.totalDependencies = Math.max(this.totalDependencies, left);
          Module.setStatus(left ? "Preparing... (" + (this.totalDependencies - left) + "/" + this.totalDependencies + ")" : "All downloads complete.");
        },
      };
      await script(base + "Release/UnityConfig.js");
      await script(base + "Release/fileloader.js");
      await script(base + "Release/WebGLBuild.js");
    } else if (selected.family === "2021") {
      const element = canvas();
      element.id = "unity-canvas";
      let resolve;
      const pending = new Promise(done => resolve = done);
      window.gameInstance = { SendMessage: (...args) => pending.then(instance => instance.SendMessage(...args)) };
      await script(base + "Build/WebGLBuild.loader.js");
      const instance = await createUnityInstance(element, {
        dataUrl: base + "Build/WebGLBuild.data",
        frameworkUrl: base + "Build/WebGLBuild.framework.js",
        codeUrl: base + "Build/WebGLBuild.wasm",
        streamingAssetsUrl: base + "StreamingAssets",
        companyName: "Multiverse ApS",
        productName: "KoGaMa",
        productVersion: selected.version,
        devicePixelRatio: Math.min(window.devicePixelRatio || 1, 2),
        showBanner: (message, type) => {
          console.log("openkogama:", message);
          if (type === "error") status.textContent = message.replace(/<[^>]*>/g, " ");
        },
      }, value => {
        if (value < 0.9) step("data", value / 0.9, i18n.t("play.loadingData"));
        else creep("prepare", i18n.t("play.preparing"));
      }).catch(error => {
        clearInterval(creeping);
        status.textContent = String(error);
        throw error;
      });
      window.gameInstance = instance;
      resolve(instance);
    } else {
      await script(base + "Build/UnityLoader.js");
      window.gameInstance = UnityLoader.instantiate("unity", base + "Build/WebGLBuild.json", {
        onProgress: (instance, value) => {
          if (value < 1) step("data", value, i18n.t("play.loadingData"));
          else creep("prepare", i18n.t("play.preparing"));
        },
      });
    }
  }

  function choose(entry) {
    selected = entry;
    currentVersion.textContent = name(entry) + (joining && about ? " · " + i18n.t("join.players", { count: about.players || 0 }) : "");
    document.getElementById("version").textContent = name(entry);
    listeners.forEach(listener => listener(entry));
  }

  function name(entry) {
    return (entry.own ? "OpenKogama " : "KoGaMa ") + entry.version;
  }

  function choice(entry) {
    return entry.own ? "openkogama" : entry.id;
  }

  async function loadVersions() {
    const seen = new Set();
    versions = (await fetch("../versions.json").then(response => response.json()))
      .filter(entry => !seen.has(entry.version) && seen.add(entry.version));
    const own = await fetch("../client.json").then(response => response.ok ? response.json() : null).catch(() => null);
    if (own) versions.unshift({ ...own, own: true });
    if (joining) versions = versions.filter(entry => OpenKogamaServers.accepts(about?.clients, entry.version));
    const wanted = query.get("v") || (joining ? "openkogama" : remembered()) || DEFAULT_VERSION;
    const found = versions.find(entry => choice(entry) === wanted) ?? versions.find(entry => !entry.own && entry.version === wanted)
      ?? (joining ? versions[0] : versions.find(entry => entry.version === DEFAULT_VERSION) ?? versions[0]);
    if (found) choose(found);
  }

  function versionButton(entry) {
    const button = document.createElement("button");
    button.className = "button " + (entry === selected ? "primary" : "secondary");
    button.textContent = entry.version;
    if (entry.time) button.title = new Date(entry.time * 1000).toISOString().slice(0, 10);
    button.addEventListener("click", () => {
      choose(entry);
      if (!joining) remember(choice(entry));
      panel.close();
    });
    return button;
  }

  function section(title, note, entries) {
    const heading = document.createElement("h3");
    heading.textContent = title;
    const text = document.createElement("p");
    text.className = "about";
    text.textContent = i18n.t(note);
    const group = document.createElement("div");
    group.className = "versions";
    group.append(...entries.map(versionButton));
    return entries.length ? [heading, text, group] : [heading, text];
  }

  function render() {
    const term = versionSearch.value.trim();
    const shown = versions.filter(entry => entry.version.startsWith(term));
    const years = new Map();
    const own = shown.filter(entry => entry.own);
    const light = joining ? null : shown.find(entry => !entry.own && entry.version === DEFAULT_VERSION);
    for (const entry of shown.filter(entry => !entry.own)) {
      const year = new Date(entry.time * 1000).getFullYear();
      if (!years.has(year)) years.set(year, []);
      years.get(year).push(entry);
    }
    list.replaceChildren();
    if (light) list.append(...section(i18n.t("play.recommended"), "play.light", [light]));
    if (own.length) list.append(...section("OpenKogama", "play.client", own));
    if ((own.length || light) && years.size) list.append(...section("KoGaMa", "play.originals", []));
    for (const [year, entries] of years) {
      const heading = document.createElement("h3");
      heading.textContent = year;
      const group = document.createElement("div");
      group.className = "versions";
      group.append(...entries.map(versionButton));
      list.append(heading, group);
    }
    if (!shown.length) {
      const empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = i18n.t("play.noVersions");
      list.append(empty);
    }
  }

  function openPanel() {
    versionSearch.value = "";
    render();
    panel.showModal();
    if (matchMedia("(pointer: fine)").matches) versionSearch.focus();
    list.querySelector(".primary")?.scrollIntoView({ block: "center" });
  }

  for (const id of ["change", "version"]) document.getElementById(id).addEventListener("click", () => loaded.then(openPanel));
  document.getElementById("close").addEventListener("click", () => panel.close());
  panel.addEventListener("click", event => { if (event.target === panel) panel.close(); });
  versionSearch.addEventListener("input", render);

  const nick = document.getElementById("nick");
  const nickname = document.getElementById("nickname");
  const instead = document.getElementById("instead");

  function offer(text, href, note) {
    play.hidden = change.hidden = nick.hidden = true;
    instead.hidden = false;
    instead.textContent = text;
    instead.href = href;
    errorText.textContent = note;
  }

  function offerLauncher(note) {
    offer(i18n.t("common.openLauncher"), "../join/?" + new URLSearchParams({ server }), note);
  }

  function offerSignIn(note) {
    offer(i18n.t("common.signIn"), "../account/?" + new URLSearchParams({ next: location.pathname + location.search }), note);
  }

  async function loadServer() {
    title = new URL(server).host;
    heading.textContent = title;
    play.textContent = i18n.t("servers.join");
    back.textContent = i18n.t("play.backToServers");
    back.hidden = false;
    document.querySelector('[data-i18n="common.play"].nav').removeAttribute("aria-current");
    document.querySelector('[data-i18n="common.nav.servers"].nav').setAttribute("aria-current", "page");
    const [info, rules] = await Promise.all([OpenKogamaServers.info(server).catch(() => null), OpenKogamaServers.rules(server)]);
    if (!info) {
      offer(i18n.t("play.backToServers"), "../servers/", i18n.t("play.serverDown"));
      return;
    }
    about = { ...info, features: info.features ?? [] };
    title = about.title?.trim() || title;
    heading.textContent = title;
    document.getElementById("rule-list").replaceChildren(...rules.map(rule => {
      const item = document.createElement("li");
      item.textContent = rule;
      return item;
    }));
    document.getElementById("rules").hidden = !rules.length;
    await loadVersions();
    if (!OpenKogamaServers.browser(about)) offerLauncher(i18n.t("servers.launcherOnly"));
    else if (!versions.length) offerLauncher(i18n.t("play.noVersion"));
    else if (about.features.includes("accounts-required") && !account()) offerSignIn(i18n.t("play.needsAccount"));
    else if (!account() || !about.features.includes("accounts")) {
      nick.hidden = false;
      try { nickname.value = account()?.name || localStorage.getItem("openkogama-nickname") || ""; } catch {}
    }
    change.hidden ||= versions.length < 2;
  }

  async function nicknameReady() {
    if (!joining || nick.hidden) return true;
    const value = nickname.value.trim();
    if (!value) {
      nickname.focus();
      return false;
    }
    try { localStorage.setItem("openkogama-nickname", value); } catch {}
    const claimed = about.features.includes("accounts")
      && await fetch(server + "/api/name?" + new URLSearchParams({ name: value })).then(response => response.json()).then(data => data.claimed).catch(() => false);
    if (claimed) {
      errorText.textContent = i18n.t("play.nameTaken", { name: value });
      nickname.select();
    }
    return !claimed;
  }

  nickname.addEventListener("keydown", event => { if (event.key === "Enter") play.click(); });

  const loaded = i18n.ready.then(joining ? loadServer : loadVersions).catch(error => {
    errorText.textContent = i18n.t("play.versionsFailed");
    buttons.hidden = true;
    console.log("openkogama: versions", error);
  });

  async function gameFiles() {
    const files = external ? [] : await fetch(OpenKogamaServer.files).then(response => response.json()).catch(() => null);
    if (!files) throw new Error(i18n.t("play.serverFilesFailed"));
    return ["./", "../css/style.css", "../css/home.css", "../css/servers.css", "../css/play.css", "../fonts/OpenKogama.woff2",
      "../js/offline.js", "../js/server.js", "../js/servers.js", "../js/webgl-compat.js", "../js/i18n.js", "../js/game.js", "../js/library.js",
      "../js/pictures.js", "../js/cube-renderer.js", "../js/header.js", "../js/footer.js",
      "../img/icons/gamepad.svg", "../img/icons/user.svg", "../img/icons/cubes.svg", "../img/icon-192.png", "../img/avatar.webp",
      "../favicon.ico", "../versions.json", "../client.json", "../locales.json", "../locales/en.json",
      ...(i18n.file === "en" ? [] : ["../locales/" + i18n.file + ".json"]),
      ...(selected.set && !joining ? ["../manifests/" + selected.set + ".json"] : []),
      ...files.map(file => new URL(file, OpenKogamaServer.files).href)];
  }

  function gameBuild(entry) {
    return { id: entry.id, url: entry.url, size: entry.size, patchEval: entry.family === "5.2" || entry.family === "5.3", replaces: entry.own ? "openkogama-" : null };
  }

  async function downloadSize(entry) {
    if (!await ready) return 0;
    const todo = await OpenKogamaOffline.missing({ files: [], set: entry.set, build: gameBuild(entry) });
    return todo.reduce((sum, item) => sum + item.size, 0);
  }

  async function prepare() {
    if (await ready) await OpenKogamaOffline.install({ files: await gameFiles(), set: null, build: null });
  }

  // The client asks for them one after another, so they are fetched together beforehand and kept by the service worker.
  async function fetchScripts() {
    const list = await fetch(server + "/api/scripts").then(response => response.ok ? response.text() : "").catch(() => "");
    const files = [...new Set(list.match(/\b[0-9a-f]{64}\b/g) ?? [])];
    let done = 0;
    await Promise.all(Array.from({ length: SCRIPT_REQUESTS }, async () => {
      for (let file = files.pop(); file; file = files.pop()) {
        await fetch(`${server}/api/scripts/${file}`).then(response => response.arrayBuffer()).catch(() => {});
        done++;
        step("server", done / (done + files.length), i18n.t("play.serverScripts"));
      }
    }));
  }

  async function install() {
    if (!await ready) throw new Error(i18n.t("play.noOffline"));
    const result = await OpenKogamaOffline.install({
      files: await gameFiles(),
      set: joining ? null : selected.set,
      build: gameBuild(selected),
      server,
      onProgress: (done, total) => step("download", total ? done / total : 1, total ? i18n.t("play.downloading", { done: megabytes(done), total: megabytes(total) }) : i18n.t("play.nothingToDownload")),
    });
    if (result.failed > 0) throw new Error(i18n.t("play.failedFiles", { count: result.failed }));
    if (joining && selected.own && about.features.includes("scripts")) await fetchScripts();
  }

  async function launchGame(mode, world, called) {
    sessionMode = mode;
    if (!joining) back.textContent = i18n.t(mode === "avatar" ? "play.backToAvatars" : "play.backToWorlds");
    sessionWorld = String(world || 0);
    if (called) {
      title = called;
      heading.textContent = called;
    }
    document.body.classList.add("stage");
    scrollTo(0, 0);
    buttons.hidden = true;
    back.hidden = false;
    progress.hidden = false;
    errorText.textContent = "";
    shown = 0;
    fill.style.width = "0";
    progressText.textContent = i18n.t("play.checking");
    try {
      await install();
      if (!external) {
        creep("server", i18n.t("play.startingServer"));
        await OpenKogamaServer.start();
      }
      if (!joining) remember(choice(selected));
      await openSession();
      await start();
    } catch (error) {
      fail(error);
    }
  }

  play.addEventListener("click", async () => {
    await loaded;
    if (selected && await nicknameReady()) launchGame(sessionMode, sessionWorld);
  });

  function fail(error) {
    clearInterval(creeping);
    console.log("openkogama: launch", error);
    progress.hidden = true;
    errorText.textContent = String(error.message || error);
    play.textContent = i18n.t("play.retry");
    buttons.hidden = false;
  }

  back.addEventListener("click", async () => {
    if (joining) {
      location.href = "../servers/";
      return;
    }
    if (!external) await OpenKogamaServer.save().catch(() => {});
    const next = new URLSearchParams();
    if (sessionMode === "avatar") next.set("tab", "avatars");
    if (external) next.set("server", external);
    location.href = "./" + (next.size ? "?" + next : "");
  });

  const gameBox = document.getElementById("game");
  const nativeFullscreen = !!(gameBox.requestFullscreen || gameBox.webkitRequestFullscreen);

  function fullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement;
  }

  function fitCanvas() {
    const element = document.getElementById("canvas");
    if (!element) return;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(element.clientWidth * scale), height = Math.round(element.clientHeight * scale);
    if (width && height && (element.width !== width || element.height !== height)) {
      element.width = width;
      element.height = height;
    }
  }

  function setFull(on) {
    document.documentElement.classList.toggle("full", on);
    requestAnimationFrame(fitCanvas);
  }

  async function enterFullscreen() {
    setFull(true);
    if (nativeFullscreen) {
      try {
        await (gameBox.requestFullscreen ? gameBox.requestFullscreen({ navigationUI: "hide" }) : gameBox.webkitRequestFullscreen());
        if (matchMedia("(pointer: coarse)").matches) await screen.orientation?.lock?.("landscape").catch(() => {});
      } catch {}
    }
  }

  function exitFullscreen() {
    if (fullscreenElement()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    setFull(false);
  }

  document.getElementById("fullscreen").addEventListener("click", () => document.documentElement.classList.contains("full") ? exitFullscreen() : enterFullscreen());
  document.getElementById("leave").addEventListener("click", exitFullscreen);
  for (const name of ["fullscreenchange", "webkitfullscreenchange"]) {
    document.addEventListener(name, () => {
      if (!fullscreenElement() && nativeFullscreen) setFull(false);
    });
  }
  addEventListener("resize", () => requestAnimationFrame(fitCanvas));


  function megabytes(bytes) {
    const digits = bytes < 1e7 ? 1 : 0;
    return (bytes / 1e6).toLocaleString(i18n.lang, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }

  return {
    server, external, joining, prepare, loaded, launch: launchGame, downloadSize, megabytes,
    get version() { return selected; },
    onVersion: listener => listeners.push(listener),
  };
})();
