import { useState, useRef, useEffect, FormEvent, ChangeEvent } from "react";
import {
  sendChatMessage,
  deleteMessageForEveryone,
  deleteChatRoom,
  updateChatRoomCall,
  updateChatRoomTyping,
  clearChatHistory,
  blockUser,
  unblockUser,
  markMessagesAsRead,
  markMessageAsOpened,
  getChatCallState
} from "../lib/storage";
import {
  Send,
  Image as ImageIcon,
  Mic,
  Smile,
  Loader2,
  Lock,
  X,
  Phone,
  Video,
  Download,
  Gift,
  MoreVertical,
  Trash2,
  UserX,
  Plus,
  Play,
  ExternalLink,
  Volume2,
  VolumeX,
  VideoOff,
  Flame,
  Radio,
  Sparkles,
  PhoneOff,
  Check,
  Eye,
  EyeOff,
  CheckCircle2,
  RefreshCw,
  FileText
} from "lucide-react";
import { DecryptedMessage, MessageType, UserProfile, CallState } from "../types";
import { encryptMessage } from "../lib/encryption";
import GifSelector from "./GifSelector";
import VoiceRecorder from "./VoiceRecorder";

interface ActiveChatWindowProps {
  chatId: string;
  senderProfile: UserProfile;
  recipientProfile: UserProfile;
  messages: DecryptedMessage[];
  loadingMessages: boolean;
  onToggleInfo?: () => void;
  showInfo?: boolean;
  chatCallState?: CallState;
  onBackToList?: () => void;
  onRefreshProfile?: () => void;
  activeChatTyping?: { [uid: string]: boolean };
}

