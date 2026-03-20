import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { initializeRepoToolSession, normalizeRepoRelativePath } from '../src/codebase/tools.js';

let tempDir;
let repoTools;

beforeAll(async () => {
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dev-team-sim-tools-'));
  await fs.writeFile(path.join(tempDir, 'README.md'), '# Temp Repo\n');
  await fs.mkdir(path.join(tempDir, 'src'), { recursive: true });
  await fs.writeFile(
    path.join(tempDir, 'src', 'auth.js'),
    'export function requireAuth(token) {\n  return token === "ok";\n}\n'
  );
  await fs.writeFile(
    path.join(tempDir, 'src', 'server.js'),
    'import { requireAuth } from "./auth.js";\nconsole.log(requireAuth("ok"));\n'
  );

  const session = await initializeRepoToolSession(tempDir);
  repoTools = session.repoTools;
});

afterAll(async () => {
  await repoTools?.close();
  await fs.rm(tempDir, { recursive: true, force: true });
});

describe('normalizeRepoRelativePath', () => {
  it('normalizes paths inside the repo', () => {
    expect(normalizeRepoRelativePath('/tmp/example', '/tmp/example/src/index.js')).toBe('src/index.js');
    expect(normalizeRepoRelativePath('/tmp/example', './src/index.js')).toBe('src/index.js');
  });

  it('rejects path traversal outside the repo', () => {
    expect(() => normalizeRepoRelativePath('/tmp/example', '../outside.txt')).toThrow(
      'within the loaded repository'
    );
  });
});

describe('RepoToolSession', () => {
  it('exposes the agent tool catalog', () => {
    const names = repoTools.getAgentToolDefinitions().map((tool) => tool.name);
    expect(names).toEqual([
      'repo_list_dir',
      'repo_find_paths',
      'repo_read_file',
      'repo_read_many',
      'repo_search_code',
    ]);
  });

  it('lists directories through the MCP filesystem server', async () => {
    const result = await repoTools.executeAnthropicTool('repo_list_dir', { path: '.' });
    expect(result.content).toContain('[DIR] src');
    expect(result.content).toContain('[FILE] README.md');
  });

  it('reads a file on demand', async () => {
    const result = await repoTools.executeAnthropicTool('repo_read_file', { path: 'src/auth.js' });
    expect(result.content).toContain('requireAuth');
  });

  it('searches repo-relative paths by glob', async () => {
    const result = await repoTools.executeAnthropicTool('repo_find_paths', {
      path: '.',
      pattern: '**/*.js',
    });
    expect(result.content).toContain('src/auth.js');
    expect(result.content).toContain('src/server.js');
  });

  it('searches file contents with ripgrep', async () => {
    const result = await repoTools.executeAnthropicTool('repo_search_code', {
      query: 'requireAuth',
      path: '.',
    });
    expect(result.content).toContain('src/auth.js');
    expect(result.content).toContain('src/server.js');
  });

  it('rejects tool access outside the repo', async () => {
    await expect(
      repoTools.executeAnthropicTool('repo_read_file', { path: '../nope.txt' })
    ).rejects.toThrow('within the loaded repository');
  });
});
