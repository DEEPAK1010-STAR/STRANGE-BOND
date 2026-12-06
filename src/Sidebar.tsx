import { useState, FormEvent, ChangeEvent, useRef, useEffect } from "react";
import {
  searchUserProfileByPhoneNumber,
  createChatRoom,
  updateUserProfile,
  deleteChatRoom,
  saveStatusUpdate,
  deleteStatusUpdate,
  subscribeToStatuses,
  acceptChatRoom,
  clearChatHistory
} from "./lib/storage";
import {
  Search,
  Plus,
  ShieldAlert,
  LogOut,
  Loader2,
  Lock,
  MessageSquarePlus,
  Flame,
  Radio,
  Settings,
  X,
  Camera,
  Check,
  Edit2,
  Trash2,
  PlusCircle,
  FileImage,
  Sparkles,
  MessageSquare,
  Phone,
  Video,
  PhoneCall,
  UserCheck,
  UserX,
  MoreVertical
} from "lucide-react";
import { ChatRoom, UserProfile, StatusUpdate } from "./types";

interface SidebarProps {
  currentUserProfile: UserProfile;
  chats: ChatRoom[];
  selectedChatId: string | null;
  onChatSelect: (chatId: string) => void;
  onLogout: () => void;
  storageMode: "local" | "cloud";
  onStorageModeChange: (mode: "local" | "cloud") => void;
  lastMessages?: {
    [chatId: string]: { text: string; type: string; timestamp: number };
  };
}

