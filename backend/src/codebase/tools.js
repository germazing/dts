import fs from 'fs/promises';
import path from 'path';
import { promisify } from 'util';
import { execFile } from 'child_process';
import { createRequire } from 'module';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const require = createRequire(import.meta.url);
const execFileAsync = promisify(execFile);
const FILESYSTEM_SERVER_ENTRY = require.resolve('@modelcontextprotocol/server-filesystem/dist/index.js');

const MAX_TOOL_OUTPUT_CHARS = 12_000;
const MAX_READ_MANY_FILES = 8;
const MAX_SEARCH_RESULTS = 20;
const MAX_SEARCH_LINE_CHARS = 220;
const REQUIRED_MCP_TOOLS = [
  'list_directory',
  'search_files',
  'read_text_file',
  'read_multiple_files',
];

function truncateText(text, maxChars = MAX_TOOL_OUTPUT_CHARS) {
  if (typeof text !== 'string') return '';
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}\n\n[truncated to ${maxChars} characters]`;
}

function shortenLine(text, maxChars = MAX_SEARCH_LINE_CHARS) {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}...`;
}

function toPositiveInt(value, fallback, max) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(parsed, max);
}

export function normalizeRepoRelativePath(repoPath, requestedPath = '.') {
  const resolvedRepoPath = path.resolve(repoPath);
  const candidate = requestedPath?.trim() ? requestedPath.trim() : '.';
  const resolvedPath = path.resolve(resolvedRepoPath, candidate);

  if (
    resolvedPath !== resolvedRepoPath &&
    !resolvedPath.startsWith(`${resolvedRepoPath}${path.sep}`)
  ) {
    throw new Error(`Path must stay within the loaded repository: ${candidate}`);
  }

  return path.relative(resolvedRepoPath, resolvedPath) || '.';
}

function mcpResultToText(result) {
  const textBlocks = result?.content
    ?.filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('\n\n')
    .trim();

  if (textBlocks) return textBlocks;

  if (typeof result?.structuredContent?.content === 'string') {
    return result.structuredContent.content;
  }

  return JSON.stringify(result?.structuredContent ?? result ?? {}, null, 2);
}

export function formatRipgrepOutput(stdout, maxResults = MAX_SEARCH_RESULTS) {
  const matches = [];
  const lines = stdout.split('\n').filter(Boolean);

  for (const line of lines) {
    let parsed;
    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }

    if (parsed.type !== 'match') continue;

    const filePath = parsed.data?.path?.text ?? 'unknown';
    const lineNumber = parsed.data?.line_number ?? '?';
    const content = shortenLine((parsed.data?.lines?.text ?? '').trim());
    matches.push(`${filePath}:${lineNumber}: ${content}`);

    if (matches.length >= maxResults) break;
  }

  if (matches.length === 0) {
    return 'No matches found.';
  }

  return matches.join('\n');
}

export class RepoToolSession {
  constructor(repoPath) {
    this.repoPath = path.resolve(repoPath);
    this.repoName = path.basename(this.repoPath);
    this._client = null;
    this._transport = null;
    this._mcpTools = new Map();
  }

  static async create(repoPath) {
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

    const session = new RepoToolSession(resolved);
    await session.connect();
    return session;
  }

  async connect() {
    this._client = new Client({
      name: 'dev-team-simulator',
      version: '1.0.0',
    });

    this._transport = new StdioClientTransport({
      command: process.execPath,
      args: [FILESYSTEM_SERVER_ENTRY, this.repoPath],
      cwd: this.repoPath,
      stderr: 'pipe',
    });

    await this._client.connect(this._transport);
    const { tools } = await this._client.listTools();
    this._mcpTools = new Map(tools.map((tool) => [tool.name, tool]));

    for (const toolName of REQUIRED_MCP_TOOLS) {
      if (!this._mcpTools.has(toolName)) {
        throw new Error(`Required MCP tool is unavailable: ${toolName}`);
      }
    }
  }

