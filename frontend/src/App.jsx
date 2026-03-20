/**
 * Main application component.
 * Manages top-level state: WebSocket events, messages, repo loading, costs.
 */
import React, { useState, useCallback } from 'react';
import { Button, Chip, Divider } from '@heroui/react';
import { useWebSocket } from './hooks/useWebSocket.js';
import { useRecentRepos } from './hooks/useRecentRepos.js';
import { AgentPanel } from './components/AgentPanel.jsx';
import { ChatWindow } from './components/ChatWindow.jsx';
import { TokenCounter } from './components/TokenCounter.jsx';
import { RepoLoaderOverlay, RepoLoaderBar } from './components/RepoLoader.jsx';

export default function App() {
  const { repos: recentRepos, add: addRecentRepo, remove: removeRecentRepo } = useRecentRepos();
  const [isDark, setIsDark] = useState(true);
  const [messages, setMessages] = useState([]);
  const [thinkingAgentId, setThinkingAgentId] = useState(null);
  const [activeAgents, setActiveAgents] = useState(new Set());
  const [thinkingAgentSet, setThinkingAgentSet] = useState(new Set());
  const [isProcessing, setIsProcessing] = useState(false);
  const [repoLoaded, setRepoLoaded] = useState(false);
  const [repoLoading, setRepoLoading] = useState(false);
  const [repoName, setRepoName] = useState('');
  const [repoPath, setRepoPath] = useState('');
  const [totalCost, setTotalCost] = useState(0);
  const [totalTokens, setTotalTokens] = useState({ input: 0, output: 0 });
  const [systemError, setSystemError] = useState(null);

  const handleWsMessage = useCallback((data) => {
    switch (data.type) {
      case 'connected':
        // Initial greeting from server
        break;

      case 'repo_loading':
        setRepoLoading(true);
        setSystemError(null);
        break;

      case 'repo_loaded':
        setRepoLoading(false);
        setRepoLoaded(true);
        setRepoName(data.repoName ?? data.repoPath);
        setRepoPath(data.repoPath ?? '');
        setMessages([]);
        setActiveAgents(new Set());
        setThinkingAgentId(null);
        setThinkingAgentSet(new Set());
        setIsProcessing(false);
        addRecentRepo(data.repoPath ?? '');
        break;

      case 'thinking':
        setIsProcessing(true);
        setThinkingAgentId(data.agentId);
        setThinkingAgentSet((prev) => new Set([...prev, data.agentId]));
        break;

      case 'message':
        setThinkingAgentId(null);
        setMessages((prev) => [...prev, data.message]);
        if (data.message.agentId && data.message.agentId !== 'human') {
          setActiveAgents((prev) => new Set([...prev, data.message.agentId]));
        }

        setThinkingAgentSet((prev) => {
          const next = new Set(prev);
          next.delete(data.message.agentId);
          return next;
        });
        break;

      case 'tool_activity':
        setMessages((prev) => [
          ...prev,
          {
            id: `tool_${Date.now()}`,
            role: 'system',
            agentId: data.agentId,
            agentName: data.agentName,
            content: data.summary,
            toolName: data.toolName,
            timestamp: new Date().toISOString(),
            isTool: true,
            isError: data.isError ?? false,
          },
        ]);
        break;

      case 'cost_update':
        setTotalCost(data.totalCost ?? 0);
        setTotalTokens(data.totalTokens ?? { input: 0, output: 0 });
        break;

      case 'round_interrupted':
        setThinkingAgentId(null);
        setThinkingAgentSet(new Set());
        setIsProcessing(true);
        break;

      case 'round_complete':
        setThinkingAgentId(null);
        setThinkingAgentSet(new Set());
        setIsProcessing(false);
        break;

      case 'reset_complete':
        setMessages([]);
        setActiveAgents(new Set());
        setThinkingAgentId(null);
        setThinkingAgentSet(new Set());
        setIsProcessing(false);
        break;

      case 'agent_error':
        // Show inline error without crashing
        setMessages((prev) => [
          ...prev,
          {
            id: `err_${Date.now()}`,
            role: 'system',
            agentId: data.agentId,
            agentName: data.agentId,
            content: data.error,
            timestamp: new Date().toISOString(),
            isError: true,
          },
        ]);
        // Remove agent from thinking set when message arrives
        setThinkingAgentSet((prev) => {
          const next = new Set(prev);
          next.delete(data.agentId);
          return next;
        });
        break;

      case 'error':
        setRepoLoading(false);
        setIsProcessing(false);
        setThinkingAgentId(null);
        setThinkingAgentSet(new Set());
        setSystemError(data.error);
        break;

      default:
        console.warn('[App] Unknown WS event:', data.type);
    }
  }, [addRecentRepo]);

  const { send, isConnected, connectionError } = useWebSocket(handleWsMessage);

  const handleLoadRepo = useCallback((path) => {
    setRepoLoading(true);
    setSystemError(null);
    send({ type: 'init', repoPath: path });
  }, [send]);

  const handleSendMessage = useCallback((content) => {
    if (!isConnected) return;
    setIsProcessing(true);
    send({ type: 'message', content });
  }, [send, isConnected]);

  const handleReset = useCallback(() => {
    send({ type: 'reset' });
    setTotalCost(0);
    setTotalTokens({ input: 0, output: 0 });
  }, [send]);

  const handleThemeToggle = () => {
    setIsDark((d) => {
      const next = !d;
      document.documentElement.classList.toggle('dark', next);
      document.documentElement.classList.toggle('light', !next);
      return next;
    });
  };

  // Apply initial theme
  React.useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

  return (
    <div className={`${isDark ? 'dark' : 'light'} h-screen overflow-hidden bg-background text-foreground flex flex-col`}>

      {/* Top bar */}
      <header className="flex-shrink-0 h-14 border-b border-default-100 flex items-center px-4 gap-3 bg-content1/60 backdrop-blur-sm">
        {/* Brand */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <span className="text-xl">🧑‍💻</span>
          <span className="font-bold text-foreground hidden sm:block">Dev Team Simulator</span>
        </div>

        <Divider orientation="vertical" className="h-6 mx-1" />

        {/* Repo info / loader */}
        <div className="flex-1 min-w-0">
          {repoLoaded ? (
            <RepoLoaderBar
              currentRepo={repoPath}
              onLoad={handleLoadRepo}
              onReset={handleReset}
              isLoading={repoLoading}
            />
          ) : (
            <div className="flex items-center gap-2">
              {connectionError ? (
                <Chip color="danger" size="sm" variant="flat">{connectionError}</Chip>
              ) : !isConnected ? (
                <Chip color="warning" size="sm" variant="dot">Connecting...</Chip>
              ) : (
                <Chip color="success" size="sm" variant="dot">Backend connected</Chip>
              )}
            </div>
          )}
        </div>

        {/* Right controls */}
        <div className="flex items-center gap-2 flex-shrink-0">
          {repoLoaded && (
            <TokenCounter totalCost={totalCost} totalTokens={totalTokens} />
          )}

          {/* System error */}
          {systemError && (
            <Chip color="danger" size="sm" variant="flat" onClose={() => setSystemError(null)}>
              {systemError.slice(0, 60)}
            </Chip>
          )}

          {/* Theme toggle */}
          <Button
            isIconOnly
            size="sm"
            variant="flat"
            onClick={handleThemeToggle}
            title="Toggle dark/light mode"
          >
            {isDark ? '☀️' : '🌙'}
          </Button>
        </div>
      </header>

      {/* Main content */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {!repoLoaded ? (
          // Full-screen loader when no repo is loaded
          <div className="flex-1 min-h-0 overflow-hidden">
            <RepoLoaderOverlay
              onLoad={handleLoadRepo}
              isLoading={repoLoading}
              recentRepos={recentRepos}
              onRemoveRecent={removeRecentRepo}
            />
          </div>
        ) : (
          <>
            {/* Agent sidebar */}
            <aside className="w-56 flex-shrink-0 min-h-0 border-r border-default-100 bg-content1/30 hidden sm:block overflow-y-auto">
              <AgentPanel
                thinkingAgents={thinkingAgentSet}
                activeAgents={activeAgents}
              />
            </aside>

            {/* Chat area */}
            <main className="flex-1 min-w-0 min-h-0 overflow-hidden flex flex-col">
              <ChatWindow
                messages={messages}
                thinkingAgentId={thinkingAgentId}
                onSendMessage={handleSendMessage}
                isProcessing={isProcessing}
                repoName={repoName}
              />
            </main>
          </>
        )}
      </div>
    </div>
  );
}
