/**
 * Codebase analyzer — walks a local repository and builds an LLM-ready context string.
 *
 * This is a modular component: in Phase 1 it pre-loads key files.
 * Future iterations can add RAG/embeddings without changing the interface.
 *
 * Interface: analyzeRepository(repoPath) → { summary, treeString, keyFiles, entries, repoPath }
 */

import fs from 'fs/promises';
import path from 'path';

// Directories to always skip
const IGNORE_DIRS = new Set([
  '.git', 'node_modules', '.next', 'dist', 'build', 'out', '__pycache__',
  '.venv', 'venv', '.cache', 'coverage', '.nyc_output', 'tmp', '.tmp',
  'vendor', 'target', '.gradle', '.m2',
]);

// Files to always skip (binary, generated, etc.)
const IGNORE_PATTERNS = [
  /\.min\.(js|css)$/, /\.map$/, /\.lock$/, /package-lock\.json$/,
  /yarn\.lock$/, /pnpm-lock\.yaml$/, /\.ico$/, /\.png$/, /\.jpg$/,
  /\.jpeg$/, /\.gif$/, /\.svg$/, /\.woff/, /\.ttf$/, /\.eot$/,
];

// Files to prioritize for context inclusion
const PRIORITY_FILES = [
  'README.md', 'README', 'readme.md',
  'package.json', 'go.mod', 'Gemfile', 'requirements.txt',
  'pyproject.toml', 'mix.exs', 'Cargo.toml', 'pom.xml', 'build.gradle',
  'docker-compose.yml', 'docker-compose.yaml', 'Dockerfile',
  '.env.example', '.env.sample',
];

// Entry-point file names to look for
const ENTRY_POINTS = [
  'index.js', 'main.js', 'app.js', 'server.js',
  'index.ts', 'main.ts', 'app.ts', 'server.ts',
  'main.py', 'app.py', '__main__.py',
  'main.go', 'cmd/main.go',
];

const MAX_FILE_BYTES = 80 * 1024;    // 80KB per file
const MAX_CONTEXT_CHARS = 120_000;   // ~40K tokens budget for codebase context
const MAX_TREE_DEPTH = 5;

/**
 * Walk a directory tree recursively, returning a flat list of entries.
 */
async function walkDir(dirPath, rootPath, depth = 0) {
  if (depth > MAX_TREE_DEPTH) return [];
  const results = [];

  let items;
  try {
    items = await fs.readdir(dirPath, { withFileTypes: true });
  } catch {
    return results; // Permission error or broken symlink
  }

  for (const item of items) {
    if (item.name.startsWith('.') && item.name !== '.env.example' && item.name !== '.env.sample') continue;
    if (IGNORE_DIRS.has(item.name)) continue;
    if (IGNORE_PATTERNS.some((p) => p.test(item.name))) continue;

    const fullPath = path.join(dirPath, item.name);
    const relativePath = path.relative(rootPath, fullPath);

    if (item.isDirectory()) {
      results.push({ type: 'dir', name: item.name, path: fullPath, relativePath, depth });
      const children = await walkDir(fullPath, rootPath, depth + 1);
      results.push(...children);
    } else if (item.isFile()) {
      results.push({ type: 'file', name: item.name, path: fullPath, relativePath, depth });
    }
  }

  return results;
}

/**
 * Build an ASCII file tree string from the entry list.
 */
function buildTreeString(entries, repoName) {
  const lines = [`${repoName}/`];
  const sorted = [...entries].sort((a, b) => a.relativePath.localeCompare(b.relativePath));

  for (const entry of sorted) {
    const indent = '  '.repeat(entry.depth);
    const icon = entry.type === 'dir' ? '📁' : '📄';
    lines.push(`${indent}${icon} ${entry.name}${entry.type === 'dir' ? '/' : ''}`);
  }

  return lines.join('\n');
}

/**
 * Read a file, returning its content or a truncation notice.
 */
async function readFile(filePath) {
  try {
    const stat = await fs.stat(filePath);
    if (stat.size > MAX_FILE_BYTES) {
      return `[File truncated: ${(stat.size / 1024).toFixed(1)} KB — too large to include in full]`;
    }
    return await fs.readFile(filePath, 'utf-8');
  } catch {
    return null;
  }
}

/**
 * Detect code language for markdown code fences.
 */
