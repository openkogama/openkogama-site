import { buildMesh, createRenderer, parseAvatar, parseModel } from "./cube-renderer.js";

const DATA = "https://cdn.openkogama.org/models/v2/";
const SIZE = 256;
let starting = null;
let queue = Promise.resolve();

async function start() {
  const latest = await (await fetch(DATA + "latest.json")).json();
  return createRenderer(`${DATA}builds/${latest.build}/atlas.png`, latest.materials);
}

async function draw(file, avatar) {
  starting ??= start().catch(error => {
    starting = null;
    throw error;
  });
  const renderer = await starting;
  const mesh = renderer && buildMesh(avatar ? parseAvatar(JSON.parse(new TextDecoder().decode(file))) : parseModel(file), renderer.materials);
  if (!mesh) return null;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  renderer.draw(mesh, canvas);
  return URL.createObjectURL(await new Promise(resolve => canvas.toBlob(resolve)));
}

export function picture(file, avatar) {
  const next = queue.then(() => draw(file, avatar)).catch(error => {
    console.log("openkogama: picture", error);
    return null;
  });
  queue = next;
  return next;
}
