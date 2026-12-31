// Architecture guard rails for the telegram-filter layered refactor.
// Run with: npm test
// UI renders, app schedules, services do I/O, domain stays pure.
//
// Legacy modules keep their original paths (renaming them would need
// per-file deletions on GitHub) and are classified by responsibility:
//   telegram.ts / archive.ts / exporter.ts -> services
//   filter-core.ts                         -> domain
//   filter.tsx                             -> ui (legacy filter home)
//   mtproto.d.ts                           -> platform (vendor types)
// build-tools/ is desktop build tooling and is excluded.

const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const test = require("node:test")

const root = path.join(__dirname, "..")
const layers = ["app", "ui", "services", "domain", "platform"]
const legacyLayers = {
  "telegram.ts": "services",
  "archive.ts": "services",
  "exporter.ts": "services",
  "filter-core.ts": "domain",
  "filter.tsx": "ui",
  "mtproto.d.ts": "platform",
}
// telegram.ts predates the split; cap it so it cannot grow further
// instead of forcing a risky rewrite of the MTProto client wrapper.
const lineCaps = { "telegram.ts": 380 }

function sourceFiles(dir) {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name !== "tests" && entry.name !== "build-tools") {
        out.push(...sourceFiles(full))
      }
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full)
    }
  }
  return out
}

function layerOf(file) {
  const rel = path.relative(root, file)
  const first = rel.split(path.sep)[0]
  if (layers.includes(first)) return first
  return legacyLayers[rel] ?? "entry"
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
  // Extensionless imports may point at a legacy file in the root.
  for (const ext of [".ts", ".tsx", ".d.ts"]) {
    const rel = path.relative(root, resolved + ext)
    if (legacyLayers[rel]) return legacyLayers[rel]
  }
  return layerOf(resolved)
}

const files = sourceFiles(root)

test("legacy modules stay at their original paths", () => {
  for (const name of Object.keys(legacyLayers)) {
    assert.ok(fs.existsSync(path.join(root, name)), `${name} is missing`)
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

test("ui does not import services or app implementations", () => {
  for (const file of files.filter(f => layerOf(f) === "ui")) {
    for (const imp of importsOf(file)) {
      const layer = importedLayer(file, imp.specifier)
      if (layer === "services" || layer === "app") {
        // Type-only imports of legacy data shapes (e.g. Channel) are
        // allowed; calling into a service from the UI is not.
        assert.ok(
          imp.typeOnly,
          `${path.relative(root, file)} imports ${imp.specifier} (${layer})`)
      }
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