function detectLanguage(filename) {
  const ext = path.extname(filename).slice(1).toLowerCase();
  const map = {
    js: 'javascript', ts: 'typescript', jsx: 'jsx', tsx: 'tsx',
    py: 'python', rb: 'ruby', go: 'go', rs: 'rust', java: 'java',
    json: 'json', yaml: 'yaml', yml: 'yaml', toml: 'toml',
    md: 'markdown', sh: 'bash', dockerfile: 'dockerfile',
    ex: 'elixir', exs: 'elixir', gradle: 'groovy',
  };
  if (filename.toLowerCase() === 'dockerfile') return 'dockerfile';
  return map[ext] ?? ext ?? 'text';
}

/**
 * Main entry point: analyze a repository and return context.
 */
export async function analyzeRepository(repoPath) {
  const resolved = path.resolve(repoPath);

  let stat;
  try {
    stat = await fs.stat(resolved);
  } catch {
    throw new Error(`Repository path not found: ${repoPath}`);
  }
  if (!stat.isDirectory()) {
    throw new Error(`Path is not a directory: ${repoPath}`);
  }

  const repoName = path.basename(resolved);
  const entries = await walkDir(resolved, resolved, 0);
  const fileEntries = entries.filter((e) => e.type === 'file');

  // Build file tree
  const treeString = buildTreeString(entries, repoName);

  // Collect files to include in context
  const keyFileContents = {};
  let totalChars = treeString.length;

  // Priority 1: manifest and config files in the root
  for (const pf of PRIORITY_FILES) {
    const entry = fileEntries.find((e) => e.name === pf && e.depth === 0);
    if (!entry) continue;
    const content = await readFile(entry.path);
    if (content && totalChars + content.length < MAX_CONTEXT_CHARS) {
      keyFileContents[entry.relativePath] = content;
      totalChars += content.length;
    }
  }

  // Priority 2: entry-point files (any depth)
  for (const ep of ENTRY_POINTS) {
    const entry = fileEntries.find((e) => e.name === ep);
    if (!entry || keyFileContents[entry.relativePath]) continue;
    const content = await readFile(entry.path);
    if (content && totalChars + content.length < MAX_CONTEXT_CHARS) {
      keyFileContents[entry.relativePath] = content;
      totalChars += content.length;
    }
  }

  // Priority 3: remaining small source files (up to budget)
  const remaining = fileEntries
    .filter((e) => !keyFileContents[e.relativePath])
    .filter((e) => /\.(js|ts|jsx|tsx|py|rb|go|rs|java|ex|exs)$/.test(e.name))
    .sort((a, b) => a.depth - b.depth); // shallower files first

  for (const entry of remaining) {
    if (totalChars >= MAX_CONTEXT_CHARS) break;
    const content = await readFile(entry.path);
    if (content && totalChars + content.length < MAX_CONTEXT_CHARS) {
      keyFileContents[entry.relativePath] = content;
      totalChars += content.length;
    }
  }

  const summary = buildSummary(repoName, resolved, treeString, keyFileContents, entries);

  return {
    summary,
    treeString,
    keyFiles: keyFileContents,
    entries,
    repoPath: resolved,
    repoName,
  };
}

function buildSummary(repoName, repoPath, treeString, keyFiles, entries) {
  const fileCount = entries.filter((e) => e.type === 'file').length;
  const dirCount = entries.filter((e) => e.type === 'dir').length;

  let out = `# Repository: ${repoName}\n`;
  out += `**Path:** ${repoPath}\n`;
  out += `**Files:** ${fileCount} files across ${dirCount} directories\n\n`;
  out += `## File Tree\n\`\`\`\n${treeString}\n\`\`\`\n\n`;

  for (const [filePath, content] of Object.entries(keyFiles)) {
    const lang = detectLanguage(path.basename(filePath));
    out += `## ${filePath}\n\`\`\`${lang}\n${content}\n\`\`\`\n\n`;
  }

  return out;
}

/**
 * Read a specific file from within a repository (path-traversal safe).
 * Returns the file content or null if not readable.
 */
export async function readRepoFile(repoPath, relativePath) {
  const resolved = path.resolve(repoPath, relativePath);
  const repoResolved = path.resolve(repoPath);

  if (!resolved.startsWith(repoResolved + path.sep) && resolved !== repoResolved) {
    throw new Error('Path traversal detected');
  }

  return readFile(resolved);
}
