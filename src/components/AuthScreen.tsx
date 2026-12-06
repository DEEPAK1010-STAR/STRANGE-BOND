/**
 * @license
 * SPDX-License-Identifier: Apache-2.5
 */

import { useState, FormEvent } from "react";
import { 
  Phone, 
  Lock, 
  User, 
  AlertCircle, 
  Loader2, 
  ArrowRight, 
  Flame, 
  Radio, 
  Eye, 
  EyeOff, 
  KeyRound, 
  RefreshCw, 
  CheckCircle2,
  Sparkles
} from "lucide-react";
import { 
  generateAsymmetricKeyPair, 
  exportPublicKey, 
  exportPrivateKey, 
  encryptPrivateKeyWithPassphrase,
  decryptPrivateKeyWithPassphrase,
  importPrivateKey
} from "../lib/encryption";
import { UserProfile } from "../types";
import { StorageMode, saveUserProfile, searchUserProfileByPhoneNumber, normalizePhoneNumber } from "../lib/storage";

interface AuthScreenProps {
  storageMode: StorageMode;
  onStorageModeChange: (mode: StorageMode) => void;
  onSuccess: (profile: UserProfile, privateKey: CryptoKey, passphrase?: string) => void;
}

export default function AuthScreen({ storageMode, onStorageModeChange, onSuccess }: AuthScreenProps) {
  const [phoneNumber, setPhoneNumber] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [isSignUp, setIsSignUp] = useState(false);
  const [isReset, setIsReset] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showResetOption, setShowResetOption] = useState(false);

  // Custom User DB Sign-In / sign-up / reset controller
  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!phoneNumber.trim() || !password) {
      setError("Please enter both your phone number and password.");
      return;
    }

    const targetPhone = phoneNumber.trim();

    // RESET PASSPHRASE FLOW
    if (isReset) {
      if (password.length < 6) {
        setError("New passphrase must be at least 6 characters long.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Passphrases do not match. Please verify your entry.");
        return;
      }

      setError(null);
      setSuccessMsg(null);
      setLoading(true);

      try {
        const results = await searchUserProfileByPhoneNumber(targetPhone, storageMode);

        // Generate brand-new asymmetric keypair
        const keyPair = await generateAsymmetricKeyPair();
        const pubKeyStr = await exportPublicKey(keyPair.publicKey);
        const privKeyStr = await exportPrivateKey(keyPair.privateKey);

        // Encrypt private key using new entered password
        const cryptoResult = await encryptPrivateKeyWithPassphrase(privKeyStr, password);

        if (results.length > 0) {
          const existingProfile = results[0];
          const updatedProfile: UserProfile = {
            ...existingProfile,
            displayName: displayName.trim() || existingProfile.displayName,
            publicKey: pubKeyStr,
            encryptedPrivateKey: cryptoResult.encrypted,
            privateKeySalt: cryptoResult.salt,
          };

          await saveUserProfile(updatedProfile, storageMode);
          setSuccessMsg("Passphrase reset successfully! Re-keyed cryptographic credentials.");
          setTimeout(() => {
            onSuccess(updatedProfile, keyPair.privateKey, password);
          }, 400);
        } else {
          // If not registered yet, create the node directly with this new passphrase
          const uid = window.crypto.randomUUID ? window.crypto.randomUUID() : Math.random().toString(36).substring(2, 15);
          const finalDisplayName = displayName.trim() || `User-${targetPhone.replace(/\D/g, "").slice(-4) || "Peer"}`;
          const newProfile: UserProfile = {
            uid,
            phoneNumber: targetPhone,
            displayName: finalDisplayName,
            photoURL: `https://api.dicebear.com/7.x/adventurer/svg?seed=${uid}`,
            publicKey: pubKeyStr,
            encryptedPrivateKey: cryptoResult.encrypted,
            privateKeySalt: cryptoResult.salt,
          };

          await saveUserProfile(newProfile, storageMode);
          setSuccessMsg("New node identity registered successfully!");
          setTimeout(() => {
            onSuccess(newProfile, keyPair.privateKey, password);
          }, 400);
        }
      } catch (err: any) {
        console.warn("Reset notice:", err);
        setError(err.message || "Failed to reset passphrase. Please try again.");
      } finally {
        setLoading(false);
      }
      return;
    }

    // NORMAL LOGIN / SIGNUP FLOW
    setError(null);
    setLoading(true);

    try {
      // Query users matching search phoneNumber
      const results = await searchUserProfileByPhoneNumber(targetPhone, storageMode);

      if (results.length === 0) {
        // If they submitted as login without knowing it, switch or guide to Sign Up
        if (!isSignUp) {
          setError("This phone number is not registered yet. Switch to 'Sign Up' below to register a new node.");
          setShowResetOption(false);
          setLoading(false);
          return;
        }

        if (password.length < 6) {
          throw new Error("Password must be at least 6 characters long.");
        }

        // Generate custom Secure User ID (UUID)
        const uid = window.crypto.randomUUID ? window.crypto.randomUUID() : Math.random().toString(36).substring(2, 15);

        // Generate asymmetric pairing
        const keyPair = await generateAsymmetricKeyPair();
        const pubKeyStr = await exportPublicKey(keyPair.publicKey);
        const privKeyStr = await exportPrivateKey(keyPair.privateKey);

        // Encrypt private key using entered password as the passphrase
        const cryptoResult = await encryptPrivateKeyWithPassphrase(privKeyStr, password);

        // Auto-generate display name if empty
        const finalDisplayName = displayName.trim() || `User-${targetPhone.replace(/\D/g, "").slice(-4) || "Peer"}`;

        // Write user profile using the dual-engine adapter
        const newUserProfile: UserProfile = {
          uid,
          phoneNumber: targetPhone,
          displayName: finalDisplayName,
          photoURL: `https://api.dicebear.com/7.x/adventurer/svg?seed=${uid}`,
          publicKey: pubKeyStr,
          encryptedPrivateKey: cryptoResult.encrypted,
          privateKeySalt: cryptoResult.salt,
        };

        await saveUserProfile(newUserProfile, storageMode);
        onSuccess(newUserProfile, keyPair.privateKey, password);
      } else {
        // EXISTING USER LOGIN
        if (isSignUp) {
          setError("This phone number already exists! It has already been linked to an active user node.");
          setShowResetOption(true);
          setLoading(false);
          return;
        }

        const storedProfile = results[0];

        try {
          // Attempt cryptographical decryption check on private key wrapping
          const privKeyJwkStr = await decryptPrivateKeyWithPassphrase(
            storedProfile.encryptedPrivateKey,
            storedProfile.privateKeySalt,
            password
          );

          const importedPrivKey = await importPrivateKey(privKeyJwkStr);
          onSuccess(storedProfile, importedPrivKey, password);
        } catch (decryptErr) {
          // If this is one of the demo accounts (+15551112222 or +15553334444) and standard demo passphrase was entered,
          // auto-heal/re-key the demo account seamlessly so testers never hit an incorrect password block
          if ((targetPhone === "+15551112222" || targetPhone === "+15553334444") && password === "passphrase123") {
            try {
              const keyPair = await generateAsymmetricKeyPair();
              const pubKeyStr = await exportPublicKey(keyPair.publicKey);
              const privKeyStr = await exportPrivateKey(keyPair.privateKey);
              const cryptoResult = await encryptPrivateKeyWithPassphrase(privKeyStr, password);
              const updatedProfile: UserProfile = {
                ...storedProfile,
                publicKey: pubKeyStr,
                encryptedPrivateKey: cryptoResult.encrypted,
                privateKeySalt: cryptoResult.salt,
              };
              await saveUserProfile(updatedProfile, storageMode);
              onSuccess(updatedProfile, keyPair.privateKey, password);
              return;
            } catch (healErr) {
              console.warn("Demo node re-key notice:", healErr);
            }
          }

          setShowResetOption(true);
          setError("Incorrect password for this phone number. Please re-enter your password or click 'Reset Passphrase' below.");
        }
      }
    } catch (err: any) {
      console.warn("Authentication notice:", err);
      setError(err?.message || "An unexpected error occurred during login.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#050508] text-white flex flex-col justify-between relative overflow-hidden font-sans">
      {/* Stranger Red Neon Glowing Ambient Strip */}
      <div className="absolute top-0 left-0 right-0 h-[220px] bg-gradient-to-b from-red-950/40 to-transparent z-0 blur-[40px] opacity-75" />

      {/* Floating Login wrapper */}
      <div className="flex-grow flex flex-col items-center justify-center p-4 relative z-10 my-[40px]">
        {/* Top Header Logo */}
        <div className="flex flex-col items-center select-none mb-6">
          <div className="w-14 h-14 rounded-full bg-black border-2 border-red-600 flex items-center justify-center shadow-[0_0_15px_rgba(239,68,68,0.5)] mb-3 animate-pulse relative">
            <Radio className="absolute w-10 h-10 text-red-500/10 animate-ping" style={{ animationDuration: "3s" }} />
            <Flame className="w-8 h-8 text-red-550 filter drop-shadow-[0_0_6px_#ef4444]" />
          </div>
          <span className="text-3xl font-stranger font-black text-[#fca5a5] tracking-[0.2em] uppercase neon-glow-red select-none">
            STRANGE BOND
          </span>
        </div>

        {/* Crisp clean login card */}
        <div className="w-full max-w-lg bg-[#0d0d12] rounded-2xl p-6 md:p-10 shadow-[0_20px_50px_rgba(0,0,0,0.8),0_0_20px_rgba(239,68,68,0.05)] border border-red-950/40 relative">
          
          <div className="absolute top-0 left-1/4 right-1/4 h-[1px] bg-gradient-to-r from-transparent via-red-550 to-transparent shadow-[0_0_10px_#ef4444]" />

          <div className="text-center mb-6">
            <h2 className="text-lg font-stranger font-bold text-red-100 uppercase tracking-widest">
              {isReset 
                ? "Reset Node Credentials" 
                : isSignUp 
                  ? "Secure Registration Link" 
                  : "Establish Secure Peer Link"}
            </h2>
            <p className="text-xs text-red-100/50 mt-2 max-w-xs mx-auto">
              {isReset
                ? "Set a new passphrase to re-key and encrypt your cryptographic keys for this node."
                : isSignUp 
                  ? "Provision a new ephemeral RSA-OAEP key pair & private passphrase wrapping."
                  : "Unlock and decrypt your client-side cryptographic secrets via password."}
            </p>
          </div>

          {/* Quick Demo Node Selectors for easy testing */}
          {!isReset && (
            <div className="mb-5 p-2.5 rounded-xl bg-red-950/20 border border-red-900/30 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono font-bold text-red-400/80 uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="w-3 h-3 text-red-400" />
                  Quick Test Nodes
                </span>
                <span className="text-[9px] text-red-300/40 font-mono">Pass: passphrase123</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPhoneNumber("+15551112222");
                    setPassword("passphrase123");
                    if (!displayName) setDisplayName("Alpha");
                    setError(null);
                    setShowResetOption(false);
                  }}
                  className="py-1.5 px-2.5 bg-black/40 hover:bg-red-900/20 border border-red-900/40 hover:border-red-600/60 rounded-lg text-left transition-colors cursor-pointer"
                >
                  <div className="text-[11px] font-semibold text-red-200">Alpha</div>
                  <div className="text-[9px] font-mono text-red-400/60">+15551112222</div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPhoneNumber("+15553334444");
                    setPassword("passphrase123");
                    if (!displayName) setDisplayName("Beta");
                    setError(null);
                    setShowResetOption(false);
                  }}
                  className="py-1.5 px-2.5 bg-black/40 hover:bg-red-900/20 border border-red-900/40 hover:border-red-600/60 rounded-lg text-left transition-colors cursor-pointer"
                >
                  <div className="text-[11px] font-semibold text-red-200">Beta</div>
                  <div className="text-[9px] font-mono text-red-400/60">+15553334444</div>
                </button>
              </div>
            </div>
          )}

          {/* Success Banner */}
          {successMsg && (
            <div className="flex items-start gap-3 text-xs bg-emerald-950/30 border border-emerald-500/30 text-emerald-300 p-4 rounded-xl mb-6 select-none shadow-inner">
              <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-400" />
              <span className="flex-grow leading-normal font-semibold font-mono text-[11px]">{successMsg}</span>
            </div>
          )}

          {/* Error Banner with contextual Action */}
          {error && (
            <div className="flex flex-col gap-3 text-xs bg-[#ea0038]/10 border border-[#ea0038]/30 text-[#ff8093] p-4 rounded-xl mb-6 shadow-inner">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 shrink-0 text-[#ea0038]" />
                <span className="flex-grow leading-normal font-semibold font-mono text-[11px]">{error}</span>
              </div>
              
              {/* Quick Reset action when incorrect password occurs */}
              {showResetOption && !isReset && (
                <div className="pt-2 border-t border-red-900/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <span className="text-[11px] text-red-200/80">Forgot passphrase for this phone number?</span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsReset(true);
                      setIsSignUp(false);
                      setError(null);
                      setPassword("");
                      setConfirmPassword("");
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-red-600/30 hover:bg-red-600/60 text-red-100 rounded-lg text-[11px] font-bold transition-all border border-red-500/40 cursor-pointer self-start sm:self-auto"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Reset Passphrase</span>
                  </button>
                </div>
              )}

              {/* Quick switch to Login if user tried to sign up with existing phone number */}
              {isSignUp && (
                <div className="pt-2 border-t border-red-900/40 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-red-200/80">Already own this node?</span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsSignUp(false);
                      setError(null);
                    }}
                    className="px-2.5 py-1 bg-red-600/30 hover:bg-red-600/50 text-red-100 rounded text-[11px] font-bold transition-all border border-red-500/30 cursor-pointer"
                  >
                    Log In Instead
                  </button>
                </div>
              )}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            {/* Phone Number Input */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-red-400/60 uppercase tracking-wider block font-mono">Mobile Node Number</label>
              <div className="relative">
                <input
                  type="tel"
                  className="w-full py-3 pr-4 pl-11 bg-black/60 text-red-100 border border-red-950/60 focus:border-red-600 rounded-xl focus:outline-none focus:ring-1 focus:ring-red-500/25 transition-all duration-200 text-xs font-semibold placeholder-red-900/40"
                  placeholder="e.g. +15551112222"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  disabled={loading}
                  required
                />
                <Phone className="absolute left-4 top-3.5 w-4.5 h-4.5 text-red-550/40" />
              </div>
            </div>

            {/* Password Input */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-bold text-red-400/60 uppercase tracking-wider block font-mono">
                  {isReset ? "New Secret Passphrase" : "Secret Passphrase (Key Encryption)"}
                </label>
                {!isSignUp && !isReset && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsReset(true);
                      setError(null);
                      setPassword("");
                      setConfirmPassword("");
                    }}
                    className="text-[10px] text-red-400/70 hover:text-red-300 transition-colors font-mono cursor-pointer"
                  >
                    Forgot passphrase?
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  className="w-full py-3 pr-11 pl-11 bg-black/60 text-red-100 border border-red-950/60 focus:border-red-600 rounded-xl focus:outline-none focus:ring-1 focus:ring-red-500/25 transition-all duration-200 text-xs font-semibold placeholder-red-900/40"
                  placeholder={isReset ? "Enter new secret passphrase (min 6 chars)" : "Enter your secret passphrase"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={loading}
                  required
                />
                <Lock className="absolute left-4 top-3.5 w-4.5 h-4.5 text-red-550/40" />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-3 p-0.5 text-red-500/50 hover:text-red-300 transition-colors cursor-pointer"
                  title={showPassword ? "Hide passphrase" : "Show passphrase"}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Confirm Password Input - Shown in Reset mode */}
            {isReset && (
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-red-400/60 uppercase tracking-wider block font-mono">
                  Confirm New Passphrase
                </label>
                <div className="relative">
                  <input
                    type={showConfirmPassword ? "text" : "password"}
                    className="w-full py-3 pr-11 pl-11 bg-black/60 text-red-100 border border-red-950/60 focus:border-red-600 rounded-xl focus:outline-none focus:ring-1 focus:ring-red-500/25 transition-all duration-200 text-xs font-semibold placeholder-red-900/40"
                    placeholder="Re-enter new secret passphrase"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    disabled={loading}
                    required
                  />
                  <KeyRound className="absolute left-4 top-3.5 w-4.5 h-4.5 text-red-550/40" />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="absolute right-3.5 top-3 p-0.5 text-red-500/50 hover:text-red-300 transition-colors cursor-pointer"
                    title={showConfirmPassword ? "Hide passphrase" : "Show passphrase"}
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {/* Display Name - Shown on Signup or optionally on Reset */}
            {(isSignUp || isReset) && (
              <div className="space-y-1.5 animate-fade-in">
                <label className="text-[10px] font-bold text-red-400/60 uppercase tracking-wider block font-mono">
                  Codename {isReset && "(Optional update)"}
                </label>
                <div className="relative">
                  <input
                    type="text"
                    className="w-full py-3 pr-4 pl-11 bg-black/60 text-red-100 border border-red-950/60 focus:border-red-600 rounded-xl focus:outline-none focus:ring-1 focus:ring-red-500/25 transition-all duration-200 text-xs font-semibold placeholder-red-900/40"
                    placeholder="e.g. Eleven"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    disabled={loading}
                  />
                  <User className="absolute left-4 top-3.5 w-4.5 h-4.5 text-red-550/40" />
                </div>
              </div>
            )}

            {/* Submit Action Button */}
            <button
              type="submit"
              className="w-full py-3.5 mt-4 bg-red-600 hover:bg-red-700 active:scale-[0.99] text-white text-xs font-bold tracking-[0.2em] rounded-xl transition-all duration-200 shadow-lg shadow-red-950/40 flex items-center justify-center gap-2 cursor-pointer border border-red-500/10"
              disabled={loading}
            >
              {loading ? (
                <Loader2 className="w-5 h-5 animate-spin text-white" />
              ) : isReset ? (
                <>
                  <RefreshCw className="w-4 h-4" />
                  <span className="uppercase tracking-widest">RESET PASSWORD & RE-KEY NODE</span>
                </>
              ) : isSignUp ? (
                <>
                  <span className="uppercase tracking-widest">INITIALIZE SYNC</span>
                  <ArrowRight className="w-4.5 h-4.5" />
                </>
              ) : (
                <>
                  <span className="uppercase tracking-widest">DECRYPT SECURE NODE</span>
                  <ArrowRight className="w-4.5 h-4.5" />
                </>
              )}
            </button>
          </form>

          {/* Mode Switchers */}
          <div className="mt-6 text-center border-t border-red-950/40 pt-4 flex flex-col gap-2">
            {isReset ? (
              <button
                type="button"
                onClick={() => {
                  setIsReset(false);
                  setError(null);
                  setSuccessMsg(null);
                }}
                className="text-red-400 hover:text-red-300 hover:underline text-xs font-bold transition-all cursor-pointer font-mono text-[11px]"
              >
                ← Back to Decrypt Node (Login)
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setIsSignUp(!isSignUp);
                  setShowResetOption(false);
                }}
                className="text-red-400 hover:text-red-300 hover:underline text-xs font-bold transition-all cursor-pointer font-mono text-[11px]"
              >
                {isSignUp ? "Already registered? Decrypt credentials" : "New node? Request identification"}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* STRANGE BOND Bottom footer */}
      <div className="py-5 text-center text-xs text-red-500/30 relative z-10 select-none flex items-center justify-center gap-1.5 border-t border-red-950/20">
        <span>🔒 End-to-end encrypted channel &middot; developed by Deepak Patil</span>
      </div>
    </div>
  );
}
