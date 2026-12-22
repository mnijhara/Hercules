import React, { useState } from 'react';
import {
  Bot,
  MessageSquare,
  Phone,
  Video,
  Mail,
  Send,
  Sparkles,
  UserRound,
  RotateCcw,
  Sun,
  Moon,
  Copy,
  Check
} from 'lucide-react';
import { track } from '../analytics';

interface WorkspaceAIDemoSectionProps {
  onOpenAddSlackModal: () => void;
}

type Channel = 'slack' | 'whatsapp' | 'gmeet' | 'email';

const channelCopy: Record<Channel, { label: string; icon: React.ReactNode }> = {
  slack: { label: 'Slack', icon: <MessageSquare className="h-4 w-4" /> },
  whatsapp: { label: 'WhatsApp', icon: <Phone className="h-4 w-4" /> },
  gmeet: { label: 'Google Meet', icon: <Video className="h-4 w-4" /> },
  email: { label: 'Email', icon: <Mail className="h-4 w-4" /> },
};

const starterPrompts = [
  'What people issue should I deal with first this week?',
  'Draft a clear follow-up for a candidate who has not responded.',
  'Turn our onboarding checklist into a repeatable workflow.',
];

/**
 * Parses markdown inline formatting (**bold**, `code`) safely
 */
const renderInlineMarkdown = (text: string, isDark: boolean) => {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong
          key={match.index}
          className={`font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}
        >
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={match.index} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={match.index}
          className={`rounded px-1.5 py-0.5 font-mono text-[11px] ${
            isDark ? 'bg-slate-800 text-sky-300' : 'bg-slate-100 text-sky-800'
          }`}
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts.length > 0 ? parts : text;
};

/**
 * Formatted AI response component that renders headers (###), lists, bolding, and dividers cleanly
 */
const FormattedAiReply: React.FC<{ content: string; isDark: boolean }> = ({ content, isDark }) => {
  const lines = content.split('\n');
  const elements: React.ReactNode[] = [];

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();

    // Blank line spacing
    if (!line) {
      elements.push(<div key={`blank-${idx}`} className="h-2" />);
      return;
    }

    // Horizontal Rule (--- or ***)
    if (line === '---' || line === '***') {
      elements.push(
        <hr
          key={`hr-${idx}`}
          className={`my-3 border-t ${isDark ? 'border-white/10' : 'border-slate-200'}`}
        />
      );
      return;
    }

    // Level 3 Heading (### Title)
    if (line.startsWith('### ')) {
      const headingText = line.replace(/^###\s+/, '');
      elements.push(
        <h4
          key={`h3-${idx}`}
          className={`mt-3.5 mb-1.5 text-xs font-bold uppercase tracking-wider font-mono ${
            isDark ? 'text-sky-300' : 'text-sky-700'
          }`}
        >
          {renderInlineMarkdown(headingText, isDark)}
        </h4>
      );
      return;
    }

    // Level 2 Heading (## Title)
    if (line.startsWith('## ')) {
      const headingText = line.replace(/^##\s+/, '');
      elements.push(
        <h3
          key={`h2-${idx}`}
          className={`mt-4 mb-2 text-sm font-extrabold tracking-tight ${
            isDark ? 'text-white' : 'text-slate-900'
          }`}
        >
          {renderInlineMarkdown(headingText, isDark)}
        </h3>
      );
      return;
    }

    // Numbered List Item (e.g. "1. **Title:** text" or "1. text")
    const numberedMatch = line.match(/^(\d+)\.\s+(.*)/);
    if (numberedMatch) {
      const num = numberedMatch[1];
      const itemBody = numberedMatch[2];
      elements.push(
        <div key={`num-${idx}`} className="mt-2 flex items-start gap-2.5 text-xs leading-relaxed sm:text-sm">
          <span
            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold font-mono ${
              isDark
                ? 'bg-sky-500/20 text-sky-300 border border-sky-400/30'
                : 'bg-sky-100 text-sky-800 border border-sky-200'
            }`}
          >
            {num}
          </span>
          <div className={`flex-1 ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
            {renderInlineMarkdown(itemBody, isDark)}
          </div>
        </div>
      );
      return;
    }

    // Bullet List Item (e.g. "- text" or "* text")
    const bulletMatch = line.match(/^[-*]\s+(.*)/);
    if (bulletMatch) {
      const itemBody = bulletMatch[1];
      elements.push(
        <div key={`bullet-${idx}`} className="mt-1.5 flex items-start gap-2 text-xs leading-relaxed sm:text-sm">
          <span className={`shrink-0 text-sm ${isDark ? 'text-sky-400' : 'text-sky-600'}`}>•</span>
          <div className={`flex-1 ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
            {renderInlineMarkdown(itemBody, isDark)}
          </div>
        </div>
      );
      return;
    }

    // Regular Paragraph
    elements.push(
      <p
        key={`p-${idx}`}
        className={`text-xs leading-relaxed sm:text-sm ${isDark ? 'text-slate-200' : 'text-slate-700'}`}
      >
        {renderInlineMarkdown(line, isDark)}
      </p>
    );
  });

  return <div className="space-y-1">{elements}</div>;
};

