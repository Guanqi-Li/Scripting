const test = require("node:test")
const assert = require("node:assert")
const fs = require("node:fs")
const path = require("node:path")

const root = path.join(__dirname, "..")
const read = (p) => fs.readFileSync(path.join(root, p), "utf8")

test("index.tsx is a thin entry", () => {
  const index = read("index.tsx")
  assert.ok(index.split("\n").length < 30)
  assert.ok(!index.includes("fetch("))
})

test("parser is pure: no network, no UI imports", () => {
  const parser = read("services/parser.ts")
  assert.ok(!parser.includes("fetch("))
  assert.ok(!parser.includes('from "scripting"'))
})

test("ui does not parse HTML", () => {
  for (const file of ["ui/HomeView.tsx", "ui/ShelfView.tsx", "ui/SearchView.tsx", "ui/DetailView.tsx", "ui/ReaderView.tsx", "ui/ComicGrid.tsx", "ui/ComicRow.tsx"]) {
    const code = read(file)
    assert.ok(!code.includes("parseComicList") && !code.includes("parseChapters"), file)
  }
})

test("script.json entry exists", () => {
  const meta = JSON.parse(read("script.json"))
  assert.strictEqual(meta.entry, "index.tsx")
  assert.ok(fs.existsSync(path.join(root, meta.entry)))
})
