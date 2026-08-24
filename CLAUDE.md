# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

`c4builder` is a Node.js CLI that walks a folder tree of `.md` and `.puml` files and compiles it into
one or more outputs: per-folder markdown, a single complete markdown file, per-folder PDFs, a single
complete PDF, and/or a Docsify website. This checkout is the `ucdavis-adminit` fork of
`adrianvlupu/C4-Builder`; local changes carry `// JHK:` comments (e.g. the semantic-version sidebar
sort in `build.js`).

## Commands

There are no tests, no lint script, and no build step — `package.json` has an empty `scripts` block.
Node **>= 22.13.0** is required. Puppeteer 25 (reached via `md-to-pdf`) set the original 22.12.0
floor; `inquirer` 14 raised it by one patch with its `^22.13.0` range.

```bash
npm install                  # installs deps; also fetches the local PlantUML toolchain deps
node index.js                # run the CLI against the current working directory
node index.js docs           # print the config-option reference
node index.js list           # print resolved config for the cwd
npm link                     # expose the local checkout as the global `c4builder` binary
node --inspect-brk index.js  # then attach with the .vscode/launch.json "Attach" config (port 9229)
```

Formatting is Prettier via `.prettierrc` (4 spaces, single quotes, 110 cols, no trailing commas).
There is no pinned Prettier and no pre-commit hook, so `npx prettier --write <file>` pulls v3, which
reformats every nested ternary in a file it touches (the sources are in v2 style). Format by hand or
revert the unrelated hunks rather than committing that noise.

Local image generation shells out to a bundled PlantUML jar, so **Java and Graphviz must be
installed** to exercise that path. PDF generation goes through `md-to-pdf`, which drives Puppeteer's
Chromium.

To exercise a real build, run the CLI inside a generated project (`node /path/to/index.js new`,
then `cd` into it and run `node /path/to/index.js`), not in this repo root.

## Architecture

Flat set of `cli.*.js` modules dispatched from `cli.js`, plus `build.js` which does all the real work.

**Module system** — the package is **ESM** (`"type": "module"` in `package.json`); there is no build
step, Node runs the sources directly. Consequences worth remembering:

- Relative imports need the **`.js` extension** (`./cli.help.js`, not `./cli.help`).
- `__dirname` does not exist; the sources use `import.meta.dirname` (`build.js`, `cli.new.js`,
  `cli.js`). It resolves to the *checkout*, which is what the jar, template, and `pdf.css` lookups
  want — user paths go through `process.cwd()` instead.
- Modules are always strict, so an undeclared assignment is a `ReferenceError` rather than an
  implicit global. `cli.collect.js` relied on one (`responses`) and now declares it.
- `package.json` cannot be `require`d for the version string; `cli.js` reads and parses it via
  `new URL('./package.json', import.meta.url)`, avoiding a JSON import attribute.
- `chalk`, `commander`, `configstore` and `inquirer` are native ESM. The rest are CommonJS
  (`figlet` is dual) and are consumed through **default** imports, which is what the CJS interop
  reliably provides — `import fsextra from 'fs-extra'`, not named destructuring. `md-to-pdf` and
  `plantuml-pipe` are the exceptions where named imports do work (`{ mdToPdf }`,
  `{ PlantUmlPipe }`), because their exports are statically detectable.
- The one place a module is loaded at runtime is the user's optional `DOCSIFY_TEMPLATE`, in
  `generateWebMD`. It uses `await import(pathToFileURL(...).href)` and takes `.default || module`,
  which accepts both a CJS `module.exports = fn` and an ESM `export default fn` template. Because
  ESM bindings are read-only, the result is held in a local — the old code reassigned the
  module-level `docsifyTemplate`, which leaked across rebuilds under `--watch`.

**Entry / dispatch** — `index.js` → `cli.js`, which uses `commander` **v15**.

The CLI surface predates commander's subcommand API: `new`, `config`, `list`, `reset`, `site` and
`docs` are **bare words**, not flags. Commander v2 accepted them as dashless `.option('new', …)`
declarations and exposed them as `program.new`, `program.config` and so on; v3+ rejects any flag
without a leading dash, so they are now read as **positional arguments** (`.argument('[commands...]')`)
and matched against the `SUBCOMMANDS` list. This surface is deliberately frozen for compatibility
with existing tooling — notably the `find -name .c4builder -execdir c4builder \;` in the Dockerfile.
Its equivalence to the v2 parser was verified invocation by invocation, including options before or
after the word and several words at once (`c4builder new config` sets both, as it always did).

`parseArgs` in `cli.js` is the **only** place that touches commander. It returns a plain
`flags` object (`{ new, config, list, reset, site, docs, watch, port }`), and that is what gets
passed to `cli.collect.js` and `cli.site.js` — they used to receive the commander instance itself.
Keep it that way: a future parser swap should not reach past `parseArgs`.

