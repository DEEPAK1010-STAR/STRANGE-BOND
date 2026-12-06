/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collection,
  query,
  where,
  onSnapshot,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  deleteDoc,
  serverTimestamp,
  Timestamp,
} from "firebase/firestore";
import { db, handleFirestoreError } from "./firebase";
import { UserProfile, ChatRoom, FirestoreMessageJson, OperationType } from "../types";

export type StorageMode = "local" | "cloud";

// Shared multi-tab channel to replicate realtime updates across separate frames
const syncChannel = typeof window !== "undefined" ? new BroadcastChannel("velo_e2ee_channel") : null;

// Helper to broadcast events
function broadcastEvent(type: string, payload: any) {
  if (syncChannel) {
    syncChannel.postMessage({ type, payload });
  }
}

/**
 * Persists a user profile to either Cloud Firestore or LocalStorage.
 */
export async function saveUserProfile(profile: UserProfile, mode: StorageMode): Promise<void> {
  const cleanProfile = {
    ...profile,
    createdAt: new Date().toISOString(),
  };

  if (mode === "cloud") {
    const path = `users/${profile.uid}`;
    try {
      const userDocRef = doc(db, "users", profile.uid);
      await setDoc(userDocRef, cleanProfile);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  } else {
    // Write locally
    const users = getLocalUsers();
    // Exclude duplicates
    const filtered = users.filter((u) => u.uid !== profile.uid && u.phoneNumber !== profile.phoneNumber);
    filtered.push(cleanProfile);
    localStorage.setItem("velo_users", JSON.stringify(filtered));
    broadcastEvent("REGISTER_USER", cleanProfile);
  }
}

/**
 * Normalizes phone numbers by stripping whitespace, dashes, and parentheses while preserving leading +.
 */
export function normalizePhoneNumber(phone: string): string {
  const trimmed = (phone || "").trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("+")) {
    return "+" + trimmed.slice(1).replace(/\D/g, "");
  }
  return trimmed.replace(/\D/g, "");
}

/**
 * Searches for a user profile by verified phone number.
 */
export async function searchUserProfileByPhoneNumber(phoneNumber: string, mode: StorageMode): Promise<UserProfile[]> {
  const queryTerm = phoneNumber.trim();
  const normalizedTerm = normalizePhoneNumber(queryTerm);

  if (mode === "cloud") {
    const path = "users";
    try {
      const usersRef = collection(db, "users");
      const q = query(usersRef, where("phoneNumber", "==", queryTerm));
      const querySnap = await getDocs(q);
      const results: UserProfile[] = [];
      querySnap.forEach((doc) => {
        results.push(doc.data() as UserProfile);
      });

      // If no exact match and normalized term differs, search by normalized term as fallback
      if (results.length === 0 && normalizedTerm && normalizedTerm !== queryTerm) {
        const qNorm = query(usersRef, where("phoneNumber", "==", normalizedTerm));
        const normSnap = await getDocs(qNorm);
        normSnap.forEach((doc) => {
          results.push(doc.data() as UserProfile);
        });
      }

      if (results.length > 0) return results;

      // Local fallback lookup
      const users = getLocalUsers();
      return users.filter(
        (u) => u.phoneNumber === queryTerm || (normalizedTerm && normalizePhoneNumber(u.phoneNumber) === normalizedTerm)
      );
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (logErr) {
        console.warn("Gracefully recovering from Firestore search error when offline.");
      }
      const users = getLocalUsers();
      return users.filter(
        (u) => u.phoneNumber === queryTerm || (normalizedTerm && normalizePhoneNumber(u.phoneNumber) === normalizedTerm)
      );
    }
  } else {
    const users = getLocalUsers();
    return users.filter(
      (u) => u.phoneNumber === queryTerm || (normalizedTerm && normalizePhoneNumber(u.phoneNumber) === normalizedTerm)
    );
  }
}

