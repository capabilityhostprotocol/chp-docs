// Syncs accuracy-critical reference content from chp-core into the docs site.
// Run automatically on predev / prebuild. Generated files land in
// content/docs/reference/ as .md (so prose is treated as plain markdown).
//
// Hybrid model: this script owns the *reference* (spec, schemas, registry);
// narrative guides are authored by hand as .mdx elsewhere in content/docs.

import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const CORE = resolve(SCRIPT_DIR, '../../chp-core');
const OUT = resolve(SCRIPT_DIR, '../content/docs/reference');

const log = (m) => console.log(`[sync-content] ${m}`);

// Deploy-safety: on Vercel (or any standalone build) chp-core is not a sibling
// directory. The generated reference content is committed to this repo, so we
// simply keep it and skip the refresh when chp-core is unavailable.
if (!existsSync(CORE)) {
  log(`chp-core not found at ${CORE} — keeping committed content, skipping sync.`);
  process.exit(0);
}

mkdirSync(OUT, { recursive: true });

// Escape MDX-breaking tokens in prose, leaving fenced code blocks untouched.
function sanitizeProse(md) {
  const lines = md.split('\n');
  let inFence = false;
  return lines
    .map((line) => {
      if (/^\s*```/.test(line)) {
        inFence = !inFence;
        return line;
      }
      if (inFence) return line;
      // Leave inline `code` spans alone; escape the rest.
      return line
        .split(/(`[^`]*`)/g)
        .map((seg) =>
          seg.startsWith('`')
            ? seg
            : seg
                // keep autolinks like <https://…>, escape other stray < and {
                .replace(/<(?!https?:\/\/)/g, '&lt;')
                .replace(/\{/g, '&#123;'),
        )
        .join('');
    })
    .join('\n');
}

function frontmatter(title, description) {
  const esc = (s) => String(s).replace(/"/g, '\\"');
  return `---\ntitle: "${esc(title)}"\ndescription: "${esc(description)}"\n---\n\n`;
}

function stripLeadingH1(md) {
  return md.replace(/^\s*#\s+.*\n/, '');
}

function deriveTitle(md, fallback) {
  const m = md.match(/^\s*#\s+(.+?)\s*$/m);
  return m ? m[1].trim() : fallback;
}

// Sync a narrative markdown file from chp-core/docs into a docs section as .md.
function syncGuide(srcRel, outDirAbs, outName, description) {
  const raw = readFileSync(join(CORE, srcRel), 'utf8');
  const title = deriveTitle(raw, outName);
  const body = sanitizeProse(stripLeadingH1(raw));
  mkdirSync(outDirAbs, { recursive: true });
  writeFileSync(
    join(outDirAbs, `${outName}.md`),
    frontmatter(title, description) +
      `> Synced from \`chp-core/${srcRel}\`.\n\n` +
      body,
  );
  return title;
}

let generated = 0;

// 1) Spec ----------------------------------------------------------------
try {
  const specPath = join(CORE, 'spec', 'chp-v0.1.md');
  const raw = readFileSync(specPath, 'utf8');
  const body = sanitizeProse(stripLeadingH1(raw));
  const out =
    frontmatter(
      'Protocol specification (v0.1)',
      'The normative CHP specification, synced verbatim from chp-core.',
    ) +
    '> Synced from `chp-core/spec/chp-v0.1.md`. The repository copy is authoritative.\n\n' +
    body;
  writeFileSync(join(OUT, 'spec.md'), out);
  generated++;
  log('wrote reference/spec.md');
} catch (e) {
  log(`skip spec: ${e.message}`);
}

// 2) Schemas (index table — canonical JSON stays in the repo) ------------
try {
  const dir = join(CORE, 'schemas');
  const repoBase =
    'https://github.com/capabilityhostprotocol/chp-core/blob/main/schemas';
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort();
  const rows = [];
  for (const f of files) {
    let schema;
    try {
      schema = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    } catch {
      continue;
    }
    const title = schema.title || f.replace(/\.schema\.json$|\.json$/, '');
    const desc = (schema.description || '')
      .replace(/\|/g, '\\|')
      .replace(/\s*\n\s*/g, ' ')
      .trim();
    rows.push(`| [\`${f}\`](${repoBase}/${f}) | ${title} | ${desc} |`);
  }
  const out =
    frontmatter(
      'Schema reference',
      'JSON Schemas for every CHP protocol object, synced from chp-core/schemas.',
    ) +
    `> ${files.length} schemas. Canonical JSON lives in \`chp-core/schemas/\` — each row links to the source.\n\n` +
    '| Schema | Title | Description |\n| --- | --- | --- |\n' +
    rows.join('\n') +
    '\n';
  writeFileSync(join(OUT, 'schemas.md'), out);
  generated++;
  log(`wrote reference/schemas.md (${files.length} schemas, index)`);
} catch (e) {
  log(`skip schemas: ${e.message}`);
}

// 3) Adapter registry ----------------------------------------------------
try {
  const reg = JSON.parse(
    readFileSync(join(CORE, 'registry', 'adapters.json'), 'utf8'),
  );
  // Flatten any array-valued groups into rows.
  const rows = [];
  const pushEntry = (group, e) => {
    if (!e || typeof e !== 'object') return;
    rows.push({
      group,
      id: e.id || e.pypi || e.name || '',
      category: e.category || '',
      status: e.status || e.tier || '',
      description: (e.description || '').replace(/\|/g, '\\|'),
    });
  };
  for (const [k, v] of Object.entries(reg)) {
    if (Array.isArray(v)) v.forEach((e) => pushEntry(k, e));
  }
  let body;
  if (rows.length) {
    body =
      '| Adapter | Group | Category | Status | Description |\n' +
      '| --- | --- | --- | --- | --- |\n' +
      rows
        .map(
          (r) =>
            `| \`${r.id}\` | ${r.group} | ${r.category} | ${r.status} | ${r.description} |`,
        )
        .join('\n') +
      '\n';
  } else {
    body = '```json\n' + JSON.stringify(reg, null, 2) + '\n```\n';
  }
  const out =
    frontmatter(
      'Adapter registry',
      'The catalog of CHP capability adapters, synced from chp-core/registry.',
    ) +
    `> ${rows.length} adapters, synced from \`chp-core/registry/adapters.json\`.\n\n` +
    body;
  writeFileSync(join(OUT, 'adapters.md'), out);
  generated++;
  log(`wrote reference/adapters.md (${rows.length} adapters)`);
} catch (e) {
  log(`skip adapters: ${e.message}`);
}

// 3.5) Guides + comparisons (synced narrative from chp-core/docs) --------
const GUIDES = resolve(SCRIPT_DIR, '../content/docs/guides');
const COMPARE = resolve(SCRIPT_DIR, '../content/docs/compare');

try {
  const items = [
    ['docs/quickstart.md', 'python-host', 'Run a local CHP host in Python: register, invoke, replay.'],
    ['docs/adopter-quickstart.md', 'adopt', 'Adopt CHP in about ten minutes — including the Claude Code path.'],
    ['docs/adapter-authoring.md', 'adapter-authoring', 'Build a CHP capability adapter that any host auto-discovers.'],
    ['docs/synology-onboarding.md', 'deployment', 'Deploy a CHP host on a Synology NAS or edge box.'],
    ['docs/agentic-mesh.md', 'mesh', 'Stitch hosts into one correlated trace across an edge mesh.'],
  ];
  const pages = [];
  for (const [src, name, desc] of items) {
    try {
      syncGuide(src, GUIDES, name, desc);
      pages.push(name);
    } catch (e) {
      log(`skip guide ${name}: ${e.message}`);
    }
  }
  writeFileSync(
    join(GUIDES, 'meta.json'),
    JSON.stringify({ title: 'Guides', pages }, null, 2) + '\n',
  );
  generated++;
  log(`wrote guides/ (${pages.length} pages)`);
} catch (e) {
  log(`skip guides: ${e.message}`);
}

try {
  const items = [
    ['docs/comparisons/chp-vs-mcp.md', 'chp-vs-mcp', 'How CHP relates to the Model Context Protocol.'],
    ['docs/comparisons/chp-and-opentelemetry.md', 'chp-and-opentelemetry', 'How CHP relates to OpenTelemetry.'],
    ['docs/comparisons/landscape.md', 'landscape', 'Where CHP sits among adjacent tools.'],
  ];
  const pages = [];
  for (const [src, name, desc] of items) {
    try {
      syncGuide(src, COMPARE, name, desc);
      pages.push(name);
    } catch (e) {
      log(`skip ${name}: ${e.message}`);
    }
  }
  writeFileSync(
    join(COMPARE, 'meta.json'),
    JSON.stringify({ title: 'Compare', pages }, null, 2) + '\n',
  );
  generated++;
  log(`wrote compare/ (${pages.length} pages)`);
} catch (e) {
  log(`skip compare: ${e.message}`);
}

// 3.7) Reference docs + roadmap (synced narrative) ----------------------
for (const [src, name, desc] of [
  ['docs/wire-protocol.md', 'wire-protocol', 'The CHP wire format and message framing.'],
  ['docs/transports/README.md', 'transports', 'Transport bindings for CHP (local and HTTP).'],
  ['docs/security/threat-model-v0.1.md', 'security', 'The v0.1 threat model and security posture.'],
]) {
  try {
    syncGuide(src, OUT, name, desc);
    generated++;
    log(`wrote reference/${name}.md`);
  } catch (e) {
    log(`skip reference ${name}: ${e.message}`);
  }
}

try {
  syncGuide(
    'docs/roadmap.md',
    resolve(SCRIPT_DIR, '../content/docs'),
    'roadmap',
    'Where CHP is going.',
  );
  generated++;
  log('wrote roadmap.md');
} catch (e) {
  log(`skip roadmap: ${e.message}`);
}

// 4) Reference section nav ----------------------------------------------
writeFileSync(
  join(OUT, 'meta.json'),
  JSON.stringify(
    {
      title: 'Reference',
      pages: ['spec', 'schemas', 'python-sdk', 'cli', 'wire-protocol', 'transports', 'adapters', 'security'],
    },
    null,
    2,
  ) + '\n',
);

if (!existsSync(CORE)) {
  log(`WARNING: chp-core not found at ${CORE}`);
}
log(`done — ${generated} reference page(s) generated`);