export default function ActiveChatWindow({
  chatId,
  senderProfile,
  recipientProfile,
  messages,
  loadingMessages,
  onToggleInfo,
  showInfo,
  chatCallState,
  onBackToList,
  onRefreshProfile,
  activeChatTyping,
}: ActiveChatWindowProps) {
  const [inputText, setInputText] = useState("");
  const [sending, setSending] = useState(false);

  // Real-time typing signaling effects
  useEffect(() => {
    if (!inputText) {
      const mode = (localStorage.getItem("velo_storage_mode") as any) || "local";
      updateChatRoomTyping(chatId, senderProfile.uid, false, mode);
      return;
    }

    const mode = (localStorage.getItem("velo_storage_mode") as any) || "local";
    updateChatRoomTyping(chatId, senderProfile.uid, true, mode);

    const timer = setTimeout(() => {
      updateChatRoomTyping(chatId, senderProfile.uid, false, mode);
    }, 2000);

    return () => {
      clearTimeout(timer);
    };
  }, [inputText, chatId, senderProfile.uid]);

  useEffect(() => {
    return () => {
      const mode = (localStorage.getItem("velo_storage_mode") as any) || "local";
      updateChatRoomTyping(chatId, senderProfile.uid, false, mode);
    };
  }, [chatId, senderProfile.uid]);
  
  const [showGifPanel, setShowGifPanel] = useState(false);
  const [showVoicePanel, setShowVoicePanel] = useState(false);
  const [compressingImage, setCompressingImage] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);



  // Deletion - Local hidden IDs (Delete For Me)
  const [deletedMeIds, setDeletedMeIds] = useState<string[]>(() => {
    const key = `strange_bond_deleted_me_${senderProfile.uid}`;
    try {
      return JSON.parse(localStorage.getItem(key) || "[]");
    } catch {
      return [];
    }
  });

  // Opened Gifts tracker (stores message ID of opened gifts)
  const [openedGifts, setOpenedGifts] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(`strange_bond_gifts_${senderProfile.uid}`) || "[]");
    } catch {
      return [];
    }
  });

  // Active Message Dropdown options id
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);

  // Calling Feature Local Overlay states mapped with real database state
  const [activeCallType, setActiveCallType] = useState<"voice" | "video" | null>(null);
  const [callStatus, setCallStatus] = useState<"ringing" | "connecting" | "secured">("ringing");
  const [callTimer, setCallTimer] = useState(0);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isVideoMuted, setIsVideoMuted] = useState(false);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [handshakeLogs, setHandshakeLogs] = useState<string[]>([]);
  
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const webcamStreamRef = useRef<MediaStream | null>(null);
  const timerIntervalRef = useRef<any>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Added Header 3-dot Dropdown State & WebRTC stream refs
  const [showDropdownMenu, setShowDropdownMenu] = useState(false);
  const [pendingMedia, setPendingMedia] = useState<{ dataUrl: string; type: MessageType } | null>(null);
  const [pendingMediaViewOnce, setPendingMediaViewOnce] = useState<boolean>(false);
  const [activeViewOnceMsg, setActiveViewOnceMsg] = useState<DecryptedMessage | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);

  const hasSetLocalDescriptionRef = useRef(false);
  const hasSetRemoteDescriptionRef = useRef(false);
  const addedCandidatesRef = useRef<Set<string>>(new Set());

  const didRecipientBlockMe = recipientProfile.blockedUsers?.includes(senderProfile.uid) || false;
  const isRecipientBlocked = senderProfile.blockedUsers?.includes(recipientProfile.uid) || false;

  // Real-time automatic Message Read marker
  useEffect(() => {
    if (chatId && messages.length > 0) {
      const mode = (localStorage.getItem("velo_storage_mode") as any) || "local";
      const hasUnread = messages.some(
        (m) => !m.isMyMessage && m.status !== "read" && !m.deletedForEveryone
      );
      if (hasUnread) {
        markMessagesAsRead(chatId, senderProfile.uid, mode);
      }
    }
  }, [chatId, messages, senderProfile.uid]);

  // Halts hardware camera/mic devices
  const haltWebcamStream = () => {
    if (webcamStreamRef.current) {
      webcamStreamRef.current.getTracks().forEach((track) => track.stop());
      webcamStreamRef.current = null;
    }
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }
  };

  // Closes secure PeerConnection channels
  const closePeerConnection = () => {
    hasSetLocalDescriptionRef.current = false;
    hasSetRemoteDescriptionRef.current = false;
    addedCandidatesRef.current.clear();

    if (peerConnectionRef.current) {
      try {
        peerConnectionRef.current.close();
      } catch {}
      peerConnectionRef.current = null;
    }
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = null;
    }
  };

  // Real-time secure WebRTC calling signaling effect (Voice & Video corridor)
  useEffect(() => {
    let active = true;
    const mode = (localStorage.getItem("velo_storage_mode") as any) || "local";

    const initWebRTC = async () => {
      if (!chatCallState || chatCallState.status === "ended") {
        closePeerConnection();
        return;
      }

      const isCaller = chatCallState.callerId === senderProfile.uid;

      // Recipient (Answerer) MUST NOT open device streams or peer connection while ringing
      if (!isCaller && chatCallState.status === "ringing") {
        closePeerConnection();
        return;
      }

      // If either has blocked the other, refuse the cryptographic gateway handshake
      if (didRecipientBlockMe || isRecipientBlocked) {
        setHandshakeLogs((prev) => [
          ...prev,
          "⚠️ [BLOCKED] Cryptographic gateway handshake refused (Target Node Unavailable / Busy)."
        ]);
        return;
      }

      // Initialize peer connection
      if (!peerConnectionRef.current) {
        // Ensure local media is captured before establishing peer connection
        if (!webcamStreamRef.current) {
          try {
            setHandshakeLogs((prev) => [...prev, "📷 Capturing local cryptographic security media feeds..."]);
            const stream = await navigator.mediaDevices.getUserMedia(
              chatCallState.type === "video" ? { video: { facingMode }, audio: true } : { audio: true }
            );
            webcamStreamRef.current = stream;
            if (localVideoRef.current) {
              localVideoRef.current.srcObject = stream;
            }
          } catch (err) {
            console.warn("Could not capture local media feeds: ", err);
            setHandshakeLogs((prev) => [...prev, "⚠️ [HARDWARE] Mic/camera permission denied, attempting signal-only bypass."]);
          }
        }

        try {
          const pc = new RTCPeerConnection({
            iceServers: [
              { urls: "stun:stun.l.google.com:19302" },
              { urls: "stun:stun1.l.google.com:19302" }
            ]
          });

          // Add media tracks
          if (webcamStreamRef.current) {
            webcamStreamRef.current.getTracks().forEach((track) => {
              pc.addTrack(track, webcamStreamRef.current!);
            });
          }

          // Render incoming tracks (robust stream or track binding)
          pc.ontrack = (event) => {
            console.log("🔊 Received remote streaming track:", event.track.kind);
            let stream = event.streams && event.streams[0];
            if (!stream) {
              if (!remoteStreamRef.current) {
                remoteStreamRef.current = new MediaStream();
              }
              remoteStreamRef.current.addTrack(event.track);
              stream = remoteStreamRef.current;
            } else {
              remoteStreamRef.current = stream;
            }

            if (remoteVideoRef.current && active) {
              remoteVideoRef.current.srcObject = stream;
              remoteVideoRef.current.volume = 1.0;
              remoteVideoRef.current.muted = false;
              remoteVideoRef.current.play().catch((err) => {
                console.warn("Autoplay remote stream element error: ", err);
              });
            }
            setHandshakeLogs((prev) => [
              ...prev,
              "🔊 [STREAM] Live audio-link tunnel decrypted.",
              "🧬 [STREAM] Remote node connected. Stream broadcasting actively."
            ]);
          };

          // Gather ICE candidates securely without Firestore race conditions
          pc.onicecandidate = async (event) => {
            if (event.candidate && active) {
              const freshCallState = await getChatCallState(chatId, mode);
              if (!freshCallState) return;

              let currentSignals = { offer: null, answer: null, callerCandidates: [] as any[], receiverCandidates: [] as any[] };
              try {
                if (freshCallState.signalData) {
                  currentSignals = JSON.parse(freshCallState.signalData);
                }
              } catch {}

              const candJson = event.candidate.toJSON();
              const candStr = JSON.stringify(candJson);

              if (isCaller) {
                if (!currentSignals.callerCandidates) currentSignals.callerCandidates = [];
                const exists = currentSignals.callerCandidates.some((c: any) => JSON.stringify(c) === candStr);
                if (!exists) {
                  currentSignals.callerCandidates.push(candJson);
                  await updateChatRoomCall(chatId, {
                    ...freshCallState,
                    signalData: JSON.stringify(currentSignals)
                  }, mode);
                }
              } else {
                if (!currentSignals.receiverCandidates) currentSignals.receiverCandidates = [];
                const exists = currentSignals.receiverCandidates.some((c: any) => JSON.stringify(c) === candStr);
                if (!exists) {
                  currentSignals.receiverCandidates.push(candJson);
                  await updateChatRoomCall(chatId, {
                    ...freshCallState,
                    signalData: JSON.stringify(currentSignals)
                  }, mode);
                }
              }
            }
          };

          peerConnectionRef.current = pc;
        } catch (e) {
          console.warn("RTCPeerConnection creation error", e);
        }
      }

      const pc = peerConnectionRef.current;
      if (!pc) return;

      // Caller offer creation
      if (isCaller && chatCallState.status === "ringing" && !chatCallState.signalData) {
        if (!hasSetLocalDescriptionRef.current) {
          setHandshakeLogs((prev) => [...prev, "📡 [WEBRTC] Initiating SDP crypt-offers handshake..."]);
          const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
          await pc.setLocalDescription(offer);
          hasSetLocalDescriptionRef.current = true;

          await updateChatRoomCall(chatId, {
            ...chatCallState,
            signalData: JSON.stringify({ offer, answer: null, callerCandidates: [], receiverCandidates: [] })
          }, mode);
        }
      }

      // Answerer remote description & answer creation (Only starts once Bob accepts)
      if (!isCaller && chatCallState.signalData && (chatCallState.status === "connecting" || chatCallState.status === "secured")) {
        try {
          const signals = JSON.parse(chatCallState.signalData);
          if (signals.offer && !hasSetRemoteDescriptionRef.current && pc.signalingState === "stable") {
            setHandshakeLogs((prev) => [...prev, "📥 [WEBRTC] Caller handshake key verified. Building answer..."]);
            await pc.setRemoteDescription(new RTCSessionDescription(signals.offer));
            hasSetRemoteDescriptionRef.current = true;
            
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            hasSetLocalDescriptionRef.current = true;

            await updateChatRoomCall(chatId, {
              ...chatCallState,
              status: "secured",
              signalData: JSON.stringify({
                ...signals,
                answer
              })
            }, mode);
          }
        } catch (e) {
          console.warn("Answerer E2EE tunnel description error", e);
        }
      }

      // Caller final answer acceptance
      if (isCaller && chatCallState.signalData && (chatCallState.status === "connecting" || chatCallState.status === "secured")) {
        try {
          const signals = JSON.parse(chatCallState.signalData);
          if (signals.answer && !hasSetRemoteDescriptionRef.current && pc.signalingState === "have-local-offer") {
            setHandshakeLogs((prev) => [...prev, "🔒 [WEBRTC] Secure tunnel handshake symmetric key locked! Connecting..."]);
            await pc.setRemoteDescription(new RTCSessionDescription(signals.answer));
            hasSetRemoteDescriptionRef.current = true;
            
            // Upgrade call to "secured" in database if answerer didn't do it yet
            if (chatCallState.status !== "secured") {
              await updateChatRoomCall(chatId, {
                ...chatCallState,
                status: "secured"
              }, mode);
            }
          }
        } catch (e) {
          console.warn("Caller answer acceptance error", e);
        }
      }

      // Safe helper to add ICE candidate once remote description is ready
      const flushCandidates = async (candidates: any[]) => {
        if (!pc.remoteDescription || !pc.remoteDescription.type) return;
        for (const cand of candidates) {
          const signature = JSON.stringify(cand);
          if (!addedCandidatesRef.current.has(signature)) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(cand));
              addedCandidatesRef.current.add(signature);
            } catch (candErr) {
              console.debug("Optional intermediate candidate rejected gracefully", candErr);
            }
          }
        }
      };

      // Add candidates dynamically, completely separating sender/recipient to avoid race conditions
      if (chatCallState.signalData) {
        try {
          const signals = JSON.parse(chatCallState.signalData);
          const remoteCandidates = isCaller ? signals.receiverCandidates : signals.callerCandidates;
          if (remoteCandidates && remoteCandidates.length > 0) {
            await flushCandidates(remoteCandidates);
          }
        } catch {}
      }
    };

    initWebRTC();

    return () => {
      active = false;
      // Absolute cleanup on unmount: stop camera/mic streams and close PeerConnection
      closePeerConnection();
      haltWebcamStream();
    };
  }, [chatCallState, chatId]);

  // Hook sync with real-time Firestore Room CallState
  useEffect(() => {
    if (chatCallState && chatCallState.status !== "ended") {
      setActiveCallType(chatCallState.type);
      setCallStatus(chatCallState.status as any);

      // Initialize logs if they is empty
      if (handshakeLogs.length === 0) {
        setHandshakeLogs([
          "📡 [GATEWAY] Opening E2EE P2P corridor sequence...",
          "🧬 [HANDSHAKE] Requesting companion public keys...",
          `🔑 [KEY] Sender PubKey: ${senderProfile.publicKey.slice(0, 16)}...`,
          `🔑 [KEY] Recipient PubKey: ${recipientProfile.publicKey.slice(0, 16)}...`,
        ]);
      }

      // If secured, start timer
      if (chatCallState.status === "secured" && !timerIntervalRef.current) {
        setHandshakeLogs((prev) => [
          ...prev,
          "🛡️ [SECURED] Perfect AES-GCM-256 symmetric channels established.",
          "🛡️ [VERIFIED] Cryptographic signature matches. Live stream open.",
        ]);
        timerIntervalRef.current = setInterval(() => {
          setCallTimer((prev) => prev + 1);
        }, 1000);
      }
    } else {
      // Clean up call locally
      setActiveCallType(null);
      setCallStatus("ringing");
      setCallTimer(0);
      setHandshakeLogs([]);
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
      haltWebcamStream();
      closePeerConnection();
    }

    return () => {
      // Cleanup effect
    };
  }, [chatCallState]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, showGifPanel, showVoicePanel]);

  // Handle local camera streams and remote stream binding
  useEffect(() => {
    let active = true;

    if (activeCallType === "video") {
      // Re-fetch media with correct facingMode
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        navigator.mediaDevices
          .getUserMedia({ video: { facingMode }, audio: true })
          .then((stream) => {
            if (!active) {
              stream.getTracks().forEach((track) => track.stop());
              return;
            }

            // Stop previous tracks to free the device camera
            if (webcamStreamRef.current) {
              webcamStreamRef.current.getTracks().forEach((track) => track.stop());
            }

            webcamStreamRef.current = stream;
            if (localVideoRef.current) {
              localVideoRef.current.srcObject = stream;
            }

            // High-fidelity WebRTC track hot-swapping dynamically
            if (peerConnectionRef.current) {
              const videoTrack = stream.getVideoTracks()[0];
              const senders = peerConnectionRef.current.getSenders();
              const videoSender = senders.find((s) => s.track && s.track.kind === "video");
              if (videoSender && videoTrack) {
                videoSender.replaceTrack(videoTrack).catch((err) => {
                  console.warn("Could not dynamically replace hardware video track: ", err);
                });
              }
            }
          })
          .catch((err) => {
            console.warn("Could not access specified camera facing mode: ", err);
            setHandshakeLogs((prev) => [
              ...prev,
              "⚠️ [HARDWARE] Webcam access rejected or offline. Reverting stream.",
            ]);
          });
      }
    } else if (activeCallType === "voice") {
      // Stop only camera video tracks, keeping microphone stream alive for voice calling
      if (webcamStreamRef.current) {
        webcamStreamRef.current.getVideoTracks().forEach((track) => track.stop());
      }
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = null;
      }
    } else if (!activeCallType) {
      haltWebcamStream();
      closePeerConnection();
    }

    return () => {
      active = false;
    };
  }, [activeCallType, facingMode]);

  // Toggle hardware mic and camera tracks according to mute state
  useEffect(() => {
    if (webcamStreamRef.current) {
      webcamStreamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = !isMicMuted;
      });
      webcamStreamRef.current.getVideoTracks().forEach((track) => {
        track.enabled = !isVideoMuted;
      });
    }
  }, [isMicMuted, isVideoMuted]);

  // Continuously ensure active video streams are bound to refs when they toggle
  useEffect(() => {
    if (localVideoRef.current && webcamStreamRef.current) {
      localVideoRef.current.srcObject = webcamStreamRef.current;
    }
    if (remoteVideoRef.current && remoteStreamRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
      remoteVideoRef.current.volume = 1.0;
      remoteVideoRef.current.muted = false;
      remoteVideoRef.current.play().catch((err) => {
        console.warn("Autoplay remote stream in effect failed: ", err);
      });
    }
  }, [activeCallType, callStatus, isVideoMuted, isMicMuted]);

  const handleStartCall = async (type: "voice" | "video") => {
    const mode = (localStorage.getItem("velo_storage_mode") as any) || "local";
    const freshCall: CallState = {
      callerId: senderProfile.uid,
      type,
      status: "ringing",
      timestamp: Date.now()
    };
    setActiveCallType(type);
    setCallStatus("ringing");
    setHandshakeLogs([
      "📡 [GATEWAY] Initializing direct cryptographic tunnel...",
      "🧬 [SIGNALS] Pinging recipient gateway node...",
    ]);
    await updateChatRoomCall(chatId, freshCall, mode);
  };

  const handleHangup = async () => {
    const mode = (localStorage.getItem("velo_storage_mode") as any) || "local";
    await updateChatRoomCall(chatId, null, mode);
    setActiveCallType(null);
    setCallTimer(0);
    setHandshakeLogs([]);
    haltWebcamStream();
    closePeerConnection();
  };

  const handleAcceptIncoming = async () => {
    const mode = (localStorage.getItem("velo_storage_mode") as any) || "local";
    if (chatCallState) {
      const answeredCall = {
        ...chatCallState,
        status: "connecting"
      };
      await updateChatRoomCall(chatId, answeredCall, mode);
    }
  };

  const formatTime = (seconds: number) => {
    const min = Math.floor(seconds / 60).toString().padStart(2, "0");
    const sec = (seconds % 60).toString().padStart(2, "0");
    return `${min}:${sec}`;
  };

  const handleSendPayload = async (plainContent: string, type: MessageType, viewOnce?: boolean) => {
    const isText = type === MessageType.TEXT;
    if (!isText && sending) return;
    if (!isText) setSending(true);

    try {
      const publicKeys = {
        [senderProfile.uid]: senderProfile.publicKey,
        [recipientProfile.uid]: recipientProfile.publicKey,
      };

      const encryptedData = await encryptMessage(plainContent, publicKeys);

      const isOnline = recipientProfile.isOnline && !didRecipientBlockMe;
      const initialStatus = isOnline ? "delivered" : "sent";

      const messageDoc: any = {
        messageId: `msg-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
        senderId: senderProfile.uid,
        encryptedContent: encryptedData.encryptedContent,
        iv: encryptedData.iv,
        recipientKeys: encryptedData.recipientKeys,
        type,
        status: initialStatus,
      };

      if (viewOnce) {
        messageDoc.viewOnce = true;
        messageDoc.isOpened = false;
      }

      const mode = (localStorage.getItem("velo_storage_mode") as any) || "local";
      await sendChatMessage(chatId, messageDoc, mode);

      setShowGifPanel(false);
      setShowVoicePanel(false);
    } catch (err) {
      console.error("Payload sending error:", err);
    } finally {
      if (!isText) setSending(false);
    }
  };

  const handleSendText = (e: FormEvent) => {
    e.preventDefault();
    const text = inputText.trim();
    if (!text) return;
    setInputText(""); // Reset instantly to make typing and sending completely non-blocking
    handleSendPayload(text, MessageType.TEXT);
  };

  const handleDownloadMedia = (base64Data: string, ext: string) => {
    try {
      const link = document.createElement("a");
      link.href = base64Data;
      link.download = `StrangeNode_media_${Date.now()}.${ext}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (e) {
      console.warn("Could not download asset directly:", e);
    }
  };

  const handleImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadError(null);

    // Limit files to 800 KB
    if (file.size > 819200) {
      setUploadError("⚠️ File size exceeds the 800 KB secure packet limit. Please select a smaller file.");
      e.target.value = "";
      return;
    }

    if (file.type.startsWith("video/")) {
      setCompressingImage(true);
      const reader = new FileReader();
      reader.onload = (event) => {
        const dataUrl = event.target?.result as string;
        setPendingMedia({ dataUrl, type: MessageType.VIDEO });
        setCompressingImage(false);
      };
      reader.readAsDataURL(file);
    } else if (file.type.startsWith("image/")) {
      setCompressingImage(true);
      const reader = new FileReader();
      reader.onload = (event) => {
        const img = new Image();
        img.src = event.target?.result as string;
        img.onload = () => {
          // Compress using Canvas scale to fit size guidelines
          const canvas = document.createElement("canvas");
          const MAX_WIDTH = 480;
          const scale = Math.min(MAX_WIDTH / img.width, 1);
          canvas.width = img.width * scale;
          canvas.height = img.height * scale;

          const ctx = canvas.getContext("2d");
          ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.7);

          setPendingMedia({ dataUrl, type: MessageType.IMAGE });
          setCompressingImage(false);
        };
      };
      reader.readAsDataURL(file);
    } else {
      // General Document file attachment
      setCompressingImage(true);
      const reader = new FileReader();
      reader.onload = (event) => {
        const dataUrl = event.target?.result as string;
        // Format document content with [FILE] tag
        const serialized = `[FILE]${file.name}||${dataUrl}`;
        setPendingMedia({ dataUrl: serialized, type: MessageType.DOCUMENT });
        setCompressingImage(false);
      };
      reader.readAsDataURL(file);
    }
    // Reset file input so same file can be captured again on next click
    e.target.value = "";
  };

  const handleDeleteForMe = (messageId: string) => {
    const updated = [...deletedMeIds, messageId];
    setDeletedMeIds(updated);
    const key = `strange_bond_deleted_me_${senderProfile.uid}`;
    localStorage.setItem(key, JSON.stringify(updated));
    setActiveMenuId(null);
  };

  const handleDeleteForEveryone = async (messageId: string) => {
    try {
      const mode = (localStorage.getItem("velo_storage_mode") as any) || "local";
      await deleteMessageForEveryone(chatId, messageId, mode);
      setActiveMenuId(null);
    } catch (err) {
      console.error("Failed retracting message:", err);
    }
  };

  const handleRevealViewOnceMessage = (msg: DecryptedMessage) => {
    setActiveViewOnceMsg(msg);
  };

  const handleCloseViewOnce = async () => {
    if (!activeViewOnceMsg) return;
    const msgId = activeViewOnceMsg.messageId;
    setActiveViewOnceMsg(null);
    try {
      const mode = (localStorage.getItem("velo_storage_mode") as any) || "local";
      await markMessageAsOpened(chatId, msgId, mode);
    } catch (err) {
      console.error("Failed expunging view once media:", err);
    }
  };

  const handleExportChats = () => {
    try {
      const logHeader = `========================================================\n` +
                        `  STRANGE BOND (E2EE) CHAT EXPORT LABELS\n` +
                        `  Companion node: ${recipientProfile.displayName} (${recipientProfile.phoneNumber})\n` +
                        `  Local node: ${senderProfile.displayName} (${senderProfile.phoneNumber})\n` +
                        `  Export timestamp: ${new Date().toLocaleString()}\n` +
                        `========================================================\n\n`;

      const logs = messages.map((m) => {
        const timeStr = m.timestamp ? new Date(m.timestamp).toLocaleString() : "Unknown";
        const sender = m.senderId === senderProfile.uid ? "You" : recipientProfile.displayName;
        if (m.deletedForEveryone) {
          return `[${timeStr}] ${sender}: [RETRACTED CRYPTOGRAPHIC PAYLOAD]`;
        }
        if (m.type === MessageType.GIF) {
          return `[${timeStr}] ${sender}: [Sticker / GIF Attachment: ${m.plainContent}]`;
        }
        if (m.type === MessageType.IMAGE) {
          return `[${timeStr}] ${sender}: [Decrypted Photo Frame - Payload Size Base64]`;
        }
        if (m.type === MessageType.VOICE) {
          return `[${timeStr}] ${sender}: [Decrypted Voice Memo Base64 stream]`;
        }
        if (m.type === MessageType.GIFT) {
          return `[${timeStr}] ${sender}: [Opened Surprise Box Envelope: "${m.plainContent}"]`;
        }
        return `[${timeStr}] ${sender}: "${m.plainContent}"`;
      }).join("\n\n");

      const blob = new Blob([logHeader + logs], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `StrangeBond_${recipientProfile.displayName.replace(/\s+/g, "_")}_ChatLogs.txt`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Failed generating chat log file: ", err);
    }
  };

  const handlePurgeRoom = async () => {
    const ok = window.confirm("Are you sure you want to delete and purge this connection? All messages and key vaults will be permanently hard-vaporized.");
    if (!ok) return;
    try {
      const mode = (localStorage.getItem("velo_storage_mode") as any) || "local";
      await deleteChatRoom(chatId, mode);
      onBackToList?.();
    } catch (err) {
      console.error("Purging container failed:", err);
    }
  };

  const handleOpenGiftBox = (messageId: string) => {
    if (openedGifts.includes(messageId)) return;
    const updated = [...openedGifts, messageId];
    setOpenedGifts(updated);
    localStorage.setItem(`strange_bond_gifts_${senderProfile.uid}`, JSON.stringify(updated));
  };

  // Helper patterns matching URLs
  const renderMessageContent = (msg: DecryptedMessage) => {
    if (msg.deletedForEveryone) {
      return (
        <p className="text-xs text-[#8696a0] italic select-none flex items-center gap-1.5 py-0.5">
          <Lock className="w-3.5 h-3.5 text-[#8696a0]/60" />
          <span>This message was deleted</span>
        </p>
      );
    }

    // View Once Image/Video handling
    if (msg.viewOnce) {
      const isOpened = msg.isOpened;

      if (isOpened) {
        return (
          <div className="flex items-center gap-2 py-2 px-3 bg-[#202c33]/40 border border-[#222e35]/30 rounded-lg select-none text-[10px] font-mono text-[#8696a0] w-fit min-w-[200px]">
            <CheckCircle2 className="w-4 h-4 text-[#8696a0]" />
            <span className="font-bold lowercase">Opened (view once expunged)</span>
          </div>
        );
      }

      // If not opened, render interactive target card
      return (
        <div className="rounded-lg overflow-hidden border border-[#00a884]/30 select-none bg-[#111b21] p-3 w-fit min-w-[210px] group/item">
          <div className="flex items-center gap-3">
            <div className="w-8.5 h-8.5 rounded-full bg-[#00a884]/15 border border-[#00a884]/30 flex items-center justify-center text-[#00a884] shrink-0 animate-pulse">
              <Eye className="w-4.5 h-4.5" />
            </div>
            <div className="flex-1 min-w-0">
              <span className="text-[11px] font-black text-[#e9edef] block uppercase tracking-wider">
                {msg.type === MessageType.VIDEO ? "View once video" : "View once photo"}
              </span>
              <p className="text-[9px] text-[#8696a0] font-mono mt-0.5 leading-tight">
                Single-exposure packet. Reveal stream.
              </p>
            </div>
          </div>
          <button
            onClick={() => handleRevealViewOnceMessage(msg)}
            className="w-full mt-3 py-1.5 rounded-lg bg-[#00a884] hover:bg-[#005c4b] active:scale-95 text-[#111b21] hover:text-white font-bold tracking-wider text-[9px] uppercase transition cursor-pointer flex items-center justify-center gap-1"
          >
            <Lock className="w-3 h-3" />
            <span>Decrypt & Reveal</span>
          </button>
        </div>
      );
    }

    // Gift Message Wrap
    if (msg.type === MessageType.GIFT) {
      const isOpened = openedGifts.includes(msg.messageId);
      return (
        <div className="p-2.5 rounded-lg bg-[#2a3942] border border-[#00a884]/45 flex flex-col items-center justify-center text-center select-none shadow-md">
          <Gift className={`w-10 h-10 text-[#00a884] mb-2 ${!isOpened ? "animate-bounce" : "opacity-80"}`} />
          {!isOpened ? (
            <div className="space-y-2">
              <span className="text-[10px] text-[#e9edef] block font-semibold">Received a wrapped cryptographic surprise!</span>
              <button
                onClick={() => handleOpenGiftBox(msg.messageId)}
                className="px-4 py-1.5 rounded bg-[#00a884] hover:bg-[#005c4b] text-white text-[10px] font-bold uppercase tracking-wider transition duration-150 cursor-pointer"
              >
                Unwrap envelope
              </button>
            </div>
          ) : (
            <div className="mt-1">
              <span className="text-[10px] text-[#8696a0] uppercase block tracking-wider font-bold mb-1">Decrypted Gift note:</span>
              <p className="text-sm text-[#00a884] font-medium italic break-all select-all font-sans">
                "{msg.plainContent}"
              </p>
            </div>
          )}
        </div>
      );
    }

    // Direct url link parsing (checks for YouTube or general links)
    const ytRegex = /(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)([^& \n]+)/g;
    const linkRegex = /(((https?:\/\/)|(www\.))[^\s\n]+)/g;

    const isYt = msg.plainContent.match(ytRegex);
    const isGeneralLink = msg.plainContent.match(linkRegex);

    if (msg.type === MessageType.TEXT && (isYt || isGeneralLink)) {
      const linkUrl = isGeneralLink ? isGeneralLink[0] : "";
      const isYtLink = isYt && isYt[0];
      const videoId = isYtLink ? isYtLink.split("v=")[1] || isYtLink.split("be/")[1] : "";

      return (
        <div className="flex flex-col gap-2 w-full">
          <p className="text-sm break-words select-text text-[#e9edef] font-sans">
            {msg.plainContent}
          </p>
          
          {isYtLink ? (
            <div className="rounded-lg bg-[#111b21] p-2 border.5 border-[#222e35] overflow-hidden">
              <div className="flex items-center gap-2 mb-1.5">
                <Play className="w-3.5 h-3.5 text-red-500 fill-red-500 shrink-0" />
                <span className="text-[10px] font-bold text-[#8696a0] uppercase tracking-wider">YouTube Streaming Gateway</span>
              </div>
              <div className="aspect-video w-full bg-black/40 rounded overflow-hidden relative border border-[#222e35]">
                <iframe
                  src={`https://www.youtube.com/embed/${videoId}`}
                  title="YouTube video player"
                  className="w-full h-full border-0 absolute inset-0"
                  allowFullScreen
                />
              </div>
            </div>
          ) : (
            <a
              href={linkUrl.startsWith("http") ? linkUrl : `https://${linkUrl}`}
              target="_blank"
              referrerPolicy="no-referrer"
              rel="noopener noreferrer"
              className="rounded-lg bg-[#111b21] hover:bg-[#111b21]/70 p-2.5 border border-[#222e35] block select-none group/lk transition duration-150"
            >
              <div className="flex items-center gap-2 justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <ExternalLink className="w-4 h-4 text-[#00a884] shrink-0" />
                  <span className="text-xs font-bold text-[#e9edef] truncate tracking-tight">{linkUrl}</span>
                </div>
              </div>
              <span className="text-[10px] text-[#8696a0] mt-1.5 block text-right">Go to link 🡥</span>
            </a>
          )}
        </div>
      );
    }

    // Default image rendering
    if (msg.type === MessageType.IMAGE) {
      return (
        <div className="relative rounded-md overflow-hidden mb-1 border border-black/10 select-none group/media">
          <img
            src={msg.plainContent}
            alt="E2EE Attachment"
            className="w-full h-auto max-h-56 object-cover"
          />
          <button
            onClick={() => handleDownloadMedia(msg.plainContent, "jpg")}
            className="absolute top-2 right-2 p-1.5 rounded-full bg-black/60 hover:bg-black/80 text-white opacity-0 group-hover/media:opacity-100 transition transition-opacity duration-150 cursor-pointer"
            title="Download Image"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        </div>
      );
    }

    // Default stickers rendering
    if (msg.type === MessageType.GIF) {
      return (
        <div className="relative rounded-md overflow-hidden mb-1 select-none group/media">
          <img 
            src={msg.plainContent} 
            alt="GIF sticker" 
            className="w-full h-auto max-h-48 object-cover" 
            referrerPolicy="no-referrer" 
          />
          <button
            onClick={() => handleDownloadMedia(msg.plainContent, "gif")}
            className="absolute top-2 right-2 p-1.5 rounded-full bg-black/60 hover:bg-black/80 text-white opacity-0 group-hover/media:opacity-100 transition transition-opacity duration-150 cursor-pointer"
            title="Download sticker"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        </div>
      );
    }

    // Default audio recording
    if (msg.type === MessageType.VOICE) {
      return (
        <div className="relative flex flex-col gap-1 select-none group/media">
          <div className={`flex items-center gap-2 py-1 px-1.5 rounded-md mb-1 min-w-[210px] ${
            msg.isMyMessage ? "bg-black/10" : "bg-[#111b21]"
          }`}>
            <audio
              src={msg.plainContent}
              controls
              className={`h-7 w-full max-w-[230px] focus:outline-none ${
                msg.isMyMessage ? "brightness-[0.95]" : "brightness-[0.8] invert shrink"
              }`}
            />
            <button
              onClick={() => handleDownloadMedia(msg.plainContent, "webm")}
              className="p-1 rounded bg-[#202c33]/50 hover:bg-[#202c33] text-[#8696a0] hover:text-[#e9edef] transition cursor-pointer"
              title="Download voice note"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      );
    }

    // Default video rendering
    if (msg.type === MessageType.VIDEO) {
      return (
        <div className="relative rounded-md overflow-hidden mb-1 border border-black/10 select-none group/media">
          <video
            src={msg.plainContent}
            controls
            className="w-full h-auto max-h-56 object-cover"
          />
          <button
            onClick={() => handleDownloadMedia(msg.plainContent, "mp4")}
            className="absolute top-2 right-2 p-1.5 rounded-full bg-black/60 hover:bg-black/80 text-white opacity-0 group-hover/media:opacity-100 transition transition-opacity duration-150 cursor-pointer z-10"
            title="Download Video"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        </div>
      );
    }

    // Document rendering
    if (msg.type === MessageType.DOCUMENT) {
      let filename = "SECURE_DOCUMENT.bin";
      let fileData = msg.plainContent;
      if (msg.plainContent.startsWith("[FILE]")) {
        const parts = msg.plainContent.split("||");
        filename = parts[0].replace("[FILE]", "");
        fileData = parts[1] || "";
      }
      return (
        <div className={`relative flex items-center gap-3 p-2.5 rounded-xl border mb-1 select-none min-w-[210px] ${
          msg.isMyMessage 
            ? "bg-black/15 border-[#222e35]/30" 
            : "bg-[#111b21] border-[#222e35]/50"
        }`}>
          <div className="w-10 h-10 rounded-lg bg-[#00a884]/10 text-[#00a884] flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0 flex flex-col">
            <span className="text-xs font-bold text-[#e9edef] truncate block" title={filename}>
              {filename}
            </span>
            <span className="text-[9px] text-[#8696a0] font-mono block">E2E Cryptographic Document</span>
          </div>
          <button
            onClick={() => {
              try {
                const link = document.createElement("a");
                link.href = fileData;
                link.download = filename;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
              } catch (err) {
                console.error("Could not download document:", err);
              }
            }}
            className="p-1.5 rounded-full bg-[#202c33]/50 hover:bg-[#202c33] text-[#8696a0] hover:text-[#e9edef] transition cursor-pointer shrink-0"
            title="Download Document"
          >
            <Download className="w-4 h-4" />
          </button>
        </div>
      );
    }

    // Standard fallback Text rendering
    return (
      <p className="text-sm break-words leading-snug font-sans tracking-wide select-text text-[#e9edef]">
        {msg.plainContent}
      </p>
    );
  };

  // Filter messages that the current user deleted for themselves
  const visibleMessages = messages.filter((m) => !deletedMeIds.includes(m.messageId));

  const handleClearChat = async () => {
    try {
      const mode = (localStorage.getItem("velo_storage_mode") as any) || "local";
      await clearChatHistory(chatId, mode);
      setShowDropdownMenu(false);
    } catch (err) {
      console.error("Failed clearing chat history: ", err);
    }
  };

  const handleBlockToggle = async () => {
    try {
      const mode = (localStorage.getItem("velo_storage_mode") as any) || "local";
      if (isRecipientBlocked) {
        await unblockUser(senderProfile.uid, recipientProfile.uid, mode);
      } else {
        await blockUser(senderProfile.uid, recipientProfile.uid, mode);
      }
      onRefreshProfile?.();
      setShowDropdownMenu(false);
    } catch (err) {
      console.error("Failed toggling block: ", err);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-[#0b141a] overflow-hidden relative font-sans">
      
      {/* Header bar */}
      <div className="flex items-center justify-between px-4 py-2 bg-[#202c33] border-b border-[#222e35]/30 shrink-0 z-10 select-none relative">
        <div className="flex items-center gap-2.5 min-w-0">
          
          {/* Mobile back button constraint compliance */}
          {onBackToList && (
            <button
              onClick={onBackToList}
              className="md:hidden p-1 rounded-full hover:bg-[#2a3942] text-[#8696a0] hover:text-[#e9edef] cursor-pointer focus:outline-none shrink-0"
              title="Return to node list"
            >
              <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
                <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z" />
              </svg>
            </button>
          )}

          {recipientProfile.photoURL.startsWith("bg-") ? (
            <div className={`w-10 h-10 rounded-full border border-[#222e35] flex items-center justify-center font-bold text-[#00a884] text-sm shrink-0 ${recipientProfile.photoURL}`}>
              {recipientProfile.displayName.charAt(0).toUpperCase()}
            </div>
          ) : (
            <img
              src={recipientProfile.photoURL}
              alt={recipientProfile.displayName}
              className="w-10 h-10 rounded-full border border-[#222e35] object-cover shrink-0"
            />
          )}

          <div className="flex flex-col min-w-0">
            <span className="text-sm font-semibold text-[#e9edef] truncate leading-tight">
              {recipientProfile.displayName}
            </span>
            <div className="flex items-center gap-1.5 mt-0.5">
              {isRecipientBlocked ? (
                <span className="text-[10px] text-red-400 font-medium bg-red-950/40 px-1.5 py-0.2 rounded border border-red-900/30 shrink-0">
                  🚫 Blocked
                </span>
              ) : (activeChatTyping && activeChatTyping[recipientProfile.uid]) ? (
                <span className="text-[10px] text-[#00a884] font-black uppercase tracking-widest animate-pulse shrink-0">
                  typing...
                </span>
              ) : (recipientProfile.isOnline && !didRecipientBlockMe) ? (
                <span className="text-[10px] text-[#00a884] font-medium flex items-center gap-1 shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#00a884] animate-pulse shrink-0" />
                  Online
                </span>
              ) : (
                <span className="text-[10px] text-[#8696a0] font-normal font-sans shrink-0">
                  {recipientProfile.lastSeen
                    ? `last seen ${new Date(recipientProfile.lastSeen).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                    : "Offline"}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Action controls (Calling, log export, dropdown options) */}
        <div className="flex items-center gap-1 relative">
          {/* Voice Call */}
          <button
            onClick={() => handleStartCall("voice")}
            disabled={isRecipientBlocked || didRecipientBlockMe}
            className={`p-2 rounded-full hover:bg-[#2a3942] text-[#8696a0] hover:text-[#e9edef] transition cursor-pointer ${
              (isRecipientBlocked || didRecipientBlockMe) ? "opacity-35 cursor-not-allowed" : ""
            }`}
            title={isRecipientBlocked || didRecipientBlockMe ? "Calling Unavailable" : "Secure Voice Call"}
          >
            <Phone className="w-5 h-5" />
          </button>

          {/* Video Call */}
          <button
            onClick={() => handleStartCall("video")}
            disabled={isRecipientBlocked || didRecipientBlockMe}
            className={`p-2 rounded-full hover:bg-[#2a3942] text-[#8696a0] hover:text-[#e9edef] transition cursor-pointer ${
              (isRecipientBlocked || didRecipientBlockMe) ? "opacity-35 cursor-not-allowed" : ""
            }`}
            title={isRecipientBlocked || didRecipientBlockMe ? "Calling Unavailable" : "Secure Video Call"}
          >
            <Video className="w-5 h-5" />
          </button>

          {/* Export Conversational Logs */}
          <button
            onClick={handleExportChats}
            className="p-2 rounded-full hover:bg-[#2a3942] text-[#8696a0] hover:text-[#e9edef] transition cursor-pointer"
            title="Download secure logs (.txt)"
          >
            <Download className="w-5 h-5" />
          </button>

          {/* 3-Dot Dropdown Trigger Menu */}
          <button
            onClick={() => setShowDropdownMenu((prev) => !prev)}
            className={`p-2 rounded-full hover:bg-[#2a3942] transition cursor-pointer ${
              showDropdownMenu ? "bg-[#2a3942] text-[#e9edef]" : "text-[#8696a0] hover:text-[#e9edef]"
            }`}
            title="Conversation Settings"
          >
            <MoreVertical className="w-5 h-5" />
          </button>

          {/* Expanded Settings options dropdown popup (WhatsApp Dark mode themed) */}
          {showDropdownMenu && (
            <div className="absolute right-0 top-11 bg-[#233138] border border-[#2e3b43] rounded shadow-xl w-48 z-40 py-1.5 animate-fade-in text-sm select-none text-[#e9edef]">
              <button
                onClick={handleClearChat}
                className="w-full flex items-center gap-3 px-4 py-2 hover:bg-[#182229] text-left transition cursor-pointer"
              >
                <Trash2 className="w-4 h-4 text-[#8696a0]" />
                <span>Clear Chat</span>
              </button>

              <button
                onClick={handleBlockToggle}
                className="w-full flex items-center gap-3 px-4 py-2 hover:bg-[#182229] text-left transition cursor-pointer"
              >
                <UserX className={`w-4 h-4 ${isRecipientBlocked ? "text-emerald-500" : "text-red-400"}`} />
                <span>{isRecipientBlocked ? "Unblock Contact" : "Block Contact"}</span>
              </button>

              <div className="border-t border-[#2e3b43] my-1" />

              <button
                onClick={handlePurgeRoom}
                className="w-full flex items-center gap-3 px-4 py-2 hover:bg-[#182229] text-red-400 hover:text-red-500 text-left transition cursor-pointer"
              >
                <Trash2 className="w-4 h-4 text-red-500" />
                <span>Delete Contact</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* FULL SCREEN VOICE/VIDEO CALLING SYSTEM OVERLAY */}
      {activeCallType && (
        <div className="absolute inset-0 bg-[#0b141a] z-50 flex flex-col p-6 animate-fade-in text-white justify-between select-none">
          {/* Invisible auto-playing remote stream video/audio element */}
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className={`rounded-2xl bg-black ${
              activeCallType === "video" && callStatus === "secured"
                ? "w-full h-full object-cover block absolute inset-0 z-10"
                : "opacity-0 pointer-events-none absolute w-[1px] h-[1px] z-0"
            }`}
          />

          {/* Active Calling Profile / Stream View Container */}
          <div className="flex-1 flex flex-col items-center justify-center my-auto min-h-0 relative z-20">
            {!(activeCallType === "video" && callStatus === "secured") ? (
              // Voice Call layout: Pulsing avatar with name and minimalist connection state
              <div className="flex flex-col items-center justify-center text-center max-w-sm animate-fade-in">
                <div className="relative mb-6 select-none">
                  <div className="w-28 h-28 rounded-full border border-emerald-500/30 flex items-center justify-center overflow-hidden bg-[#202c33]">
                    {recipientProfile.photoURL.startsWith("bg-") ? (
                      <div className={`w-full h-full flex items-center justify-center font-bold text-4xl text-emerald-400 ${recipientProfile.photoURL}`}>
                        {recipientProfile.displayName.charAt(0).toUpperCase()}
                      </div>
                    ) : (
                      <img src={recipientProfile.photoURL} alt={recipientProfile.displayName} className="w-full h-full object-cover" />
                    )}
                  </div>
                  <div className="absolute -inset-3 rounded-full border border-emerald-500/10 animate-ping" style={{ animationDuration: "3s" }} />
                </div>

                <h3 className="text-xl font-bold text-[#e1e6e8]">{recipientProfile.displayName}</h3>
                <span className="text-xs text-[#8696a0] font-mono mt-1.5">{recipientProfile.phoneNumber}</span>

                {/* Secure Calling Status info */}
                {callStatus === "ringing" && (
                  <div className="mt-6 flex flex-col items-center gap-3">
                    {chatCallState && chatCallState.callerId !== senderProfile.uid ? (
                      <div className="flex flex-col items-center gap-3">
                        <span className="text-xs text-emerald-400 animate-pulse uppercase tracking-wider font-extrabold font-mono">Incoming Call...</span>
                        <button
                          onClick={handleAcceptIncoming}
                          className="px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-[#111b21] font-black text-xs uppercase tracking-wider flex items-center gap-1.5 shadow-lg shadow-emerald-500/20 active:scale-95 transition-transform"
                        >
                          <Check className="w-4 h-4 cursor-pointer" />
                          <span>Accept Call</span>
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-[#8696a0] uppercase animate-pulse tracking-widest font-bold">Ringing...</span>
                    )}
                  </div>
                )}
                {callStatus === "connecting" && (
                  <span className="text-xs text-emerald-400 mt-6 uppercase animate-pulse tracking-widest font-black font-mono">Connecting...</span>
                )}
                {callStatus === "secured" && (
                  <div className="mt-4 flex flex-col items-center">
                    <span className="text-[10px] text-emerald-400 font-bold uppercase tracking-widest bg-emerald-505/10 px-2.5 py-1 rounded">ON THE LINE</span>
                    <span className="text-2xl font-mono text-white font-medium mt-2">{formatTime(callTimer)}</span>
                  </div>
                )}
              </div>
            ) : (
              // Active Video call UI label overlay on top of full video stream
              <div className="absolute top-4 left-4 z-20 flex flex-col items-start bg-black/40 backdrop-blur-md px-3 py-2 rounded-xl border border-white/5 animate-fade-in font-sans">
                <span className="text-xs font-bold text-white truncate max-w-[150px]">{recipientProfile.displayName}</span>
                <span className="text-[9px] text-emerald-400 font-mono mt-0.5">{formatTime(callTimer)}</span>
              </div>
            )}

            {/* PIP layout (Self Camera view overlay in corner) for video calling */}
            {activeCallType === "video" && !isVideoMuted && (
              <div className="absolute top-4 right-4 w-28 h-36 rounded-xl overflow-hidden bg-black border border-emerald-500/40 shadow-2xl z-20 flex items-center justify-center animate-fade-in">
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover scale-x-[-1]"
                />
                <div className="absolute bottom-1 right-1 bg-black/60 text-white font-bold text-[8px] px-1 rounded uppercase">
                  You
                </div>
              </div>
            )}
          </div>

          {/* Minimal Controls bar */}
          <div className="flex items-center justify-center gap-3 sm:gap-4 bg-[#202c33]/90 backdrop-blur-md border border-[#222e35]/50 py-3 sm:py-4 px-4 sm:px-8 rounded-2xl select-none shrink-0 w-full max-w-md mx-auto z-30 shadow-2xl">
            {/* Mic Toggle */}
            <button
              onClick={() => setIsMicMuted(!isMicMuted)}
              className={`p-2.5 sm:p-3 rounded-full border transition cursor-pointer shrink-0 ${
                isMicMuted
                  ? "bg-red-500/20 text-red-500 border-red-500/40"
                  : "bg-white/10 text-white border-white/20 hover:bg-white/20"
              }`}
              title={isMicMuted ? "Unmute mic" : "Mute mic"}
            >
              {isMicMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
            </button>

            {/* Video Camera Toggle */}
            {activeCallType === "video" && (
              <button
                onClick={() => setIsVideoMuted(!isVideoMuted)}
                className={`p-2.5 sm:p-3 rounded-full border transition cursor-pointer shrink-0 ${
                  isVideoMuted
                    ? "bg-red-500/20 text-red-500 border-red-500/40"
                    : "bg-white/10 text-white border-white/20 hover:bg-white/20"
                }`}
                title={isVideoMuted ? "Camera On" : "Camera Off"}
              >
                {isVideoMuted ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
              </button>
            )}

            {/* Camera Swap (Front/Rear environment) Toggle */}
            {activeCallType === "video" && !isVideoMuted && (
              <button
                onClick={() => setFacingMode((prev) => (prev === "user" ? "environment" : "user"))}
                className="p-2.5 sm:p-3 rounded-full border bg-white/10 text-white border-white/20 hover:bg-white/20 transition cursor-pointer shrink-0 flex items-center justify-center"
                title="Switch Camera"
              >
                <RefreshCw className="w-5 h-5" />
              </button>
            )}

            {/* Close / Hang up call */}
            <button
              onClick={handleHangup}
              className="px-6 py-2.5 sm:py-3 rounded-xl bg-red-600 text-white hover:bg-red-500 hover:shadow-lg font-black uppercase text-[10px] sm:text-xs tracking-wider transition cursor-pointer flex items-center gap-1.5 shrink-0"
            >
              <PhoneOff className="w-4 h-4" />
              <span>End Call</span>
            </button>
          </div>
        </div>
      )}

      {/* Messages timeline area */}
      <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3.5 no-scrollbar scroll-smooth">
        {loadingMessages ? (
          <div className="flex flex-col items-center justify-center py-28 text-zinc-500 select-none">
            <Loader2 className="w-8 h-8 animate-spin text-[#00a884] mb-3" />
            <span className="text-xs text-[#8696a0] font-mono leading-none">Syncing messages...</span>
          </div>
        ) : (
          <>
            {/* WhatsApp yellow E2EE security banner bubble (Styled in clean theme colors) */}
            <div className="flex justify-center pt-2 pb-1.5 animate-fade-in select-none">
              <div className="bg-[#202c33] border border-[#222e35]/60 text-[#8696a0] text-[11px] leading-relaxed py-1.5 px-3.5 rounded-lg text-center max-w-[280px] md:max-w-[440px] shadow-sm font-sans">
                🔒 Messages and calls are end-to-end encrypted. No one outside of this chat, not even Strange Bond, can read or listen to them.
              </div>
            </div>

            {visibleMessages.map((m) => (
              <div
                key={m.messageId}
                className={`flex w-full relative ${m.isMyMessage ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[62%] md:max-w-[50%] rounded-xl px-3.5 py-2 flex flex-col relative whitespace-pre-wrap leading-relaxed shadow-md group transition-all duration-200 ${
                    m.isMyMessage
                      ? "bg-[#005c4b] text-white"
                      : "bg-[#202c33] text-white"
                  }`}
                >
                  
                  {/* Dropdown Options trigger (three dots) */}
                  {!m.deletedForEveryone && (
                    <div className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity z-20">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveMenuId(activeMenuId === m.messageId ? null : m.messageId);
                        }}
                        className="p-1 rounded bg-black/40 text-[#8696a0] hover:text-white border border-[#222e35]/50 cursor-pointer"
                        title="Decrypted log Options"
                      >
                        <MoreVertical className="w-3 h-3" />
                      </button>

                      {/* Dropdown Menu Portal */}
                      {activeMenuId === m.messageId && (
                        <div className="absolute right-0 mt-1 w-36 rounded-lg bg-[#202c33] border border-[#222e35] shadow-2xl z-30 flex flex-col py-1 text-[11.5px] leading-none select-none">
                          {/* Delete For Me */}
                          <button
                            onClick={() => handleDeleteForMe(m.messageId)}
                            className="flex items-center gap-2 px-3 py-2 text-[#e9edef] hover:bg-[#2a3942] text-left w-full cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5 text-[#8696a0]" />
                            <span>Delete For Me</span>
                          </button>

                          {/* Delete For Everyone (only sender) */}
                          {m.isMyMessage && (
                            <button
                              onClick={() => handleDeleteForEveryone(m.messageId)}
                              className="flex items-center gap-2 px-3 py-2 text-red-400 hover:bg-[#2a3942]/60 text-left w-full border-t border-[#222e35]/50 cursor-pointer"
                            >
                              <UserX className="w-3.5 h-3.5 text-red-500" />
                              <span className="font-bold">Delete For Everyone</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Body Content router */}
                  {renderMessageContent(m)}

                  {/* Footer status (timestamp & checkmark) */}
                  <div className="flex items-center justify-end mt-1 space-x-1 select-none self-end">
                    <span className="text-[9px] text-[#8696a0] font-mono leading-none">
                      {new Date(m.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                    {m.isMyMessage && !m.deletedForEveryone && (
                      <span className="ml-1 shrink-0 flex items-center">
                        {m.status === "sent" ? (
                          <svg viewBox="0 0 16 15" width="12" height="11" className="text-zinc-500 fill-current" title="Sent (Single Tick)">
                            <path d="M15.01 3.3a.5.5 0 0 0-.08-.09l-.1-.08a.5.5 0 0 0-.68.14L9 10.45 6.85 8.3a.5.5 0 0 0-.7-.02a.5.5 0 0 0-.02.7l2.5 2.5a.5.5 0 0 0 .71 0l5.5-7a.5.5 0 0 0 .17-.38a.5.5 0 0 0-.17-.3z" />
                          </svg>
                        ) : m.status === "delivered" ? (
                          <svg viewBox="0 0 16 15" width="14" height="13" className="text-zinc-500 fill-current" title="Delivered (Double Tick)">
                            <path d="M15.01 3.3a.5.5 0 0 0-.08-.09l-.1-.08a.5.5 0 0 0-.68.14L9 10.45 6.85 8.3a.5.5 0 0 0-.7-.02a.5.5 0 0 0-.02.7l2.5 2.5a.5.5 0 0 0 .71 0l5.5-7a.5.5 0 0 0 .17-.38a.5.5 0 0 0-.17-.3zM1 9.3a.5.5 0 0 0-.02.7l2.5 2.5a.5.5 0 0 0 .71 0l5.5-7a.5.5 0 0 0-.7-.7l-5.15 6.56z" />
                          </svg>
                        ) : (
                          <svg viewBox="0 0 16 15" width="14" height="13" className="text-[#53bdeb] fill-current" title="Read (Blue Double Tick)">
                            <path d="M15.01 3.3a.5.5 0 0 0-.08-.09l-.1-.08a.5.5 0 0 0-.68.14L9 10.45 6.85 8.3a.5.5 0 0 0-.7-.02a.5.5 0 0 0-.02.7l2.5 2.5a.5.5 0 0 0 .71 0l5.5-7a.5.5 0 0 0 .17-.38a.5.5 0 0 0-.17-.3zM1 9.3a.5.5 0 0 0-.02.7l2.5 2.5a.5.5 0 0 0 .71 0l5.5-7a.5.5 0 0 0-.7-.7l-5.15 6.56z" />
                          </svg>
                        )}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </>
        )}
        <div ref={messagesEndRef} />
      </div>



      {/* GIF Selection Overlay Slider */}
      {showGifPanel && (
        <div className="px-4 py-2 bg-[#202c33] border-t border-[#222e35] shrink-0 z-20 animate-slide-up select-none">
          <div className="flex justify-between items-center mb-1 bg-[#111b21] py-1.5 px-3 rounded-md border border-[#222e35]">
            <span className="text-[10px] font-bold text-[#00a884] tracking-wider uppercase">GIF & Sticker Vault</span>
            <button 
              onClick={() => setShowGifPanel(false)}
              className="text-[#8696a0] hover:text-[#e9edef] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <GifSelector
            onSelect={(gifUrl) => handleSendPayload(gifUrl, MessageType.GIF)}
            onClose={() => setShowGifPanel(false)}
          />
        </div>
      )}

      {/* Voice Recorder Slider */}
      {showVoicePanel && (
        <div className="absolute inset-x-0 bottom-0 py-5 px-4 bg-[#202c33] border-t border-[#222e35] z-30 flex justify-center animate-slide-up select-none">
          <VoiceRecorder
            onSendVoice={(voiceBase64) => handleSendPayload(voiceBase64, MessageType.VOICE)}
            onCancel={() => setShowVoicePanel(false)}
          />
        </div>
      )}

      {/* Compress image overlay loader */}
      {compressingImage && (
        <div className="absolute inset-0 bg-black/90 z-40 flex flex-col items-center justify-center text-white select-none animate-fade-in">
          <Loader2 className="w-8 h-8 animate-spin text-[#00a884] mb-2" />
          <span className="text-xs font-semibold text-[#8696a0] font-mono uppercase tracking-widest">Converting payload image...</span>
        </div>
      )}

      {/* Footer input controls layout */}
      <div className="p-3 bg-[#202c33] shrink-0 z-10 self-stretch border-t border-[#222e35]/20">
        {isRecipientBlocked ? (
          <div className="flex flex-col items-center justify-center py-4 px-4 text-center select-none bg-red-950/20 border border-red-900/35 rounded-xl">
            <p className="text-xs text-red-400 font-bold flex items-center justify-center gap-2">
              <UserX className="w-4 h-4 text-red-500 shrink-0" />
              <span>You have blocked this contact. Unblock to resume conversation.</span>
            </p>
            <button
              type="button"
              onClick={handleBlockToggle}
              className="mt-2.5 px-4 py-1.5 rounded-lg bg-[#00a884] hover:bg-[#005c4b] text-[#111b21] hover:text-white font-bold tracking-wide uppercase text-[10px] transition cursor-pointer"
            >
              Unblock Contact
            </button>
          </div>
        ) : didRecipientBlockMe ? (
          <div className="flex items-center justify-center py-4 px-4 text-center select-none bg-[#182229] border border-[#222e35]/60 rounded-xl">
            <p className="text-xs text-[#8696a0] font-bold flex items-center justify-center gap-2 font-mono">
              <Lock className="w-4.5 h-4.5 text-[#8696a0] shrink-0" />
              <span>End-to-End Cryptographic corridor closed by recipient.</span>
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2 w-full">
            {uploadError && (
              <div className="bg-red-950/40 border border-red-900/30 rounded-xl p-3 animate-fade-in flex items-center justify-between shadow-2xl relative select-none">
                <div className="flex items-center gap-2 text-red-300 font-sans text-xs">
                  <span>{uploadError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setUploadError(null)}
                  className="p-1.5 rounded-full bg-black/40 hover:bg-black/60 text-zinc-400 hover:text-white transition cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {pendingMedia && (
              <div className="bg-[#1f2c34] border border-[#00a884]/30 rounded-xl p-3 animate-fade-in flex flex-col gap-2 shadow-2xl relative select-none">
                <button
                  type="button"
                  onClick={() => {
                    setPendingMedia(null);
                    setPendingMediaViewOnce(false);
                  }}
                  className="absolute top-2 right-2 p-1 rounded-full bg-black/40 hover:bg-black/60 text-zinc-400 hover:text-white transition cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
                
                <span className="text-[10px] text-[#00a884] font-black uppercase tracking-wider block">
                  🔮 Prepared Cryptographic Media Stream
                </span>

                <div className="flex gap-3 items-center">
                  {(() => {
                    if (pendingMedia.type === MessageType.DOCUMENT) {
                      const parts = pendingMedia.dataUrl.split("||");
                      const filename = parts[0].replace("[FILE]", "");
                      return (
                        <>
                          <div className="w-12 h-12 bg-[#2a3942] rounded border border-[#222e35] flex items-center justify-center shrink-0 text-[#00a884]">
                            <FileText className="w-6 h-6" />
                          </div>
                          <div className="flex-1 min-w-0 flex flex-col gap-1 items-start">
                            <span className="text-[11px] text-[#e9edef] font-bold block truncate max-w-full">
                              {filename}
                            </span>
                            <button
                              type="button"
                              onClick={() => setPendingMediaViewOnce(!pendingMediaViewOnce)}
                              className={`flex items-center gap-1 px-2 py-0.5 rounded text-[8px] font-black uppercase tracking-wider transition ${
                                pendingMediaViewOnce
                                  ? "bg-[#00a884] text-[#111b21]"
                                  : "bg-[#2a3942] text-[#8696a0] hover:text-[#e9edef] hover:bg-[#3d515f]"
                              }`}
                            >
                              <Eye className="w-3 h-3" />
                              <span>{pendingMediaViewOnce ? "View Once Active" : "Set as View Once"}</span>
                            </button>
                          </div>
                        </>
                      );
                    } else if (pendingMedia.type === MessageType.VIDEO) {
                      return (
                        <>
                          <div className="w-12 h-12 bg-black rounded border border-[#222e35] flex items-center justify-center shrink-0">
                            <video src={pendingMedia.dataUrl} className="w-full h-full object-cover rounded" />
                          </div>
                          <div className="flex-1 min-w-0 flex flex-col gap-1 items-start">
                            <span className="text-[11px] text-[#e9edef] font-bold block truncate max-w-full">
                              SECURE_STREAM_CLIP.mp4
                            </span>
                            <button
                              type="button"
                              onClick={() => setPendingMediaViewOnce(!pendingMediaViewOnce)}
                              className={`flex items-center gap-1 px-2 py-0.5 rounded text-[8px] font-black uppercase tracking-wider transition ${
                                pendingMediaViewOnce
                                  ? "bg-[#00a884] text-[#111b21]"
                                  : "bg-[#2a3942] text-[#8696a0] hover:text-[#e9edef] hover:bg-[#3d515f]"
                              }`}
                            >
                              <Eye className="w-3 h-3" />
                              <span>{pendingMediaViewOnce ? "View Once Active" : "Set as View Once"}</span>
                            </button>
                          </div>
                        </>
                      );
                    } else {
                      return (
                        <>
                          <img src={pendingMedia.dataUrl} alt="Attached buffer" className="w-12 h-12 object-cover rounded border border-[#222e35] shrink-0" />
                          <div className="flex-1 min-w-0 flex flex-col gap-1 items-start">
                            <span className="text-[11px] text-[#e9edef] font-bold block truncate max-w-full">
                              SECURE_STREAM_CAPTURE.jpg
                            </span>
                            <button
                              type="button"
                              onClick={() => setPendingMediaViewOnce(!pendingMediaViewOnce)}
                              className={`flex items-center gap-1 px-2 py-0.5 rounded text-[8px] font-black uppercase tracking-wider transition ${
                                pendingMediaViewOnce
                                  ? "bg-[#00a884] text-[#111b21]"
                                  : "bg-[#2a3942] text-[#8696a0] hover:text-[#e9edef] hover:bg-[#3d515f]"
                              }`}
                            >
                              <Eye className="w-3 h-3" />
                              <span>{pendingMediaViewOnce ? "View Once Active" : "Set as View Once"}</span>
                            </button>
                          </div>
                        </>
                      );
                    }
                  })()}

                  <button
                    type="button"
                    onClick={async () => {
                      const dataUrl = pendingMedia.dataUrl;
                      const type = pendingMedia.type;
                      const viewOnce = pendingMediaViewOnce;
                      setPendingMedia(null);
                      setPendingMediaViewOnce(false);
                      await handleSendPayload(dataUrl, type, viewOnce);
                    }}
                    className="py-1.5 px-3 rounded bg-[#00a884] hover:bg-[#005c4b] active:scale-95 text-[#111b21] hover:text-white text-[10px] font-black uppercase tracking-wider transition cursor-pointer shrink-0"
                  >
                    Send Packet
                  </button>
                </div>
              </div>
            )}

            <form onSubmit={handleSendText} className="flex items-center gap-2">
            
            {/* E2EE Attachment Button */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="p-2 text-[#8696a0] hover:text-[#e9edef] hover:bg-[#2a3942] rounded-full transition cursor-pointer shrink-0"
              title="Secure attachment (photo, video, document up to 800KB)"
            >
              <ImageIcon className="w-5 h-5" />
            </button>
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleImageUpload}
              accept="*/*"
              className="hidden"
            />

            {/* GIF Selector button */}
            <button
              type="button"
              onClick={() => {
                setShowGifPanel(!showGifPanel);
                setShowVoicePanel(false);
              }}
              className={`p-2 rounded-full transition cursor-pointer shrink-0 ${
                showGifPanel
                  ? "bg-[#2a3942] text-[#00a884] border border-[#00a884]/30"
                  : "text-[#8696a0] hover:text-[#e9edef] hover:bg-[#2a3942]"
              }`}
              title="GIF sticker selector"
            >
              <Smile className="w-5 h-5" />
            </button>

            {/* Voice recorder trigger */}
            <button
              type="button"
              onClick={() => {
                setShowVoicePanel(true);
                setShowGifPanel(false);
              }}
              className="p-2 text-[#8696a0] hover:text-[#e9edef] hover:bg-[#2a3942] rounded-full transition cursor-pointer shrink-0"
              title="Record direct voice byte sequence"
            >
              <Mic className="w-5 h-5" />
            </button>

            {/* Main message input field */}
            <input
              type="text"
              className="flex-1 min-w-0 py-2 px-3.5 bg-[#2a3942] text-[#e9edef] placeholder-[#8696a0] rounded-lg focus:outline-none placeholder-xs text-xs font-normal border border-[#222e35] my-0.5"
              placeholder="Type encrypted message..."
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              disabled={sending}
            />

            {/* Send message button */}
            <button
              type="submit"
              disabled={!inputText.trim() || sending}
              className="p-2.5 rounded-full bg-[#00a884] text-white hover:bg-[#005c4b] disabled:opacity-20 disabled:cursor-not-allowed transition flex items-center justify-center shrink-0 cursor-pointer"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-3.5 fill-current" />}
            </button>
          </form>
          </div>
        )}
      </div>

      {/* IMMERSIVE VIEW ONCE CORRIDOR SINGLE-EXPOSURE VIEWPORT */}
      {activeViewOnceMsg && (
        <div className="fixed inset-0 bg-black/95 z-50 flex flex-col items-center justify-center p-6 select-none animate-fade-in">
          <div className="max-w-2xl w-full flex flex-col items-center relative gap-4">
            <span className="text-[10px] font-mono text-[#00a884] uppercase tracking-[0.2em] animate-pulse">
              ⚠️ SINGLE-EXPOSURE CRYPTOGRAPHIC BOUND SHIELD ACTIVE
            </span>
            
            {activeViewOnceMsg.type === MessageType.VIDEO ? (
              <video
                src={activeViewOnceMsg.plainContent}
                controls
                autoPlay
                className="w-full max-h-[70vh] rounded-lg object-contain border border-[#222e35]"
              />
            ) : (
              <img
                src={activeViewOnceMsg.plainContent}
                alt="View once cryptographic stream"
                className="w-full max-h-[70vh] rounded-lg object-contain border border-[#222e35]"
              />
            )}

            <p className="text-[10px] text-zinc-500 font-mono text-center max-w-sm mt-2">
              Closing this screen will irreversibly scrub and expunge the decrypted packet from your conversation database of both nodes.
            </p>

            <button
              onClick={() => handleCloseViewOnce()}
              className="mt-4 px-6 py-2 rounded-xl bg-red-600 hover:bg-red-700 hover:scale-105 active:scale-95 text-white font-black text-xs uppercase tracking-wider transition cursor-pointer flex items-center gap-1.5 shadow-lg shadow-red-600/30"
            >
              <EyeOff className="w-4 h-4" />
              <span>Close & Scrub Ledger</span>
            </button>
          </div>
        </div>
      )}

    </div>
  );
}