/**
 * Direct lookup of user profile by UID.
 */
export async function getUserProfile(uid: string, mode: StorageMode): Promise<UserProfile | null> {
  if (mode === "cloud") {
    const path = `users/${uid}`;
    try {
      const userDocSnap = await getDoc(doc(db, "users", uid));
      return userDocSnap.exists() ? (userDocSnap.data() as UserProfile) : null;
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (logErr) {
        console.warn("Gracefully recovering from Firestore getDoc error when offline.");
      }
      const users = getLocalUsers();
      const localMatch = users.find((u) => u.uid === uid);
      if (localMatch) return localMatch;
      return {
        uid,
        displayName: "Connection Node",
        phoneNumber: "",
        photoURL: `https://api.dicebear.com/7.x/bottts/svg?seed=${uid}`,
        publicKey: "",
        isOnline: false,
        blockedUsers: [],
        encryptedPrivateKey: "",
        privateKeySalt: "",
      };
    }
  } else {
    const users = getLocalUsers();
    return users.find((u) => u.uid === uid) || null;
  }
}

/**
 * Listens in realtime to a user profile dynamic fields.
 */
export function subscribeToUserProfile(
  uid: string,
  mode: StorageMode,
  onUpdate: (profile: UserProfile | null) => void
): () => void {
  if (mode === "cloud") {
    const userDocRef = doc(db, "users", uid);
    return onSnapshot(
      userDocRef,
      (docSnap) => {
        if (docSnap.exists()) {
          onUpdate(docSnap.data() as UserProfile);
        } else {
          // Check local fallback
          const users = getLocalUsers();
          const localMatch = users.find((u) => u.uid === uid) || null;
          onUpdate(localMatch);
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, `users/${uid}`);
        } catch (logErr) {
          console.warn("Realtime profile subscription offline/error hook. Keeping current local profile active.");
        }
        const users = getLocalUsers();
        onUpdate(users.find((u) => u.uid === uid) || null);
      }
    );
  } else {
    const triggerLocalUpdate = () => {
      const users = getLocalUsers();
      const user = users.find((u) => u.uid === uid) || null;
      onUpdate(user);
    };

    triggerLocalUpdate();

    const handleMessage = (e: MessageEvent) => {
      if (e.data && e.data.type === "REGISTER_USER" && e.data.payload.uid === uid) {
        triggerLocalUpdate();
      }
    };

    if (syncChannel) {
      syncChannel.addEventListener("message", handleMessage);
    }

    return () => {
      if (syncChannel) {
        syncChannel.removeEventListener("message", handleMessage);
      }
    };
  }
}

/**
 * Initiates a new conversation room.
 */
