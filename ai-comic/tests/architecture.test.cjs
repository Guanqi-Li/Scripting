// Architecture guard rails, following the fangpiw-music sample.
// Run with: npm test
// UI renders, app schedules, services do I/O, domain stays pure.
// Legacy root modules keep their paths and are classified by role:
//   catalog/request/login/reader-cache/reading-history/decrypt -> services
//   ComicGrid/ComicDetailView/ChapterDirectoryView/ProfileView/
//   ReadingHistoryView/MainNavigation                          -> ui
//   ChapterReader                                              -> app (container)

const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const test = require("node:test")

const root = path.join(__dirname, "..")
const layers = ["app", "ui", "services", "domain", "platform"]
const legacyLayers = {
  "catalog.ts": "services",
  "request.ts": "services",
  "login.ts": "services",
  "reader-cache.ts": "services",
  "reading-history.ts": "services",
  "decrypt.ts": "services",
  "ComicGrid.tsx": "ui",
  "ComicDetailView.tsx": "ui",
  "ChapterDirectoryView.tsx": "ui",
  "ProfileView.tsx": "ui",
  "ReadingHistoryView.tsx": "ui",
  "MainNavigation.tsx": "ui",
  "ChapterReader.tsx": "app",
}

function sourceFiles(dir) {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name !== "tests" && entry.name !== "node_modules") {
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
  if (legacyLayers[rel]) return legacyLayers[rel]
  const first = rel.split(path.sep)[0]
  return layers.includes(first) ? first : "entry"
}

function importsOf(file) {
  const text = fs.readFileSync(file, "utf8")
  const imports = []
  const re = /(?:import|export)\s+(type\s+)?[\s\S]*?from\s+"([^"]+)"/g
  let match
  while ((match = re.exec(text)) !== null) {
    imports.push({ typeOnly: !!match[1], specifier: match[2] })
  }
  return imports
}

function importedLayer(file, specifier) {
  if (!specifier.startsWith(".")) return "external"
  const resolved = path.normalize(path.join(path.dirname(file), specifier))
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

test("entry point and reader container stay thin", () => {
  for (const rel of ["index.tsx", "ChapterReader.tsx"]) {
    const lines = fs.readFileSync(path.join(root, rel), "utf8").split("\n").length
    assert.ok(lines <= 80, `${rel} has ${lines} lines, expected <= 80`)
  }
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

test("entry only wires the app layer", () => {
  const index = path.join(root, "index.tsx")
  for (const imp of importsOf(index)) {
    const layer = importedLayer(index, imp.specifier)
    assert.ok(
      layer === "app" || layer === "external",
      `index.tsx imports ${imp.specifier} (${layer})`)
  }
})
