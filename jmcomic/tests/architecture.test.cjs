// Architecture guard rails for the jmcomic layered refactor.
// Run with: npm test
//   UI renders, app schedules, services do I/O, domain stays pure.
// Legacy flat modules keep their paths (zero deletions) and are classified
// below; new code goes in app/ ui/ services/ domain/ platform/.

const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const test = require("node:test")

const root = path.join(__dirname, "..")
const layers = ["app", "ui", "services", "domain", "platform"]

// Every pre-refactor module, classified. features/reader is a feature
// boundary (its own ui + scheduling + preloader); design-v3 is ui.
const legacy = {
  "async-utils.ts": "domain",
  "comic-design-system.tsx": "ui",
  "comic-ui-utils.ts": "domain",
  "jm-account-parser.ts": "domain",
  "jm-account.ts": "services",
  "jm-image.tsx": "services",
  "jm-personal-app.tsx": "app",
  "jm-request.ts": "services",
  "jmcomic.ts": "services",
  "library-storage.ts": "services",
  "online-comic-detail-view.tsx": "app",
  "online-progress.ts": "domain",
  "online-storage.ts": "services",
  "page-load-queue.ts": "services",
  "pica-reader-pages.ts": "domain",
  "pica-request.ts": "domain",
  "read-settings-panel.tsx": "ui",
  "reader-utils.ts": "domain",
  "source-definitions.ts": "domain",
  "theme.ts": "services",
  "types.ts": "domain",
  "design-v3/comic-detail-content.tsx": "ui",
  "design-v3/components.tsx": "ui",
  "design-v3/tokens.ts": "ui",
  "features/reader/chapter-directory.tsx": "feature",
  "features/reader/chapter-stream.ts": "feature",
  "features/reader/comic-reader-view.tsx": "feature",
  "features/reader/deferred-page-image.tsx": "feature",
  "features/reader/reader-preloader.ts": "feature",
}

function sourceFiles(dir) {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist" || entry.name === "tests" || entry.name === "tools") continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...sourceFiles(full))
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full)
  }
  return out
}

function rel(file) { return path.relative(root, file).split(path.sep).join("/") }

function layerOf(file) {
  const r = rel(file)
  if (legacy[r]) return legacy[r]
  const first = r.split("/")[0]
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
  for (const ext of [".ts", ".tsx"]) {
    if (legacy[rel(resolved + ext)]) return legacy[rel(resolved + ext)]
  }
  return layerOf(resolved)
}

const files = sourceFiles(root)

test("entry point stays thin", () => {
  const lines = fs.readFileSync(path.join(root, "index.tsx"), "utf8").split("\n").length
  assert.ok(lines <= 80, `index.tsx has ${lines} lines, expected <= 80`)
})

test("no source file grows back into a pile", () => {
  for (const file of files) {
    const lines = fs.readFileSync(file, "utf8").split("\n").length
    assert.ok(lines <= 350, `${rel(file)} has ${lines} lines, expected <= 350`)
  }
})

test("every legacy module is classified and present", () => {
  for (const [file, layer] of Object.entries(legacy)) {
    assert.ok(fs.existsSync(path.join(root, file)), `${file} (${layer}) missing`)
  }
  for (const file of files) {
    if (rel(file) === "index.tsx") continue
    assert.notEqual(layerOf(file), "entry", `${rel(file)} is unclassified; put it in a layer or classify it`)
  }
})

test("ui does not import services or app implementations", () => {
  for (const file of files.filter(f => layerOf(f) === "ui")) {
    for (const imp of importsOf(file)) {
      if (imp.typeOnly) continue
      const layer = importedLayer(file, imp.specifier)
      assert.ok(layer !== "services" && layer !== "app",
        `${rel(file)} imports ${imp.specifier} (${layer})`)
    }
  }
})

test("domain imports nothing from other layers", () => {
  for (const file of files.filter(f => layerOf(f) === "domain" && rel(f).startsWith("domain/"))) {
    for (const imp of importsOf(file)) {
      const layer = importedLayer(file, imp.specifier)
      assert.ok(layer === "domain" || layer === "external",
        `${rel(file)} imports ${imp.specifier} (${layer})`)
    }
  }
})

test("services do not import ui or app", () => {
  for (const file of files.filter(f => layerOf(f) === "services" && rel(f).startsWith("services/"))) {
    for (const imp of importsOf(file)) {
      const layer = importedLayer(file, imp.specifier)
      assert.ok(layer !== "ui" && layer !== "app" && layer !== "feature",
        `${rel(file)} imports ${imp.specifier} (${layer})`)
    }
  }
})

test("platform does not import other layers", () => {
  for (const file of files.filter(f => layerOf(f) === "platform")) {
    for (const imp of importsOf(file)) {
      assert.equal(importedLayer(file, imp.specifier), "external",
        `${rel(file)} imports ${imp.specifier}`)
    }
  }
})

test("reader feature reaches storage/account only via services facade", () => {
  for (const file of files.filter(f => layerOf(f) === "feature")) {
    for (const imp of importsOf(file)) {
      assert.ok(!/(online-storage|library-storage|jm-account|jm-request)/.test(imp.specifier),
        `${rel(file)} imports ${imp.specifier}; use services/reader-progress`)
    }
  }
})
