// Architecture guard rails for the yunting layered refactor.
// Run with: npm test
//
// yunting predates the layered template, so existing folders keep their
// paths and are classified instead of moved (zero deletions):
//   page/    -> ui (legacy)      widget/ -> ui (legacy)
//   class/   -> services/domain (legacy)
//   app/     -> scheduling facades pages must go through
//   domain/  -> pure types        platform/ -> native runtime access
// These tests stop the structure from sliding back: the player stays
// split, pages stop reaching into service internals, and legacy big
// files may shrink but not grow.

const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const test = require("node:test")

const root = path.join(__dirname, "..")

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

function rel(file) {
  return path.relative(root, file).split(path.sep).join("/")
}

function linesOf(file) {
  return fs.readFileSync(file, "utf8").split("\n").length
}

function importsOf(file) {
  const text = fs.readFileSync(file, "utf8")
  const imports = []
  const re = /import\s+(type\s+)?[\s\S]*?from\s+"([^"]+)"/g
  let match
  while ((match = re.exec(text)) !== null) {
    imports.push({ typeOnly: !!match[1], specifier: match[2] })
  }
  // Re-exports count as dependencies too.
  const reExport = /export\s+(type\s+)?\{[^}]*\}\s*from\s+"([^"]+)"/g
  while ((match = reExport.exec(text)) !== null) {
    imports.push({ typeOnly: !!match[1], specifier: match[2] })
  }
  return imports
}

function resolvedRel(file, specifier) {
  if (!specifier.startsWith(".")) return null
  return rel(path.normalize(path.join(path.dirname(file), specifier)))
}

const files = sourceFiles(root)

test("entry point and player facade stay thin", () => {
  assert.ok(linesOf(path.join(root, "index.tsx")) <= 80, "index.tsx grew")
  assert.ok(
    linesOf(path.join(root, "class/player.ts")) <= 80,
    "class/player.ts must stay a facade; put logic in class/player/*")
})

test("split player modules and new layers stay focused", () => {
  for (const file of files) {
    const r = rel(file)
    if (
      r.startsWith("class/player/") ||
      r.startsWith("app/") ||
      r.startsWith("domain/") ||
      r.startsWith("platform/")
    ) {
      assert.ok(linesOf(file) <= 400, `${r} has ${linesOf(file)} lines, expected <= 400`)
    }
  }
})

// Legacy files above 400 lines: capped near current size so they can
// shrink in future passes but never grow back into piles.
const LEGACY_CAPS = {
  "page/search/index.tsx": 730,
  "page/player/synchronized_lyric_canvas.tsx": 720,
  "class/netease/api.ts": 700,
  "page/discover/index.tsx": 590,
  "page/home/dashboard.tsx": 565,
  "page/settings/index.tsx": 540,
  "class/netease/lyrics.ts": 530,
  "page/player/lyrics.tsx": 495,
  "class/database.ts": 490,
  "page/player/index.tsx": 465,
  "class/netease/ttml.ts": 460,
  "class/netease/auth.ts": 430,
  "class/file_manager.ts": 425,
}

test("no source file grows back into a pile", () => {
  for (const file of files) {
    const r = rel(file)
    const cap = LEGACY_CAPS[r] ?? 400
    assert.ok(linesOf(file) <= cap, `${r} has ${linesOf(file)} lines, expected <= ${cap}`)
  }
  // Caps must track reality: a capped file that shrank under 400 should
  // be removed from the list, and every capped file must still exist.
  for (const r of Object.keys(LEGACY_CAPS)) {
    const file = path.join(root, r)
    assert.ok(fs.existsSync(file), `legacy cap for missing file ${r}`)
    assert.ok(linesOf(file) > 400, `${r} shrank under 400; drop its legacy cap`)
  }
})

// The only class/ modules pages may import directly: pure domain types,
// pure format/lyric helpers and the theme. Everything stateful (database,
// netease api/auth, favorites, settings, player, ...) goes through app/.
const PAGE_ALLOWED_CLASS = new Set([
  "class/theme",
  "class/models",
  "class/format",
  "class/netease/types",
  "class/netease/lyrics",
])

test("pages reach services only through app facades", () => {
  const used = new Set()
  for (const file of files.filter(f => rel(f).startsWith("page/"))) {
    for (const imp of importsOf(file)) {
      const target = resolvedRel(file, imp.specifier)
      if (target && target.startsWith("class/")) {
        used.add(target)
        assert.ok(
          PAGE_ALLOWED_CLASS.has(target),
          `${rel(file)} imports ${imp.specifier} directly; route it through app/`)
      }
    }
  }
  // Exception list must match reality, not drift.
  assert.deepEqual([...used].sort(), [...PAGE_ALLOWED_CLASS].sort())
})

test("domain is pure and platform only touches the native runtime", () => {
  for (const file of files.filter(f => rel(f).startsWith("domain/"))) {
    for (const imp of importsOf(file)) {
      const target = resolvedRel(file, imp.specifier)
      assert.ok(
        target === null || target.startsWith("domain/"),
        `${rel(file)} imports ${imp.specifier}`)
    }
  }
  for (const file of files.filter(f => rel(f).startsWith("platform/"))) {
    for (const imp of importsOf(file)) {
      assert.equal(
        resolvedRel(file, imp.specifier), null,
        `${rel(file)} imports ${imp.specifier}; platform must not import layers`)
    }
  }
})

test("services and app never import ui (page/widget)", () => {
  for (const file of files) {
    const r = rel(file)
    if (!(r.startsWith("class/") || r.startsWith("app/"))) continue
    for (const imp of importsOf(file)) {
      const target = resolvedRel(file, imp.specifier)
      assert.ok(
        !target || !(target.startsWith("page/") || target.startsWith("widget/")),
        `${r} imports ${imp.specifier} (ui)`)
    }
  }
})