Two ordering rules in the dispatch chain are easy to break and are not obvious from the flag names:

- `c4builder site` runs a **full build and then serves**; it is not a serve-only command.
- `c4builder config` runs the wizard and then **returns without building** (`if (!flags.config)`).

`-p, --port` uses an explicit `(value) => parseInt(value, 10)` coercion. Commander hands a coercion
function `(value, previous)`, so a bare `parseInt` would use the previous value as the radix if the
option were repeated.

**Configuration** — per-project state lives in a `.c4builder` JSON file in the *user's* cwd, managed
by `configstore`. Keys are stored camelCase (`diagramFormat`) and read through `getOptions(conf)`
in `cli.js`, which maps them to an UPPER_SNAKE options object (`DIAGRAM_FORMAT`) passed everywhere
else. **Adding a config option means editing four places**: the `getOptions` map (`cli.js`), the
inquirer wizard (`cli.collect.js`), the display (`cli.list.js`), and the help text (`cli.help.js`).

Diagram rendering is always local, using the bundled PlantUML jar — there is no remote-server
option (there used to be: a `GENERATE_LOCAL_IMAGES` toggle and a `PLANTUML_SERVER_URL` config, plus
`plantUmlServerUrl()` in `utils.js`, were removed so nothing is ever sent off-machine). Java and
Graphviz are therefore an unconditional requirement, not something gated by `PLANTUML_VERSION`.

`hasRun` is the flag that suppresses the wizard on subsequent runs; `checksums` is written by the
build, not the wizard. The stray `.c4builder` in this repo root is a side effect of running the CLI
here — it is not project config and should not be committed.