export default function Sidebar({
  currentUserProfile,
  chats,
  selectedChatId,
  onChatSelect,
  onLogout,
  storageMode,
  onStorageModeChange,
  lastMessages,
}: SidebarProps) {
  const [notification, setNotification] = useState<string | null>(null);
  const [searchPhone, setSearchPhone] = useState("");
  const [searchResults, setSearchResults] = useState<UserProfile[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [startChatLoadingId, setStartChatLoadingId] = useState<string | null>(null);

  // States for WhatsApp styled E2EE Status Updates
  const [statuses, setStatuses] = useState<StatusUpdate[]>([]);
  const [showPostStatusModal, setShowPostStatusModal] = useState(false);
  const [postStatusType, setPostStatusType] = useState<"text" | "media">("text");
  const [statusTextText, setStatusTextText] = useState("");
  const [statusBgColor, setStatusBgColor] = useState("bg-gradient-to-br from-teal-900 to-indigo-950");
  const [uploadingStatus, setUploadingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  // Active Story Player Overlay (Lightbox)
  const [activeStory, setActiveStory] = useState<StatusUpdate | null>(null);
  const [storyProgress, setStoryProgress] = useState(0);
  const [activeTab, setActiveTab] = useState<"chats" | "status" | "calls">("chats");

  // States for context menu and delete confirmation modal
  const [contextMenuChatId, setContextMenuChatId] = useState<string | null>(null);
  const [contextMenuPos, setContextMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [deleteConfirmModal, setDeleteConfirmModal] = useState<{ isOpen: boolean; chatId: string; actionType: "clear" | "delete" } | null>(null);

  useEffect(() => {
    const handleCloseMenu = () => {
      setContextMenuChatId(null);
      setContextMenuPos(null);
    };
    window.addEventListener("click", handleCloseMenu);
    return () => {
      window.removeEventListener("click", handleCloseMenu);
    };
  }, []);

  // Sync statuses in real-time
  useEffect(() => {
    const mode = (localStorage.getItem("velo_storage_mode") as any) || "local";
    const unsubscribe = subscribeToStatuses(mode, (list) => {
      // Filter out statuses older than 24 hours
      const freshList = list.filter((status) => {
        const secs = typeof status.timestamp === "number"
          ? status.timestamp / 1000
          : (status.timestamp?.seconds || Date.now() / 1000);
        const ageSecs = (Date.now() / 1000) - secs;
        return ageSecs < 86400; // 24 hours
      });
      setStatuses(freshList);
    });
    return () => unsubscribe();
  }, []);

  // Story ticking effect
  useEffect(() => {
    if (!activeStory) {
      setStoryProgress(0);
      return;
    }
    setStoryProgress(0);
    const interval = setInterval(() => {
      setStoryProgress((prev) => {
        if (prev >= 100) {
          clearInterval(interval);
          setActiveStory(null);
          return 100;
        }
        return prev + 2; // Ticks up to 100 over 50 steps (5 seconds total)
      });
    }, 100);
    return () => clearInterval(interval);
  }, [activeStory]);

  const handlePostWrittenStatusSubmit = async () => {
    if (!statusTextText.trim()) return;
    setUploadingStatus(true);
    try {
      const mode = (localStorage.getItem("velo_storage_mode") as any) || "local";
      const newStatus: StatusUpdate = {
        statusId: `status-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
        uid: currentUserProfile.uid,
        displayName: currentUserProfile.displayName,
        photoURL: currentUserProfile.photoURL,
        type: "text",
        content: statusTextText.trim(),
        bgGradient: statusBgColor,
        timestamp: Date.now()
      };
      await saveStatusUpdate(newStatus, mode);
      setStatusTextText("");
      setShowPostStatusModal(false);
    } catch (e) {
      console.error("Status error: ", e);
    } finally {
      setUploadingStatus(false);
    }
  };

  const handleDeleteStatus = async (statusId: string, e: any) => {
    e.stopPropagation();
    const mode = storageMode;
    try {
      await deleteStatusUpdate(statusId, mode);
      if (activeStory && activeStory.statusId === statusId) {
        setActiveStory(null);
      }
    } catch (err) {
      console.warn("Could not delete status update:", err);
    }
  };

  const handleMediaStatusUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setStatusError(null);

    // Limit video and raw non-compressed media files to 800 KB
    if (file.size > 819200) {
      if (file.type.startsWith("video/")) {
        setStatusError("⚠️ Video size exceeds 800 KB limit. Please select a shorter segment or lower quality.");
        return;
      } else if (!file.type.startsWith("image/")) {
        setStatusError("⚠️ File size exceeds 800 KB limit. Please upload a smaller file.");
        return;
      }
    }

    setUploadingStatus(true);
    const isVid = file.type.startsWith("video/");

    if (isVid) {
      const reader = new FileReader();
      reader.onload = async (event) => {
        try {
          const dataUrl = event.target?.result as string;
          const mode = (localStorage.getItem("velo_storage_mode") as any) || "local";
          const newStatus: StatusUpdate = {
            statusId: `status-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
            uid: currentUserProfile.uid,
            displayName: currentUserProfile.displayName,
            photoURL: currentUserProfile.photoURL,
            type: "video",
            content: dataUrl,
            timestamp: Date.now()
          };
          await saveStatusUpdate(newStatus, mode);
          setStatusError(null);
          setShowPostStatusModal(false);
        } catch (err) {
          console.error("Failed uploading media status:", err);
          setStatusError("⚠️ Failed to broadcast large status node.");
        } finally {
          setUploadingStatus(false);
        }
      };
      reader.readAsDataURL(file);
    } else {
      // It is an image - compress using canvas to keep it under 80 KB
      const reader = new FileReader();
      reader.onload = (event) => {
        const img = new Image();
        img.src = event.target?.result as string;
        img.onload = async () => {
          try {
            const canvas = document.createElement("canvas");
            const MAX_WIDTH = 500;
            const scale = Math.min(MAX_WIDTH / img.width, 1);
            canvas.width = img.width * scale;
            canvas.height = img.height * scale;

            const ctx = canvas.getContext("2d");
            ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
            const compressedDataUrl = canvas.toDataURL("image/jpeg", 0.6);

            const mode = (localStorage.getItem("velo_storage_mode") as any) || "local";
            const newStatus: StatusUpdate = {
              statusId: `status-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
              uid: currentUserProfile.uid,
              displayName: currentUserProfile.displayName,
              photoURL: currentUserProfile.photoURL,
              type: "image",
              content: compressedDataUrl,
              timestamp: Date.now()
            };
            await saveStatusUpdate(newStatus, mode);
            setStatusError(null);
            setShowPostStatusModal(false);
          } catch (err) {
            console.error("Failed compressing status image:", err);
            setStatusError("⚠️ Image processing failed.");
          } finally {
            setUploadingStatus(false);
          }
        };
      };
      reader.readAsDataURL(file);
    }
  };

  // Profile Customizer drawer state
  const [showProfileTerminal, setShowProfileTerminal] = useState(false);
  const [editName, setEditName] = useState(currentUserProfile.displayName);
  const [editStatus, setEditStatus] = useState(currentUserProfile.statusText || "🔒 Locked inside the secure message grid.");
  const [isUpdatingProfile, setIsUpdatingProfile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Gradient DP presets - WhatsApp Greens & Cryptographic Dark Teals
  const presets = [
    "https://api.dicebear.com/7.x/identicon/svg?seed=" + currentUserProfile.uid,
    "bg-gradient-to-br from-[#00a884] via-[#005c4b]/30 to-[#111b21]",
    "bg-gradient-to-br from-[#0275d8] via-teal-950 to-[#111b21]",
    "bg-gradient-to-br from-emerald-600 via-teal-950 to-neutral-950",
    "bg-gradient-to-br from-cyan-600 via-slate-900 to-black"
  ];

  const handleUserSearch = async (e: FormEvent) => {
    e.preventDefault();
    const queryTerm = searchPhone.trim();
    if (!queryTerm) {
      setSearchResults([]);
      return;
    }

    setSearching(true);
    setSearchError("");
    setSearchResults([]);

    try {
      const mode = (localStorage.getItem("velo_storage_mode") as any) || "local";
      const results: UserProfile[] = [];
      const queryResults = await searchUserProfileByPhoneNumber(queryTerm, mode);

      queryResults.forEach((profile) => {
        if (profile.uid !== currentUserProfile.uid) {
          results.push(profile);
        }
      });

      if (results.length === 0) {
        setSearchError("No active stranger nodes found with that mobile verification number.");
      } else {
        setSearchResults(results);
      }
    } catch (err) {
      console.error("Search error:", err);
      setSearchError("Node search failed. Verify cryptographic gateway.");
    } finally {
      setSearching(false);
    }
  };

  const handleStartChat = async (recipient: UserProfile) => {
    setStartChatLoadingId(recipient.uid);
    try {
      const existingChat = chats.find(
        (c) =>
          c.participants.includes(currentUserProfile.uid) &&
          c.participants.includes(recipient.uid)
      );

      if (existingChat) {
        if (existingChat.status === "pending" && existingChat.requestSenderId !== currentUserProfile.uid) {
          // If the other user already sent a pending request to us, let's accept it directly!
          const mode = (localStorage.getItem("velo_storage_mode") as any) || "local";
          await acceptChatRoom(existingChat.chatId, mode);
          setNotification(`Secure link with ${recipient.displayName} established successfully!`);
        } else if (existingChat.status === "pending") {
          setNotification(`Connection request is still pending acceptance from ${recipient.displayName}.`);
        }
        onChatSelect(existingChat.chatId);
        setSearchPhone("");
        setSearchResults([]);
        return;
      }

      const chatId = [currentUserProfile.uid, recipient.uid].sort().join("_");
      const mode = (localStorage.getItem("velo_storage_mode") as any) || "local";

      await createChatRoom(chatId, [currentUserProfile.uid, recipient.uid], mode, "pending", currentUserProfile.uid);
      setNotification(`Connection request sent securely to ${recipient.displayName}! They will appear as a contact once they accept your link.`);
      setSearchPhone("");
      setSearchResults([]);
    } catch (err) {
      console.error("Failed initiating thread:", err);
    } finally {
      setStartChatLoadingId(null);
    }
  };

  const handleProfileUpdate = async (fields: Partial<UserProfile>) => {
    setIsUpdatingProfile(true);
    try {
      const mode = (localStorage.getItem("velo_storage_mode") as any) || "local";
      await updateUserProfile(currentUserProfile.uid, fields, mode);
      if (fields.displayName) {
        currentUserProfile.displayName = fields.displayName;
      }
      if (fields.photoURL) {
        currentUserProfile.photoURL = fields.photoURL;
      }
      if (fields.statusText !== undefined) {
        currentUserProfile.statusText = fields.statusText;
      }
    } catch (err) {
      console.error("Error updating node identity:", err);
    } finally {
      setIsUpdatingProfile(false);
    }
  };

  const handleAvatarUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const base64 = event.target?.result as string;
      await handleProfileUpdate({ photoURL: base64 });
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveCompanion = async (chatId: string) => {
    const ok = window.confirm("Are you sure you want to remove this contact from your chats?");
    if (!ok) return;
    try {
      const mode = (localStorage.getItem("velo_storage_mode") as any) || "local";
      await deleteChatRoom(chatId, mode);
      if (selectedChatId === chatId) {
        onChatSelect("");
      }
      setNotification("Contact connection removed completely.");
    } catch (err) {
      console.error("Failed removing node connection:", err);
    }
  };

  const handleAcceptRequest = async (chatId: string) => {
    try {
      const mode = (localStorage.getItem("velo_storage_mode") as any) || "local";
      await acceptChatRoom(chatId, mode);
      setNotification("Cryptographic connection link accepted successfully!");
    } catch (err) {
      console.error("Failed accepting connection request:", err);
    }
  };

  const handleDeclineRequest = async (chatId: string) => {
    const ok = window.confirm("Decline and remove this connection request?");
    if (!ok) return;
    try {
      const mode = (localStorage.getItem("velo_storage_mode") as any) || "local";
      await deleteChatRoom(chatId, mode);
      if (selectedChatId === chatId) {
        onChatSelect("");
      }
      setNotification("Connection request declined.");
    } catch (err) {
      console.error("Failed declining request:", err);
    }
  };

  return (
    <div className="w-full h-full bg-[#111b21] flex flex-col shrink-0 select-none border-r border-[#222e35]/30 font-sans relative">
      {notification && (
        <div className="bg-[#112d27] border-b border-[#00a884]/30 px-4 py-2.5 text-xs text-[#00a884] flex items-center justify-between animate-fade-in select-none z-45 shrink-0">
          <div className="flex items-center gap-1.5 leading-snug">
            <Sparkles className="w-4 h-4 text-[#00a884] shrink-0" />
            <span>{notification}</span>
          </div>
          <button 
            onClick={() => setNotification(null)}
            className="p-1 rounded hover:bg-[#00a884]/15 text-[#8696a0] hover:text-[#00a884] transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      
      {/* BRANDING TOP HEADER */}
      <div className="py-3 px-4 bg-[#202c33] border-b border-[#222e35]/30 flex items-center justify-between z-10 shrink-0">
        <div 
          onClick={() => setShowProfileTerminal(true)}
          className="flex items-center gap-3 cursor-pointer group select-none"
          title="Configure Node Profile"
        >
          <div className="relative">
            {currentUserProfile.photoURL.startsWith("bg-") ? (
              <div className={`w-10 h-10 rounded-full border border-[#222e35] flex items-center justify-center text-[#00a884] font-black ${currentUserProfile.photoURL}`}>
                {currentUserProfile.displayName.charAt(0).toUpperCase()}
              </div>
            ) : (
              <img
                src={currentUserProfile.photoURL}
                alt={currentUserProfile.displayName}
                className="w-10 h-10 rounded-full object-cover border border-[#222e35] group-hover:scale-105 transition-transform duration-250"
              />
            )}
            <div className="absolute right-0 bottom-0 w-2.5 h-2.5 bg-[#00a884] rounded-full border border-[#111b21] animate-pulse" />
          </div>

          <div className="flex flex-col min-w-0">
            <span className="text-sm font-bold text-[#e9edef] group-hover:text-[#00a884] transition-colors truncate max-w-[130px]">
              {currentUserProfile.displayName}
            </span>
            <span className="text-[10px] text-[#00a884] font-semibold flex items-center gap-1 uppercase tracking-wider leading-none">
              <span className="w-1.5 h-1.5 rounded-full bg-[#00a884]" />
              <span>Online</span>
            </span>
          </div>
        </div>

        {/* Header Right Terminal Controls */}
        <div className="flex items-center gap-1.5">
          {/* Settings Trigger */}
          <button
            onClick={() => setShowProfileTerminal(!showProfileTerminal)}
            className="p-2 rounded-full text-[#8696a0] hover:text-[#e9edef] hover:bg-[#2a3942] transition cursor-pointer"
            title="Profile details and status"
          >
            <Settings className="w-5 h-5" />
          </button>

          {/* Secure Outbound Gate */}
          <button
            onClick={onLogout}
            className="p-2 rounded-full text-red-400 hover:text-red-500 hover:bg-[#2a3942]/50 transition cursor-pointer"
            title="Sever encrypted bond session"
          >
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* SECURE IDENTITY PORTAL DRAWER (MODAL OVERLAY) */}
      {showProfileTerminal && (
        <div className="absolute inset-0 bg-[#111b21] z-30 flex flex-col p-4 animate-fade-in border-r border-[#222e35]/30 select-none">
          <div className="flex items-center justify-between border-b border-[#222e35] pb-3 mb-4">
            <div className="flex items-center gap-2 text-[#e9edef] font-bold tracking-wide text-sm uppercase">
              <Radio className="w-4 h-4 text-[#00a884] animate-pulse" />
              <span>Identity Config Portal</span>
            </div>
            <button 
              onClick={() => setShowProfileTerminal(false)}
              className="p-1 rounded bg-[#202c33] text-[#e9edef] hover:text-[#00a884] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto space-y-4 no-scrollbar">
            {/* Display Picture Section */}
            <div className="flex flex-col items-center py-2 bg-[#202c33]/55 rounded-xl border border-[#222e35] p-4">
              <span className="text-[10px] text-[#00a884] uppercase tracking-wider font-black mb-3">Display Profile Picture</span>
              
              <div className="relative group mb-3 select-none">
                {currentUserProfile.photoURL.startsWith("bg-") ? (
                  <div className={`w-20 h-20 rounded-full border-2 border-[#00a884] flex items-center justify-center text-3xl font-bold text-[#00a884] ${currentUserProfile.photoURL}`}>
                    {currentUserProfile.displayName.charAt(0).toUpperCase()}
                  </div>
                ) : (
                  <img
                    src={currentUserProfile.photoURL}
                    alt={currentUserProfile.displayName}
                    className="w-20 h-20 rounded-full object-cover border-2 border-[#00a884]"
                  />
                )}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="absolute bottom-0 right-0 p-1.5 rounded-full bg-[#00a884] text-white hover:bg-[#005c4b] transition cursor-pointer"
                  title="Upload profile picture"
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>
              </div>

              <input
                type="file"
                ref={fileInputRef}
                onChange={handleAvatarUpload}
                accept="image/*"
                className="hidden"
              />

              {/* Presets Grid */}
              <span className="text-[9px] text-[#8696a0] mb-2 font-mono uppercase">Or choose static background gradient:</span>
              <div className="flex gap-2">
                {presets.map((preset, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleProfileUpdate({ photoURL: preset })}
                    className={`w-6 h-6 rounded-full border border-[#222e35] ${
                      preset.startsWith("bg") ? preset : "bg-zinc-800"
                    } hover:scale-110 active:scale-95 transition-transform cursor-pointer`}
                    title={`Gradient code: ${idx + 1}`}
                  >
                    {!preset.startsWith("bg") && <span className="text-[8px] text-zinc-400 font-mono">D</span>}
                  </button>
                ))}
              </div>
            </div>

            {/* Display Name Box */}
            <div className="space-y-1.5">
              <label className="text-[10px] text-[#8696a0] font-black uppercase tracking-widest">Aesthetic Alias / Name</label>
              <div className="relative flex items-center">
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full text-xs py-2 px-3 bg-[#202c33] border border-[#222e35] text-[#e9edef] placeholder-[#8696a0] rounded focus:outline-none focus:border-[#00a884]"
                  maxLength={18}
                />
                <button
                  onClick={() => handleProfileUpdate({ displayName: editName.trim() })}
                  disabled={isUpdatingProfile || !editName.trim()}
                  className="absolute right-1 px-2.5 py-1 text-[9px] font-bold rounded bg-[#00a884] text-white hover:bg-[#005c4b] transition"
                >
                  {isUpdatingProfile ? "..." : "Save"}
                </button>
              </div>
            </div>

            {/* Status Quote Box */}
            <div className="space-y-1.5">
              <label className="text-[10px] text-[#8696a0] font-black uppercase tracking-widest">Custom Status Message</label>
              <div className="relative flex items-center">
                <textarea
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value)}
                  className="w-full text-xs py-2 px-3 bg-[#202c33] border border-[#222e35] text-[#e9edef] placeholder-[#8696a0] rounded focus:outline-none focus:border-[#00a884] h-16 resize-none"
                  maxLength={120}
                />
                <button
                  onClick={() => handleProfileUpdate({ statusText: editStatus.trim() })}
                  disabled={isUpdatingProfile || !editStatus.trim()}
                  className="absolute right-2 bottom-2 px-2.5 py-1 text-[9px] font-bold rounded bg-[#00a884] text-white hover:bg-[#005c4b] transition"
                >
                  Save
                </button>
              </div>
            </div>

            <div className="p-3 bg-[#202c33]/40 border border-[#222e35] rounded-lg select-text font-mono text-[9px] text-[#8696a0] leading-relaxed">
              🧬 <span className="text-[#00a884] font-bold">Secure Node Configuration</span>
              <div className="mt-1 break-all">ID: {currentUserProfile.uid}</div>
              <div className="mt-1">PKEY SHA-256: {currentUserProfile.publicKey.slice(0, 30)}...</div>
            </div>
          </div>

          <div className="pt-3 border-t border-[#222e35] flex justify-center">
            <button 
              onClick={() => setShowProfileTerminal(false)}
              className="px-6 py-2 bg-[#00a884] hover:bg-[#005c4b] text-white font-bold uppercase tracking-wider text-[10px] rounded shadow-lg cursor-pointer"
            >
              Close Config Portal
            </button>
          </div>
        </div>
      )}

      {/* WHATSAPP STYLE SYSTEM TABS FOR CHATS, STATUS, AND CALLS */}
      <div className="flex bg-[#202c33] border-b border-[#222e35]/30 shrink-0 text-xs select-none">
        <button
          onClick={() => setActiveTab("chats")}
          className={`flex-1 py-3 text-center font-bold tracking-wider uppercase transition-all duration-200 relative flex items-center justify-center gap-1.5 cursor-pointer ${
            activeTab === "chats" ? "text-[#00a884] bg-[#2a3942]/10" : "text-zinc-400 hover:text-[#e9edef] hover:bg-[#2a3942]/5"
          }`}
        >
          <MessageSquare className="w-4 h-4 shrink-0" />
          <span>Chats</span>
          {activeTab === "chats" && (
            <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-[#00a884] rounded-t-full" />
          )}
        </button>

        <button
          onClick={() => setActiveTab("status")}
          className={`flex-1 py-3 text-center font-bold tracking-wider uppercase transition-all duration-200 relative flex items-center justify-center gap-1.5 cursor-pointer ${
            activeTab === "status" ? "text-[#00a884] bg-[#2a3942]/10" : "text-zinc-400 hover:text-[#e9edef] hover:bg-[#2a3942]/5"
          }`}
        >
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>Status</span>
          {activeTab === "status" && (
            <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-[#00a884] rounded-t-full" />
          )}
        </button>

        <button
          onClick={() => setActiveTab("calls")}
          className={`flex-1 py-3 text-center font-bold tracking-wider uppercase transition-all duration-200 relative flex items-center justify-center gap-1.5 cursor-pointer ${
            activeTab === "calls" ? "text-[#00a884] bg-[#2a3942]/10" : "text-zinc-400 hover:text-[#e9edef] hover:bg-[#2a3942]/5"
          }`}
        >
          <Phone className="w-4 h-4 shrink-0" />
          <span>Calls</span>
          {chats.some(c => c.callState && c.callState.status !== "ended") && (
            <span className="w-2 h-2 rounded-full bg-red-500 animate-ping absolute top-3.5 right-6" />
          )}
          {activeTab === "calls" && (
            <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-[#00a884] rounded-t-full" />
          )}
        </button>
      </div>

      {/* RENDER ACTIVE TAB BODY CONTAINER */}
      <div className="flex-1 overflow-y-auto no-scrollbar bg-[#111b21] flex flex-col">
        
        {/* TAB 1: CHATS VIEW */}
        {activeTab === "chats" && (
          <div className="flex-1 flex flex-col">
            {/* SEARCH / PEER LOOKUP TERMINAL CONTAINER */}
            <div className="p-3 bg-[#111b21] border-b border-[#222e35]/30">
              <form onSubmit={handleUserSearch} className="form flex gap-2">
                <div className="relative flex-1">
                  <input
                    type="text"
                    className="w-full text-xs py-2.5 pl-9 pr-3 bg-[#202c33] text-[#e9edef] placeholder-[#8696a0] rounded-lg focus:outline-none focus:ring-1 focus:ring-[#00a884]/40 transition duration-150 font-normal border border-[#222e35]"
                    placeholder="Start chat by typing phone number..."
                    value={searchPhone}
                    onChange={(e) => setSearchPhone(e.target.value)}
                    required
                  />
                  <Search className="absolute left-3 top-3.5 w-3.5 h-3.5 text-[#8696a0]" />
                </div>
                <button
                  type="submit"
                  className="px-4 bg-[#00a884] hover:bg-[#005c4b] text-white rounded-lg text-xs font-bold uppercase tracking-wider transition duration-150 shrink-0 cursor-pointer flex items-center justify-center"
                >
                  {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : "Verify"}
                </button>
              </form>

              {/* Floating Search Results */}
              {searchResults.length > 0 && (
                <div className="mt-3.5 space-y-2 bg-[#202c33] border border-[#222e35] p-3 rounded-xl animate-fade-in z-25 relative max-h-[220px] overflow-y-auto no-scrollbar shadow-2xl">
                  <span className="text-[9px] font-bold text-[#00a884] tracking-wider uppercase block mb-1">Stranger Node Isolated</span>
                  {searchResults.map((res) => (
                    <div key={res.uid} className="flex items-center justify-between gap-3 py-2 border-b border-[#222e35]/50 last:border-0 select-none">
                      <div className="flex items-center gap-2.5 max-w-[70%]">
                        {res.photoURL.startsWith("bg-") ? (
                          <div className={`w-9 h-9 rounded-full border border-[#222e35] flex items-center justify-center text-[#00a884] font-bold ${res.photoURL}`}>
                            {res.displayName.charAt(0).toUpperCase()}
                          </div>
                        ) : (
                          <img src={res.photoURL} alt={res.displayName} className="w-9 h-9 rounded-full object-cover shrink-0 border border-[#222e35]" />
                        )}
                        <div className="flex flex-col truncate">
                          <span className="text-xs font-bold text-[#e9edef] truncate">{res.displayName}</span>
                          <span className="text-[9px] text-[#8696a0] font-mono truncate">{res.phoneNumber}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleStartChat(res)}
                        disabled={startChatLoadingId === res.uid}
                        className="px-3 py-1.5 rounded bg-[#00a884] text-white hover:bg-[#005c4b] disabled:opacity-50 text-[10px] font-bold uppercase tracking-wider transition flex items-center gap-1 cursor-pointer"
                      >
                        {startChatLoadingId === res.uid ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <>
                            <Plus className="w-3 h-3" />
                            <span>CONNECT</span>
                          </>
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {searchError && (
                <div className="mt-3 text-[10px] text-red-500 flex items-center gap-2 bg-[#202c33] border border-red-900/30 p-2.5 rounded-lg select-none">
                  <ShieldAlert className="w-4 h-4 shrink-0 text-red-500" />
                  <span>{searchError}</span>
                </div>
              )}
            </div>

            {/* CHAT THREADS CARDS LIST */}
            <div className="flex-1 overflow-y-auto no-scrollbar bg-[#111b21]">
              {(() => {
                const activeChatThreads = chats.filter((c) => !c.status || c.status === "accepted");

                return (
                  <>
                    {/* ACTIVE SPECIAL VERIFIED CONTACTS CONTAINER */}
                    <div className="px-4 py-2 bg-[#111b21] border-b border-[#222e35]/25 flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#8696a0]">Verified Contacts</span>
                      <span className="text-[8px] font-mono text-[#00a884]">AES-256 E2E Verified</span>
                    </div>

                    {activeChatThreads.length === 0 ? (
                      <div className="flex flex-col items-center justify-center py-16 text-center px-6">
                        <div className="w-12 h-12 bg-[#202c33] border border-[#222e35] rounded-full flex items-center justify-center mb-4 text-[#00a884]/60">
                          <MessageSquarePlus className="w-5 h-5" />
                        </div>
                        <p className="text-xs text-[#e9edef] font-bold">No active links</p>
                        <p className="text-[10px] text-[#8696a0] max-w-[210px] leading-relaxed mt-2 font-mono">
                          Send a request using their phone number above, or wait for them to request your contact link!
                        </p>
                      </div>
                    ) : (
                      <div className="divide-y divide-[#222e35]/30">
                        {activeChatThreads.map((chat) => {
                          const recipient = chat.recipientProfile;
                          if (!recipient) return null;
                          const isActive = chat.chatId === selectedChatId;

                          return (
                            <div
                              key={chat.chatId}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setContextMenuChatId(chat.chatId);
                                setContextMenuPos({ x: e.clientX, y: e.clientY });
                              }}
                              className={`w-full flex items-center justify-between px-4 py-3.5 cursor-pointer transition duration-150 relative select-none group/row ${
                                isActive ? "bg-[#202c33]" : "hover:bg-[#202c33]/55"
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => onChatSelect(chat.chatId)}
                                className="flex-grow flex items-center gap-3 text-left cursor-pointer min-w-0"
                              >
                                <div className="relative shrink-0 select-none">
                                  {recipient.photoURL.startsWith("bg-") ? (
                                    <div className={`w-11 h-11 rounded-full border border-[#222e35] flex items-center justify-center text-[#00a884] font-black ${recipient.photoURL}`}>
                                      {recipient.displayName.charAt(0).toUpperCase()}
                                    </div>
                                  ) : (
                                    <img
                                      src={recipient.photoURL}
                                      alt={recipient.displayName}
                                      className="w-11 h-11 rounded-full border border-[#222e35] object-cover"
                                    />
                                  )}
                                  
                                  {chat.callState && chat.callState.status !== "ended" ? (
                                    <div className="absolute -top-1 -right-1 w-4.5 h-4.5 bg-[#00a884] rounded-full border-2 border-[#111b21] flex items-center justify-center">
                                      <Radio className="w-2.5 h-2.5 text-white animate-pulse" />
                                    </div>
                                  ) : (
                                    <div className={`absolute right-0.5 bottom-0.5 w-2.5 h-2.5 rounded-full border border-[#111b21] ${
                                      recipient.isOnline ? "bg-[#00a884] animate-pulse" : "bg-neutral-600"
                                    }`} />
                                  )}
                                </div>

                                <div className="flex-1 flex flex-col min-w-0 font-sans">
                                  <div className="flex items-center justify-between mb-0.5">
                                    <span className={`text-xs font-semibold truncate ${isActive ? "text-[#00a884]" : "text-[#e9edef]"}`}>
                                      {recipient.displayName}
                                    </span>
                                    {chat.callState && chat.callState.status !== "ended" ? (
                                      <span className="text-[8px] text-[#000] bg-[#00a884] px-1 rounded font-mono tracking-wide uppercase font-black animate-pulse">
                                        Live Call
                                      </span>
                                    ) : lastMessages && lastMessages[chat.chatId] ? (
                                      <span className="text-[9px] text-[#8696a0] font-mono">
                                        {new Date(lastMessages[chat.chatId].timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                                      </span>
                                    ) : (
                                      <span className="text-[8px] text-[#8696a0] font-mono tracking-widest uppercase font-semibold">
                                        Secure
                                      </span>
                                    )}
                                  </div>

                                  <p className="text-[11px] truncate leading-tight select-none pr-1 mt-0.5">
                                    {chat.typing && chat.typing[recipient.uid] ? (
                                      <span className="text-[#00a884] font-semibold animate-pulse text-xs">typing...</span>
                                    ) : lastMessages && lastMessages[chat.chatId] ? (
                                      <span className="text-[#a0bac9] font-medium">
                                        {lastMessages[chat.chatId].type === "image"
                                          ? "📷 Photo Attachment"
                                          : lastMessages[chat.chatId].type === "video"
                                          ? "📹 Video Attachment"
                                          : lastMessages[chat.chatId].type === "voice"
                                          ? "🎙️ Voice Memo"
                                          : lastMessages[chat.chatId].text}
                                      </span>
                                    ) : (
                                      <span className="text-[#8696a0]">{recipient.statusText || "AES-256 secure session link."}</span>
                                    )}
                                  </p>
                                </div>
                              </button>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  e.preventDefault();
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  setContextMenuChatId(chat.chatId);
                                  setContextMenuPos({ x: rect.left - 140, y: rect.bottom + 4 });
                                }}
                                className="p-1.5 rounded-full opacity-0 group-hover/row:opacity-100 hover:bg-black/25 text-[#8696a0] hover:text-white transition cursor-pointer shrink-0 ml-2"
                                title="Chat Options"
                              >
                                <MoreVertical className="w-4 h-4" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
        )}

        {/* TAB 2: STATUS VIEW */}
        {activeTab === "status" && (
          <div className="flex-1 flex flex-col animate-fade-in p-4 space-y-5">
            {/* My custom node status card */}
            <div className="bg-[#202c33]/55 border border-[#222e35]/60 p-4 rounded-xl flex items-center justify-between">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setShowPostStatusModal(true)}
                  className="relative w-12 h-12 rounded-full border-2 border-dashed border-[#00a884] flex items-center justify-center p-0.5 transition-transform hover:scale-105"
                  title="Broadcast static or media updates"
                >
                  {currentUserProfile.photoURL.startsWith("bg-") ? (
                    <div className={`w-full h-full rounded-full flex items-center justify-center font-bold text-xs text-[#00a884] ${currentUserProfile.photoURL}`}>
                      {currentUserProfile.displayName.charAt(0).toUpperCase()}
                    </div>
                  ) : (
                    <img
                      src={currentUserProfile.photoURL}
                      alt="Me"
                      className="w-full h-full rounded-full object-cover"
                    />
                  )}
                  <div className="absolute -bottom-1 -right-1 bg-[#00a884] text-[#111b21] p-0.5 rounded-full border border-[#111b21]">
                    <Plus className="w-2.5 h-2.5" />
                  </div>
                </button>

                <div className="flex flex-col">
                  <span className="text-sm font-bold text-[#e9edef]">My Status Update</span>
                  <span className="text-[10px] text-[#8696a0] mt-0.5">Share thoughts or temporary files</span>
                </div>
              </div>

              <button
                onClick={() => setShowPostStatusModal(true)}
                className="px-3 py-1.5 rounded-lg bg-[#00a884] hover:bg-[#005c4b] text-white text-[10px] font-bold uppercase tracking-wider transition"
              >
                Compose
              </button>
            </div>

            {/* Stories Horizontal Tray */}
            <div>
              <span className="text-[10px] font-bold text-[#8696a0] uppercase tracking-wider block mb-3 pl-1">Recent Companion Feeds</span>
              <div className="flex items-center gap-3 overflow-x-auto no-scrollbar py-1 select-none bg-[#202c33]/20 border border-[#222e35]/30 rounded-xl p-3">
                {statuses.length === 0 ? (
                  <span className="text-[10px] text-[#8696a0] py-2 pl-1 select-none">
                     No temporary status updates available.
                  </span>
                ) : (
                  statuses.map((st) => (
                    <div key={st.statusId} className="flex flex-col items-center shrink-0">
                      <button
                        onClick={() => {
                          setActiveStory(st);
                          setStoryProgress(0);
                        }}
                        className="w-12 h-12 rounded-full border-2 border-[#00a884] p-0.5 flex items-center justify-center hover:scale-105 transition-transform duration-150 focus:outline-none"
                        title={`View ${st.displayName}`}
                      >
                        {st.photoURL.startsWith("bg-") ? (
                          <div className={`w-full h-full rounded-full flex items-center justify-center font-bold text-xs text-[#00a884] ${st.photoURL}`}>
                            {st.displayName.charAt(0).toUpperCase()}
                          </div>
                        ) : (
                          <img
                            src={st.photoURL}
                            alt={st.displayName}
                            className="w-full h-full rounded-full object-cover"
                          />
                        )}
                      </button>
                      <span className="text-[9px] text-[#8696a0] mt-1 font-mono truncate max-w-[55px]">{st.displayName}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Detailed Visual Status Stories Feed List below, mimicking a gorgeous diary view! */}
            <div className="flex-1 flex flex-col min-h-0">
              <span className="text-[10px] font-bold text-[#8696a0] uppercase tracking-wider block mb-2 px-1">Feed Overview</span>
              {statuses.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center p-6 bg-[#202c33]/15 border border-[#222e35]/30 rounded-xl min-h-[140px]">
                  <Sparkles className="w-8 h-8 text-[#00a884]/30 mb-2" />
                  <span className="text-xs text-[#e9edef] font-bold">Encrypted Bulletins</span>
                  <p className="text-[10px] text-[#8696a0] max-w-[190px] leading-relaxed mt-1 font-mono">
                    Any updates shared will vanish after 24 hours automatically.
                  </p>
                </div>
              ) : (
                <div className="space-y-3 max-h-[300px] overflow-y-auto no-scrollbar">
                  {statuses.map((st) => {
                    const isTxt = st.type === "text";
                    return (
                      <div
                        key={st.statusId}
                        onClick={() => {
                          setActiveStory(st);
                          setStoryProgress(0);
                        }}
                        className="p-3 bg-[#202c33]/50 border border-[#222e35]/50 hover:bg-[#202c33] rounded-xl flex items-start gap-3 transition cursor-pointer select-none"
                      >
                        <div className="w-9 h-9 rounded-full overflow-hidden shrink-0 border border-[#222e35] relative select-none">
                          {st.photoURL.startsWith("bg-") ? (
                            <div className={`w-full h-full flex items-center justify-center font-bold text-xs text-[#00a884] ${st.photoURL}`}>
                              {st.displayName.charAt(0).toUpperCase()}
                            </div>
                          ) : (
                            <img src={st.photoURL} alt={st.displayName || "Node"} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                          )}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between mb-1 gap-2">
                            <span className="text-xs font-bold text-[#e9edef] truncate">{st.displayName}</span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="text-[8px] text-[#8696a0] font-mono">
                                {new Date(st.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                              </span>
                              {st.uid === currentUserProfile.uid && (
                                <button
                                  type="button"
                                  onClick={(e) => handleDeleteStatus(st.statusId, e)}
                                  className="p-1 rounded-full text-zinc-500 hover:text-red-400 hover:bg-red-500/10 transition cursor-pointer"
                                  title="Delete my status update"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>

                          {isTxt ? (
                            <p className="text-xs text-[#00a884] font-medium tracking-wide truncate bg-[#00a884]/5 py-0.5 px-2 rounded border border-[#00a884]/20 inline-block max-w-full">
                              📝 Thought: "{st.content}"
                            </p>
                          ) : (
                            <div className="flex items-center gap-1.5 mt-0.5">
                              {st.type === "video" ? (
                                <Video className="w-3.5 h-3.5 text-[#00a884]" />
                              ) : (
                                <FileImage className="w-3.5 h-3.5 text-[#00a884]" />
                              )}
                              <span className="text-[10px] text-[#00a884] font-semibold uppercase font-mono">
                                Shared Cryptographic {st.type}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: CALLS VIEW */}
        {activeTab === "calls" && (
          <div className="flex-1 flex flex-col animate-fade-in p-4 space-y-4">
            
            {/* Ongoing secure streams alert if any connection has active callState */}
            {chats.some(c => c.callState && c.callState.status !== "ended") ? (
              <div className="bg-emerald-950/45 border-2 border-emerald-500/50 p-4 rounded-xl flex flex-col gap-2.5 animate-pulse">
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping shrink-0" />
                  <span className="text-xs font-black tracking-widest text-emerald-400 uppercase">Live Encrypted corridor stream</span>
                </div>
                {chats.filter(c => c.callState && c.callState.status !== "ended").map((c) => {
                  const recipient = c.recipientProfile;
                  if (!recipient) return null;
                  return (
                    <div key={c.chatId} className="flex items-center justify-between select-none">
                      <div className="flex items-center gap-2 min-w-0">
                        <img src={recipient.photoURL} className="w-8 h-8 rounded-full border border-emerald-800 object-cover shrink-0" />
                        <div className="flex flex-col min-w-0">
                          <span className="text-xs font-bold text-[#e1f3ec] truncate">{recipient.displayName}</span>
                          <span className="text-[9px] text-emerald-400 font-mono tracking-wide">Dialing secure peer stream</span>
                        </div>
                      </div>
                      <button
                        onClick={() => onChatSelect(c.chatId)}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-[#111b21] hover:text-white text-[10px] font-black uppercase tracking-wider transition cursor-pointer"
                      >
                        Join call
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="bg-[#202c33]/40 border border-[#222e35]/50 p-4 rounded-xl text-center flex flex-col items-center justify-center select-none py-6">
                <div className="w-10 h-10 bg-[#2a3942]/80 border border-[#222e35] rounded-full flex items-center justify-center mb-2.5 text-[#00a884]">
                  <Lock className="w-4.5 h-4.5 text-[#00a884]" />
                </div>
                <span className="text-xs text-[#e9edef] font-bold">End-to-End Encrypted Calling</span>
                <span className="text-[10px] text-[#8696a0] max-w-xs mt-1.5 font-mono">
                  All audio and video channels utilize perfect secure symmetric WebRTC.
                </span>
              </div>
            )}

            {/* Companion connections Dial shortcuts */}
            <div className="flex-grow flex flex-col min-h-0">
              <span className="text-[10px] font-bold text-[#8696a0] uppercase tracking-wider block mb-3 pl-1">Connect Node Via Tunnel</span>
              
              {chats.length === 0 ? (
                <div className="p-8 text-center bg-[#202c33]/15 border border-[#222e35]/30 rounded-xl">
                  <span className="text-xs text-[#8696a0] font-sans">No secured companion node links found.</span>
                </div>
              ) : (
                <div className="divide-y divide-[#222e35]/30 bg-[#202c33]/10 border border-[#222e35]/40 rounded-xl overflow-hidden max-h-[320px] overflow-y-auto no-scrollbar">
                  {chats.map((chat) => {
                    const recipient = chat.recipientProfile;
                    if (!recipient) return null;
                    return (
                      <div
                        key={chat.chatId}
                        className="flex items-center justify-between p-3.5 hover:bg-[#202c33]/40 transition select-none"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img src={recipient.photoURL} alt={recipient.displayName} className="w-10 h-10 rounded-full border border-[#222e35] object-cover shrink-0" />
                          <div className="flex flex-col min-w-0">
                            <span className="text-sm font-bold text-[#e9edef] truncate">{recipient.displayName}</span>
                            <span className="text-[10px] text-[#8696a0] font-mono truncate">{recipient.phoneNumber}</span>
                          </div>
                        </div>

                        {/* Direct dial selectors that switches to chat window and instructs user */}
                        <div className="flex gap-1">
                          <button
                            onClick={() => {
                              onChatSelect(chat.chatId);
                              alert("Opening secure corridor chat door... Please click the telephone icon at the top right of the viewport to establish symmetric voice link!");
                            }}
                            className="p-2 text-[#00a884] hover:bg-[#202c33] rounded-full transition cursor-pointer"
                            title="Open dialogue and establish voice links"
                          >
                            <PhoneCall className="w-4.5 h-4.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

      </div>

      {/* STATUS STORY CREATOR MODAL PORTAL */}
      {showPostStatusModal && (
        <div className="absolute inset-0 bg-[#0b141a]/95 z-50 flex flex-col p-6 text-[#e9edef] justify-center select-none animate-fade-in font-sans">
          <div className="bg-[#202c33] border border-[#222e35]/65 rounded-2xl p-5 w-full max-w-sm mx-auto shadow-2xl relative">
            <button
              onClick={() => {
                setShowPostStatusModal(false);
                setStatusError(null);
              }}
              className="absolute top-4 right-4 p-1.5 rounded-full bg-black/40 text-[#8696a0] hover:text-[#e9edef] cursor-pointer focus:outline-none"
              title="Dismiss composer"
            >
              <X className="w-4 h-4" />
            </button>

            <span className="text-xs font-black tracking-wider text-[#00a884] uppercase block mb-3">Post E2EE Status Updates</span>
            
            {/* Tab switchers */}
            <div className="flex border-b border-[#222e35] pb-2 mb-4">
              <button
                onClick={() => setPostStatusType("text")}
                type="button"
                className={`flex-1 text-center py-1 text-xs font-bold uppercase transition cursor-pointer ${
                  postStatusType === "text" ? "text-[#00a884] border-b-2 border-[#00a884]" : "text-zinc-500 hover:text-zinc-400"
                }`}
              >
                Written Text
              </button>
              <button
                onClick={() => setPostStatusType("media")}
                type="button"
                className={`flex-1 text-center py-1 text-xs font-bold uppercase transition cursor-pointer ${
                  postStatusType === "media" ? "text-[#00a884] border-b-2 border-[#00a884]" : "text-zinc-500 hover:text-zinc-400"
                }`}
              >
                Media Upload
              </button>
            </div>

            {postStatusType === "text" ? (
              <div className="space-y-4">
                <div className={`p-4 rounded-xl min-h-[110px] flex items-center justify-center text-center text-sm font-medium shadow-inner ${statusBgColor}`}>
                  <textarea
                    placeholder="What is on your cryptographic thoughts?"
                    className="bg-transparent text-white w-full h-16 text-center placeholder-white/55 border-0 focus:ring-0 text-sm font-sans resize-none font-bold focus:outline-none"
                    value={statusTextText}
                    onChange={(e) => setStatusTextText(e.target.value)}
                    maxLength={100}
                  />
                </div>

                {/* Color presets */}
                <div className="flex gap-2 justify-center py-1">
                  {[
                    "bg-gradient-to-br from-teal-900 to-indigo-950",
                    "bg-gradient-to-br from-purple-900 to-zinc-950",
                    "bg-gradient-to-br from-red-900 to-stone-950",
                    "bg-gradient-to-br from-emerald-900 to-teal-950",
                    "bg-zinc-800"
                  ].map((color, idx) => (
                    <button
                      key={idx}
                      onClick={() => setStatusBgColor(color)}
                      type="button"
                      className={`w-5 h-5 rounded-full border border-white/20 shrink-0 cursor-pointer ${color} ${
                        statusBgColor === color ? "scale-125 ring-2 ring-[#00a884]" : ""
                      }`}
                    />
                  ))}
                </div>

                <button
                  onClick={handlePostWrittenStatusSubmit}
                  disabled={uploadingStatus || !statusTextText.trim()}
                  type="button"
                  className="w-full py-2.5 rounded-xl bg-[#00a884] text-white hover:bg-[#005c4b] font-bold text-xs uppercase tracking-wider transition disabled:opacity-55 cursor-pointer focus:outline-none"
                >
                  {uploadingStatus ? "Transmitting..." : "Broadcast Status"}
                </button>
              </div>
            ) : (
              <div className="space-y-4 text-center py-2">
                <FileImage className="w-12 h-12 text-[#8696a0] mx-auto animate-pulse mb-1" />
                <p className="text-[11px] text-zinc-400 max-w-xs mx-auto mb-3 leading-relaxed">
                  Upload an image or a real video file to share with your connected stranger nodes for the next 24 hours.
                </p>

                <input
                  type="file"
                  accept="image/*,video/*"
                  onChange={handleMediaStatusUpload}
                  disabled={uploadingStatus}
                  className="hidden"
                  id="mediaStatusInputPicker"
                />

                <label
                  htmlFor="mediaStatusInputPicker"
                  className="block w-full py-2.5 rounded-xl bg-[#2a3942] hover:bg-[#182229] border border-[#222e35]/60 hover:border-zinc-700 text-xs font-bold uppercase tracking-wider transition cursor-pointer text-[#e9edef]"
                >
                  {uploadingStatus ? "Uploading media file..." : "Select Photo / Video"}
                </label>
              </div>
            )}

            {statusError && (
              <div className="bg-red-950/40 border border-red-900/30 text-red-300 text-[10px] p-2.5 rounded-xl text-center mt-3 leading-relaxed font-sans font-medium select-none">
                {statusError}
              </div>
            )}
          </div>
        </div>
      )}

      {/* IMMERSIVE LIGHTBOX STORY PLAYER OVERLAY */}
      {activeStory && (
        <div className="absolute inset-0 bg-black/98 z-50 flex flex-col p-4 justify-between animate-fade-in font-sans select-none">
          {/* Ticking Story progress line */}
          <div className="w-full bg-[#202c33] h-1 rounded-full overflow-hidden shrink-0 mt-2">
            <div className="bg-[#00a884] h-full transition-all duration-100 ease-linear" style={{ width: `${storyProgress}%` }} />
          </div>

          {/* User badge */}
          <div className="flex items-center justify-between mt-3 shrink-0 px-1">
            <div className="flex items-center gap-3">
              {activeStory.photoURL.startsWith("bg-") ? (
                <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs text-[#00a884] ${activeStory.photoURL}`}>
                  {activeStory.displayName.charAt(0).toUpperCase()}
                </div>
              ) : (
                <img
                  src={activeStory.photoURL}
                  alt={activeStory.displayName}
                  className="w-8 h-8 rounded-full border border-zinc-700 object-cover"
                />
              )}
              <div className="flex flex-col">
                <span className="text-xs font-bold text-white leading-none">{activeStory.displayName}</span>
                <span className="text-[9px] text-[#8696a0] mt-1.5 font-medium">E2EE Cryptographic Story</span>
              </div>
            </div>
            <button
              onClick={() => setActiveStory(null)}
              className="p-1 rounded bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Immersive View Area */}
          <div className="flex-1 flex items-center justify-center my-6 relative overflow-hidden max-h-[70%]">
            {activeStory.type === "text" ? (
              <div className={`w-full max-w-sm rounded-2xl flex items-center justify-center p-6 text-center text-lg font-bold min-h-[220px] shadow-2xl text-white ${activeStory.bgGradient || activeStory.backgroundColor || "bg-zinc-800"}`}>
                <p className="break-words line-clamp-6">{activeStory.content}</p>
              </div>
            ) : (
              <div className="w-full max-w-sm aspect-video max-h-[460px] rounded-2xl overflow-hidden bg-black/60 border border-zinc-800/80 flex items-center justify-center relative">
                {activeStory.type === "video" ? (
                  <video
                    src={activeStory.content}
                    autoPlay
                    playsInline
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <img
                    src={activeStory.content}
                    alt="Story media"
                    className="w-full h-full object-contain"
                  />
                )}
              </div>
            )}
          </div>

          <div className="flex flex-col items-center gap-3 pb-2 shrink-0">
            {activeStory.uid === currentUserProfile.uid && (
              <button
                onClick={(e) => handleDeleteStatus(activeStory.statusId, e)}
                className="px-4 py-2 bg-red-600/90 hover:bg-red-500 rounded-xl text-white text-[10px] uppercase font-black tracking-widest cursor-pointer flex items-center gap-1.5 shadow-lg shadow-red-600/20"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Status</span>
              </button>
            )}
            <div className="text-[10px] text-center text-[#8696a0] font-mono uppercase tracking-widest">
              🔒 END-TO-END SECURE GATEWAY
            </div>
          </div>
        </div>
      )}

      {/* CONTEXT MENU OVERLAY */}
      {contextMenuChatId && contextMenuPos && (
        <div
          style={{ top: `${contextMenuPos.y}px`, left: `${contextMenuPos.x}px` }}
          className="fixed z-50 bg-[#233138] border border-[#374248] rounded-lg shadow-xl py-1.5 w-48 text-[#e9edef] text-xs font-sans animate-fade-in"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={() => {
              setDeleteConfirmModal({ isOpen: true, chatId: contextMenuChatId, actionType: "clear" });
              setContextMenuChatId(null);
              setContextMenuPos(null);
            }}
            className="w-full px-4 py-2 text-left hover:bg-[#182229] transition flex items-center gap-2 cursor-pointer text-[#e9edef]"
          >
            <MessageSquare className="w-3.5 h-3.5 text-[#00a884]" />
            <span>Clear Chat History</span>
          </button>
          <button
            onClick={() => {
              setDeleteConfirmModal({ isOpen: true, chatId: contextMenuChatId, actionType: "delete" });
              setContextMenuChatId(null);
              setContextMenuPos(null);
            }}
            className="w-full px-4 py-2 text-left hover:bg-[#182229] hover:text-red-400 transition flex items-center gap-2 border-t border-[#374248]/40 cursor-pointer text-[#e9edef]"
          >
            <Trash2 className="w-3.5 h-3.5 text-red-500" />
            <span>Delete Chat & Contact</span>
          </button>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteConfirmModal && deleteConfirmModal.isOpen && (
        <div className="absolute inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 select-none">
          <div className="bg-[#222e35] border border-[#374248] rounded-2xl p-5 w-full max-w-sm mx-auto shadow-2xl text-center relative">
            <div className="w-12 h-12 rounded-full bg-red-500/15 flex items-center justify-center mx-auto mb-4 text-red-500">
              <Trash2 className="w-6 h-6 animate-pulse" />
            </div>

            <h3 className="text-base font-bold text-[#e9edef] mb-2 font-sans">
              {deleteConfirmModal.actionType === "clear" ? "Clear Chat History?" : "Delete Chat & Contact?"}
            </h3>
            
            <p className="text-xs text-[#8696a0] leading-relaxed mb-6 font-sans">
              {deleteConfirmModal.actionType === "clear"
                ? "Are you sure you want to permanently erase all secure E2EE messages, voice recordings, images, and attachments? This action cannot be undone."
                : "Are you sure you want to completely delete this secure conversation and remove the contact from your list? This will erase all history."}
            </p>

            <div className="flex gap-3 font-sans">
              <button
                onClick={() => setDeleteConfirmModal(null)}
                className="flex-1 py-2 rounded-xl bg-white/5 hover:bg-white/10 active:scale-95 text-[#e9edef] text-xs font-bold uppercase tracking-wider transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  const { chatId, actionType } = deleteConfirmModal;
                  setDeleteConfirmModal(null);
                  const mode = (localStorage.getItem("velo_storage_mode") as any) || "local";
                  try {
                    if (actionType === "clear") {
                      await clearChatHistory(chatId, mode);
                      setNotification("Conversation history cleared securely.");
                    } else {
                      await deleteChatRoom(chatId, mode);
                      if (selectedChatId === chatId) {
                        onChatSelect("");
                      }
                      setNotification("Secure contact connection completely removed.");
                    }
                  } catch (err) {
                    console.error("Failed to perform action:", err);
                    setNotification("Operation failed.");
                  }
                }}
                className="flex-1 py-2 rounded-xl bg-red-600 hover:bg-red-500 active:scale-95 text-white text-xs font-bold uppercase tracking-wider transition cursor-pointer"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
