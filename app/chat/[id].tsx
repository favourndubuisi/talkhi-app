import { useActionSheet } from "@expo/react-native-action-sheet";
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
} from "expo-audio";
import * as FileSystemLegacy from "expo-file-system/legacy";
import * as ImagePicker from "expo-image-picker";
import { router, useLocalSearchParams } from "expo-router";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { auth, db } from "../../lib/firebase";
import { sendPushNotification } from "../../lib/sendPushNotification";
import { useAppTheme } from "../../lib/theme";

type ReactionMap = Record<string, string>;
type MuteMap = Record<string, boolean>;

type ReplyPreview = {
  messageId: string;
  senderId: string;
  type?: "text" | "image" | "voice" | "deleted";
  text?: string;
};

type Message = {
  id: string;
  type?: "text" | "image" | "voice" | "deleted";
  text?: string;
  imageBase64?: string | null;
  audioBase64?: string | null;
  audioMime?: string | null;
  senderId: string;
  seen?: boolean;
  deletedForEveryone?: boolean;
  isEdited?: boolean;
  reactions?: ReactionMap;
  createdAt?: {
    seconds?: number;
    nanoseconds?: number;
  };
  replyTo?: ReplyPreview | null;
  forwarded?: boolean;
};

type UserDoc = {
  fullName?: string;
  isOnline?: boolean;
  lastSeen?: {
    seconds?: number;
    nanoseconds?: number;
  };
  expoPushToken?: string | null;
  photoBase64?: string | null;
};

type ChatMeta = {
  isGroup?: boolean;
  groupName?: string;
  members?: string[];
  typingBy?: string | null;
  mutedBy?: MuteMap;
};

const REACTIONS = ["👍", "❤️", "😂", "😮", "😢"];

function getAudioMimeFromUri(uri: string | null | undefined) {
  if (!uri) return "audio/mp4";

  const lower = uri.toLowerCase();

  if (lower.endsWith(".webm")) return "audio/webm";
  if (lower.endsWith(".3gp")) return "audio/3gpp";
  if (lower.endsWith(".caf")) return "audio/x-caf";
  if (lower.endsWith(".wav")) return "audio/wav";
  if (lower.endsWith(".m4a")) return "audio/mp4";

  return "audio/mp4";
}

