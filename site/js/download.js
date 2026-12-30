(() => {
  const RELEASES = "https://api.github.com/repos/openkogama/openkogama-launcher/releases?per_page=30";
  const FILES = { Windows: /setup\.exe$/i, Linux: /\.AppImage$/i };
  const link = document.getElementById("download");
  const platforms = document.getElementById("platforms");
  if (!link) return;
  const links = [link, ...document.querySelectorAll("[data-download]")];
  const agent = navigator.userAgent;
  const system = /Linux|X11/.test(agent) && !/Android|CrOS/.test(agent) ? "Linux" : "Windows";

  fetch(RELEASES, { headers: { Accept: "application/vnd.github+json" } })
    .then(response => response.ok ? response.json() : [])
    .then(releases => {
      const published = releases.filter(release => !release.draft);
      const stable = published.filter(release => !release.prerelease);
      const release = stable[0] || published[0];
      if (!release) return;
      const found = {};
      for (const [name, pattern] of Object.entries(FILES)) {
        const from = (stable.length ? stable : published).find(candidate => candidate.assets.some(asset => pattern.test(asset.name)));
        if (from) found[name] = { release: from, asset: from.assets.find(asset => pattern.test(asset.name)) };
      }
      const fallback = release.assets.find(asset => /windows\.zip$/i.test(asset.name)) || release.assets[0];
      const chosen = found[system] || found.Windows || (fallback && { release, asset: fallback });
      for (const button of links) {
        button.href = chosen ? chosen.asset.browser_download_url : release.html_url;
        button.title = (chosen ? chosen.release : release).tag_name;
      }
      if (!platforms || Object.keys(found).length < 2) return;
      platforms.replaceChildren(...Object.entries(found).flatMap(([name, { release: from, asset }], index) => {
        const option = document.createElement("a");
        option.href = asset.browser_download_url;
        option.textContent = name;
        option.title = from.tag_name;
        return index ? [" · ", option] : [option];
      }));
      platforms.hidden = false;
    })
    .catch(() => {});
})();