export async function createChatRoom(
  chatId: string,
  participants: string[],
  mode: StorageMode,
  status: "pending" | "accepted" = "accepted",
  requestSenderId?: string
): Promise<void> {
  const chatDoc: ChatRoom = {
    chatId,
    participants,
    status,
    requestSenderId,
  };

  if (mode === "cloud") {
    const path = "chats";
    try {
      await addDoc(collection(db, "chats"), {
        ...chatDoc,
        createdAt: serverTimestamp(),
        lastMessageTime: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  } else {
    const chats = getLocalChats();
    const exists = chats.some((c) => c.chatId === chatId);
    if (!exists) {
      chats.push(chatDoc);
    } else {
      const idx = chats.findIndex((c) => c.chatId === chatId);
      chats[idx] = { ...chats[idx], ...chatDoc };
    }
    localStorage.setItem("velo_chats", JSON.stringify(chats));
    broadcastEvent("CREATE_CHAT", chatDoc);
  }
}

/**
 * Listens in realtime to chats list belonging to current user.
 */
export function subscribeToChats(
  uid: string,
  mode: StorageMode,
  onUpdate: (chats: ChatRoom[]) => void
): () => void {
  if (mode === "cloud") {
    const chatsRef = collection(db, "chats");
    const q = query(chatsRef, where("participants", "array-contains", uid));

    return onSnapshot(
      q,
      (snapshot) => {
        const chatsList: ChatRoom[] = [];
        snapshot.forEach((doc) => {
          chatsList.push(doc.data() as ChatRoom);
        });
        onUpdate(chatsList);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, "chats");
      }
    );
  } else {
    // Local storage subscription
    const triggerLocalUpdate = () => {
      const chats = getLocalChats();
      const myChats = chats.filter((c) => c.participants.includes(uid));
      onUpdate(myChats);
    };

    // Initial load
    triggerLocalUpdate();

    // Listen to tab sync channel
    const handleMessage = (e: MessageEvent) => {
      if (e.data && (e.data.type === "CREATE_CHAT" || e.data.type === "REGISTER_USER")) {
        triggerLocalUpdate();
      }
    };

    if (syncChannel) {
      syncChannel.addEventListener("message", handleMessage);
    }

    return () => {
      if (syncChannel) {
        syncChannel.removeEventListener("message", handleMessage);
      }
    };
  }
}

/**
 * Listens in realtime to messages within a specific chat room.
 */
export function subscribeToMessages(
  chatId: string,
  mode: StorageMode,
  onUpdate: (messages: FirestoreMessageJson[]) => void
): () => void {
  if (mode === "cloud") {
    const messagesRef = collection(db, `chats/${chatId}/messages`);
    return onSnapshot(
      messagesRef,
      (snapshot) => {
        const list: FirestoreMessageJson[] = [];
        snapshot.forEach((doc) => {
          list.push(doc.data() as FirestoreMessageJson);
        });
        onUpdate(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `chats/${chatId}/messages`);
      }
    );
  } else {
    const triggerLocalUpdate = () => {
      const list = getLocalMessages(chatId);
      onUpdate(list);
    };

    triggerLocalUpdate();

    const handleMessage = (e: MessageEvent) => {
      if (e.data && e.data.type === "SEND_MESSAGE" && e.data.payload.chatId === chatId) {
        triggerLocalUpdate();
      }
    };

    if (syncChannel) {
      syncChannel.addEventListener("message", handleMessage);
    }

    return () => {
      if (syncChannel) {
        syncChannel.removeEventListener("message", handleMessage);
      }
    };
  }
}

/**
 * Encrypts and saves or broadcasts a message.
 */
export async function sendChatMessage(
  chatId: string,
  messageDoc: any,
  mode: StorageMode
): Promise<void> {
  if (mode === "cloud") {
    const messagesCollectionPath = `chats/${chatId}/messages`;
    try {
      await addDoc(collection(db, messagesCollectionPath), {
        ...messageDoc,
        timestamp: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, messagesCollectionPath);
    }
  } else {
    const list = getLocalMessages(chatId);
    const mockTimestamp = {
      seconds: Math.floor(Date.now() / 1000),
      nanoseconds: 0,
    };
    const finalDoc = {
      ...messageDoc,
      timestamp: mockTimestamp,
    };
    list.push(finalDoc);
    localStorage.setItem(`velo_messages_${chatId}`, JSON.stringify(list));
    broadcastEvent("SEND_MESSAGE", { chatId, ...finalDoc });
  }
}

/**
 * Deletes a chat room entirely.
 */
export async function deleteChatRoom(chatId: string, mode: StorageMode): Promise<void> {
  if (mode === "cloud") {
    try {
      const q = query(collection(db, "chats"), where("chatId", "==", chatId));
      const snap = await getDocs(q);
      for (const d of snap.docs) {
        await deleteDoc(d.ref);
      }
      // Also delete messages under the subcollection
      const messagesRef = collection(db, `chats/${chatId}/messages`);
      const msgSnap = await getDocs(messagesRef);
      for (const m of msgSnap.docs) {
        await deleteDoc(m.ref);
      }
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, `chats/${chatId}`);
      } catch (logErr) {
        console.warn("Gracefully recovering from deleteChatRoom error when offline.");
      }
    }
    // Perform safety local delete to ensure immediate feedback and cleanup
    const chats = getLocalChats();
    const updated = chats.filter((c) => c.chatId !== chatId);
    localStorage.setItem("velo_chats", JSON.stringify(updated));
    localStorage.removeItem(`velo_messages_${chatId}`);
    broadcastEvent("CREATE_CHAT", null);
  } else {
    const chats = getLocalChats();
    const updated = chats.filter((c) => c.chatId !== chatId);
    localStorage.setItem("velo_chats", JSON.stringify(updated));
    localStorage.removeItem(`velo_messages_${chatId}`);
    broadcastEvent("CREATE_CHAT", null);
  }
}

/**
 * Updates the call state of a specific chat room in real-time.
 */
export async function updateChatRoomCall(
  chatId: string,
  callState: any,
  mode: StorageMode
): Promise<void> {
  if (mode === "cloud") {
    try {
      const q = query(collection(db, "chats"), where("chatId", "==", chatId));
      const snap = await getDocs(q);
      for (const d of snap.docs) {
        await setDoc(d.ref, { callState }, { merge: true });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `chats/${chatId}/call`);
    }
  } else {
    const chats = getLocalChats();
    const index = chats.findIndex((c) => c.chatId === chatId);
    if (index !== -1) {
      chats[index] = { ...chats[index], callState };
      localStorage.setItem("velo_chats", JSON.stringify(chats));
      broadcastEvent("CREATE_CHAT", chats[index]);
    }
  }
}

/**
 * Retrieves the current call state of a specific chat room.
 */
export async function getChatCallState(
  chatId: string,
  mode: StorageMode
): Promise<any | null> {
  if (mode === "cloud") {
    try {
      const q = query(collection(db, "chats"), where("chatId", "==", chatId));
      const snap = await getDocs(q);
      if (!snap.empty) {
        const data = snap.docs[0].data();
        return data.callState || null;
      }
    } catch (error) {
      console.warn("Failed to get chat call state:", error);
    }
  } else {
    const chats = getLocalChats();
    const chat = chats.find((c) => c.chatId === chatId);
    if (chat) {
      return chat.callState || null;
    }
  }
  return null;
}

/**
 * Updates the typing state of a specific user in a chat room.
 */
export async function updateChatRoomTyping(
  chatId: string,
  uid: string,
  isTyping: boolean,
  mode: StorageMode
): Promise<void> {
  if (mode === "cloud") {
    try {
      const q = query(collection(db, "chats"), where("chatId", "==", chatId));
      const snap = await getDocs(q);
      for (const d of snap.docs) {
        const currentData = d.data() as ChatRoom;
        const typing = currentData.typing || {};
        typing[uid] = isTyping;
        await setDoc(d.ref, { typing }, { merge: true });
      }
    } catch (error) {
      console.error("Failed to update chat room typing in cloud:", error);
    }
  } else {
    const chats = getLocalChats();
    const index = chats.findIndex((c) => c.chatId === chatId);
    if (index !== -1) {
      const typing = chats[index].typing || {};
      typing[uid] = isTyping;
      chats[index] = { ...chats[index], typing };
      localStorage.setItem("velo_chats", JSON.stringify(chats));
      broadcastEvent("CREATE_CHAT", chats[index]);
    }
  }
}

/**
 * Marks a message as deleted for everyone.
 */
export async function deleteMessageForEveryone(chatId: string, messageId: string, mode: StorageMode): Promise<void> {
  if (mode === "cloud") {
    try {
      const messagesRef = collection(db, `chats/${chatId}/messages`);
      const q = query(messagesRef, where("messageId", "==", messageId));
      const snap = await getDocs(q);
      for (const d of snap.docs) {
        await setDoc(d.ref, { deletedForEveryone: true, encryptedContent: "", type: "text" }, { merge: true });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `chats/${chatId}/messages/${messageId}`);
    }
  } else {
    const list = getLocalMessages(chatId);
    const updated = list.map((msg) => {
      if (msg.messageId === messageId) {
        return { ...msg, deletedForEveryone: true, encryptedContent: "", type: "text" };
      }
      return msg;
    });
    localStorage.setItem(`velo_messages_${chatId}`, JSON.stringify(updated));
    broadcastEvent("SEND_MESSAGE", { chatId });
  }
}

/**
 * Updates a user's profile info (display name, photoURL, or statusText).
 */
export async function updateUserProfile(uid: string, fields: Partial<UserProfile>, mode: StorageMode): Promise<void> {
  if (mode === "cloud") {
    try {
      const userDocRef = doc(db, "users", uid);
      await setDoc(userDocRef, fields, { merge: true });
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
      } catch (logErr) {
        console.warn("Gracefully recovering from Firestore update profile error when offline.");
      }
      // Fallback local persistence so the UI registers it immediately
      const users = getLocalUsers();
      const index = users.findIndex((u) => u.uid === uid);
      if (index !== -1) {
        users[index] = { ...users[index], ...fields };
        localStorage.setItem("velo_users", JSON.stringify(users));
        broadcastEvent("REGISTER_USER", users[index]);
      }
    }
  } else {
    const users = getLocalUsers();
    const index = users.findIndex((u) => u.uid === uid);
    if (index !== -1) {
      users[index] = { ...users[index], ...fields };
      localStorage.setItem("velo_users", JSON.stringify(users));
      broadcastEvent("REGISTER_USER", users[index]);
    }
  }
}


