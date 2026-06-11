import React from 'react';
import { History, LogIn, LogOut, CheckCircle } from 'lucide-react';

interface HeaderProps {
  status: string;
  orderCount: number;
  onOpenHistory: () => void;
  isActive: boolean;
  authenticated?: boolean;
  onLogin?: () => void;
  onLogout?: () => void;
  imOrderCount?: number;
  onOpenInstamartHistory?: () => void;
}

const Header: React.FC<HeaderProps> = ({
  status,
  orderCount,
  onOpenHistory,
  isActive,
  authenticated = false,
  onLogin,
  onLogout,
  imOrderCount = 0,
  onOpenInstamartHistory,
}) => {
  const getStatusInfo = () => {
    if (status === 'idle' || status === 'completed') return { label: 'READY', dotClass: 'online' };
    return { label: 'WORKING', dotClass: 'processing' };
  };
  const statusInfo = getStatusInfo();

  return (
    <header className={`w-full sticky top-0 z-50 transition-all duration-500 ${
      isActive
        ? 'bg-void/90 backdrop-blur-xl border-b border-white/[0.04]'
        : 'bg-transparent'
    }`}>
      <div className="max-w-4xl mx-auto px-6 h-14 flex items-center justify-between">
        {/* Left — Logo */}
        <div className="flex items-center gap-2">
          <h1 className="text-lg font-extrabold tracking-tight">
            <span className="gradient-text">Meal</span>
            <span className="text-ink-primary">OS</span>
          </h1>
          {isActive && (
            <div className="flex items-center gap-1.5 ml-3 px-2 py-0.5 rounded-full border border-white/[0.04]">
              <span className={`status-dot ${statusInfo.dotClass}`} />
              <span className="text-[9px] font-mono text-ink-tertiary tracking-wider">
                {statusInfo.label}
              </span>
            </div>
          )}
        </div>

        {/* Right */}
        <div className="flex items-center gap-3">
          {/* Swiggy Auth Button */}
          {authenticated ? (
            <button
              onClick={onLogout}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs
                         bg-emerald-500/10 text-emerald-400 border border-emerald-500/20
                         hover:bg-emerald-500/20 transition-all duration-200"
              title="Connected to Swiggy — click to disconnect"
            >
              <CheckCircle className="w-3 h-3" />
              <span className="hidden sm:inline">Swiggy</span>
            </button>
          ) : (
            <button
              onClick={onLogin}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs
                         bg-swiggy/10 text-swiggy border border-swiggy/20
                         hover:bg-swiggy/20 transition-all duration-200 animate-pulse"
              title="Connect your Swiggy account"
            >
              <LogIn className="w-3 h-3" />
              <span className="hidden sm:inline">Connect Swiggy</span>
            </button>
          )}

          {/* History */}
          <button
            onClick={onOpenHistory}
            className="flex items-center gap-1.5 text-ink-tertiary hover:text-ink-secondary transition-colors text-xs"
          >
            <History className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">History</span>
            {orderCount > 0 && (
              <span className="min-w-[16px] h-[16px] rounded-full bg-swiggy/80 text-white text-[9px] font-bold flex items-center justify-center">
                {orderCount}
              </span>
            )}
          </button>

          {/* Instamart History */}
          {onOpenInstamartHistory && (
            <button
              onClick={onOpenInstamartHistory}
              className="flex items-center gap-1.5 text-ink-tertiary hover:text-ink-secondary transition-colors text-xs"
            >
              <History className="w-3.5 h-3.5 text-pink-500" />
              <span className="hidden sm:inline">IM History</span>
              {imOrderCount > 0 && (
                <span className="min-w-[16px] h-[16px] rounded-full bg-gradient-to-r from-pink-500 to-orange-500 text-white text-[9px] font-bold flex items-center justify-center">
                  {imOrderCount}
                </span>
              )}
            </button>
          )}
        </div>
      </div>
    </header>
  );
};

export default Header;
