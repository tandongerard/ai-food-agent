import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { User, Shield, Brain, Save, Settings, BrainCircuit, Loader2 } from 'lucide-react';

interface ProfileMenuProps {
  isOpen: boolean;
  onClose: () => void;
  onLiveFireToggle: (enable: boolean) => void;
}

const ProfileMenu: React.FC<ProfileMenuProps> = ({ isOpen, onClose, onLiveFireToggle }) => {
  const [profile, setProfile] = useState<{name: string, enableRealOrder: boolean, memory: string[]}>({
    name: 'Loading...',
    enableRealOrder: false,
    memory: []
  });
  const [directives, setDirectives] = useState<string>('');
  const [profileName, setProfileName] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  useEffect(() => {
    if (isOpen) {
      fetch('/api/profile').then(r => r.json()).then(data => {
        setProfile(data);
        setProfileName(data.name || '');
      });
      fetch('/api/settings').then(r => r.json()).then(data => {
        setDirectives(data.directives || '');
      });
    }
  }, [isOpen]);

  const handleToggleLiveFire = async () => {
    const newVal = !profile.enableRealOrder;
    setProfile(p => ({ ...p, enableRealOrder: newVal }));
    onLiveFireToggle(newVal);
    await fetch('/api/settings/toggle-real', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enable: newVal })
    });
  };

  const handleSaveDirectives = async () => {
    setIsSaving(true);
    await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ directives, userName: profileName })
    });
    setProfile(p => ({ ...p, name: profileName }));
    setIsSaving(false);
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 2000);
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        className="modal-backdrop z-50 flex items-center justify-center"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      >
        <motion.div
          className="modal-card max-w-lg w-full relative overflow-y-auto max-h-[90vh]"
          initial={{ opacity: 0, y: 24, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 24, scale: 0.96 }}
          transition={{ type: 'spring', damping: 25, stiffness: 300 }}
          onClick={e => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center gap-4 mb-6 flex-shrink-0">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-swiggy to-swiggy-dark flex items-center justify-center shadow-lg border border-white/10">
              <User className="w-7 h-7 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-2xl font-bold text-ink-primary">{profile.name}</h2>
                <div className="bg-green-500/10 text-green-500 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 border border-green-500/20">
                  <Shield className="w-3 h-3" />
                  Verified
                </div>
              </div>
              <p className="text-sm text-ink-secondary">Swiggy Identity Linked</p>
            </div>
          </div>

          <div className="space-y-6">
            {/* Live Fire Mode */}
            <div className="p-4 rounded-2xl bg-black/20 border border-white/5 flex items-start gap-4">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-inner ${profile.enableRealOrder ? 'bg-red-500/20 text-red-500 border border-red-500/30' : 'bg-primary/20 text-primary border border-primary/30'}`}>
                <Settings className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between mb-1">
                  <h3 className="font-semibold text-ink-primary">Live-Fire Mode</h3>
                  <button 
                    onClick={handleToggleLiveFire}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${profile.enableRealOrder ? 'bg-red-500' : 'bg-white/10'}`}
                  >
                    <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${profile.enableRealOrder ? 'translate-x-6' : 'translate-x-1'}`} />
                  </button>
                </div>
                <p className="text-xs text-ink-tertiary leading-relaxed">
                  {profile.enableRealOrder 
                    ? "Live ordering is active. The agent will place real orders on Swiggy and deduct money via AP2."
                    : "Simulation mode active. The agent will only add items to your Swiggy cart."}
                </p>
              </div>
            </div>

            {/* Display Name Input */}
            <div>
              <div className="flex items-center gap-2 mb-3">
                <User className="w-4 h-4 text-swiggy" />
                <h3 className="font-semibold text-ink-primary">Display Name</h3>
              </div>
              <input
                type="text"
                value={profileName}
                onChange={e => setProfileName(e.target.value)}
                placeholder="Enter your name"
                className="w-full bg-black/30 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-on-surface focus:outline-none focus:border-swiggy/50"
              />
            </div>

            {/* Agent Directives */}
            <div>
              <div className="flex items-center gap-2 mb-3">
                <BrainCircuit className="w-4 h-4 text-accent-purple" />
                <h3 className="font-semibold text-ink-primary">Agent Directives</h3>
              </div>
              <p className="text-xs text-ink-tertiary mb-3">Hardcoded rules injected into MealOS's reasoning engine.</p>
              <textarea
                value={directives}
                onChange={e => setDirectives(e.target.value)}
                placeholder="e.g., 'I am strictly vegetarian', 'Always look for 4+ rating'"
                className="w-full h-24 bg-black/30 border border-white/10 rounded-xl p-3 text-sm text-on-surface placeholder:text-on-surface-variant/30 focus:outline-none focus:border-accent-purple/50 resize-none font-mono"
              />
              <div className="flex justify-end mt-2">
                <button 
                  onClick={handleSaveDirectives}
                  disabled={isSaving}
                  className="flex items-center gap-2 bg-white/5 hover:bg-white/10 border border-white/10 px-4 py-1.5 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
                >
                  {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  {saveSuccess ? 'Saved!' : 'Save Directives'}
                </button>
              </div>
            </div>

            {/* Agent Memory */}
            <div>
              <div className="flex items-center gap-2 mb-3">
                <Brain className="w-4 h-4 text-swiggy" />
                <h3 className="font-semibold text-ink-primary">Agent Memory</h3>
              </div>
              <div className="bg-black/20 border border-white/5 rounded-xl p-4 space-y-2">
                {profile.memory.map((mem, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <div className="w-1.5 h-1.5 rounded-full bg-swiggy mt-1.5 shrink-0" />
                    <p className="text-sm text-ink-secondary">{mem}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};

export default ProfileMenu;