export const WorkspaceAIDemoSection: React.FC<WorkspaceAIDemoSectionProps> = ({ onOpenAddSlackModal }) => {
  const [channel, setChannel] = useState<Channel>('slack');
  const [replyChannel, setReplyChannel] = useState<Channel | null>(null);
  const [lastPrompt, setLastPrompt] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [reply, setReply] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [copiedReply, setCopiedReply] = useState(false);
  const [isFallback, setIsFallback] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  const isDark = theme === 'dark';

  const askHercules = async (message: string) => {
    const trimmed = message.trim();
    if (!trimmed || isLoading) return;
    const requestChannel = channel;
    track('ai_prompt', requestChannel);
    setLastPrompt(trimmed);
    setInput('');
    setError(null);
    setReply(null);
    setSuggestions([]);
    setCopiedReply(false);
    setIsFallback(false);
    setReplyChannel(null);
    setIsLoading(true);

    try {
      const response = await fetch('/api/concierge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          context: { channel: requestChannel, surface: 'website-demo' },
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || 'Hercules AI is temporarily unavailable.');
      setReply(data?.reply || 'Hercules AI returned no response. Please try again.');
      setSuggestions(Array.isArray(data?.suggestions) ? data.suggestions.slice(0, 3) : []);
      setIsFallback(Boolean(data?.fallback));
      setReplyChannel(requestChannel);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hercules AI is temporarily unavailable.');
    } finally {
      setIsLoading(false);
    }
  };

  const copyReply = async () => {
    if (!reply) return;
    try {
      await navigator.clipboard.writeText(reply);
      setCopiedReply(true);
      track('ai_prompt', 'copied_reply');
      setTimeout(() => setCopiedReply(false), 2000);
    } catch {
      setCopiedReply(true);
      setTimeout(() => setCopiedReply(false), 2000);
    }
  };

  const resetDemo = () => {
    setLastPrompt(null);
    setReply(null);
    setSuggestions([]);
    setCopiedReply(false);
    setIsFallback(false);
    setReplyChannel(null);
    setError(null);
    setInput('');
  };

  return (
    <section id="workspace-ai" className="relative border-b border-slate-200 bg-white py-10 sm:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto mb-6 max-w-3xl text-center sm:mb-8">
          <div className="mb-2.5 inline-flex items-center gap-2 rounded-full border border-sky-200 bg-sky-50 px-3.5 py-1.5 text-[11px] font-mono font-bold text-sky-800">
            <Sparkles className="h-3.5 w-3.5 text-sky-600" />
            WORKFLOW EXAMPLE
          </div>
          <h2 className="text-3xl font-extrabold leading-[1.08] tracking-tight text-slate-900 sm:text-5xl">
            See how Hercules handles an HR task.
          </h2>
          <p className="mt-3 text-[15px] leading-6 text-slate-600 sm:text-lg sm:leading-relaxed">
            Try a real AI request. Pick an example channel below to preview how your team could work with Hercules — nothing is connected until you request setup.
          </p>
        </div>

        {/* Outer Demo Card Container */}
        <div
          className={`mx-auto max-w-4xl overflow-hidden rounded-3xl transition-colors duration-200 ${
            isDark
              ? 'border border-slate-800 bg-gradient-to-b from-slate-900 to-slate-950 shadow-2xl ring-1 ring-white/10'
              : 'border border-slate-200/90 bg-white shadow-2xl shadow-slate-200/60 ring-1 ring-slate-900/5'
          }`}
        >
          {/* Card Header with Brand & Theme Switcher */}
          <div
            className={`flex items-center justify-between gap-2 border-b px-3.5 py-3 sm:px-5 ${
              isDark ? 'border-slate-800 bg-slate-950/80' : 'border-slate-100 bg-slate-50/80'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2">
              <div
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                  isDark ? 'bg-sky-500/20 text-sky-400' : 'bg-sky-100 text-sky-600'
                }`}
              >
                <Bot className="h-4 w-4" />
              </div>
              <span className={`truncate text-xs font-bold font-mono ${isDark ? 'text-white' : 'text-slate-900'}`}>
                Hercules AI
              </span>
              <span
                className={`hidden rounded-full px-2 py-0.5 text-[10px] uppercase font-semibold font-mono sm:inline-flex ${
                  isDark ? 'bg-sky-500/20 text-sky-300' : 'bg-sky-100 text-sky-800 border border-sky-200/60'
                }`}
              >
                AI workforce
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {/* Theme Toggle Button (Light / Dark) */}
              <div
                className={`flex items-center rounded-lg p-0.5 text-[10px] font-mono font-bold ${
                  isDark ? 'bg-slate-900 ring-1 ring-white/10' : 'bg-slate-200/70 ring-1 ring-slate-300/60'
                }`}
                role="group"
                aria-label="Demo preview theme"
              >
                <button
                  type="button"
                  aria-pressed={!isDark}
                  onClick={() => setTheme('light')}
                  aria-label="Switch to light UI"
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 whitespace-nowrap transition ${
                    !isDark
                      ? 'bg-white text-slate-900 shadow-sm font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Sun className="h-3 w-3 text-amber-500" />
                  <span>Light</span>
                </button>
                <button
                  type="button"
                  aria-pressed={isDark}
                  onClick={() => setTheme('dark')}
                  aria-label="Switch to dark UI"
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 whitespace-nowrap transition ${
                    isDark
                      ? 'bg-sky-500 text-slate-950 shadow-sm font-bold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Moon className="h-3 w-3" />
                  <span>Dark</span>
                </button>
              </div>

              {/* Reset Demo Button */}
              <button
                type="button"
                onClick={resetDemo}
                className={`rounded-full p-1.5 transition ${
                  isDark
                    ? 'text-slate-400 hover:bg-slate-800 hover:text-white'
                    : 'text-slate-500 hover:bg-slate-200 hover:text-slate-900'
                }`}
                aria-label="Reset AI demo"
                title="Reset conversation"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Channel Selector Bar */}
          <div
            className={`flex flex-wrap items-center gap-2 border-b px-3.5 py-2.5 sm:px-5 ${
              isDark ? 'border-slate-800 bg-slate-950/40' : 'border-slate-100 bg-slate-50/40'
            }`}
            aria-label="Example workspace channels"
          >
            <span className={`hidden shrink-0 text-[10px] font-mono font-bold uppercase tracking-wider sm:inline ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Example:
            </span>
            {(Object.keys(channelCopy) as Channel[]).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setChannel(item)}
                aria-pressed={channel === item}
                className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition-all sm:px-3.5 ${
                  channel === item
                    ? isDark
                      ? 'bg-sky-500 text-slate-950 shadow-sm'
                      : 'bg-slate-900 text-white shadow-sm'
                    : isDark
                    ? 'border border-slate-700/80 bg-slate-800/80 text-slate-300 hover:border-slate-600 hover:text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 shadow-sm'
                }`}
              >
                {channelCopy[item].icon}
                {channelCopy[item].label}
              </button>
            ))}
          </div>

          {/* Chat Canvas Viewport */}
          <div
            className={`min-h-[210px] p-4 sm:min-h-[250px] sm:p-6 transition-colors ${
              isDark ? 'bg-slate-900/60' : 'bg-slate-50/50'
            }`}
          >
            {/* User Founder Message */}
            <div className="flex items-start gap-3">
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
                  isDark
                    ? 'bg-slate-800 border-slate-700 text-slate-300'
                    : 'bg-white border-slate-200 text-slate-700 shadow-sm'
                }`}
              >
                <UserRound className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className={`mb-0.5 text-xs font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  You · Founder
                </div>
                {lastPrompt ? (
                  <p
                    className={`mt-1 inline-block rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed sm:text-sm ${
                      isDark
                        ? 'border border-slate-700 bg-slate-800/90 text-slate-100'
                        : 'border border-slate-200 bg-white text-slate-800 shadow-sm'
                    }`}
                  >
                    {lastPrompt}
                  </p>
                ) : (
                  <div className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Try a starter prompt below, or ask your own HR question.
                  </div>
                )}
              </div>
            </div>

            {/* AI Response Display with Clean Markdown Rendering */}
            {reply && (
              <div className="mt-4 flex items-start gap-3 animate-fadeIn">
                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                    isDark
                      ? 'border border-sky-400/30 bg-sky-500/20 text-sky-400'
                      : 'border border-sky-200 bg-sky-500 text-slate-950 shadow-sm'
                  }`}
                >
                  <Bot className="h-4 w-4" />
                </div>
                <div
                  className={`min-w-0 flex-1 rounded-2xl p-4 sm:p-5 shadow-sm transition-colors ${
                    isDark
                      ? 'border border-slate-800 bg-slate-950/90'
                      : 'border border-sky-100/90 bg-white ring-1 ring-sky-500/10'
                  }`}
                >
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`text-[11px] font-bold font-mono tracking-wide ${
                        isDark ? 'text-sky-300' : 'text-sky-700'
                      }`}
                    >
                      Hercules AI · {channelCopy[replyChannel || channel].label}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isFallback && (
                        <>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-mono font-semibold ${
                              isDark
                                ? 'bg-amber-500/15 text-amber-300 border border-amber-400/30'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                          >
                            Sample response · live AI busy
                          </span>
                          {lastPrompt && (
                            <button
                              type="button"
                              onClick={() => void askHercules(lastPrompt)}
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-mono font-semibold transition ${
                                isDark
                                  ? 'border border-sky-400/30 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
                                  : 'border border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100'
                              }`}
                            >
                              <RotateCcw className="h-2.5 w-2.5" />
                              Retry
                            </button>
                          )}
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => void copyReply()}
                        aria-label="Copy AI reply"
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-mono font-semibold transition ${
                          isDark
                            ? 'border border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
                            : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {copiedReply ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                        <span>{copiedReply ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>
                  <FormattedAiReply content={reply} isDark={isDark} />
                  <div className={`mt-4 flex flex-wrap items-center gap-2 border-t pt-3 ${isDark ? 'border-slate-800' : 'border-slate-100'}`}>
                    <span className={`text-[10px] font-mono uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Follow up:
                    </span>
                    {(suggestions.length > 0 ? suggestions : starterPrompts.filter((prompt) => prompt !== lastPrompt).slice(0, 2)).map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void askHercules(prompt)}
                        className={`rounded-lg px-2.5 py-1 text-left text-[11px] font-medium transition ${
                          isDark
                            ? 'border border-slate-700 bg-slate-900 text-sky-300 hover:border-sky-500/50'
                            : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-sky-300 hover:bg-sky-50/50 hover:text-sky-900'
                        }`}
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Loading Indicator */}
            {isLoading && (
              <div
                className={`mt-4 flex items-center gap-2.5 rounded-2xl border p-3.5 text-xs font-mono ${
                  isDark
                    ? 'border-sky-500/20 bg-slate-950/60 text-sky-300'
                    : 'border-sky-200 bg-white text-sky-700 shadow-sm'
                }`}
                role="status"
                aria-live="polite"
              >
                <span
                  className={`h-2 w-2 shrink-0 rounded-full animate-ping ${isDark ? 'bg-sky-400' : 'bg-sky-600'}`}
                />
                <span>Preparing a structured response for {channelCopy[channel].label}…</span>
              </div>
            )}

            {/* Error Message */}
            {error && (
              <div
                role="alert"
                className={`mt-4 rounded-xl border p-3 text-xs ${
                  isDark
                    ? 'border-rose-500/40 bg-rose-950/50 text-rose-200'
                    : 'border-rose-200 bg-rose-50 text-rose-700'
                }`}
              >
                {error}
              </div>
            )}

            {/* Starter Prompt Chips */}
            {!reply && !isLoading && !error && (
              <div className="mt-4 flex flex-wrap gap-2">
                {starterPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => askHercules(prompt)}
                    className={`rounded-xl px-3.5 py-2 text-left text-xs font-medium transition-all ${
                      isDark
                        ? 'border border-slate-700/80 bg-slate-800/80 text-sky-300 hover:border-sky-500/50 hover:bg-slate-800'
                        : 'border border-slate-200 bg-white text-slate-700 shadow-sm hover:border-sky-300 hover:bg-sky-50/50 hover:text-sky-900'
                    }`}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Form Input Bar */}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void askHercules(input);
            }}
            className={`flex items-center gap-2.5 border-t p-3 sm:p-4 transition-colors ${
              isDark ? 'border-slate-800 bg-slate-950' : 'border-slate-100 bg-slate-50/60'
            }`}
          >
            <input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              disabled={isLoading}
              maxLength={4000}
              aria-label="Ask Hercules AI"
              placeholder={`Ask an HR question (${channelCopy[channel].label})…`}
              className={`w-full rounded-xl px-4 py-2.5 text-xs transition-all focus:outline-none focus:ring-1 disabled:opacity-60 sm:text-sm ${
                isDark
                  ? 'border border-slate-700 bg-slate-900/90 text-white placeholder-slate-400 focus:border-sky-400 focus:ring-sky-400'
                  : 'border border-slate-200 bg-white text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:ring-sky-500 shadow-inner'
              }`}
            />
            <button
              type="submit"
              disabled={!input.trim() || isLoading}
              className={`flex shrink-0 items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-extrabold shadow-sm transition active:scale-95 ${
                isDark
                  ? 'bg-sky-400 text-slate-950 hover:bg-sky-300 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-400'
                  : 'bg-sky-600 text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500'
              }`}
            >
              <Send className="h-3.5 w-3.5" />
              <span>Ask</span>
            </button>
          </form>

          {/* Bottom Card Footer */}
          <div
            className={`flex flex-col gap-2 border-t px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5 transition-colors ${
              isDark ? 'border-slate-800 bg-slate-950/80' : 'border-slate-100 bg-slate-50/80'
            }`}
          >
            <span className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              AI prepares · CHRO decides · approved work gets executed
            </span>
            <button
              type="button"
              onClick={onOpenAddSlackModal}
              className={`text-left text-xs font-bold transition sm:text-right ${
                isDark ? 'text-sky-300 hover:text-white' : 'text-sky-700 hover:text-sky-900'
              }`}
            >
              Request workspace setup →
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};

