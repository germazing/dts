/**
 * Dev Team Simulator — Express + WebSocket server
 *
 * Endpoints:
 *   GET  /api/agents          — list agent public info
 *   GET  /api/health          — health check
 *
 * WebSocket: ws://localhost:PORT
 *   Each connection gets its own ConversationOrchestrator instance.
 *   Protocol is defined in PLAN.md.
 */

import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIST = path.join(__dirname, '../../frontend/dist');
import { initializeRepoToolSession } from './codebase/tools.js';
import { ConversationOrchestrator } from './orchestrator/index.js';
import { getPublicAgentInfo } from './agents/identities.js';
import { logger as rootLogger } from './logging/logger.js';

const logger = rootLogger.child('Server');

if (!process.env.ANTHROPIC_API_KEY) {
  logger.fatal('ANTHROPIC_API_KEY is not set. Copy backend/.env.example to backend/.env and add your key.');
  process.exit(1);
}

const app = express();
const httpServer = createServer(app);
const wss = new WebSocketServer({ server: httpServer });

app.use(cors());
app.use(express.json());

// --- REST routes ---

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/api/agents', (_req, res) => {
  res.json(getPublicAgentInfo());
});

// --- WebSocket ---

wss.on('connection', (ws) => {
  let orchestrator = null;
  const wsLogger = logger.child('WebSocket');

  wsLogger.info('Client connected');

  const send = (data) => {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(data));
    }
  };

  const makeOrchestrator = () =>
    new ConversationOrchestrator({
      onThinking: (agentId) => send({ type: 'thinking', agentId }),
      onMessage: (message) => send({ type: 'message', message }),
      onError: (agentId, error) => send({ type: 'agent_error', agentId, error }),
      onCostUpdate: (costs) => send({ type: 'cost_update', ...costs }),
      onToolActivity: (event) => send({ type: 'tool_activity', ...event }),
      onInterrupt: (agentId) => send({ type: 'round_interrupted', agentId }),
      onRoundComplete: () => send({ type: 'round_complete' }),
    });

  ws.on('message', async (rawData) => {
    let data;
    try {
      data = JSON.parse(rawData.toString());
    } catch {
      send({ type: 'error', error: 'Invalid JSON payload' });
      return;
    }

    try {
      switch (data.type) {
        case 'init': {
          wsLogger.info('Init received', { repoPath: data.repoPath });
          if (!data.repoPath) {
            send({ type: 'error', error: 'repoPath is required for init' });
            return;
          }

          wsLogger.info('Repository loading started', { repoPath: data.repoPath });
          send({ type: 'repo_loading' });

          await orchestrator?.dispose?.();

          try {
            wsLogger.info('Initializing repository tool session', { repoPath: data.repoPath });
            const repoSession = await initializeRepoToolSession(data.repoPath);
            wsLogger.info('Repository tool session initialized', {
              repoPath: repoSession.repoPath,
              repoName: repoSession.repoName,
            });

            orchestrator = makeOrchestrator();
            orchestrator.setRepoTools(repoSession.repoTools);

            send({
              type: 'repo_loaded',
              repoPath: repoSession.repoPath,
              repoName: repoSession.repoName,
              analysisMode: 'tool_use',
              availableTools: repoSession.repoTools.getAgentToolDefinitions().map((tool) => tool.name),
            });

            wsLogger.info('Repository loaded and ready', {
              repoPath: repoSession.repoPath,
              repoName: repoSession.repoName,
            });
          } catch (error) {
            wsLogger.error('Repository loading failed', {
              repoPath: data.repoPath,
              error,
            });
            send({ type: 'error', error: `Failed to load repo: ${error.message}` });
          }
          break;
        }

        case 'message': {
          if (!orchestrator) {
            send({ type: 'error', error: 'No repository loaded. Send an "init" message first.' });
            return;
          }

          if (!data.content?.trim()) {
            send({ type: 'error', error: 'Message content cannot be empty' });
            return;
          }

          orchestrator.handleHumanInput(data.content.trim())
            .catch((error) => {
              wsLogger.error('Failed to handle human input', { error });
              send({ type: 'error', error: error.message });
            });
          break;
        }

        case 'reset': {
          orchestrator?.reset?.();
          wsLogger.info('Conversation reset requested');
          send({ type: 'reset_complete' });
          break;
        }

        default:
          send({ type: 'error', error: `Unknown message type: "${data.type}"` });
      }
    } catch (error) {
      wsLogger.error('Error handling WebSocket message', { error, payloadType: data?.type });
      send({ type: 'error', error: error.message ?? 'Internal server error' });
    }
  });

  ws.on('close', () => {
    orchestrator?.dispose?.().catch((error) => {
      wsLogger.error('Failed to dispose orchestrator on socket close', { error });
    });
    wsLogger.info('Client disconnected');
    orchestrator = null;
  });

  ws.on('error', (error) => {
    wsLogger.error('WebSocket error', { error });
  });

  send({ type: 'connected', message: 'Dev Team Simulator ready. Send an "init" message with a repoPath to get started.' });
});

// --- Static frontend (production only) ---

if (process.env.NODE_ENV === 'production') {
  app.use(express.static(FRONTEND_DIST));
  app.get('*', (_req, res) => res.sendFile(path.join(FRONTEND_DIST, 'index.html')));
}

// --- Start server ---

const PORT = process.env.PORT ?? 3001;

httpServer.listen(PORT, () => {
  logger.info('Dev Team Simulator backend started', {
    httpUrl: `http://localhost:${PORT}`,
    wsUrl: `ws://localhost:${PORT}`,
    apiKeyConfigured: Boolean(process.env.ANTHROPIC_API_KEY),
  });
});
