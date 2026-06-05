import React, { useRef, useEffect, useState } from 'react';
import { Terminal, CheckCircle2, Loader2, XCircle, ChevronRight, ChevronDown, Clock } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface ToolCall {
  tool: string;
  status: 'calling' | 'success' | 'error';
  params?: Record<string, unknown>;
  data?: unknown;
  error?: string;
  durationMs?: number;
}

interface LogEntry {
  timestamp: string;
  level: string;
  source: string;
  message: string;
}

interface ExecutionTraceProps {
  logs: LogEntry[];
  toolCalls: ToolCall[];
  isActive: boolean;
}

const ExecutionTrace: React.FC<ExecutionTraceProps> = ({ logs, toolCalls, isActive }) => {
  const logsRef = useRef<HTMLDivElement>(null);
  const [activeTab, setActiveTab] = useState<'logs' | 'tools'>('logs');
  const [autoScroll, setAutoScroll] = useState(true);
  const [expandedTool, setExpandedTool] = useState<number | null>(null);

  useEffect(() => {
    if (autoScroll && logsRef.current) {
      logsRef.current.scrollTop = logsRef.current.scrollHeight;
    }
  }, [logs, toolCalls, autoScroll]);

  const formatTime = (ts: string) => {
    try {
      const d = new Date(ts);
      return d.toLocaleTimeString('en-US', { hour12: true, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch { return ts; }
  };

  const getSourceColor = (source: string) => {
    switch (source.toLowerCase()) {
      case 'mcp': return '#06b6d4';
      case 'ap2': return '#a855f7';
      case 'agent': case 'success': return '#10b981';
      case 'error': return '#f43f5e';
      default: return '#f59e0b';
    }
  };

  const getSourceLabel = (source: string) => {
    switch (source.toLowerCase()) {
      case 'mcp': return 'MCP';
      case 'ap2': return 'AP2';
      case 'agent': case 'success': return '✓';
      case 'error': return '✗';
      default: return 'SYS';
    }
  };

  const getToolIcon = (status: string) => {
    if (status === 'calling') return <Loader2 style={{ width: 14, height: 14, color: '#06b6d4', animation: 'spin 1s linear infinite' }} />;
    if (status === 'success') return <CheckCircle2 style={{ width: 14, height: 14, color: '#10b981' }} />;
    return <XCircle style={{ width: 14, height: 14, color: '#f43f5e' }} />;
  };

  if (!isActive && logs.length === 0) return null;

  return (
    <div style={{
      background: 'rgba(255,255,255,0.03)',
      border: '1px solid rgba(255,255,255,0.06)',
      borderRadius: 16,
      display: 'flex',
      flexDirection: 'column',
      height: '100%',
      minHeight: 0,
      overflow: 'hidden',
    }}>
      {/* Header */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '12px 16px',
        borderBottom: '1px solid rgba(255,255,255,0.04)',
      }}>
        <Terminal style={{ width: 14, height: 14, color: '#06b6d4' }} />
        <span style={{ fontSize: 10, fontFamily: 'JetBrains Mono, monospace', fontWeight: 700, color: 'rgba(255,255,255,0.4)', letterSpacing: '0.15em', textTransform: 'uppercase' as const }}>
          Execution Trace
        </span>
        <span style={{ fontSize: 10, fontFamily: 'JetBrains Mono, monospace', color: 'rgba(255,255,255,0.3)', marginLeft: 'auto' }}>
          {logs.length} entries
        </span>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
        {(['logs', 'tools'] as const).map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            style={{
              flex: 1,
              padding: '8px 12px',
              background: activeTab === tab ? 'rgba(255,255,255,0.04)' : 'transparent',
              border: 'none',
              borderBottom: activeTab === tab ? '2px solid #06b6d4' : '2px solid transparent',
              color: activeTab === tab ? '#e2e8f0' : 'rgba(255,255,255,0.3)',
              fontSize: 11,
              fontFamily: 'JetBrains Mono, monospace',
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.2s',
              textTransform: 'uppercase' as const,
              letterSpacing: '0.1em',
            }}
          >
            {tab === 'logs' ? `Logs (${logs.length})` : `Tools (${toolCalls.length})`}
          </button>
        ))}
      </div>

      {/* Content */}
      <div
        ref={logsRef}
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '8px 12px',
          minHeight: 0,
        }}
        onScroll={(e) => {
          const el = e.currentTarget;
          setAutoScroll(el.scrollHeight - el.scrollTop - el.clientHeight < 20);
        }}
      >
        {activeTab === 'logs' ? (
          logs.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center' }}>
              <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.25)', fontFamily: 'JetBrains Mono, monospace' }}>
                Waiting for agent execution...
              </span>
            </div>
          ) : (
            logs.map((log, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, x: 8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.15, delay: Math.min(i * 0.02, 0.5) }}
                style={{
                  padding: '4px 0',
                  fontFamily: 'JetBrains Mono, monospace',
                  fontSize: 11,
                  lineHeight: 1.6,
                  borderBottom: '1px solid rgba(255,255,255,0.02)',
                }}
              >
                <span style={{ color: 'rgba(255,255,255,0.2)', marginRight: 6 }}>
                  {formatTime(log.timestamp)}
                </span>
                <span style={{ color: getSourceColor(log.source), fontWeight: 700, marginRight: 6 }}>
                  [{getSourceLabel(log.source)}]
                </span>
                <span style={{ color: 'rgba(255,255,255,0.65)' }}>{log.message}</span>
              </motion.div>
            ))
          )
        ) : (
          toolCalls.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center' }}>
              <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.25)', fontFamily: 'JetBrains Mono, monospace' }}>
                No tool calls yet...
              </span>
            </div>
          ) : (
            toolCalls.map((tc, i) => (
              <motion.div
                key={`${tc.tool}-${i}`}
                initial={{ opacity: 0, x: 8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.2 }}
                style={{
                  background: 'rgba(255,255,255,0.02)',
                  border: '1px solid rgba(255,255,255,0.04)',
                  borderRadius: 10,
                  marginBottom: 6,
                  overflow: 'hidden',
                }}
              >
                <button
                  onClick={() => setExpandedTool(expandedTool === i ? null : i)}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 12px',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: '#e2e8f0',
                  }}
                >
                  {getToolIcon(tc.status)}
                  <span style={{ fontSize: 11, fontFamily: 'JetBrains Mono, monospace', fontWeight: 600, flex: 1, textAlign: 'left' }}>
                    {tc.tool}
                  </span>
                  {tc.durationMs !== undefined && (
                    <span style={{
                      display: 'flex', alignItems: 'center', gap: 3,
                      fontSize: 9, fontFamily: 'JetBrains Mono, monospace',
                      color: 'rgba(255,255,255,0.35)',
                      background: 'rgba(255,255,255,0.04)',
                      padding: '2px 6px', borderRadius: 4,
                    }}>
                      <Clock style={{ width: 9, height: 9 }} />
                      {tc.durationMs}ms
                    </span>
                  )}
                  {expandedTool === i ? (
                    <ChevronDown style={{ width: 12, height: 12, color: 'rgba(255,255,255,0.3)' }} />
                  ) : (
                    <ChevronRight style={{ width: 12, height: 12, color: 'rgba(255,255,255,0.3)' }} />
                  )}
                </button>
                <AnimatePresence>
                  {expandedTool === i && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      style={{ overflow: 'hidden' }}
                    >
                      <div style={{
                        padding: '8px 12px',
                        borderTop: '1px solid rgba(255,255,255,0.04)',
                        fontSize: 10,
                        fontFamily: 'JetBrains Mono, monospace',
                        color: 'rgba(255,255,255,0.4)',
                        maxHeight: 150,
                        overflowY: 'auto',
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-all' as const,
                      }}>
                        {tc.error && <div style={{ color: '#f43f5e', marginBottom: 4 }}>Error: {tc.error}</div>}
                        {tc.params && <div style={{ marginBottom: 4 }}>Params: {JSON.stringify(tc.params, null, 2)}</div>}
                        {tc.data && <div>Result: {typeof tc.data === 'string' ? tc.data.substring(0, 200) : JSON.stringify(tc.data, null, 2).substring(0, 200)}</div>}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            ))
          )
        )}
      </div>
    </div>
  );
};

export default ExecutionTrace;
