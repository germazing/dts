import { useState, useCallback } from 'react';

const STORAGE_KEY = 'dev-team-sim:recent-repos';
const MAX_RECENT = 8;

function loadFromStorage() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
  } catch {
    return [];
  }
}

export function useRecentRepos() {
  const [repos, setRepos] = useState(loadFromStorage);

  const add = useCallback((path) => {
    setRepos((prev) => {
      // Move to top if already present, otherwise prepend
      const next = [path, ...prev.filter((p) => p !== path)].slice(0, MAX_RECENT);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const remove = useCallback((path) => {
    setRepos((prev) => {
      const next = prev.filter((p) => p !== path);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  return { repos, add, remove };
}