// --- BASE LEVEL STORAGE UTILS ---

function getLocalUsers(): UserProfile[] {
  try {
    const dat = localStorage.getItem("velo_users");
    return dat ? JSON.parse(dat) : [];
  } catch {
    return [];
  }
}

function getLocalChats(): ChatRoom[] {
  try {
    const dat = localStorage.getItem("velo_chats");
    return dat ? JSON.parse(dat) : [];
  } catch {
    return [];
  }
}

function getLocalMessages(chatId: string): FirestoreMessageJson[] {
  try {
    const dat = localStorage.getItem(`velo_messages_${chatId}`);
    return dat ? JSON.parse(dat) : [];
  } catch {
    return [];
  }
}

/**
 * Mark all incoming messages in a chat room as read
 */
export async function markMessagesAsRead(chatId: string, myUid: string, mode: StorageMode): Promise<void> {
  if (mode === "cloud") {
    try {
      const messagesRef = collection(db, `chats/${chatId}/messages`);
      const q = query(messagesRef, where("senderId", "!=", myUid));
      const snap = await getDocs(q);
      for (const d of snap.docs) {
        const data = d.data();
        if (data.status !== "read") {
          await setDoc(d.ref, { status: "read" }, { merge: true });
        }
      }
    } catch (error) {
      console.warn("Could not mark messages as read: ", error);
    }
  } else {
    const list = getLocalMessages(chatId);
    let changed = false;
    const updated = list.map((msg) => {
      if (msg.senderId !== myUid && msg.status !== "read") {
        changed = true;
        return { ...msg, status: "read" };
      }
      return msg;
    });
    if (changed) {
      localStorage.setItem(`velo_messages_${chatId}`, JSON.stringify(updated));
      broadcastEvent("SEND_MESSAGE", { chatId });
    }
  }
}

