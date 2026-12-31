// Architecture guard rails, following the fangpiw-music sample.
// Run with: npm test
// UI renders, app schedules, services do I/O, domain stays pure.
// Legacy root modules keep their paths and are classified by role:
//   client.ts    -> services (fetch + site API behind drama-api)
//   aes.ts       -> domain   (pure JS AES, no layer dependencies)
//   decryptor.ts -> services (hidden WebView decryptor page)
//   design.tsx   -> ui       (design tokens + Pill)
//   images.tsx   -> ui       (RemoteImage rendering; cache/queue in
//                             services/image-loader.ts)
//   player.tsx   -> ui       (fullscreen player view; session in
//                             services/player-session.ts, presentation
//                             scheduling in app/player-actions.tsx)

const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const test = require("node:test")

const root = path.join(__dirname, "..")
const layers = ["app", "ui", "services", "domain", "platform"]
const legacyLayers = {
  "client.ts": "services",
  "aes.ts": "domain",
  "decryptor.ts": "services",
  "design.tsx": "ui",
  "images.tsx": "ui",
  "player.tsx": "ui",
}

function sourceFiles(dir) {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name !== "tests") out.push(...sourceFiles(full))
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full)
    }
  }
  return out
}

function layerOf(file) {
  const rel = path.relative(root, file)
  if (legacyLayers[rel]) return legacyLayers[rel]
  const first = rel.split(path.sep)[0]
  return layers.includes(first) ? first : "entry"
}

function importsOf(file) {
  const text = fs.readFileSync(file, "utf8")
  const imports = []
  const re = /import\s+(type\s+)?[\s\S]*?from\s+"([^"]+)"/g
  let match
  while ((match = re.exec(text)) !== null) {
    imports.push({ typeOnly: !!match[1], specifier: match[2] })
  }
  return imports
}

function importedLayer(file, specifier) {
  if (!specifier.startsWith(".")) return "external"
  const resolved = path.normalize(path.join(path.dirname(file), specifier))
  // Imports omit extensions; try the known source extensions so
  // legacy files (../client) resolve to their classified layer.
  for (const candidate of [resolved, resolved + ".ts", resolved + ".tsx"]) {
    const rel = path.relative(root, candidate)
    if (legacyLayers[rel]) return legacyLayers[rel]
  }
  return layerOf(resolved)
}

const files = sourceFiles(root)

test("legacy modules stay at their original paths", () => {
  for (const rel of Object.keys(legacyLayers)) {
    assert.ok(fs.existsSync(path.join(root, rel)), `${rel} is missing`)
  }
})

test("entry point stays thin", () => {
  const index = path.join(root, "index.tsx")
  const lines = fs.readFileSync(index, "utf8").split("\n").length
  assert.ok(lines <= 80, `index.tsx has ${lines} lines, expected <= 80`)
})

test("no source file grows back into a pile", () => {
  for (const file of files) {
    const lines = fs.readFileSync(file, "utf8").split("\n").length
    assert.ok(
      lines <= 350,
      `${path.relative(root, file)} has ${lines} lines, expected <= 350`)
  }
})

test("ui does not import services or app", () => {
  for (const file of files.filter(f => layerOf(f) === "ui")) {
    for (const imp of importsOf(file)) {
      const layer = importedLayer(file, imp.specifier)
      assert.ok(
        layer !== "services" && layer !== "app",
        `${path.relative(root, file)} imports ${imp.specifier} (${layer})`)
    }
  }
})

test("domain imports nothing from other layers", () => {
  for (const file of files.filter(f => layerOf(f) === "domain")) {
    for (const imp of importsOf(file)) {
      assert.equal(
        importedLayer(file, imp.specifier), "domain",
        `${path.relative(root, file)} imports ${imp.specifier}`)
    }
  }
})

test("services do not import ui or app", () => {
  for (const file of files.filter(f => layerOf(f) === "services")) {
    for (const imp of importsOf(file)) {
      const layer = importedLayer(file, imp.specifier)
      assert.ok(
        layer !== "ui" && layer !== "app",
        `${path.relative(root, file)} imports ${imp.specifier} (${layer})`)
    }
  }
})

test("platform does not import other layers", () => {
  for (const file of files.filter(f => layerOf(f) === "platform")) {
    for (const imp of importsOf(file)) {
      assert.equal(
        importedLayer(file, imp.specifier), "external",
        `${path.relative(root, file)} imports ${imp.specifier}`)
    }
  }
})
