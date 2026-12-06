/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export enum MessageType {
  TEXT = "text",
  IMAGE = "image",
  GIF = "gif",
  VOICE = "voice",
  GIFT = "gift",
  VIDEO = "video",
  DOCUMENT = "document",
}

export interface UserProfile {
  uid: string;
  phoneNumber: string;
  displayName: string;
  photoURL: string;
  publicKey: string;              // RSA SPKI/JWK key string
  encryptedPrivateKey: string;    // Decryptable with user's PIN
  privateKeySalt: string;         // Salt for PBKDF2 key derivation
  statusText?: string;            // Stranger Stranger E2EE Status Text
  createdAt?: any;
  isOnline?: boolean;             // Live online/offline node status
  lastSeen?: number;              // Timestamp of last activity
  blockedUsers?: string[];        // Array of blocked user uids
}

export interface CallState {
  callerId: string;
  type: "voice" | "video";
  status: "ringing" | "connecting" | "secured" | "ended";
  timestamp: number;
  signalData?: string;            // Unified JSON string for WebRTC offer/answer/candidates exchange
}

export interface StatusUpdate {
  statusId: string;
  uid: string;
  displayName: string;
  photoURL: string;
  type: "text" | "image" | "video";
  content: string;                // Base64 stream or text string
  bgGradient?: string;            // Grad class for text status
  timestamp: number;
}

export interface ChatRoom {
  chatId: string;
  participants: string[];         // user uids
  lastMessageTime?: any;
  createdAt?: any;
  callState?: CallState;
  status?: "pending" | "accepted"; // Connection request status for WA secure tunnel
  requestSenderId?: string;       // UID of node who requested the connection
  typing?: { [uid: string]: boolean }; // Real-time typing indicators
  // Transformed fields for client:
  recipientProfile?: UserProfile;
}

export interface FirestoreMessageJson {
  messageId: string;
  senderId: string;
  encryptedContent: string;       // base64 encrypted
  iv: string;                    // base64 iv
  recipientKeys: { [uid: string]: string }; // base64 wrapped session keys for each user
  type: MessageType;
  timestamp: any;
  deletedForEveryone?: boolean;   // if true, content was retracted
  status?: "sent" | "delivered" | "read"; // Delivery status for ticks
  viewOnce?: boolean;             // WhatsApp style One-Time View
  isOpened?: boolean;             // Whether View-Once media is already opened
}

export interface DecryptedMessage {
  messageId: string;
  senderId: string;
  type: MessageType;
  timestamp: Date;
  plainContent: string;           // Decrypted string (text body, base64 image, or base64 audio/gift)
  isMyMessage: boolean;
  deletedForEveryone?: boolean;
  status?: "sent" | "delivered" | "read"; // For ticks
  viewOnce?: boolean;             // WhatsApp style One-Time View
  isOpened?: boolean;             // Whether View-Once media is already opened
}

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}
