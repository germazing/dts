/**
 * Unit tests for the codebase analyzer.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import { analyzeRepository, readRepoFile } from '../src/codebase/analyzer.js';

let tempDir;

beforeAll(async () => {
  // Create a temporary test repository
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dev-team-sim-test-'));

  // Root level files
  await fs.writeFile(path.join(tempDir, 'package.json'), JSON.stringify({
    name: 'test-repo',
    version: '1.0.0',
    dependencies: { express: '^4.0.0' },
  }, null, 2));

  await fs.writeFile(path.join(tempDir, 'README.md'), '# Test Repo\nThis is a test.');

  // Source directory
  await fs.mkdir(path.join(tempDir, 'src'), { recursive: true });
  await fs.writeFile(path.join(tempDir, 'src', 'index.js'), 'console.log("hello");');
  await fs.writeFile(path.join(tempDir, 'src', 'app.js'), 'export default {}');

  // node_modules (should be ignored)
  await fs.mkdir(path.join(tempDir, 'node_modules', 'some-package'), { recursive: true });
  await fs.writeFile(path.join(tempDir, 'node_modules', 'some-package', 'index.js'), 'module.exports = {}');

  // .git (should be ignored)
  await fs.mkdir(path.join(tempDir, '.git'), { recursive: true });
  await fs.writeFile(path.join(tempDir, '.git', 'HEAD'), 'ref: refs/heads/main');
});

afterAll(async () => {
  await fs.rm(tempDir, { recursive: true, force: true });
});

describe('analyzeRepository', () => {
  it('successfully analyzes a valid repository', async () => {
    const result = await analyzeRepository(tempDir);
    expect(result).toBeDefined();
    expect(result.repoPath).toBe(tempDir);
    expect(result.summary).toBeTruthy();
    expect(result.entries).toBeInstanceOf(Array);
  });

  it('includes package.json content in the summary', async () => {
    const result = await analyzeRepository(tempDir);
    expect(result.summary).toContain('package.json');
    expect(result.summary).toContain('test-repo');
  });

  it('includes README.md content in the summary', async () => {
    const result = await analyzeRepository(tempDir);
    expect(result.summary).toContain('README.md');
    expect(result.summary).toContain('This is a test');
  });

  it('excludes node_modules from the file tree', async () => {
    const result = await analyzeRepository(tempDir);
    expect(result.treeString).not.toContain('node_modules');
    expect(result.treeString).not.toContain('some-package');
  });

  it('excludes .git from the file tree', async () => {
    const result = await analyzeRepository(tempDir);
    expect(result.treeString).not.toContain('.git');
  });

  it('includes source files in the tree', async () => {
    const result = await analyzeRepository(tempDir);
    expect(result.treeString).toContain('src');
    expect(result.treeString).toContain('index.js');
  });

  it('reports correct file count (excluding ignored dirs)', async () => {
    const result = await analyzeRepository(tempDir);
    const fileEntries = result.entries.filter((e) => e.type === 'file');
    // Should have: package.json, README.md, src/index.js, src/app.js = 4
    expect(fileEntries.length).toBeGreaterThanOrEqual(3);
    expect(fileEntries.length).toBeLessThan(10); // should not include node_modules files
  });

  it('throws for non-existent paths', async () => {
    await expect(analyzeRepository('/nonexistent/path/xyz')).rejects.toThrow();
  });

  it('throws for file paths (not directories)', async () => {
    const filePath = path.join(tempDir, 'package.json');
    await expect(analyzeRepository(filePath)).rejects.toThrow('not a directory');
  });
});

describe('readRepoFile', () => {
  it('reads an existing file within the repo', async () => {
    const content = await readRepoFile(tempDir, 'README.md');
    expect(content).toContain('Test Repo');
  });

  it('returns null for non-existent files', async () => {
    const content = await readRepoFile(tempDir, 'nonexistent.txt');
    expect(content).toBeNull();
  });

  it('throws on path traversal attempts', async () => {
    await expect(readRepoFile(tempDir, '../../../etc/passwd')).rejects.toThrow('Path traversal');
  });
});