/**
 * Mark all incoming "sent" messages in a chat room as delivered
 */
export async function markMessagesAsDelivered(chatId: string, myUid: string, mode: StorageMode): Promise<void> {
  if (mode === "cloud") {
    try {
      const messagesRef = collection(db, `chats/${chatId}/messages`);
      const q = query(messagesRef, where("senderId", "!=", myUid));
      const snap = await getDocs(q);
      for (const d of snap.docs) {
        const data = d.data();
        if (data.status === "sent") {
          await setDoc(d.ref, { status: "delivered" }, { merge: true });
        }
      }
    } catch (error) {
      console.warn("Could not mark messages as delivered: ", error);
    }
  } else {
    const list = getLocalMessages(chatId);
    let changed = false;
    const updated = list.map((msg) => {
      if (msg.senderId !== myUid && msg.status === "sent") {
        changed = true;
        return { ...msg, status: "delivered" };
      }
      return msg;
    });
    if (changed) {
      localStorage.setItem(`velo_messages_${chatId}`, JSON.stringify(updated));
      broadcastEvent("SEND_MESSAGE", { chatId });
    }
  }
}

/**
 * Block a contact
 */
export async function blockUser(myUid: string, targetUid: string, mode: StorageMode): Promise<void> {
  const profile = await getUserProfile(myUid, mode);
  if (!profile) return;
  const blocked = profile.blockedUsers || [];
  if (!blocked.includes(targetUid)) {
    const updatedBlocked = [...blocked, targetUid];
    await updateUserProfile(myUid, { blockedUsers: updatedBlocked }, mode);
  }
}

