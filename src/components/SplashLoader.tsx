import { useState, useEffect } from "react";
import { motion } from "motion/react";
import { Lock, Flame, Radio, Sparkles } from "lucide-react";

interface SplashLoaderProps {
  onComplete: () => void;
}

export default function SplashLoader({ onComplete }: SplashLoaderProps) {
  const [secondsLeft, setSecondsLeft] = useState(10);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    // Exact 10 seconds total duration
    const duration = 10000; 
    const startTime = Date.now();

    const timerInterval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const currentProgress = Math.min((elapsed / duration) * 100, 100);
      setProgress(currentProgress);

      const computedSeconds = Math.max(0, Math.ceil((duration - elapsed) / 1000));
      setSecondsLeft(computedSeconds);

      if (elapsed >= duration) {
        clearInterval(timerInterval);
        onComplete();
      }
    }, 50);

    return () => clearInterval(timerInterval);
  }, [onComplete]);

  return (
    <div className="fixed inset-0 z-50 bg-[#050508] flex flex-col items-center justify-between py-12 px-6 overflow-hidden select-none font-sans">
      
      {/* Cinematic dark red ambient spotlights */}
      <div className="absolute inset-0 bg-radial-gradient from-red-950/25 via-transparent to-transparent opacity-80 pointer-events-none" />
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[600px] h-[600px] bg-red-600/[0.03] rounded-full filter blur-[120px] pointer-events-none animate-pulse-intense" />
      
      {/* Retro VHS overlay texture / Scan lines */}
      <div className="absolute inset-0 pointer-events-none opacity-[0.035] mix-blend-overlay bg-[linear-gradient(rgba(18,16,16,0)_50%,_rgba(0,0,0,0.25)_50%),_linear-gradient(90deg,_rgba(255,0,0,0.06),_rgba(0,255,0,0.02),_rgba(0,0,255,0.06))] bg-[size:100%_4px,_6px_100%]" />

      {/* Decorative Top subtle coordinates */}
      <motion.div 
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 0.6, y: 0 }}
        transition={{ duration: 1.5 }}
        className="w-full max-w-5xl flex justify-between items-center text-[9px] text-red-500/50 uppercase tracking-[0.25em] font-mono"
      >
        <span>SYS.LOC: //STRANGE_BOND</span>
        <span>STATUS: INITIATING SECURE COMPANION</span>
      </motion.div>

      {/* Central Hero Core (Stranger Logo and Animations) */}
      <div className="flex-1 flex flex-col items-center justify-center relative w-full max-w-lg">
        
        {/* Mystic Portal Logo Container */}
        <motion.div
          initial={{ scale: 0.85, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 2, ease: "easeOut" }}
          className="relative w-36 h-36 flex items-center justify-center mb-8"
        >
          {/* Animated Retro Neon Rings */}
          <div className="absolute inset-0 rounded-full border border-red-500/10 animate-spin" style={{ animationDuration: "25s" }} />
          
          <div className="absolute inset-2 rounded-full border-2 border-dashed border-red-605/20 animate-spin" style={{ animationDuration: "12s", animationDirection: "reverse" }} />
          
          <motion.div 
            animate={{ 
              boxShadow: [
                "0 0 15px rgba(239, 68, 68, 0.2)",
                "0 0 35px rgba(239, 68, 68, 0.6)",
                "0 0 15px rgba(239, 68, 68, 0.2)"
              ]
            }}
            transition={{ repeat: Infinity, duration: 3, ease: "easeInOut" }}
            className="absolute inset-6 rounded-full bg-black/80 border-2 border-red-600 flex items-center justify-center border-neon-red relative"
          >
            {/* The Stranger Flame combined with secure lock & radio signal */}
            <div className="relative group flex items-center justify-center">
              <Radio className="absolute w-14 h-14 text-red-500/20 animate-ping" style={{ animationDuration: "3s" }} />
              <Flame className="w-10 h-10 text-red-500 filter drop-shadow-[0_0_8px_rgba(239,68,68,0.85)]" />
              <div className="absolute -bottom-1 -right-1 bg-black p-0.5 rounded-full border border-red-500/40">
                <Lock className="w-3.5 h-3.5 text-red-500" />
              </div>
            </div>
            
            <Sparkles className="absolute top-2 right-2 w-3 h-3 text-red-400 opacity-60 animate-pulse" />
          </motion.div>
        </motion.div>

        {/* Cinematic Title Blocks (Stranger Things Vibe) */}
        <div className="flex flex-col items-center justify-center text-center">
          
          {/* Upper Glowing Frame Line */}
          <motion.div 
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: "90%", opacity: 0.85 }}
            transition={{ delay: 0.8, duration: 1.8, ease: "easeInOut" }}
            className="h-[2px] bg-red-600 shadow-[0_0_10px_#ef4444]"
          />

          <h1 className="my-2 select-none overflow-hidden py-1 px-4">
            <motion.span 
              initial={{ opacity: 0, letterSpacing: "-0.2em" }}
              animate={{ opacity: 1, letterSpacing: "0.15em" }}
              transition={{ duration: 2.8, ease: "easeOut" }}
              className="text-[#fca5a5] font-stranger font-black text-4xl md:text-5xl uppercase tracking-[0.15em] block neon-glow-red"
            >
              STRANGE
            </motion.span>
            
            <motion.span 
              initial={{ opacity: 0, letterSpacing: "-0.2em", scale: 0.95 }}
              animate={{ opacity: 1, letterSpacing: "0.22em", scale: 1 }}
              transition={{ delay: 0.6, duration: 3, ease: "easeOut" }}
              className="text-red-600 font-stranger font-black text-5xl md:text-6xl uppercase tracking-[0.22em] block neon-glow-red mt-2"
            >
              BOND
            </motion.span>
          </h1>

          {/* Lower Glowing Frame Line */}
          <motion.div 
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: "90%", opacity: 0.85 }}
            transition={{ delay: 0.8, duration: 1.8, ease: "easeInOut" }}
            className="h-[2px] bg-red-600 shadow-[0_0_10px_#ef4444] mb-3"
          />

          {/* Secure slogan */}
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.6 }}
            transition={{ delay: 2, duration: 1 }}
            className="text-[10px] text-red-100 font-mono tracking-[0.3em] uppercase mt-2 select-none"
          >
            END-TO-END CRYPTOGRAPHIC CHAMBER
          </motion.p>
        </div>

        {/* Center countdown timer display */}
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.5 }}
          className="mt-14 px-4 py-2 border border-red-500/10 bg-red-950/20 backdrop-blur rounded-lg text-center"
        >
          <span className="text-xs text-red-400 font-mono uppercase tracking-[0.15em]">
            INITIATING CONNECTION IN <strong className="text-red-500 font-bold ml-1 font-mono text-sm">{secondsLeft}s</strong>
          </span>
        </motion.div>
      </div>

      {/* Footer Element (Including Developed By Deepak Patil & Progress Bar) */}
      <div className="w-full max-w-md flex flex-col items-center gap-6 z-10">
        
        {/* Linear Progress bar */}
        <div className="w-full h-[3px] bg-red-950/40 rounded-full overflow-hidden relative border border-white/[0.02]">
          <motion.div 
            id="splash-loading-bar"
            className="h-full bg-gradient-to-r from-red-600 to-red-400 shadow-[0_0_8px_#ef4444]"
            style={{ width: `${progress}%` }}
          />
        </div>

        {/* Developed attribution */}
        <motion.div 
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 1, duration: 1.2 }}
          className="text-center"
        >
          <span className="text-[10px] text-red-500/40 uppercase tracking-[0.3em] font-mono block mb-1">
            ORIGINAL DESIGN & ENGINE
          </span>
          <span className="text-[#fca5a5] font-stranger font-bold text-sm tracking-[0.25em] uppercase hover:text-red-400 transition-colors drop-shadow-[0_0_6px_rgba(239,68,68,0.3)]">
            DEVELOPED BY DEEPAK PATIL
          </span>
        </motion.div>
      </div>
    </div>
  );
}
