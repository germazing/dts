/**
 * Frontend agent configuration — colors, avatars, display info.
 * Must stay in sync with backend/src/agents/identities.js
 */

export const AGENT_CONFIG = {
  sarah: {
    id: 'sarah',
    name: 'Sarah',
    role: 'Senior Developer',
    avatar: 'S',
    color: '#7C3AED',
    bgColor: 'rgba(124, 58, 237, 0.12)',
    borderColor: 'rgba(124, 58, 237, 0.35)',
    emoji: '⚡',
    description: 'Technically exceptional, perfectionist. Highest standards on the team.',
  },
  kai: {
    id: 'kai',
    name: 'Kai',
    role: 'Senior Developer',
    avatar: 'K',
    color: '#0891B2',
    bgColor: 'rgba(8, 145, 178, 0.12)',
    borderColor: 'rgba(8, 145, 178, 0.35)',
    emoji: '🎯',
    description: 'Pragmatic, reliable, deep focus. No drama, just solid engineering.',
  },
  tom: {
    id: 'tom',
    name: 'Tom',
    role: 'Senior Developer',
    avatar: 'T',
    color: '#6B7280',
    bgColor: 'rgba(107, 114, 128, 0.12)',
    borderColor: 'rgba(107, 114, 128, 0.35)',
    emoji: '💤',
    description: 'Longest tenure, institutional knowledge. Currently disengaged.',
  },
  lara: {
    id: 'lara',
    name: 'Lara',
    role: 'Mid-Level Developer',
    avatar: 'L',
    color: '#D97706',
    bgColor: 'rgba(217, 119, 6, 0.12)',
    borderColor: 'rgba(217, 119, 6, 0.35)',
    emoji: '🚀',
    description: 'Enthusiastic, high initiative. Growing fast, sometimes overreaches.',
  },
  jonas: {
    id: 'jonas',
    name: 'Jonas',
    role: 'Mid-Level Developer',
    avatar: 'J',
    color: '#059669',
    bgColor: 'rgba(5, 150, 105, 0.12)',
    borderColor: 'rgba(5, 150, 105, 0.35)',
    emoji: '🛡️',
    description: 'Methodical, risk-aware. Reliable delivery, conservative timelines.',
  },
  andreas: {
    id: 'andreas',
    name: 'Andreas',
    role: 'Mid-Level Developer',
    avatar: 'A',
    color: '#DB2777',
    bgColor: 'rgba(219, 39, 119, 0.12)',
    borderColor: 'rgba(219, 39, 119, 0.35)',
    emoji: '🤝',
    description: 'Friendly, well-liked. Still developing technical depth. On probation.',
  },
  nina: {
    id: 'nina',
    name: 'Nina',
    role: 'Junior Developer',
    avatar: 'N',
    color: '#4F46E5',
    bgColor: 'rgba(79, 70, 229, 0.12)',
    borderColor: 'rgba(79, 70, 229, 0.35)',
    emoji: '✨',
    description: 'Talented and sharp. Growing confidence affected by mixed feedback.',
  },
};

export const AGENT_ORDER = ['sarah', 'kai', 'tom', 'lara', 'jonas', 'andreas', 'nina'];

export function getAgent(agentId) {
  return AGENT_CONFIG[agentId] ?? {
    id: agentId,
    name: agentId,
    role: 'Team Member',
    avatar: agentId[0]?.toUpperCase() ?? '?',
    color: '#6B7280',
    bgColor: 'rgba(107, 114, 128, 0.12)',
    borderColor: 'rgba(107, 114, 128, 0.35)',
    emoji: '👤',
    description: '',
  };
}