  async close() {
    await this._transport?.close();
    this._transport = null;
    this._client = null;
    this._mcpTools = new Map();
  }

  getAgentToolDefinitions() {
    return [
      {
        name: 'repo_list_dir',
        description: 'List files and directories at a repo-relative path. Use "." for the repository root.',
        input_schema: {
          type: 'object',
          properties: {
            path: {
              type: 'string',
              description: 'Repo-relative directory path. Use "." for the repository root.',
            },
          },
          required: ['path'],
        },
      },
      {
        name: 'repo_find_paths',
        description: 'Find files or directories by glob pattern, such as "**/*.js" or "src/**/auth*".',
        input_schema: {
          type: 'object',
          properties: {
            path: {
              type: 'string',
              description: 'Repo-relative starting directory. Use "." for the repository root.',
            },
            pattern: {
              type: 'string',
              description: 'Glob pattern to match repo-relative paths, for example "**/*.ts".',
            },
            excludePatterns: {
              type: 'array',
              items: { type: 'string' },
              description: 'Optional glob patterns to exclude from the search.',
            },
          },
          required: ['path', 'pattern'],
        },
      },
      {
        name: 'repo_read_file',
        description: 'Read a UTF-8 text file from the repository. You can optionally request only the first or last N lines.',
        input_schema: {
          type: 'object',
          properties: {
            path: {
              type: 'string',
              description: 'Repo-relative file path.',
            },
            head: {
              type: 'integer',
              description: 'Optional: return only the first N lines.',
            },
            tail: {
              type: 'integer',
              description: 'Optional: return only the last N lines.',
            },
          },
          required: ['path'],
        },
      },
      {
        name: 'repo_read_many',
        description: `Read multiple text files in one request. Use this when you want to compare a small set of files. Maximum ${MAX_READ_MANY_FILES} files.`,
        input_schema: {
          type: 'object',
          properties: {
            paths: {
              type: 'array',
              items: { type: 'string' },
              description: 'Repo-relative file paths to read.',
            },
          },
          required: ['paths'],
        },
      },
      {
        name: 'repo_search_code',
        description: `Search file contents with ripgrep syntax. Returns matching file paths, line numbers, and snippets. Maximum ${MAX_SEARCH_RESULTS} matches.`,
        input_schema: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description: 'Text or regex pattern to search for.',
            },
            path: {
              type: 'string',
              description: 'Optional repo-relative starting path. Defaults to ".".',
            },
            glob: {
              type: 'string',
              description: 'Optional ripgrep glob filter such as "*.ts" or "src/**/*.js".',
            },
            maxResults: {
              type: 'integer',
              description: `Optional maximum number of matches to return, up to ${MAX_SEARCH_RESULTS}.`,
            },
          },
          required: ['query'],
        },
      },
    ];
  }

  describeToolsForPrompt() {
    return [
      `Repository root: ${this.repoPath}`,
      'Available repo analysis tools:',
      '- `repo_list_dir(path)` lists files/directories at a repo-relative path.',
      '- `repo_find_paths(path, pattern, excludePatterns?)` searches repo-relative paths by glob.',
      '- `repo_read_file(path, head?, tail?)` reads a text file; use head/tail for bounded reads.',
      `- \`repo_read_many(paths)\` reads up to ${MAX_READ_MANY_FILES} files in one request.`,
      `- \`repo_search_code(query, path?, glob?, maxResults?)\` searches file contents and returns up to ${MAX_SEARCH_RESULTS} matching snippets.`,
      'Use repo-relative paths like `.` or `src/server.js`.',
      'Do not make code-specific claims until you have used tools to verify them.',
    ].join('\n');
  }

  async executeAnthropicTool(toolName, input = {}, signal) {
    switch (toolName) {
      case 'repo_list_dir':
        return this._callMcpTool('list_directory', {
          path: normalizeRepoRelativePath(this.repoPath, input.path ?? '.'),
        }, `listed ${input.path ?? '.'}`, signal);

      case 'repo_find_paths':
        if (!String(input.pattern ?? '').trim()) {
          throw new Error('repo_find_paths requires a non-empty glob pattern.');
        }

        return this._callMcpTool('search_files', {
          path: normalizeRepoRelativePath(this.repoPath, input.path ?? '.'),
          pattern: String(input.pattern ?? ''),
          excludePatterns: Array.isArray(input.excludePatterns) ? input.excludePatterns : [],
        }, `searched paths in ${input.path ?? '.'} for ${JSON.stringify(input.pattern ?? '')}`, signal);

      case 'repo_read_file': {
        if (!input.path) {
          throw new Error('repo_read_file requires a repo-relative path.');
        }

        const head = input.head == null ? undefined : toPositiveInt(input.head, undefined, 400);
        const tail = input.tail == null ? undefined : toPositiveInt(input.tail, undefined, 400);
        if (head && tail) {
          throw new Error('Use either head or tail, not both, when reading a file.');
        }

        return this._callMcpTool('read_text_file', {
          path: normalizeRepoRelativePath(this.repoPath, input.path),
          ...(head ? { head } : {}),
          ...(tail ? { tail } : {}),
        }, `read ${input.path}${head ? ` (first ${head} lines)` : ''}${tail ? ` (last ${tail} lines)` : ''}`, signal);
      }

      case 'repo_read_many': {
        const rawPaths = Array.isArray(input.paths) ? input.paths : [];
        if (rawPaths.length === 0) {
          throw new Error('repo_read_many requires at least one path.');
        }

        const paths = rawPaths
          .slice(0, MAX_READ_MANY_FILES)
          .map((requestedPath) => normalizeRepoRelativePath(this.repoPath, requestedPath));

        return this._callMcpTool('read_multiple_files', { paths }, `read ${paths.length} file${paths.length === 1 ? '' : 's'}`, signal);
      }

      case 'repo_search_code':
        return this._searchCode(input, signal);

      default:
        throw new Error(`Unknown repo tool: ${toolName}`);
    }
  }

  async _callMcpTool(toolName, args, summary, signal) {
    const result = await this._client.callTool({ name: toolName, arguments: args }, undefined, { signal });
    return {
      content: truncateText(mcpResultToText(result)),
      summary,
      toolName,
    };
  }

  async _searchCode(input, signal) {
    const searchPath = normalizeRepoRelativePath(this.repoPath, input.path ?? '.');
    const query = String(input.query ?? '').trim();
    if (!query) {
      throw new Error('repo_search_code requires a non-empty query.');
    }

    const maxResults = toPositiveInt(input.maxResults, MAX_SEARCH_RESULTS, MAX_SEARCH_RESULTS);
    const args = [
      '--json',
      '--line-number',
      '--color',
      'never',
    ];

    if (input.glob) {
      args.push('-g', String(input.glob));
    }

    args.push(query, searchPath);

    try {
      const { stdout } = await execFileAsync('rg', args, {
        cwd: this.repoPath,
        maxBuffer: 2 * 1024 * 1024,
        signal,
      });

      return {
        content: truncateText(formatRipgrepOutput(stdout, maxResults)),
        summary: `searched code in ${searchPath} for ${JSON.stringify(query)}`,
        toolName: 'repo_search_code',
      };
    } catch (error) {
      if (error?.code === 1) {
        return {
          content: 'No matches found.',
          summary: `searched code in ${searchPath} for ${JSON.stringify(query)}`,
          toolName: 'repo_search_code',
        };
      }

      if (error?.code === 'ENOENT') {
        throw new Error('ripgrep (rg) is required for repo_search_code but is not available on the server.');
      }

      throw error;
    }
  }
}

export async function initializeRepoToolSession(repoPath) {
  const repoTools = await RepoToolSession.create(repoPath);
  return {
    repoPath: repoTools.repoPath,
    repoName: repoTools.repoName,
    repoTools,
  };
}
