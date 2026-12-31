// Architecture guard rails for the mange layered refactor.
// Run with: npm test
//
// Native side: UI renders, app schedules, services do I/O,
// domain stays pure, platform only describes native globals.
// Web side: web/*.js sources stay small, build.py concatenates
// them in the documented order, and the generated web-ui.ts matches.

const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const test = require("node:test")
const vm = require("node:vm")

const root = path.join(__dirname, "..")
const layers = ["app", "ui", "services", "domain", "platform"]

const WEB_SOURCES = [
  "web/bridge.js",
  "web/dom.js",
  "web/state.js",
  "web/source.js",
  "web/home.js",
  "web/detail.js",
  "web/reader.js",
  "web/gestures.js",
  "web/bootstrap.js",
]

function nativeFiles() {
  const out = [path.join(root, "index.tsx")]
  for (const layer of layers) {
    const walk = dir => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) walk(full)
        else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full)
      }
    }
    walk(path.join(root, layer))
  }
  return out
}

function layerOf(file) {
  const rel = path.relative(root, file)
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
  return layerOf(resolved)
}

const files = nativeFiles()

test("native entry point stays thin", () => {
  const index = path.join(root, "index.tsx")
  const lines = fs.readFileSync(index, "utf8").split("\n").length
  assert.ok(lines <= 80, `index.tsx has ${lines} lines, expected <= 80`)
})

test("no native source file grows back into a pile", () => {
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

test("web sources match the documented bundle order", () => {
  const onDisk = fs.readdirSync(path.join(root, "web"))
    .filter(name => name.endsWith(".js"))
    .map(name => "web/" + name)
    .sort()
  assert.deepEqual(onDisk, [...WEB_SOURCES].sort())

  const buildPy = fs.readFileSync(path.join(root, "tools/build.py"), "utf8")
  const listed = [...buildPy.matchAll(/'(web\/[^']+\.js)'/g)].map(m => m[1])
  assert.deepEqual(listed, WEB_SOURCES)

  const manifest = fs.readFileSync(path.join(root, "app.ts"), "utf8")
  let at = -1
  for (const name of WEB_SOURCES) {
    const next = manifest.indexOf(name, at + 1)
    assert.ok(next > at, `app.ts manifest lists ${name} in order`)
    at = next
  }
})

test("web source files stay small and syntactically valid", () => {
  const chunks = []
  for (const name of WEB_SOURCES) {
    const text = fs.readFileSync(path.join(root, name), "utf8")
    const lines = text.split("\n").length
    assert.ok(lines <= 200, `${name} has ${lines} lines, expected <= 200`)
    chunks.push(text)
  }
  // Compile-only syntax check of the concatenated bundle.
  new vm.Script(chunks.join(""))
})

test("generated web-ui.ts contains web sources in bundle order", () => {
  const webUiTs = fs.readFileSync(path.join(root, "web-ui.ts"), "utf8")
  const prefix = "// Generated by tools/build.py\nexport const html = "
  assert.ok(webUiTs.startsWith(prefix), "web-ui.ts is the build.py output")
  const html = JSON.parse(webUiTs.slice(prefix.length).trim())
  const script = html
    .slice(html.indexOf("<script>") + "<script>".length,
      html.lastIndexOf("</script>"))
    .replaceAll("<\\/script", "</script")
  let at = -1
  for (const name of WEB_SOURCES) {
    const chunk = fs.readFileSync(path.join(root, name), "utf8")
    const next = script.indexOf(chunk, at + 1)
    assert.ok(next > at, `web-ui.ts contains ${name} in bundle order`)
    at = next
  }
})
