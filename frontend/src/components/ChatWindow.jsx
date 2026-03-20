/**
 * Main chat window — renders message history, thinking indicators, and input.
 */
import React, { useRef, useEffect } from 'react';
import { MessageBubble } from './MessageBubble.jsx';
import { ThinkingBubble } from './ThinkingBubble.jsx';

const STARTER_QUESTIONS = [
  'Walk me through the overall architecture of this codebase.',
  'What are the biggest technical risks in this project?',
  'How long would it take to add user authentication?',
  'What would you improve first if you owned this project?',
  'Are there any obvious security concerns we should address?',
  "What's the test coverage like and where are the gaps?",
];

export function ChatWindow({
  messages,
  thinkingAgentId,
  onSendMessage,
  isProcessing,
  repoName,
}) {
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);
  const [inputText, setInputText] = React.useState('');

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, thinkingAgentId]);

  const handleSubmit = (e) => {
    e?.preventDefault();
    const text = inputText.trim();
    if (!text) return;
    onSendMessage(text);
    setInputText('');
    // Reset textarea height after clearing
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleChange = (e) => {
    setInputText(e.target.value);
    // Auto-resize
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  };

  const handleStarterQuestion = (q) => {
    setInputText(q);
    textareaRef.current?.focus();
    // Trigger resize for pre-filled text
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 128)}px`;
    }
  };

  const isEmpty = messages.length === 0;

  return (
    <div className="flex flex-col h-full min-h-0 overflow-hidden">
      {/* Messages area */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-4">
        {isEmpty ? (
          <div className="flex flex-col items-center justify-center h-full gap-6 text-center px-4">
            <div className="space-y-2">
              <p className="text-2xl font-bold text-foreground">
                {repoName ? `Ready to discuss ${repoName}` : 'Repository loaded'}
              </p>
              <p className="text-sm text-default-400 max-w-md">
                Ask the team anything about the codebase — architecture, risks, estimates, or specific code.
              </p>
            </div>

            {/* Starter questions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full max-w-2xl">
              {STARTER_QUESTIONS.map((q) => (
                <button
                  key={q}
                  onClick={() => handleStarterQuestion(q)}
                  className="text-left px-4 py-3 rounded-xl text-sm text-default-600 bg-default-100 hover:bg-default-200 transition-colors border border-default-200 hover:border-default-300"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {messages.map((msg) => (
              <MessageBubble key={msg.id} message={msg} />
            ))}

            {/* Thinking indicator */}
            {thinkingAgentId && (
              <ThinkingBubble agentId={thinkingAgentId} />
            )}
          </>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input area */}
      <div className="flex-shrink-0 border-t border-default-100 bg-background px-4 py-3">
        <div className="flex items-center gap-3 rounded-2xl border border-default-200 bg-default-100 px-4 py-3 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20 transition-all">
          <textarea
            ref={textareaRef}
            rows={1}
            placeholder="Ask the team something… (Enter to send, Shift+Enter for new line)"
            value={inputText}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            className="flex-1 resize-none bg-transparent text-sm text-foreground placeholder:text-default-400 outline-none leading-6 overflow-y-auto"
            style={{ maxHeight: '128px' }}
          />

          {/* Send button */}
          <button
            onClick={handleSubmit}
            disabled={!inputText.trim()}
            className="flex-shrink-0 flex items-center justify-center w-8 h-8 rounded-full bg-primary text-primary-foreground disabled:opacity-30 hover:bg-primary/90 active:scale-95 transition-all"
            aria-label="Send message"
          >
            <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
              <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
            </svg>
          </button>
        </div>

        <p className="text-xs text-default-400 mt-2 text-center">
          {isProcessing
            ? 'Agents are discussing. Send anytime to interrupt.'
            : 'Enter to send · Shift+Enter for new line'}
        </p>
      </div>
    </div>
  );
}
