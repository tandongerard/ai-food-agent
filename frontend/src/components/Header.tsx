import React from 'react';
import { LogIn, LogOut, CheckCircle, User } from 'lucide-react';

interface HeaderProps {
  status: string;
  orderCount: number;
  imOrderCount: number;
  onOpenHistory: () => void;
  onOpenInstamartHistory: () => void;
  isActive: boolean;
  authenticated: boolean;
  onLogin: () => void;
  onLogout: () => void;
  onOpenProfile: () => void;
}

const Header: React.FC<HeaderProps> = ({
  status,
  orderCount,
  imOrderCount,
  onOpenHistory,
  onOpenInstamartHistory,
  isActive,
  authenticated,
  onLogin,
  onLogout,
  onOpenProfile,
}) => {
  const totalOrders = orderCount + imOrderCount;

  return (
    <nav className="fixed top-0 left-0 w-full z-50 flex justify-between items-center px-8 h-16 bg-background/80 backdrop-blur-xl border-b border-white/10">
      {/* Left — Logo & Status */}
      <div className="flex items-center gap-4">
        <h1 className="text-2xl font-black tracking-tight">
          <span className="gradient-text">Meal</span>
          <span className="text-ink-primary">OS</span>
        </h1>
        {isActive && (
          <div className="flex items-center gap-2 px-3 py-1 rounded-full border border-white/10 bg-white/5">
            <span className={`w-2 h-2 rounded-full ${status === 'idle' || status === 'completed' ? 'bg-emerald-400 shadow-[0_0_8px_#34D399]' : 'bg-amber-400 shadow-[0_0_8px_#F59E0B] animate-pulse'}`} />
            <span className="text-[10px] font-mono text-on-surface-variant tracking-wider uppercase">
              {status === 'idle' || status === 'completed' ? 'READY' : 'WORKING'}
            </span>
          </div>
        )}
      </div>

      {/* Center/Right Links */}
      <div className="flex items-center gap-6">
        <div className="hidden md:flex items-center gap-8 mr-4">
          <div className="text-primary font-bold border-b-2 border-primary pb-1 text-sm flex items-center gap-2">
            Dashboard
            {totalOrders > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-primary/20 text-primary text-[10px]">
                {totalOrders} Orders
              </span>
            )}
          </div>
          
          <button 
            onClick={onOpenHistory}
            className="text-on-surface-variant font-medium hover:text-primary transition-colors text-sm flex items-center gap-1"
          >
            History
            {orderCount > 0 && (
              <span className="ml-1 w-4 h-4 rounded-full bg-surface-bright text-[9px] flex items-center justify-center">
                {orderCount}
              </span>
            )}
          </button>
          
          {onOpenInstamartHistory && (
            <button 
              onClick={onOpenInstamartHistory}
              className="text-on-surface-variant font-medium hover:text-primary transition-colors text-sm flex items-center gap-1"
            >
              IM History
              {imOrderCount > 0 && (
                <span className="ml-1 w-4 h-4 rounded-full bg-surface-bright text-[9px] flex items-center justify-center">
                  {imOrderCount}
                </span>
              )}
            </button>
          )}
        </div>

        {/* Auth Button */}
        {authenticated ? (
          <button
            onClick={onLogout}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20 transition-all duration-200"
            title="Connected to Swiggy — click to disconnect"
          >
            <CheckCircle className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Swiggy Connected</span>
          </button>
        ) : (
          <button
            onClick={onLogin}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs bg-primary-container/10 text-primary-container border border-primary-container/20 hover:bg-primary-container/20 transition-all duration-200 animate-pulse"
            title="Connect your Swiggy account"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Connect Swiggy</span>
          </button>
        )}

          {/* Profile Action */}
          <button 
            className="w-10 h-10 rounded-xl bg-white/[0.03] border border-white/5 flex items-center justify-center hover:bg-white/[0.08] hover:scale-105 hover:shadow-glow-sm transition-all"
            onClick={onOpenProfile}
          >
            <User className="w-5 h-5 text-on-surface-variant group-hover:text-swiggy-light transition-colors" />
          </button>
      </div>
    </nav>
  );
};

export default Header;
