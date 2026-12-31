// Architecture guard rails, following the fangpiw-music sample.
// Run with: npm test
// UI renders, app schedules, services do I/O, domain stays pure.
// Legacy root modules keep their paths and are classified by role:
//   core.ts  -> services (fetch + SSR parsing behind services/site-api.ts)
//   proxy.ts -> services (local HTTP proxy that unwraps PNG-wrapped
//                         playlist/segments for AVPlayer)
// They may only be referenced from the services layer.

const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const test = require("node:test")

const root = path.join(__dirname, "..")
const layers = ["app", "ui", "services", "domain", "platform"]
const legacyLayers = {
  "core.ts": "services",
  "proxy.ts": "services",
}
// Legacy files predate the split and are cohesive single-purpose
// modules; cap them near their current size so they cannot grow
// back into piles. Everything else stays <= 350 lines.
const lineCaps = {
  "core.ts": 490,
  "proxy.ts": 400,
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

function resolvedRel(file, specifier) {
  const resolved = path.normalize(path.join(path.dirname(file), specifier))
  for (const candidate of [resolved, resolved + ".ts", resolved + ".tsx"]) {
    const rel = path.relative(root, candidate)
    if (legacyLayers[rel]) return rel
  }
  return null
}

function importedLayer(file, specifier) {
  if (!specifier.startsWith(".")) return "external"
  const legacy = resolvedRel(file, specifier)
  if (legacy) return legacyLayers[legacy]
  const resolved = path.normalize(path.join(path.dirname(file), specifier))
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
    const rel = path.relative(root, file)
    const cap = lineCaps[rel] ?? 350
    const lines = fs.readFileSync(file, "utf8").split("\n").length
    assert.ok(lines <= cap, `${rel} has ${lines} lines, expected <= ${cap}`)
  }
})

test("legacy modules are only referenced from services", () => {
  for (const file of files) {
    if (layerOf(file) === "services") continue
    for (const imp of importsOf(file)) {
      assert.equal(
        resolvedRel(file, imp.specifier), null,
        `${path.relative(root, file)} imports legacy ${imp.specifier}`)
    }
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
