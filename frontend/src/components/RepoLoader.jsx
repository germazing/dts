/**
 * Repository path input component.
 * Shown in the top bar and as a full-screen overlay when no repo is loaded.
 */
import React, { useState } from 'react';
import { Input, Button, Card, CardBody } from '@heroui/react';

export function RepoLoaderOverlay({ onLoad, isLoading, recentRepos = [], onRemoveRecent }) {
  const [repoPath, setRepoPath] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (repoPath.trim()) onLoad(repoPath.trim());
  };

  return (
    <div className="flex flex-col items-center justify-center h-full overflow-y-auto p-8 gap-8">
      {/* Logo / title */}
      <div className="text-center space-y-3">
        <div className="text-6xl mb-4">🧑‍💻</div>
        <h1 className="text-3xl font-bold gradient-text">Dev Team Simulator</h1>
        <p className="text-default-500 max-w-md text-sm leading-relaxed">
          Point the team at any local repository and ask them anything.
          Seven AI-powered engineers with distinct personalities will discuss,
          debate, and collaborate — grounded in your actual code.
        </p>
      </div>

      {/* Input card */}
      <Card className="w-full max-w-lg bg-content1 shadow-xl">
        <CardBody className="p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="text-sm font-medium text-foreground block mb-2">
                Repository Path
              </label>
              <Input
                placeholder="/absolute/path/to/repository"
                value={repoPath}
                onChange={(e) => setRepoPath(e.target.value)}
                size="lg"
                variant="bordered"
                isDisabled={isLoading}
                startContent={<span className="text-default-400">📁</span>}
                classNames={{
                  input: 'font-mono text-sm',
                }}
              />
              <p className="text-xs text-default-400 mt-1.5">
                Use an absolute path to any local folder or git repository
              </p>
            </div>

            <Button
              type="submit"
              color="primary"
              size="lg"
              className="w-full font-semibold"
              isDisabled={!repoPath.trim() || isLoading}
              isLoading={isLoading}
            >
              {isLoading ? 'Analyzing repository...' : 'Load Repository & Start Discussion'}
            </Button>
          </form>

          {/* Recent repos */}
          {recentRepos.length > 0 && (
            <div className="mt-4 pt-4 border-t border-default-100">
              <p className="text-xs text-default-400 mb-2">Recent</p>
              <ul className="space-y-1">
                {recentRepos.map((p) => (
                  <li key={p} className="flex items-center gap-2 group">
                    <button
                      onClick={() => onLoad(p)}
                      disabled={isLoading}
                      className="flex-1 flex items-center gap-2 text-left px-3 py-2 rounded-lg bg-default-50 hover:bg-default-100 transition-colors disabled:opacity-50 min-w-0"
                    >
                      <span className="text-default-400 flex-shrink-0">📁</span>
                      <span className="text-xs font-mono text-default-600 truncate">{p}</span>
                    </button>
                    <button
                      onClick={() => onRemoveRecent(p)}
                      className="flex-shrink-0 opacity-0 group-hover:opacity-100 text-default-300 hover:text-danger transition-all p-1 rounded"
                      aria-label="Remove from history"
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </CardBody>
      </Card>

      {/* Team preview */}
      <div className="flex gap-2 flex-wrap justify-center">
        {[
          { name: 'Sarah', color: '#7C3AED', avatar: 'S' },
          { name: 'Kai', color: '#0891B2', avatar: 'K' },
          { name: 'Tom', color: '#6B7280', avatar: 'T' },
          { name: 'Lara', color: '#D97706', avatar: 'L' },
          { name: 'Jonas', color: '#059669', avatar: 'J' },
          { name: 'Andreas', color: '#DB2777', avatar: 'A' },
          { name: 'Nina', color: '#4F46E5', avatar: 'N' },
        ].map((a) => (
          <div key={a.name} className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-default-100">
            <div
              className="w-5 h-5 rounded-full flex items-center justify-center text-white text-xs font-bold"
              style={{ backgroundColor: a.color }}
            >
              {a.avatar}
            </div>
            <span className="text-xs text-default-600">{a.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function RepoLoaderBar({ currentRepo, onLoad, onReset, isLoading }) {
  const [repoPath, setRepoPath] = useState('');
  const [isEditing, setIsEditing] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (repoPath.trim()) {
      onLoad(repoPath.trim());
      setIsEditing(false);
    }
  };

  if (!isEditing) {
    return (
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-xs text-default-400">📁</span>
        <span className="text-xs font-mono text-default-600 truncate max-w-[200px]">
          {currentRepo}
        </span>
        <Button size="sm" variant="flat" className="flex-shrink-0 h-6 text-xs px-2" onClick={() => setIsEditing(true)}>
          Change
        </Button>
        <Button size="sm" variant="flat" color="danger" className="flex-shrink-0 h-6 text-xs px-2" onClick={onReset}>
          Reset Chat
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex items-center gap-2">
      <Input
        placeholder="/path/to/repo"
        value={repoPath}
        onChange={(e) => setRepoPath(e.target.value)}
        size="sm"
        variant="bordered"
        className="w-64"
        classNames={{ input: 'font-mono text-xs' }}
        isDisabled={isLoading}
        autoFocus
      />
      <Button type="submit" size="sm" color="primary" isDisabled={!repoPath.trim() || isLoading} isLoading={isLoading}>
        Load
      </Button>
      <Button size="sm" variant="flat" onClick={() => setIsEditing(false)}>
        Cancel
      </Button>
    </form>
  );
}