/**
 * Unblock a contact
 */
export async function unblockUser(myUid: string, targetUid: string, mode: StorageMode): Promise<void> {
  const profile = await getUserProfile(myUid, mode);
  if (!profile) return;
  const blocked = profile.blockedUsers || [];
  if (blocked.includes(targetUid)) {
    const updatedBlocked = blocked.filter((id) => id !== targetUid);
    await updateUserProfile(myUid, { blockedUsers: updatedBlocked }, mode);
  }
}

/**
 * Clear chat history
 */
export async function clearChatHistory(chatId: string, mode: StorageMode): Promise<void> {
  if (mode === "cloud") {
    try {
      const messagesRef = collection(db, `chats/${chatId}/messages`);
      const snap = await getDocs(messagesRef);
      for (const d of snap.docs) {
        await deleteDoc(d.ref);
      }
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, `chats/${chatId}/messages`);
      } catch (logErr) {
        console.warn("Gracefully recovering from clearChatHistory error when offline.");
      }
    }
    // Perform safety local clear as well to ensure immediate UI feedback
    localStorage.removeItem(`velo_messages_${chatId}`);
    broadcastEvent("SEND_MESSAGE", { chatId });
  } else {
    localStorage.removeItem(`velo_messages_${chatId}`);
    broadcastEvent("SEND_MESSAGE", { chatId });
  }
}

/**
 * Save a new status update
 */
export async function saveStatusUpdate(status: any, mode: StorageMode): Promise<void> {
  if (mode === "cloud") {
    try {
      await setDoc(doc(db, "statuses", status.statusId), status);
    } catch (error) {
      console.error("Failed to save status update", error);
    }
  } else {
    const list = getLocalStatuses();
    list.push(status);
    localStorage.setItem("velo_statuses", JSON.stringify(list));
    broadcastEvent("STATUS_UPDATE", status);
  }
}

/**
 * Delete a status update
 */
export async function deleteStatusUpdate(statusId: string, mode: StorageMode): Promise<void> {
  if (mode === "cloud") {
    try {
      await deleteDoc(doc(db, "statuses", statusId));
    } catch (error) {
      console.error("Failed to delete status update", error);
    }
  } else {
    const list = getLocalStatuses();
    const updated = list.filter((s) => s.statusId !== statusId);
    localStorage.setItem("velo_statuses", JSON.stringify(updated));
    broadcastEvent("STATUS_UPDATE", { statusId });
  }
}

/**
 * Subscribe to status updates in real-time
 */