The wizard still uses **inquirer's legacy object API** (`inquirer.prompt({ type, name, message,
default, choices, validate })`), which survives in v14 alongside the newer `@inquirer/prompts`
style. Two v10+ rules constrain it:

- The prompt type is **`select`**, not `list` — `list` was renamed and now throws
  `UnknownPromptTypeError`. Valid types are checkbox, confirm, editor, expand, input, number,
  password, rawlist, search, select.
- A `validate` function must **return** its error message. Older inquirer caught a `throw` and
  displayed it; v10+ lets the rejection escape and kills the process with an unhandled rejection.
  This bit both the "folder is not empty" check in `cli.new.js` and the root-folder check in
  `cli.collect.js`, where a missing directory used to be reported by letting `fs.statSync` throw.

**Build pipeline** (`build.js`, `build(options, conf)`):

1. `generateTree()` recursively reads `ROOT_FOLDER` into a flat array of items
   (`{dir, name, level, parent, mdFiles, pumlFiles, descendants}`), mirrors the directory structure
   into `DIST_FOLDER`, and copies non-md/puml files across. Each `.puml` file is split by
   `splitPumlBlocks()` into one `item.pumlFiles` entry per `@start.../@end...` block it contains —
   see "Diagram rendering" below.
2. `generateImages()` renders every diagram (unconditional, always local) — see below.
3. Five independent generators consume the same tree: `generateMD`, `generateWebMD`,
   `generateCompleteMD`, `generateCompletePDF`, `generatePDF`.

Every generator delegates to `compileDocument(md, item, options, getDiagram)`. The shared logic —
inline `![x](y.puml)` substitution, appending un-referenced diagrams, `DIAGRAMS_ON_TOP` ordering —
lives there; each generator supplies only its own `getDiagram` callback, which decides between a
plain image reference, a base64 data URI (`EMBED_DIAGRAM`), or a plain link
(`INCLUDE_LINK_TO_DIAGRAM`). **A change to diagram handling usually has to be made in all five
callbacks** — they are near-duplicates that differ subtly in relative-path construction. All five,
plus `generateImages()`, build a diagram's output filename via the shared `diagramBaseName()`
helper in `build.js` rather than `path.parse(pumlFile.dir).name` directly, so that a multi-block
file's index/slug suffix (see below) only has to be computed in one place.

### Invariants worth knowing

- `DIST_FOLDER` is wiped at the start of every build, first renamed to `<dist>_bk` and used as an
  image cache: `.puml` SHA-256 checksums stored in config are compared, unchanged diagrams are
  copied back rather than re-rendered, and `_bk` is removed at the end.
- Files and folders whose name starts with `_` are excluded from the tree (they are still copied as
  "other files" unless `EXCLUDE_OTHER_FILES`).
- Output filenames are fixed constants in `getOptions`: `README.md` for markdown output, `HOME.md`
  for the website.
- `@startditaa` diagrams are force-rendered as PNG regardless of `DIAGRAM_FORMAT` (default `svg`).
- Docsify site output is `index.html` (from `docsify.template.js`, overridable via
  `DOCSIFY_TEMPLATE`), a manually-built `_sidebar.md`, and an empty `.nojekyll` for GitHub Pages.

### Docsify

The generated site targets **docsify v5**, loaded from `cdn.jsdelivr.net/npm/docsify@5/dist/`. Note
that docsify@5 also ships a `lib/` directory containing a v4.13.1 compatibility build — an unpinned
`docsify/lib/...` URL silently serves v4 code, which is what this project used to do. Always use
`dist/` and keep the `@5` pin.

v5 does not bundle its theme: `themes/core.min.css` must be linked, and any add-on
(`themes/addons/vue.min.css`) must come *after* it. `WEB_THEME` holds only the optional add-on and
may be empty. Because it is persisted per project in `.c4builder`, `migrateWebTheme` in `cli.js`
rewrites recognised v4 `lib/themes/*` URLs on load; the v4→v5 mapping is `DOCSIFY_V5_THEME_ADDONS`
in `utils.js` (buble/pure have no v5 equivalent and fall back to core only).

### Diagram rendering

A `.puml` file may contain multiple `@start.../@end...` blocks; each is an independent diagram, not
a single multi-page image. `splitPumlBlocks()` (`build.js`) splits a file's content on every
`@start<kind>` line during `generateTree()`, so `item.pumlFiles` holds one entry per block
(`{dir, content, isDitaa, blockIndex, blockCount, blockName}`) rather than one per file. `isDitaa`
is tested per block, not per file, since a mixed file is technically possible. A single-block file
still produces exactly one entry (`blockCount: 1`), so its behavior is unchanged.

`diagramBaseName(pumlFile)` (`build.js`) turns one entry into an output basename: for
`blockCount <= 1` it's the plain `path.parse(pumlFile.dir).name`, same as always; for a multi-block
file it's `<name>-<zero-padded index>[-<slug of blockName>]`, e.g. `sequence-01-login-flow.svg` —
`blockName` comes from PlantUML's own `@startuml <name>` convention (whatever follows the
`@start<kind>` keyword on that line) and is dropped if the block didn't set one.

`generateImages()` renders through `plantuml-pipe`, which keeps one `java` process alive and streams
many diagrams through PlantUML's `-pipe` mode. JVM startup dominates rendering cost, so this is worth
several times the wall-clock on real projects — but it constrains how the work can be grouped:

- **One process per `(directory, format)` pair, never fewer.** PlantUML's include path is fixed for
  the life of the process, and relative `!include`s resolve against it *in path order*, not against
  the file being rendered. The path does accept a list, so a single process for the whole tree is
  technically possible — and would silently let one folder's `shared.puml` shadow another's. Ditaa
  diagrams force `png` while everything else uses `DIAGRAM_FORMAT`, hence format in the key too.
- **Output chunks map 1:1 to jobs.** Because `splitPumlBlocks()` already guarantees each job's
  `content` is exactly one block, `renderBatch()` no longer needs to count or accumulate chunks (it
  used to, before splitting existed, and got the count-but-still-one-file-per-source-file case
  wrong — multiple diagrams in one file landed in a single, corrupted output file) — each `data`
  event from `puml.out` writes directly to `jobs[index]` and advances.
- Chunks arrive as Buffers for `png` and strings for text formats (`plantuml-pipe` swaps splitters),
  so they are normalised to Buffers before writing — do not add an encoding.

Diagrams are fed from the content already read into the tree, not re-read from disk. Cache hits are
resolved before batching, so unchanged diagrams never reach a java process at all — and since each
block is checksummed independently, editing one block of a multi-block file only re-renders that
block, not its siblings.

### PlantUML versions

`plantumlVersions` in `utils.js` is the single registry: `{version, jar, isLatest, c4Ref?}`. The jars
live in `vendor/`. Adding a version means dropping the jar in `vendor/` and adding an entry; exactly
one entry carries `isLatest: true`, which is what the `latest` choice resolves to.

`c4Ref` is separate from the jar version and easy to get wrong: `cli.new.js` substitutes it for
`{{plantumlVersion}}` in the template's `.puml` files, where it becomes the git ref in
`!include https://raw.githubusercontent.com/adrianvlupu/C4-PlantUML/<ref>/...`. That fork only
publishes branches for old releases (newest is `1.2021.12`) plus `latest`, so a jar version used
directly as the ref produces a 404 include. `c4PlantumlRef()` therefore falls back to `latest`
unless an entry sets `c4Ref` explicitly. `isLatest` also gates
whether "generate diagram images locally" is offered — non-latest versions force local generation on,
because the public PlantUML server only understands current syntax. `generateImages()` resolves the
selected entry to `vendor/<jar>` and hands that path to `plantuml-pipe`.

### Project template

`template/` is copied by `cli.new.js` into a new project directory, with `{{plantumlVersion}}`
substituted in `.puml` files and in `vendor/C4-PlantUML/C4.code-snippets` (written to the new
project's `.vscode/`). `template/docs` and `template/.c4builder` are gitignored — they are build
artifacts from testing the template.
