import { useState, useEffect, useRef, useMemo } from "react";
import { Shield, Lock, ShieldCheck, Loader2, LogOut, Layers, ServerCrash, CloudLightning, Info, X, Flame, Radio, Phone, Video, PhoneOff, Check } from "lucide-react";

import AuthScreen from "./components/AuthScreen";
import Sidebar from "./Sidebar";
import SplashLoader from "./components/SplashLoader";
import ActiveChatWindow from "./components/ActiveChatWindow";
import { ChatRoom, UserProfile, DecryptedMessage } from "./types";
import { decryptMessage } from "./lib/encryption";
import {
  StorageMode,
  getUserProfile,
  subscribeToUserProfile,
  subscribeToChats,
  subscribeToMessages,
  updateChatRoomCall,
  setUserPresence,
  markMessagesAsDelivered,
} from "./lib/storage";

export default function App() {
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [currentUserProfile, setCurrentUserProfile] = useState<UserProfile | null>(null);
  const [userPrivateKey, setUserPrivateKey] = useState<CryptoKey | null>(null);

  // Storage Engine State - forced to 'cloud' for premium durable Firestore persistence
  const [storageMode, setStorageMode] = useState<StorageMode>(() => {
    localStorage.setItem("velo_storage_mode", "cloud");
    return "cloud";
  });

  // Core application states
  const [chats, setChats] = useState<ChatRoom[]>([]);
  const [loadingChats, setLoadingChats] = useState(false);
  
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<DecryptedMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [lastMessages, setLastMessages] = useState<{
    [chatId: string]: { text: string; type: string; timestamp: number };
  }>(() => {
    try {
      const saved = localStorage.getItem("velo_last_messages_cache");
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    localStorage.setItem("velo_last_messages_cache", JSON.stringify(lastMessages));
  }, [lastMessages]);

  // Cached profile mappings to resolve metadata instantly
  const [profilesCache, setProfilesCache] = useState<{ [uid: string]: UserProfile }>({});

  const [authLoading, setAuthLoading] = useState(true);
  const [showRightPanel, setShowRightPanel] = useState(false);
  const [showSplash, setShowSplash] = useState(true);

  // 1. Restore persistent session from sessionStorage to bypass Firebase Auth completely
  useEffect(() => {
    const autoRestoreSession = async () => {
      setAuthLoading(true);
      const savedUid = sessionStorage.getItem("secure_node_uid");
      const savedPhone = sessionStorage.getItem("secure_node_phone");
      const savedPassphrase = sessionStorage.getItem("secure_node_passphrase");

      if (savedUid && savedPhone && savedPassphrase) {
        try {
          const storedProfile = await getUserProfile(savedUid, storageMode);
          if (storedProfile) {
            const { decryptPrivateKeyWithPassphrase, importPrivateKey } = await import("./lib/encryption");
            const privKeyJwkStr = await decryptPrivateKeyWithPassphrase(
              storedProfile.encryptedPrivateKey,
              storedProfile.privateKeySalt,
              savedPassphrase
            );
            const importedPrivKey = await importPrivateKey(privKeyJwkStr);
            
            setCurrentUserProfile(storedProfile);
            setCurrentUser({ uid: storedProfile.uid, phoneNumber: storedProfile.phoneNumber });
            setUserPrivateKey(importedPrivKey);
          } else {
            sessionStorage.clear();
          }
        } catch (err) {
          console.warn("Autologin session restore failed, clearing storage:", err);
          sessionStorage.clear();
        }
      }
      setAuthLoading(false);
    };
    autoRestoreSession();
  }, [storageMode]);

  // 1b. Subscribe in realtime to current logged-in user profile changes (e.g. status, blocked list)
  useEffect(() => {
    if (!currentUser?.uid) return;

    const unsubscribe = subscribeToUserProfile(currentUser.uid, storageMode, (freshProfile) => {
      if (freshProfile) {
        setCurrentUserProfile(freshProfile);
      }
    });

    return () => unsubscribe();
  }, [currentUser?.uid, storageMode]);

  // Maintain cache ref to prevent hook re-trigger loops
  const profilesCacheRef = useRef(profilesCache);
  useEffect(() => {
    profilesCacheRef.current = profilesCache;
  }, [profilesCache]);

  // Combine chats with recipient profiles dynamically from cache to avoid triggering state update loops
  const chatsWithProfiles = useMemo(() => {
    return chats.map((chat) => {
      const otherUid = chat.participants.find((uid) => uid !== currentUser?.uid);
      if (!otherUid) return chat;
      return { ...chat, recipientProfile: profilesCache[otherUid] || chat.recipientProfile };
    });
  }, [chats, profilesCache, currentUser?.uid]);

  // 2. Fetch or resolve recipient user profiles dynamically when chats refresh
  useEffect(() => {
    if (!currentUser || chats.length === 0) return;

    let active = true;

    const resolveRecipientProfiles = async () => {
      for (const chat of chats) {
        const otherUid = chat.participants.find((uid) => uid !== currentUser.uid);
        if (!otherUid) continue;

        // Fetch user profile if not in cache
        if (!profilesCacheRef.current[otherUid]) {
          try {
            const profile = await getUserProfile(otherUid, storageMode);
            if (profile && active) {
              setProfilesCache((prev) => {
                const next = { ...prev, [otherUid]: profile };
                profilesCacheRef.current = next;
                return next;
              });
            }
          } catch (err) {
            console.warn("Failed resolving profile for partner:", otherUid, err);
          }
        }
      }
    };

    resolveRecipientProfiles();

    return () => {
      active = false;
    };
  }, [chats, currentUser?.uid, storageMode]);

  // 3. Subscribe in real time to all available rooms/chats
  useEffect(() => {
    if (!currentUser || !userPrivateKey) return;

    setLoadingChats(true);
    const unsubscribe = subscribeToChats(currentUser.uid, storageMode, (chatsList) => {
      setChats(chatsList);
      setLoadingChats(false);
    });

    return () => unsubscribe();
  }, [currentUser, userPrivateKey, storageMode]);

  // 3b. Real-time background delivered receipt marking for all chats
  useEffect(() => {
    if (!currentUser || chats.length === 0) return;
    const mode = storageMode;
    const uid = currentUser.uid;
    chats.forEach((chat) => {
      markMessagesAsDelivered(chat.chatId, uid, mode).catch((err) =>
        console.warn("Could not mark background messages as delivered:", err)
      );
    });
  }, [currentUser?.uid, chats.length, storageMode]);

  // 4. Subscribe and decrypt messages when active chat window shifts
  useEffect(() => {
    if (!currentUser || !selectedChatId || !userPrivateKey) {
      setMessages([]);
      return;
    }

    setLoadingMessages(true);
    const unsubscribe = subscribeToMessages(selectedChatId, storageMode, async (rawMsgs) => {
      try {
        const sortedMsgs = [...rawMsgs].sort((a, b) => {
          const timeA = a.timestamp?.seconds ? a.timestamp.seconds * 1000 : Date.now();
          const timeB = b.timestamp?.seconds ? b.timestamp.seconds * 1000 : Date.now();
          return timeA - timeB;
        });

        // Perform Browser-Side local decryption for each message payload
        const decryptedList: DecryptedMessage[] = await Promise.all(
          sortedMsgs.map(async (m) => {
            const isMyMessage = m.senderId === currentUser.uid;
            const encryptedSymmetricKey = m.recipientKeys[currentUser.uid];

            let plainContent = "";
            if (encryptedSymmetricKey && m.encryptedContent) {
              plainContent = await decryptMessage(
                m.encryptedContent,
                m.iv,
                encryptedSymmetricKey,
                userPrivateKey
              );
            } else {
              plainContent = "🔓 [Decryption Error: Private Key is restricted or missing]";
            }

            return {
              messageId: m.messageId || `${Date.now()}-${Math.random()}`,
              senderId: m.senderId,
              type: m.type,
              timestamp: m.timestamp?.seconds ? new Date(m.timestamp.seconds * 1000) : new Date(),
              plainContent,
              isMyMessage,
              deletedForEveryone: m.deletedForEveryone || false,
              status: m.status,
              viewOnce: m.viewOnce || false,
              isOpened: m.isOpened || false,
            };
          })
        );

        setMessages(decryptedList);
        if (decryptedList.length > 0) {
          const lastMsg = decryptedList[decryptedList.length - 1];
          setLastMessages((prev) => ({
            ...prev,
            [selectedChatId]: {
              text: lastMsg.plainContent,
              type: lastMsg.type,
              timestamp: lastMsg.timestamp.getTime()
            }
          }));
        }
      } catch (err) {
        console.error("Critical timeline decryption error:", err);
      } finally {
        setLoadingMessages(false);
      }
    });

    return () => unsubscribe();
  }, [selectedChatId, currentUser, userPrivateKey, storageMode]);

  // 4b. Synchronize dynamic user online presence
  useEffect(() => {
    if (!currentUserProfile?.uid) return;
    const mode = storageMode;
    const uid = currentUserProfile.uid;

    const goOnline = async () => {
      try {
        await setUserPresence(uid, true, mode);
      } catch (err) {
        console.warn("Presence sync error", err);
      }
    };

    const goOffline = async () => {
      try {
        await setUserPresence(uid, false, mode);
      } catch {}
    };

    goOnline();

    window.addEventListener("beforeunload", goOffline);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        goOnline();
      } else {
        goOffline();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("beforeunload", goOffline);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      goOffline();
    };
  }, [currentUserProfile?.uid, storageMode]);

  // 4c. Subscribe in realtime to active recipient profile changes (online presence, blocks, info)
  useEffect(() => {
    if (!currentUser || !selectedChatId) return;
    const activeChat = chatsWithProfiles.find((c) => c.chatId === selectedChatId);
    if (!activeChat) return;
    const otherUid = activeChat.participants.find((uid) => uid !== currentUser.uid);
    if (!otherUid) return;

    const unsubscribe = subscribeToUserProfile(otherUid, storageMode, (freshProfile) => {
      if (freshProfile) {
        // Update profiles cache; chatsWithProfiles useMemo automatically reflects this dynamically
        setProfilesCache((prev) => ({ ...prev, [otherUid]: freshProfile }));
      }
    });

    return () => unsubscribe();
  }, [selectedChatId, currentUser?.uid, chats.length, storageMode]);

  // Handle successful browser profile setup or password decryption check
  const handleAuthSuccess = (profile: UserProfile, privKey: CryptoKey, rawPassphrase?: string) => {
    setCurrentUserProfile(profile);
    setCurrentUser({ uid: profile.uid, phoneNumber: profile.phoneNumber });
    setUserPrivateKey(privKey);
    if (rawPassphrase) {
      sessionStorage.setItem("secure_node_uid", profile.uid);
      sessionStorage.setItem("secure_node_phone", profile.phoneNumber);
      sessionStorage.setItem("secure_node_passphrase", rawPassphrase);
    }
  };

  // Disconnect session safely
  const handleLogout = () => {
    sessionStorage.clear();
    setCurrentUser(null);
    setCurrentUserProfile(null);
    setUserPrivateKey(null);
    setChats([]);
    setSelectedChatId(null);
    setMessages([]);
  };

  if (showSplash) {
    return <SplashLoader onComplete={() => setShowSplash(false)} />;
  }

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#111b21] flex flex-col items-center justify-center text-[#8696a0] font-sans">
        <div className="w-16 h-16 rounded-full bg-[#202c33] flex items-center justify-center mb-6 shadow-md">
          <svg viewBox="0 0 24 24" className="w-10 h-10 text-[#00a884] fill-current">
            <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946C.06 5.348 5.397.01 12.008.01c3.202.001 6.212 1.246 8.477 3.514 2.266 2.268 3.507 5.28 3.505 8.484-.004 6.657-5.34 11.997-11.953 11.997-2.005-.001-3.973-.502-5.724-1.457L0 24zm6.59-4.846l.385.23c1.562.928 3.361 1.419 5.204 1.42 5.534 0 10.038-4.502 10.04-10.04.002-2.683-1.042-5.205-2.943-7.107C17.332 1.758 14.81 .715 12.127.715 6.594.715 2.09 5.217 2.088 10.755c-.001 1.841.482 3.639 1.4 5.201l.252.43-1.01 3.693 3.784-.992zM17.13 13.79c-.277-.14-1.64-.81-1.895-.903-.255-.094-.44-.14-.625.14-.185.28-.716.903-.878 1.09-.162.18-.324.2-.6.062-.278-.14-1.173-.433-2.235-1.38-.826-.738-1.384-1.65-1.546-1.93-.16-.28-.017-.43.12-.57.126-.124.274-.32.413-.48.14-.16.185-.27.278-.45.09-.18.046-.34-.02-.48-.067-.14-.626-1.51-.857-2.07-.226-.55-.474-.47-.625-.48-.16-.008-.344-.01-.53-.01-.184 0-.485.07-.74.34-.254.28-.973.95-.973 2.32 0 1.37.997 2.69 1.137 2.88.138.18 1.96 3.0 4.75 4.2 1.49.64 2.14.73 2.91.61.42-.06 1.64-.67 1.87-1.32.23-.65.23-1.2.16-1.32-.07-.12-.255-.18-.53-.32z" />
          </svg>
        </div>
        <div className="w-48 h-[2px] bg-[#2a3942] rounded-full overflow-hidden mb-4">
          <div className="h-full bg-[#00a884] animate-pulse w-3/5" />
        </div>
        <span className="text-sm font-medium tracking-wide">Loading Strange Bond...</span>
        <span className="text-[11px] text-[#8696a0] mt-1">End-to-End Encrypted</span>
      </div>
    );
  }

  // If not authenticated, display secure gateway
  if (!currentUser || !currentUserProfile || !userPrivateKey) {
    return (
      <AuthScreen
        storageMode={storageMode}
        onStorageModeChange={(mode) => {
          localStorage.setItem("velo_storage_mode", mode);
          setStorageMode(mode);
        }}
        onSuccess={handleAuthSuccess}
      />
    );
  }

  // Active recipient profile resolver
  const activeChat = chatsWithProfiles.find((c) => c.chatId === selectedChatId);
  const recipientProfile = activeChat?.recipientProfile;

  // Intercept any incoming call ringing across all nodes
  const incomingCallRoom = chatsWithProfiles.find(
    (c) =>
      c.callState &&
      c.callState.status === "ringing" &&
      c.callState.callerId !== currentUserProfile.uid
  );

  const handleGlobalAccept = async () => {
    if (incomingCallRoom) {
      setSelectedChatId(incomingCallRoom.chatId);
      const answeredCall = {
        ...incomingCallRoom.callState,
        status: "secured"
      };
      await updateChatRoomCall(incomingCallRoom.chatId, answeredCall, storageMode);
    }
  };

  const handleGlobalDecline = async () => {
    if (incomingCallRoom) {
      await updateChatRoomCall(incomingCallRoom.chatId, null, storageMode);
    }
  };

  return (
    <div className="flex min-h-screen bg-[#111b21] font-sans text-[#e9edef] overflow-hidden relative p-0">
      
      {/* Outer panel box mimicking WhatsApp Web wrapper scale */}
      <div className="w-full h-[100vh] bg-[#111b21] overflow-hidden flex flex-row relative">
        
        {/* Sidebar Panel */}
        <div className={"w-full md:w-[350px] lg:w-[400px] shrink-0 border-r border-[#222e35]/30 bg-[#111b21] flex flex-col h-full " + (selectedChatId ? "hidden md:flex" : "flex")}>
          <Sidebar
            currentUserProfile={currentUserProfile}
            chats={chatsWithProfiles}
            selectedChatId={selectedChatId}
            onChatSelect={setSelectedChatId}
            onLogout={handleLogout}
            storageMode={storageMode}
            onStorageModeChange={(mode) => {
              localStorage.setItem("velo_storage_mode", mode);
              setStorageMode(mode);
            }}
            lastMessages={lastMessages}
          />
        </div>

        {/* Chat Streaming Area */}
        <div className={"flex-grow flex flex-col h-full min-w-0 bg-[#0b141a] " + (!selectedChatId ? "hidden md:flex" : "flex")}>
          {selectedChatId && recipientProfile ? (
            <div className="flex-1 flex flex-col h-full relative">
              <ActiveChatWindow
                chatId={selectedChatId}
                senderProfile={currentUserProfile}
                recipientProfile={recipientProfile}
                messages={messages}
                loadingMessages={loadingMessages}
                onToggleInfo={() => setShowRightPanel((prev) => !prev)}
                showInfo={showRightPanel}
                chatCallState={activeChat?.callState}
                activeChatTyping={activeChat?.typing}
                onBackToList={() => setSelectedChatId(null)}
                onRefreshProfile={async () => {
                  if (currentUserProfile) {
                    const fresh = await getUserProfile(currentUserProfile.uid, storageMode);
                    if (fresh) setCurrentUserProfile(fresh);
                  }
                }}
              />
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-[#0b141a] h-full select-none relative">
              <div className="absolute inset-0 bg-radial-gradient from-emerald-950/10 via-transparent to-transparent opacity-60 pointer-events-none" />
              
              <div className="w-20 h-20 rounded-full bg-[#111b21] border border-[#222e35] flex items-center justify-center mb-6 text-[#00a884] shadow-xl animate-pulse relative z-10">
                <Radio className="absolute w-12 h-12 text-[#00a884]/10 animate-ping" style={{ animationDuration: "3s" }} />
                <ShieldCheck className="w-9 h-9 text-[#00a884]" />
              </div>

              <h3 className="text-xl font-bold text-[#e9edef] tracking-wide mt-2 uppercase relative z-10">
                STRANGE BOND
              </h3>
              <p className="text-xs text-[#8696a0] max-w-sm mt-3 leading-relaxed font-normal relative z-10 font-sans">
                Secure companion gateway initialized. Select a verified connection node to open end-to-end encrypted tunnels.
              </p>

              <div className="mt-20 flex flex-col items-center justify-center gap-2 text-[10px] text-[#8696a0] select-none border-t border-[#222e35]/30 pt-6 w-64 mx-auto font-mono relative z-10">
                <span className="flex items-center gap-1">🔒 Perfect AES256-GCM Vault</span>
                <span className="text-[#00a884]/50 text-[9px]">Created by Deepak Patil</span>
              </div>
            </div>
          )}
        </div>

        {/* Right Contact Info Panel */}
        {showRightPanel && selectedChatId && recipientProfile && (
          <div className="hidden lg:flex w-[320px] bg-[#111b21] border-l border-[#222e35]/30 flex-col h-full overflow-y-auto no-scrollbar shrink-0 animate-fade-in font-sans">
            <div className="p-4 bg-[#202c33] flex items-center justify-between border-b border-[#222e35]/30">
              <span className="text-sm font-semibold text-[#e9edef]">Contact Info</span>
              <button 
                onClick={() => setShowRightPanel(false)}
                className="p-1 text-[#8696a0] hover:text-[#e9edef] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 flex-1 flex flex-col justify-between">
              <div className="space-y-6">
                <div className="flex flex-col items-center text-center py-4 border-b border-[#222e35]/30">
                  <img
                    src={recipientProfile.photoURL}
                    alt={recipientProfile.displayName}
                    className="w-24 h-24 rounded-full border border-[#222e35] shadow-lg object-cover mb-4"
                  />
                  <h4 className="text-lg font-bold text-[#e9edef]">{recipientProfile.displayName}</h4>
                  <span className="text-xs text-[#8696a0] mt-1.5 font-mono">{recipientProfile.phoneNumber}</span>
                </div>

                <div className="border-b border-[#222e35]/30 pb-4">
                  <h4 className="text-[11px] font-bold text-[#8696a0] uppercase tracking-wider mb-2 select-none">
                    About
                  </h4>
                  <p className="text-xs text-[#e9edef] leading-relaxed">
                    {recipientProfile.statusText || "Hey there! I am using Strange Bond to communicate."}
                  </p>
                </div>

                <div>
                  <h4 className="text-[11px] font-bold text-[#8696a0] uppercase tracking-wider mb-3 select-none">
                    Shared Media
                  </h4>
                  {messages.filter(m => m.type === "image" || m.type === "gif").length > 0 ? (
                    <div className="grid grid-cols-3 gap-2">
                      {messages.filter(m => m.type === "image" || m.type === "gif").map((m, idx) => (
                        <div key={idx} className="aspect-square bg-[#202c33] border border-[#222e35]/40 rounded-md overflow-hidden relative group hover:opacity-80 transition duration-150">
                          <img src={m.plainContent} alt="vault thumb" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-4 bg-[#202c33] rounded-lg text-center flex flex-col items-center justify-center">
                      <span className="text-xs text-[#8696a0]">No shared media</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-8 pt-4 border-t border-[#222e35]/20 flex items-center justify-center text-[10px] text-[#8696a0]">
                <span>🔒 Security Verified Link</span>
              </div>
            </div>
          </div>
        )}

      </div>

      {/* DYNAMIC FLOATING GLOBAL INCOMING CALL ALERTER */}
      {incomingCallRoom && incomingCallRoom.recipientProfile && (
        <div className="fixed top-4 right-4 z-50 w-80 bg-[#202c33] border border-[#222e35] shadow-2xl rounded-2xl p-4 animate-slide-up select-none flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <div className="relative">
              <img
                src={incomingCallRoom.recipientProfile.photoURL}
                alt={incomingCallRoom.recipientProfile.displayName}
                className="w-12 h-12 rounded-full object-cover border border-[#222e35]"
              />
              <div className="absolute -bottom-1 -right-1 w-5 h-5 bg-[#00a884] rounded-full border-2 border-[#202c33] flex items-center justify-center">
                <Radio className="w-3 h-3 text-white animate-pulse" />
              </div>
            </div>

            <div className="flex-1 min-w-0">
              <h4 className="text-sm font-semibold truncate text-[#e9edef]">
                {incomingCallRoom.recipientProfile.displayName}
              </h4>
              <p className="text-[11px] text-[#00a884] animate-pulse font-medium uppercase tracking-wider">
                Incoming {incomingCallRoom.callState?.type} call...
              </p>
            </div>
          </div>

          <div className="flex gap-2 w-full">
            <button
              onClick={handleGlobalDecline}
              className="flex-1 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition flex items-center justify-center gap-1 cursor-pointer"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              <span>Decline</span>
            </button>
            <button
              onClick={handleGlobalAccept}
              className="flex-1 py-1.5 rounded-lg bg-[#00a884] hover:bg-[#005c4b] text-white text-xs font-bold transition flex items-center justify-center gap-1 cursor-pointer animate-pulse"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Answer</span>
            </button>
          </div>
        </div>
      )}

    </div>
  );
}