export default function ChatScreen() {
  const theme = useAppTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const flatListRef = useRef<FlatList<Message>>(null);
  const { showActionSheetWithOptions } = useActionSheet();

  const recorder = useAudioRecorder(RecordingPresets.LOW_QUALITY);
  const player = useAudioPlayer(null);
  const playerStatus = useAudioPlayerStatus(player);

  const currentUid = auth.currentUser?.uid;

  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [replyingTo, setReplyingTo] = useState<ReplyPreview | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);

  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState("");

  const [isGroupChat, setIsGroupChat] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupMembers, setGroupMembers] = useState<string[]>([]);
  const [memberNames, setMemberNames] = useState<Record<string, string>>({});
  const [mutedBy, setMutedBy] = useState<MuteMap>({});

  const [otherUserName, setOtherUserName] = useState("Chat");
  const [otherUserOnline, setOtherUserOnline] = useState(false);
  const [otherUserLastSeen, setOtherUserLastSeen] = useState<
    { seconds?: number; nanoseconds?: number } | undefined
  >(undefined);
  const [otherUserPushToken, setOtherUserPushToken] = useState<string | null>(
    null,
  );
  const [otherUserPhotoBase64, setOtherUserPhotoBase64] = useState<
    string | null
  >(null);

  const [isOtherUserTyping, setIsOtherUserTyping] = useState(false);
  const [loadingHeader, setLoadingHeader] = useState(true);

  const [sendingImage, setSendingImage] = useState(false);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [playingVoiceKey, setPlayingVoiceKey] = useState<string | null>(null);
  const [updatingMute, setUpdatingMute] = useState(false);

  const otherUserId = useMemo(() => {
    if (!id || !currentUid) return null;
    const members = id.split("_");
    return members.find((memberId) => memberId !== currentUid) || null;
  }, [id, currentUid]);

  const isMutedForMe = !!currentUid && !!mutedBy[currentUid];

  useEffect(() => {
    const prepareAudio = async () => {
      try {
        const permission = await AudioModule.requestRecordingPermissionsAsync();

        if (!permission.granted) {
          Alert.alert(
            "Permission needed",
            "Please allow microphone access to send voice messages.",
          );
          return;
        }

        await setAudioModeAsync({
          playsInSilentMode: true,
          allowsRecording: true,
        });
      } catch (error) {
        console.log("Error preparing audio:", error);
      }
    };

    prepareAudio();
  }, []);

  useEffect(() => {
    if (!playerStatus.didJustFinish) return;
    setPlayingVoiceKey(null);
  }, [playerStatus.didJustFinish]);

  useEffect(() => {
    if (!id || !currentUid) return;

    const unsubscribe = onSnapshot(
      doc(db, "chats", id),
      async (chatSnap) => {
        if (!chatSnap.exists()) {
          setLoadingHeader(false);
          return;
        }

        const chatData = chatSnap.data() as ChatMeta;
        const isGroup = !!chatData.isGroup;
        const members = Array.isArray(chatData.members) ? chatData.members : [];

        setIsGroupChat(isGroup);
        setGroupName(chatData.groupName || "");
        setGroupMembers(members);
        setMutedBy(chatData.mutedBy || {});

        if (isGroup) {
          setIsOtherUserTyping(
            !!chatData.typingBy && chatData.typingBy !== currentUid,
          );
          setOtherUserName("Group");
          setOtherUserOnline(false);
          setOtherUserLastSeen(undefined);
          setOtherUserPushToken(null);
          setOtherUserPhotoBase64(null);
          setLoadingHeader(false);
          return;
        }

        const resolvedOtherUserId =
          members.find((memberId) => memberId !== currentUid) || otherUserId;

        if (!resolvedOtherUserId) {
          setLoadingHeader(false);
          return;
        }

        setIsOtherUserTyping(chatData.typingBy === resolvedOtherUserId);

        try {
          const userSnap = await getDoc(doc(db, "users", resolvedOtherUserId));
          if (userSnap.exists()) {
            const userData = userSnap.data() as UserDoc;
            setOtherUserName(userData.fullName || "Chat");
            setOtherUserOnline(!!userData.isOnline);
            setOtherUserLastSeen(userData.lastSeen);
            setOtherUserPushToken(userData.expoPushToken || null);
            setOtherUserPhotoBase64(userData.photoBase64 || null);
          } else {
            setOtherUserName("Chat");
            setOtherUserOnline(false);
            setOtherUserLastSeen(undefined);
            setOtherUserPushToken(null);
            setOtherUserPhotoBase64(null);
          }
        } catch (error) {
          console.log("Error loading user presence", error);
        } finally {
          setLoadingHeader(false);
        }
      },
      (error) => {
        console.log("Error loading chat meta", error);
        setLoadingHeader(false);
      },
    );

    return unsubscribe;
  }, [id, currentUid, otherUserId]);

  useEffect(() => {
    if (!isGroupChat || groupMembers.length === 0) {
      setMemberNames({});
      return;
    }

    const loadMemberNames = async () => {
      try {
        const entries = await Promise.all(
          groupMembers.map(async (memberId) => {
            try {
              const snap = await getDoc(doc(db, "users", memberId));
              const data = snap.exists() ? (snap.data() as UserDoc) : null;
              return [memberId, data?.fullName || "Member"] as const;
            } catch {
              return [memberId, "Member"] as const;
            }
          }),
        );

        const map: Record<string, string> = {};
        entries.forEach(([memberId, fullName]) => {
          map[memberId] = fullName;
        });
        setMemberNames(map);
      } catch (error) {
        console.log("Error loading member names:", error);
      }
    };

    loadMemberNames();
  }, [isGroupChat, groupMembers]);

  useEffect(() => {
    if (!id || !currentUid) return;

    const updateTypingStatus = async () => {
      try {
        await updateDoc(doc(db, "chats", id), {
          typingBy: text.trim().length > 0 ? currentUid : null,
        });
      } catch (error) {
        console.log("Error updating typing status:", error);
      }
    };

    updateTypingStatus();
  }, [text, id, currentUid]);

  useEffect(() => {
    if (!id || !currentUid) return;

    return () => {
      updateDoc(doc(db, "chats", id), {
        typingBy: null,
      }).catch((error) => {
        console.log("Error clearing typing status on unmount:", error);
      });
    };
  }, [id, currentUid]);

  useEffect(() => {
    if (!id || !currentUid) return;

    const markMessagesAsSeen = async () => {
      try {
        const messagesRef = collection(db, "chats", id, "messages");
        const q = query(messagesRef, orderBy("createdAt", "asc"));
        const snapshot = await getDocs(q);

        const batch = writeBatch(db);
        let hasUpdates = false;

        snapshot.forEach((docSnap) => {
          const data = docSnap.data();

          if (data.senderId !== currentUid && !data.seen) {
            batch.update(doc(db, "chats", id, "messages", docSnap.id), {
              seen: true,
            });
            hasUpdates = true;
          }
        });

        if (hasUpdates) {
          await batch.commit();
        }
      } catch (error) {
        console.log("Error marking messages as seen:", error);
      }
    };

    markMessagesAsSeen();
  }, [id, currentUid]);

  useEffect(() => {
    if (!id || !currentUid) return;

    const messagesRef = collection(db, "chats", id, "messages");
    const q = query(messagesRef, orderBy("createdAt", "asc"));

    const unsubscribe = onSnapshot(q, async (snapshot) => {
      const list: Message[] = [];

      snapshot.forEach((docSnap) => {
        list.push({
          id: docSnap.id,
          ...(docSnap.data() as Omit<Message, "id">),
        });
      });

      setMessages(list);

      const batch = writeBatch(db);
      let hasUpdates = false;

      snapshot.forEach((docSnap) => {
        const data = docSnap.data();

        if (data.senderId !== currentUid && !data.seen) {
          batch.update(doc(db, "chats", id, "messages", docSnap.id), {
            seen: true,
          });
          hasUpdates = true;
        }
      });

      if (hasUpdates) {
        try {
          await batch.commit();
        } catch (error) {
          console.log("Error updating seen status:", error);
        }
      }

      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 100);
    });

    return unsubscribe;
  }, [id, currentUid]);

  const filteredMessages = useMemo(() => {
    const q = searchText.trim().toLowerCase();

    if (!q) return messages;

    return messages.filter((message) => {
      const messageText = (message.text || "").toLowerCase();
      const replyText = (message.replyTo?.text || "").toLowerCase();
      const senderName = isGroupChat
        ? (memberNames[message.senderId] || "").toLowerCase()
        : "";

      return (
        messageText.includes(q) ||
        replyText.includes(q) ||
        senderName.includes(q)
      );
    });
  }, [messages, searchText, isGroupChat, memberNames]);

  const handleBack = async () => {
    if (id) {
      try {
        await updateDoc(doc(db, "chats", id), {
          typingBy: null,
        });
      } catch (error) {
        console.log("Error clearing typing status on back:", error);
      }
    }

    router.back();
  };

  const openGroupInfo = () => {
    if (!id || !isGroupChat) return;
    router.push(`/group-info/${id}`);
  };

  const toggleSearch = () => {
    if (isSearchOpen) {
      setIsSearchOpen(false);
      setSearchText("");
      return;
    }

    setIsSearchOpen(true);
  };

  const toggleMuteChat = async () => {
    if (!id || !currentUid) return;

    try {
      setUpdatingMute(true);

      const nextMutedBy = { ...mutedBy };

      if (nextMutedBy[currentUid]) {
        delete nextMutedBy[currentUid];
      } else {
        nextMutedBy[currentUid] = true;
      }

      await updateDoc(doc(db, "chats", id), {
        mutedBy: nextMutedBy,
      });
    } catch (error) {
      console.log("Mute toggle error:", error);
      Alert.alert("Error", "Could not update mute setting.");
    } finally {
      setUpdatingMute(false);
    }
  };

  const refreshLastMessageAfterDelete = async () => {
    if (!id) return;

    try {
      const messagesRef = collection(db, "chats", id, "messages");
      const q = query(messagesRef, orderBy("createdAt", "desc"));
      const snapshot = await getDocs(q);

      if (snapshot.empty) {
        await updateDoc(doc(db, "chats", id), {
          lastMessage: "",
          lastMessageAt: null,
          lastMessageSenderId: "",
        });
        return;
      }

      const latestDoc = snapshot.docs[0];
      const latestData = latestDoc.data();

      const lastMessageText =
        latestData.type === "image"
          ? "📷 Photo"
          : latestData.type === "voice"
            ? "🎤 Voice message"
            : latestData.type === "deleted"
              ? "This message was deleted"
              : latestData.text || "";

      await updateDoc(doc(db, "chats", id), {
        lastMessage: lastMessageText,
        lastMessageAt: latestData.createdAt || null,
        lastMessageSenderId: latestData.senderId || "",
      });
    } catch (error) {
      console.log("Error refreshing last message:", error);
    }
  };

  const deleteMessageForMe = async (messageId: string) => {
    if (!id) return;

    try {
      await deleteDoc(doc(db, "chats", id, "messages", messageId));
      await refreshLastMessageAfterDelete();

      if (replyingTo?.messageId === messageId) {
        setReplyingTo(null);
      }
      if (editingMessageId === messageId) {
        setEditingMessageId(null);
        setText("");
      }
    } catch (error) {
      console.log("Delete error:", error);
      Alert.alert("Delete failed", "Could not delete message.");
    }
  };

  const deleteMessageForEveryone = async (messageId: string) => {
    if (!id) return;

    try {
      await updateDoc(doc(db, "chats", id, "messages", messageId), {
        type: "deleted",
        text: "This message was deleted",
        imageBase64: null,
        audioBase64: null,
        audioMime: null,
        replyTo: null,
        forwarded: false,
        deletedForEveryone: true,
        isEdited: false,
        reactions: {},
      });

      await refreshLastMessageAfterDelete();

      if (replyingTo?.messageId === messageId) {
        setReplyingTo(null);
      }
      if (editingMessageId === messageId) {
        setEditingMessageId(null);
        setText("");
      }
    } catch (error) {
      console.log("Delete for everyone error:", error);
      Alert.alert("Delete failed", "Could not delete message for everyone.");
    }
  };

  const editMessage = (item: Message) => {
    if (item.type !== "text" || item.senderId !== currentUid) return;
    setReplyingTo(null);
    setEditingMessageId(item.id);
    setText(item.text || "");
  };

  const saveEditedMessage = async () => {
    if (!id || !editingMessageId || !text.trim()) return;

    try {
      const newText = text.trim();

      await updateDoc(doc(db, "chats", id, "messages", editingMessageId), {
        text: newText,
        isEdited: true,
      });

      await updateDoc(doc(db, "chats", id), {
        lastMessage: newText,
        lastMessageAt: serverTimestamp(),
        lastMessageSenderId: currentUid,
        typingBy: null,
      });

      setEditingMessageId(null);
      setText("");
    } catch (error) {
      console.log("Edit message error:", error);
      Alert.alert("Edit failed", "Could not update message.");
    }
  };

  const cancelEdit = () => {
    setEditingMessageId(null);
    setText("");
  };

  const buildReplyPreview = (item: Message): ReplyPreview => {
    return {
      messageId: item.id,
      senderId: item.senderId,
      type: item.type || "text",
      text:
        item.type === "image"
          ? "📷 Photo"
          : item.type === "voice"
            ? "🎤 Voice message"
            : item.type === "deleted"
              ? "This message was deleted"
              : item.text || "",
    };
  };

  const handleReaction = async (message: Message, emoji: string) => {
    if (!id || !currentUid || message.type === "deleted") return;

    try {
      const currentReactions = message.reactions || {};
      const myCurrentReaction = currentReactions[currentUid];
      const nextReactions = { ...currentReactions };

      if (myCurrentReaction === emoji) {
        delete nextReactions[currentUid];
      } else {
        nextReactions[currentUid] = emoji;
      }

      await updateDoc(doc(db, "chats", id, "messages", message.id), {
        reactions: nextReactions,
      });
    } catch (error) {
      console.log("Reaction error:", error);
      Alert.alert("Reaction failed", "Could not update reaction.");
    }
  };

  const openReactionPicker = (item: Message) => {
    const options = [...REACTIONS, "Cancel"];
    const cancelButtonIndex = REACTIONS.length;

    showActionSheetWithOptions(
      {
        options,
        cancelButtonIndex,
      },
      (selectedIndex?: number) => {
        if (
          selectedIndex === undefined ||
          selectedIndex === cancelButtonIndex
        ) {
          return;
        }

        handleReaction(item, REACTIONS[selectedIndex]);
      },
    );
  };

  const openMessageOptions = (item: Message) => {
    if (item.type === "deleted") return;

    const isMine = item.senderId === currentUid;
    const canEdit = isMine && item.type === "text";

    const options = isMine
      ? canEdit
        ? [
            "Reply",
            "React",
            "Edit",
            "Forward",
            "Delete for Everyone",
            "Delete for Me",
            "Cancel",
          ]
        : [
            "Reply",
            "React",
            "Forward",
            "Delete for Everyone",
            "Delete for Me",
            "Cancel",
          ]
      : ["Reply", "React", "Forward", "Cancel"];

    const cancelButtonIndex = isMine ? (canEdit ? 6 : 5) : 3;
    const destructiveButtonIndex = isMine ? (canEdit ? 4 : 3) : undefined;

    showActionSheetWithOptions(
      {
        options,
        cancelButtonIndex,
        destructiveButtonIndex,
      },
      (selectedIndex?: number) => {
        if (!isMine) {
          if (selectedIndex === 0) {
            setReplyingTo(buildReplyPreview(item));
            return;
          }

          if (selectedIndex === 1) {
            openReactionPicker(item);
            return;
          }

          if (selectedIndex === 2) {
            router.push({
              pathname: "/forward",
              params: {
                type: item.type,
                text: item.type === "text" ? item.text || "" : "",
                imageBase64: item.imageBase64 || "",
                audioBase64: item.audioBase64 || "",
                audioMime: item.audioMime || "",
              },
            });
          }

          return;
        }

        if (canEdit) {
          if (selectedIndex === 0) {
            setReplyingTo(buildReplyPreview(item));
            return;
          }

          if (selectedIndex === 1) {
            openReactionPicker(item);
            return;
          }

          if (selectedIndex === 2) {
            editMessage(item);
            return;
          }

          if (selectedIndex === 3) {
            router.push({
              pathname: "/forward",
              params: {
                type: item.type,
                text: item.type === "text" ? item.text || "" : "",
                imageBase64: item.imageBase64 || "",
                audioBase64: item.audioBase64 || "",
                audioMime: item.audioMime || "",
              },
            });
            return;
          }

          if (selectedIndex === 4) {
            deleteMessageForEveryone(item.id);
            return;
          }

          if (selectedIndex === 5) {
            deleteMessageForMe(item.id);
          }

          return;
        }

        if (selectedIndex === 0) {
          setReplyingTo(buildReplyPreview(item));
          return;
        }

        if (selectedIndex === 1) {
          openReactionPicker(item);
          return;
        }

        if (selectedIndex === 2) {
          router.push({
            pathname: "/forward",
            params: {
              type: item.type,
              text: item.type === "text" ? item.text || "" : "",
              imageBase64: item.imageBase64 || "",
              audioBase64: item.audioBase64 || "",
              audioMime: item.audioMime || "",
            },
          });
          return;
        }

        if (selectedIndex === 3) {
          deleteMessageForEveryone(item.id);
          return;
        }

        if (selectedIndex === 4) {
          deleteMessageForMe(item.id);
        }
      },
    );
  };

  const maybeSendPush = async (body: string) => {
    if (!id) return;

    try {
      if (isGroupChat) {
        const memberIds = groupMembers.filter(
          (memberId) => memberId !== currentUid,
        );

        for (const memberId of memberIds) {
          if (mutedBy[memberId]) continue;

          try {
            const userSnap = await getDoc(doc(db, "users", memberId));
            if (!userSnap.exists()) continue;

            const userData = userSnap.data() as UserDoc;
            const token = userData.expoPushToken;

            if (!token) continue;

            await sendPushNotification({
              expoPushToken: token,
              title: groupName || "New group message",
              body,
              data: { chatId: id },
            });
          } catch (error) {
            console.log("Group push send error:", error);
          }
        }

        return;
      }

      if (!otherUserPushToken) return;
      if (otherUserId && mutedBy[otherUserId]) return;

      await sendPushNotification({
        expoPushToken: otherUserPushToken,
        title: "New message in TalkHI",
        body,
        data: { chatId: id },
      });
    } catch (error) {
      console.log("Push send error:", error);
    }
  };

  const handleSendText = async () => {
    if (!currentUid || !text.trim() || !id) return;

    if (editingMessageId) {
      await saveEditedMessage();
      return;
    }

    const messageText = text.trim();
    const currentReply = replyingTo;
    setText("");
    setReplyingTo(null);

    await addDoc(collection(db, "chats", id, "messages"), {
      type: "text",
      text: messageText,
      senderId: currentUid,
      seen: false,
      createdAt: serverTimestamp(),
      replyTo: currentReply,
      isEdited: false,
      reactions: {},
    });

    await updateDoc(doc(db, "chats", id), {
      lastMessage: messageText,
      lastMessageAt: serverTimestamp(),
      lastMessageSenderId: currentUid,
      typingBy: null,
    });

    await maybeSendPush(messageText);
  };

  const handlePickImage = async () => {
    if (!currentUid || !id || editingMessageId) return;

    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        Alert.alert(
          "Permission needed",
          "Please allow photo access to send images.",
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        quality: 0.35,
        base64: true,
      });

      if (result.canceled) return;

      const asset = result.assets?.[0];
      if (!asset?.base64) {
        Alert.alert("Image error", "Could not read that image.");
        return;
      }

      setSendingImage(true);
      const currentReply = replyingTo;
      setReplyingTo(null);

      await addDoc(collection(db, "chats", id, "messages"), {
        type: "image",
        imageBase64: asset.base64,
        senderId: currentUid,
        seen: false,
        createdAt: serverTimestamp(),
        replyTo: currentReply,
        isEdited: false,
        reactions: {},
      });

      await updateDoc(doc(db, "chats", id), {
        lastMessage: "📷 Photo",
        lastMessageAt: serverTimestamp(),
        lastMessageSenderId: currentUid,
        typingBy: null,
      });

      await maybeSendPush("📷 Photo");
    } catch (error) {
      console.log("Error sending image:", error);
      Alert.alert("Send failed", "Could not send image.");
    } finally {
      setSendingImage(false);
    }
  };

  const handleVoiceRecordToggle = async () => {
    if (!id || !currentUid || editingMessageId) return;

    try {
      if (!isRecordingVoice) {
        await recorder.prepareToRecordAsync();
        recorder.record();
        setIsRecordingVoice(true);
        return;
      }

      await recorder.stop();
      setIsRecordingVoice(false);

      const uri = recorder.uri;
      if (!uri) {
        Alert.alert("Voice error", "Recording file was not created.");
        return;
      }

      const audioBase64 = await FileSystemLegacy.readAsStringAsync(uri, {
        encoding: "base64",
      });

      const audioMime = getAudioMimeFromUri(uri);
      const currentReply = replyingTo;
      setReplyingTo(null);

      await addDoc(collection(db, "chats", id, "messages"), {
        type: "voice",
        audioBase64,
        audioMime,
        senderId: currentUid,
        seen: false,
        createdAt: serverTimestamp(),
        replyTo: currentReply,
        isEdited: false,
        reactions: {},
      });

      await updateDoc(doc(db, "chats", id), {
        lastMessage: "🎤 Voice message",
        lastMessageAt: serverTimestamp(),
        lastMessageSenderId: currentUid,
        typingBy: null,
      });

      await maybeSendPush("🎤 Voice message");
    } catch (error) {
      console.log("Voice recording error:", error);
      setIsRecordingVoice(false);
      Alert.alert("Voice error", "Could not record voice message.");
    }
  };

  const playVoiceMessage = (item: Message) => {
    if (!item.audioBase64) return;

    try {
      const mime = item.audioMime || "audio/mp4";
      const source = {
        uri: `data:${mime};base64,${item.audioBase64}`,
      };

      player.replace(source);
      player.play();
      setPlayingVoiceKey(item.id);
    } catch (error) {
      console.log("Voice playback error:", error);
      Alert.alert("Playback error", "Could not play voice message.");
    }
  };

  const pauseVoiceMessage = () => {
    try {
      player.pause();
      setPlayingVoiceKey(null);
    } catch (error) {
      console.log("Pause playback error:", error);
    }
  };

  const openImageViewer = (imageBase64?: string | null) => {
    if (!imageBase64) return;

    router.push({
      pathname: "/image-viewer",
      params: { imageBase64 },
    });
  };

  const formatMessageTime = (createdAt?: { seconds?: number }) => {
    if (!createdAt?.seconds) return "";

    const date = new Date(createdAt.seconds * 1000);
    let hours = date.getHours();
    const minutes = date.getMinutes();
    const ampm = hours >= 12 ? "PM" : "AM";

    hours = hours % 12 || 12;

    return `${hours}:${minutes.toString().padStart(2, "0")} ${ampm}`;
  };

  const formatLastSeen = (lastSeen?: { seconds?: number }) => {
    if (!lastSeen?.seconds) return "Offline";

    const date = new Date(lastSeen.seconds * 1000);
    const now = new Date();

    const isToday =
      date.getDate() === now.getDate() &&
      date.getMonth() === now.getMonth() &&
      date.getFullYear() === now.getFullYear();

    let hours = date.getHours();
    const minutes = date.getMinutes();
    const ampm = hours >= 12 ? "PM" : "AM";
    hours = hours % 12 || 12;
    const timeText = `${hours}:${minutes.toString().padStart(2, "0")} ${ampm}`;

    if (isToday) {
      return `Last seen today at ${timeText}`;
    }

    return `Last seen ${date.getDate()}/${date.getMonth() + 1}/${date
      .getFullYear()
      .toString()
      .slice(-2)} at ${timeText}`;
  };

  const renderSeenStatus = (item: Message, isLastMyMessage: boolean) => {
    if (!isLastMyMessage || isGroupChat || item.type === "deleted") return null;

    return (
      <Text
        style={[
          styles.statusText,
          {
            color:
              theme.mode === "dark"
                ? "rgba(255,255,255,0.75)"
                : "rgba(255,255,255,0.75)",
          },
          item.seen && styles.seenStatusText,
          item.seen && { color: theme.mode === "dark" ? "#86EFAC" : "#D1FAE5" },
        ]}
      >
        {item.seen ? "Seen" : "Sent"}
      </Text>
    );
  };

  const getReplySenderLabel = (replyTo?: ReplyPreview | null) => {
    if (!replyTo) return "";
    if (replyTo.senderId === currentUid) return "You";
    if (isGroupChat) return memberNames[replyTo.senderId] || "Member";
    return otherUserName;
  };

  const getGroupSenderName = (senderId: string) => {
    if (senderId === currentUid) return "You";
    return memberNames[senderId] || "Member";
  };

  const renderReplySnippet = (
    replyTo?: ReplyPreview | null,
    isMine?: boolean,
  ) => {
    if (!replyTo) return null;

    return (
      <View
        style={[
          styles.replySnippet,
          isMine
            ? {
                backgroundColor:
                  theme.mode === "dark"
                    ? "rgba(255,255,255,0.12)"
                    : "rgba(255,255,255,0.15)",
                borderLeftColor: theme.primarySoft,
              }
            : {
                backgroundColor: theme.mode === "dark" ? "#1F2C34" : "#D1D5DB",
                borderLeftColor: theme.primary,
              },
        ]}
      >
        <Text
          style={[
            styles.replySender,
            { color: isMine ? theme.white : theme.text },
          ]}
          numberOfLines={1}
        >
          {getReplySenderLabel(replyTo)}
        </Text>
        <Text
          style={[
            styles.replyText,
            { color: isMine ? "rgba(255,255,255,0.9)" : theme.subtext },
          ]}
          numberOfLines={1}
        >
          {replyTo.type === "image"
            ? "📷 Photo"
            : replyTo.type === "voice"
              ? "🎤 Voice message"
              : replyTo.type === "deleted"
                ? "This message was deleted"
                : replyTo.text || ""}
        </Text>
      </View>
    );
  };

  const renderForwardedLabel = (item: Message, isMine?: boolean) => {
    if (!item.forwarded || item.type === "deleted") return null;

    return (
      <Text
        style={[
          styles.forwardedText,
          { color: isMine ? "rgba(255,255,255,0.85)" : theme.subtext },
        ]}
      >
        Forwarded
      </Text>
    );
  };

  const renderGroupSenderLabel = (item: Message, isMine: boolean) => {
    if (!isGroupChat || isMine || item.type === "deleted") return null;

    return (
      <Text
        style={[styles.groupSenderName, { color: theme.primary }]}
        numberOfLines={1}
      >
        {getGroupSenderName(item.senderId)}
      </Text>
    );
  };

  const renderVoiceBubble = (item: Message, isMine: boolean) => {
    const isPlayingThis = playingVoiceKey === item.id && playerStatus.playing;

    return (
      <Pressable
        style={styles.voiceWrap}
        onPress={() =>
          isPlayingThis ? pauseVoiceMessage() : playVoiceMessage(item)
        }
      >
        <View
          style={[
            styles.voicePlayButton,
            {
              backgroundColor: isMine
                ? theme.mode === "dark"
                  ? "rgba(255,255,255,0.18)"
                  : "rgba(255,255,255,0.2)"
                : theme.mode === "dark"
                  ? "#2A3942"
                  : "#D1D5DB",
            },
          ]}
        >
          <Text
            style={[
              styles.voicePlayText,
              { color: isMine ? theme.white : theme.text },
            ]}
          >
            {isPlayingThis ? "❚❚" : "▶"}
          </Text>
        </View>

        <View style={styles.voiceBarArea}>
          <View
            style={[
              styles.voiceBar,
              {
                backgroundColor: isMine
                  ? theme.mode === "dark"
                    ? "rgba(255,255,255,0.7)"
                    : "rgba(255,255,255,0.7)"
                  : theme.mode === "dark"
                    ? "#3B4A54"
                    : "#9CA3AF",
              },
            ]}
          />
          <Text
            style={[
              styles.voiceLabel,
              { color: isMine ? theme.white : theme.subtext },
            ]}
          >
            Voice message
          </Text>
        </View>
      </Pressable>
    );
  };

  const renderDeletedBubble = (isMine: boolean) => {
    return (
      <Text
        style={[
          styles.deletedText,
          { color: isMine ? "rgba(255,255,255,0.9)" : theme.subtext },
        ]}
      >
        This message was deleted
      </Text>
    );
  };

  const renderEditedLabel = (item: Message, isMine: boolean) => {
    if (!item.isEdited || item.type !== "text") return null;

    return (
      <Text
        style={[
          styles.editedText,
          { color: isMine ? "rgba(255,255,255,0.85)" : theme.subtext },
        ]}
      >
        edited
      </Text>
    );
  };

  const renderReactionBar = (item: Message) => {
    const reactions = item.reactions || {};
    const entries = Object.entries(reactions);

    if (entries.length === 0) return null;

    const counts: Record<string, number> = {};
    const mine: Record<string, boolean> = {};

    entries.forEach(([uid, emoji]) => {
      counts[emoji] = (counts[emoji] || 0) + 1;
      if (uid === currentUid) {
        mine[emoji] = true;
      }
    });

    return (
      <View style={styles.reactionRow}>
        {Object.entries(counts).map(([emoji, count]) => (
          <Pressable
            key={`${item.id}-${emoji}`}
            style={[
              styles.reactionChip,
              {
                backgroundColor: mine[emoji]
                  ? theme.primarySoft
                  : theme.cardSoft,
              },
            ]}
            onPress={() => handleReaction(item, emoji)}
          >
            <Text style={styles.reactionEmoji}>{emoji}</Text>
            <Text
              style={[
                styles.reactionCount,
                { color: mine[emoji] ? theme.primary : theme.text },
              ]}
            >
              {count}
            </Text>
          </Pressable>
        ))}
      </View>
    );
  };

  const renderItem = ({ item, index }: { item: Message; index: number }) => {
    const isMine = item.senderId === currentUid;
    const isLastMessage = index === filteredMessages.length - 1;
    const isLastMyMessage = isMine && isLastMessage;
    const searchMatch =
      searchText.trim() &&
      item.type === "text" &&
      (item.text || "").toLowerCase().includes(searchText.trim().toLowerCase());

    return (
      <View
        style={[
          styles.messageWrap,
          isMine ? styles.myMessageWrap : styles.theirMessageWrap,
        ]}
      >
        <Pressable onLongPress={() => openMessageOptions(item)}>
          <View
            style={[
              styles.messageBubble,
              {
                backgroundColor: isMine ? theme.primary : theme.cardSoft,
                borderBottomRightRadius: isMine ? 4 : 14,
                borderBottomLeftRadius: isMine ? 14 : 4,
              },
              item.type === "image" && styles.imageBubble,
              item.type === "deleted" && styles.deletedBubble,
              searchMatch && { borderWidth: 2, borderColor: "#F59E0B" },
            ]}
          >
            {renderGroupSenderLabel(item, isMine)}
            {renderForwardedLabel(item, isMine)}
            {renderReplySnippet(item.replyTo, isMine)}

            {item.type === "deleted" ? (
              renderDeletedBubble(isMine)
            ) : item.type === "image" && item.imageBase64 ? (
              <Pressable onPress={() => openImageViewer(item.imageBase64)}>
                <Image
                  source={{ uri: `data:image/jpeg;base64,${item.imageBase64}` }}
                  style={styles.chatImage}
                  resizeMode="cover"
                />
              </Pressable>
            ) : item.type === "voice" ? (
              renderVoiceBubble(item, isMine)
            ) : (
              <>
                <Text
                  style={[
                    styles.messageText,
                    { color: isMine ? theme.white : theme.text },
                  ]}
                >
                  {item.text || ""}
                </Text>
                {renderEditedLabel(item, isMine)}
              </>
            )}

            <View style={styles.metaRow}>
              <Text
                style={[
                  styles.timeText,
                  { color: isMine ? "rgba(255,255,255,0.85)" : theme.subtext },
                ]}
              >
                {formatMessageTime(item.createdAt)}
              </Text>
              {renderSeenStatus(item, isLastMyMessage)}
            </View>
          </View>
        </Pressable>

        {renderReactionBar(item)}
      </View>
    );
  };

  const headerDisplayName = isGroupChat ? groupName || "Group" : otherUserName;
  const headerInitial = headerDisplayName?.charAt(0)?.toUpperCase() || "C";
  const headerPhotoUri =
    !isGroupChat && otherUserPhotoBase64
      ? `data:image/jpeg;base64,${otherUserPhotoBase64}`
      : null;

  const getHeaderStatusText = () => {
    if (isGroupChat) {
      return `${Math.max(groupMembers.length, 1)} members`;
    }

    if (isOtherUserTyping) return "Typing...";
    if (otherUserOnline) return "Online";
    return formatLastSeen(otherUserLastSeen);
  };

  return (
    <View
      style={[
        styles.safeArea,
        { paddingTop: insets.top, backgroundColor: theme.background },
      ]}
    >
      <KeyboardAvoidingView
        style={[styles.container, { backgroundColor: theme.background }]}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={90}
      >
        <View
          style={[
            styles.headerRow,
            { borderColor: theme.border, backgroundColor: theme.card },
          ]}
        >
          <Pressable style={styles.backButton} onPress={handleBack}>
            <Text style={[styles.backText, { color: theme.primary }]}>
              Back
            </Text>
          </Pressable>

          <Pressable style={styles.headerProfile} onPress={openGroupInfo}>
            {headerPhotoUri ? (
              <Image
                source={{ uri: headerPhotoUri }}
                style={styles.headerAvatarImage}
              />
            ) : (
              <View
                style={[
                  styles.avatar,
                  { backgroundColor: isGroupChat ? "#0F766E" : theme.primary },
                ]}
              >
                <Text style={styles.avatarText}>{headerInitial}</Text>
              </View>
            )}

            <View style={styles.headerTextWrap}>
              {loadingHeader ? (
                <ActivityIndicator size="small" color={theme.primary} />
              ) : (
                <>
                  <Text
                    style={[styles.headerName, { color: theme.text }]}
                    numberOfLines={1}
                  >
                    {headerDisplayName}
                  </Text>
                  <Text
                    style={[
                      styles.presenceText,
                      {
                        color:
                          !isGroupChat && otherUserOnline && !isOtherUserTyping
                            ? theme.primary
                            : !isGroupChat && isOtherUserTyping
                              ? "#16A34A"
                              : theme.subtext,
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {getHeaderStatusText()}
                  </Text>
                </>
              )}
            </View>
          </Pressable>

          <Pressable
            style={[styles.searchButton, { backgroundColor: theme.cardSoft }]}
            onPress={toggleSearch}
          >
            <Text style={[styles.searchButtonText, { color: theme.primary }]}>
              {isSearchOpen ? "Close" : "Search"}
            </Text>
          </Pressable>

          <Pressable
            style={[
              styles.muteButton,
              {
                backgroundColor: isMutedForMe
                  ? theme.mutedBanner
                  : theme.cardSoft,
              },
            ]}
            onPress={toggleMuteChat}
            disabled={updatingMute}
          >
            <Text
              style={[
                styles.muteButtonText,
                { color: isMutedForMe ? theme.danger : theme.primary },
              ]}
            >
              {updatingMute ? "..." : isMutedForMe ? "Unmute" : "Mute"}
            </Text>
          </Pressable>
        </View>

        {isSearchOpen && (
          <View
            style={[
              styles.searchBarWrap,
              { borderColor: theme.border, backgroundColor: theme.card },
            ]}
          >
            <TextInput
              placeholder="Search messages"
              placeholderTextColor={theme.subtext}
              value={searchText}
              onChangeText={setSearchText}
              style={[
                styles.searchBarInput,
                {
                  borderColor: theme.border,
                  backgroundColor: theme.input,
                  color: theme.text,
                },
              ]}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Text style={[styles.searchResultText, { color: theme.subtext }]}>
              {searchText.trim()
                ? `${filteredMessages.length} result${filteredMessages.length === 1 ? "" : "s"}`
                : `${messages.length} messages`}
            </Text>
          </View>
        )}

        {isMutedForMe && (
          <View
            style={[
              styles.mutedBanner,
              { backgroundColor: theme.mutedBanner, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.mutedBannerText, { color: theme.danger }]}>
              Notifications are muted for this chat
            </Text>
          </View>
        )}

        <FlatList
          ref={flatListRef}
          data={filteredMessages}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.messagesList}
          showsVerticalScrollIndicator={false}
          onContentSizeChange={() =>
            flatListRef.current?.scrollToEnd({ animated: true })
          }
          ListEmptyComponent={
            isSearchOpen && searchText.trim() ? (
              <View style={styles.emptySearchWrap}>
                <Text
                  style={[styles.emptySearchText, { color: theme.subtext }]}
                >
                  No matching messages
                </Text>
              </View>
            ) : null
          }
        />

        {editingMessageId ? (
          <View
            style={[
              styles.editBar,
              {
                borderColor: theme.border,
                backgroundColor: theme.mode === "dark" ? "#2A2115" : "#FFF7ED",
              },
            ]}
          >
            <View style={styles.replyBarContent}>
              <Text
                style={[styles.replyBarTitle, { color: theme.primary }]}
                numberOfLines={1}
              >
                Editing message
              </Text>
              <Text
                style={[styles.replyBarText, { color: theme.subtext }]}
                numberOfLines={1}
              >
                Update your text and send
              </Text>
            </View>

            <Pressable onPress={cancelEdit} style={styles.replyCloseButton}>
              <Text style={[styles.replyCloseText, { color: theme.subtext }]}>
                ✕
              </Text>
            </Pressable>
          </View>
        ) : replyingTo ? (
          <View
            style={[
              styles.replyBar,
              { borderColor: theme.border, backgroundColor: theme.cardSoft },
            ]}
          >
            <View style={styles.replyBarContent}>
              <Text
                style={[styles.replyBarTitle, { color: theme.primary }]}
                numberOfLines={1}
              >
                Replying to {getReplySenderLabel(replyingTo)}
              </Text>
              <Text
                style={[styles.replyBarText, { color: theme.subtext }]}
                numberOfLines={1}
              >
                {replyingTo.type === "image"
                  ? "📷 Photo"
                  : replyingTo.type === "voice"
                    ? "🎤 Voice message"
                    : replyingTo.type === "deleted"
                      ? "This message was deleted"
                      : replyingTo.text || ""}
              </Text>
            </View>

            <Pressable
              onPress={() => setReplyingTo(null)}
              style={styles.replyCloseButton}
            >
              <Text style={[styles.replyCloseText, { color: theme.subtext }]}>
                ✕
              </Text>
            </Pressable>
          </View>
        ) : null}

        <View
          style={[
            styles.inputRow,
            {
              paddingBottom: Math.max(insets.bottom, 12),
              borderColor: theme.border,
              backgroundColor: theme.card,
            },
          ]}
        >
          <Pressable
            style={[
              styles.attachButton,
              { backgroundColor: theme.cardSoft },
              editingMessageId && styles.disabledButton,
            ]}
            onPress={handlePickImage}
            disabled={sendingImage || isRecordingVoice || !!editingMessageId}
          >
            <Text style={[styles.attachText, { color: theme.primary }]}>
              {sendingImage ? "..." : "+"}
            </Text>
          </Pressable>

          <Pressable
            style={[
              styles.voiceButton,
              {
                backgroundColor: isRecordingVoice ? "#FEE2E2" : theme.cardSoft,
              },
              editingMessageId && styles.disabledButton,
            ]}
            onPress={handleVoiceRecordToggle}
            disabled={sendingImage || !!editingMessageId}
          >
            <Text
              style={[
                styles.voiceButtonText,
                { color: isRecordingVoice ? "#DC2626" : theme.text },
              ]}
            >
              {isRecordingVoice ? "■" : "🎤"}
            </Text>
          </Pressable>

          <TextInput
            placeholder={
              editingMessageId ? "Edit your message" : "Type a message"
            }
            placeholderTextColor={theme.subtext}
            value={text}
            onChangeText={setText}
            style={[
              styles.input,
              {
                borderColor: theme.border,
                backgroundColor: theme.input,
                color: theme.text,
              },
            ]}
            multiline
          />

          <Pressable
            style={[styles.sendButton, { backgroundColor: theme.primary }]}
            onPress={handleSendText}
          >
            <Text style={styles.sendText}>
              {editingMessageId ? "Save" : "Send"}
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  container: {
    flex: 1,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backButton: {
    paddingRight: 10,
  },
  backText: {
    fontSize: 16,
    fontWeight: "600",
  },
  headerProfile: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    minWidth: 0,
  },
  searchButton: {
    marginLeft: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
  },
  searchButtonText: {
    fontWeight: "700",
    fontSize: 12,
  },
  muteButton: {
    marginLeft: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
  },
  muteButtonText: {
    fontWeight: "700",
    fontSize: 12,
  },
  searchBarWrap: {
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 8,
    borderBottomWidth: 1,
  },
  searchBarInput: {
    height: 44,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
  },
  searchResultText: {
    marginTop: 8,
    fontSize: 12,
    paddingHorizontal: 2,
  },
  mutedBanner: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  mutedBannerText: {
    fontSize: 12,
    fontWeight: "600",
  },
  emptySearchWrap: {
    paddingTop: 40,
    alignItems: "center",
  },
  emptySearchText: {
    fontSize: 15,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 10,
  },
  headerAvatarImage: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#E5E7EB",
    marginRight: 10,
  },
  avatarText: {
    color: "#fff",
    fontWeight: "700",
  },
  headerTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  headerName: {
    fontSize: 20,
    fontWeight: "700",
  },
  presenceText: {
    marginTop: 2,
    fontSize: 12,
  },
  messagesList: {
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 12,
  },
  messageWrap: {
    marginBottom: 10,
  },
  myMessageWrap: {
    alignItems: "flex-end",
  },
  theirMessageWrap: {
    alignItems: "flex-start",
  },
  messageBubble: {
    maxWidth: "78%",
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 8,
    borderRadius: 14,
  },
  imageBubble: {
    paddingHorizontal: 6,
    paddingTop: 6,
    paddingBottom: 6,
  },
  deletedBubble: {
    opacity: 0.9,
  },
  groupSenderName: {
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 6,
  },
  messageText: {
    fontSize: 15,
    lineHeight: 20,
  },
  editedText: {
    marginTop: 4,
    fontSize: 11,
    fontStyle: "italic",
  },
  deletedText: {
    fontSize: 14,
    fontStyle: "italic",
  },
  chatImage: {
    width: 220,
    height: 220,
    borderRadius: 12,
    backgroundColor: "#ddd",
  },
  voiceWrap: {
    flexDirection: "row",
    alignItems: "center",
    minWidth: 180,
  },
  voicePlayButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 10,
  },
  voicePlayText: {
    fontWeight: "700",
  },
  voiceBarArea: {
    flex: 1,
  },
  voiceBar: {
    height: 6,
    borderRadius: 999,
    marginBottom: 6,
  },
  voiceLabel: {
    fontSize: 12,
  },
  forwardedText: {
    fontSize: 11,
    fontStyle: "italic",
    marginBottom: 6,
  },
  replySnippet: {
    borderLeftWidth: 3,
    paddingLeft: 8,
    marginBottom: 8,
    borderRadius: 6,
    paddingVertical: 4,
  },
  replySender: {
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 2,
  },
  replyText: {
    fontSize: 12,
  },
  reactionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 4,
    gap: 6,
  },
  reactionChip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    borderRadius: 14,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  reactionEmoji: {
    fontSize: 13,
    marginRight: 4,
  },
  reactionCount: {
    fontSize: 12,
    fontWeight: "700",
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    marginTop: 6,
  },
  timeText: {
    fontSize: 11,
  },
  statusText: {
    marginLeft: 8,
    fontSize: 11,
    fontWeight: "600",
  },
  seenStatusText: {},
  replyBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 8,
    borderTopWidth: 1,
  },
  editBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 8,
    borderTopWidth: 1,
  },
  replyBarContent: {
    flex: 1,
    borderLeftWidth: 3,
    paddingLeft: 10,
  },
  replyBarTitle: {
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 2,
  },
  replyBarText: {
    fontSize: 13,
  },
  replyCloseButton: {
    paddingLeft: 12,
    paddingVertical: 6,
  },
  replyCloseText: {
    fontSize: 18,
    fontWeight: "700",
  },
  inputRow: {
    flexDirection: "row",
    paddingTop: 12,
    paddingHorizontal: 12,
    borderTopWidth: 1,
    alignItems: "flex-end",
  },
  attachButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 8,
  },
  disabledButton: {
    opacity: 0.45,
  },
  attachText: {
    fontSize: 24,
    lineHeight: 24,
    fontWeight: "700",
  },
  voiceButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 8,
  },
  voiceButtonText: {
    fontSize: 18,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 24,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    marginRight: 10,
    maxHeight: 110,
  },
  sendButton: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 20,
  },
  sendText: {
    color: "#fff",
    fontWeight: "700",
  },
});