export function subscribeToStatuses(
  mode: StorageMode,
  onUpdate: (statuses: any[]) => void
): () => void {
  if (mode === "cloud") {
    const statusesRef = collection(db, "statuses");
    return onSnapshot(
      statusesRef,
      (snapshot) => {
        const list: any[] = [];
        snapshot.forEach((doc) => {
          list.push(doc.data());
        });
        onUpdate(list);
      },
      (error) => {
        console.warn("Statuses subscription error", error);
      }
    );
  } else {
    const triggerLocalUpdate = () => {
      const list = getLocalStatuses();
      onUpdate(list);
    };

    triggerLocalUpdate();

    const handleMessage = (e: MessageEvent) => {
      if (e.data && e.data.type === "STATUS_UPDATE") {
        triggerLocalUpdate();
      }
    };

    if (syncChannel) {
      syncChannel.addEventListener("message", handleMessage);
    }

    return () => {
      if (syncChannel) {
        syncChannel.removeEventListener("message", handleMessage);
      }
    };
  }
}

function getLocalStatuses(): any[] {
  try {
    const dat = localStorage.getItem("velo_statuses");
    return dat ? JSON.parse(dat) : [];
  } catch {
    return [];
  }
}

/**
 * Updates user online status and last seen timestamp
 */
export async function setUserPresence(uid: string, isOnline: boolean, mode: StorageMode): Promise<void> {
  await updateUserProfile(uid, { isOnline, lastSeen: Date.now() }, mode);
}

/**
 * Accepts a pending contact connection request.
 */
export async function acceptChatRoom(chatId: string, mode: StorageMode): Promise<void> {
  if (mode === "cloud") {
    try {
      const chatsRef = collection(db, "chats");
      const q = query(chatsRef, where("chatId", "==", chatId));
      const snap = await getDocs(q);
      for (const d of snap.docs) {
        await setDoc(d.ref, { status: "accepted" }, { merge: true });
      }
    } catch (err) {
      console.warn("Could not accept chat connection: ", err);
    }
  } else {
    const chats = getLocalChats();
    const idx = chats.findIndex((c) => c.chatId === chatId);
    if (idx !== -1) {
      chats[idx].status = "accepted";
      localStorage.setItem("velo_chats", JSON.stringify(chats));
      broadcastEvent("CREATE_CHAT", chats[idx]);
    }
  }
}

/**
 * Mark a single View Once message as opened and safely purge its encrypted content to protect privacy.
 */
export async function markMessageAsOpened(chatId: string, messageId: string, mode: StorageMode): Promise<void> {
  if (mode === "cloud") {
    try {
      const messagesRef = collection(db, `chats/${chatId}/messages`);
      const q = query(messagesRef, where("messageId", "==", messageId));
      const snap = await getDocs(q);
      for (const d of snap.docs) {
        await setDoc(d.ref, { isOpened: true, encryptedContent: "" }, { merge: true });
      }
    } catch (err) {
      console.warn("Could not mark message as opened: ", err);
    }
  } else {
    const list = getLocalMessages(chatId);
    let changed = false;
    const updated = list.map((msg) => {
      if (msg.messageId === messageId) {
        changed = true;
        return { ...msg, isOpened: true, encryptedContent: "" };
      }
      return msg;
    });
    if (changed) {
      localStorage.setItem(`velo_messages_${chatId}`, JSON.stringify(updated));
      broadcastEvent("SEND_MESSAGE", { chatId });
    }
  }
}

/**
 * Pre-seed simulation nodes locally if they don't already exist in localStorage
 */
export function seedSandboxLocalNodes() {
  const users = getLocalUsers();
  const hasAlpha = users.some((u) => u.uid === "alpha" || u.phoneNumber === "+15551112222");
  const hasBeta = users.some((u) => u.uid === "beta" || u.phoneNumber === "+15553334444");

  if (!hasAlpha || !hasBeta) {
    // Generate default secure sandbox keys for local fast-track out of the box
    // To make startup instant, we can generate them during first simulation click or pre-seed
  }
}
