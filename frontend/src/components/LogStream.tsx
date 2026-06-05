import React, { useRef, useEffect, useState } from 'react';
import { Terminal, ChevronDown, ChevronUp } from 'lucide-react';

interface LogEntry {
  timestamp: string;
  level: string;
  source: string;
  message: string;
}

interface LogStreamProps {
  logs: LogEntry[];
}

const LogStream: React.FC<LogStreamProps> = ({ logs }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isExpanded, setIsExpanded] = useState(true);
  const [autoScroll, setAutoScroll] = useState(true);

  useEffect(() => {
    if (autoScroll && containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [logs, autoScroll]);

  const getSourceClass = (source: string) => {
    switch (source.toLowerCase()) {
      case 'mcp': return 'source-mcp';
      case 'ap2': return 'source-ap2';
      case 'success': return 'source-success';
      case 'error': return 'source-error';
      default: return 'source-system';
    }
  };

  const getLevelBracket = (source: string) => {
    switch (source.toLowerCase()) {
      case 'mcp': return '[MCP]';
      case 'ap2': return '[AP2]';
      case 'success': return '[✓]';
      case 'error': return '[✗]';
      default: return '[SYS]';
    }
  };

  return (
    <div className="glass-panel overflow-hidden">
      {/* Header */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center justify-between px-4 py-2.5 border-b border-white/[0.04] hover:bg-white/[0.02] transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2">
          <Terminal className="w-3.5 h-3.5 text-ink-tertiary" />
          <span className="text-[10px] font-mono font-bold text-ink-tertiary tracking-[0.15em] uppercase">
            Execution Trace
          </span>
          <span className="text-[10px] font-mono text-ink-tertiary">
            ({logs.length} entries)
          </span>
        </div>
        {isExpanded ? (
          <ChevronDown className="w-3.5 h-3.5 text-ink-tertiary" />
        ) : (
          <ChevronUp className="w-3.5 h-3.5 text-ink-tertiary" />
        )}
      </button>

      {/* Log entries */}
      {isExpanded && (
        <div
          ref={containerRef}
          className="max-h-[180px] overflow-y-auto px-4 py-2"
          onScroll={(e) => {
            const el = e.currentTarget;
            const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 20;
            setAutoScroll(atBottom);
          }}
        >
          {logs.length === 0 ? (
            <div className="py-4 text-center">
              <span className="text-xs text-ink-tertiary font-mono">
                Waiting for agent execution...
              </span>
            </div>
          ) : (
            logs.map((log, i) => (
              <div key={i} className="log-entry" style={{ animationDelay: `${i * 20}ms` }}>
                <span className="timestamp">{log.timestamp}</span>
                {' '}
                <span className={getSourceClass(log.source)}>
                  {getLevelBracket(log.source)}
                </span>
                {' '}
                <span className="text-ink-secondary">{log.message}</span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};

export default LogStream;
