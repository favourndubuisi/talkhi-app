import { router, useLocalSearchParams } from "expo-router";
import {
    addDoc,
    collection,
    doc,
    getDoc,
    getDocs,
    serverTimestamp,
    updateDoc,
} from "firebase/firestore";
import { useEffect, useMemo, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    FlatList,
    Image,
    Pressable,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { auth, db } from "../lib/firebase";
import { useAppTheme } from "../lib/theme";

type ChatItem = {
  id: string;
  members: string[];
  isGroup?: boolean;
  groupName?: string;
  otherUserName: string;
  otherUserEmail: string;
  otherUserPhotoBase64?: string | null;
};

type UserDoc = {
  fullName?: string;
  email?: string;
  photoBase64?: string | null;
};

type ChatDoc = {
  members?: string[];
  isGroup?: boolean;
  groupName?: string;
};

export default function ForwardScreen() {
  const theme = useAppTheme();
  const params = useLocalSearchParams<{
    type?: string;
    text?: string;
    imageBase64?: string;
    audioBase64?: string;
    audioMime?: string;
  }>();

  const currentUid = auth.currentUser?.uid;

  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [search, setSearch] = useState("");
  const [chats, setChats] = useState<ChatItem[]>([]);
  const [selectedChatIds, setSelectedChatIds] = useState<string[]>([]);

  const messageType = params.type || "text";
  const text = params.text || "";
  const imageBase64 = params.imageBase64 || "";
  const audioBase64 = params.audioBase64 || "";
  const audioMime = params.audioMime || "audio/mp4";

  useEffect(() => {
    const loadChats = async () => {
      if (!currentUid) {
        setLoading(false);
        return;
      }

      try {
        const chatsSnap = await getDocs(collection(db, "chats"));
        const loadedChats: ChatItem[] = [];

        for (const chatSnap of chatsSnap.docs) {
          const data = chatSnap.data() as ChatDoc;
          const members = Array.isArray(data.members) ? data.members : [];

          if (!members.includes(currentUid)) continue;

          if (data.isGroup) {
            loadedChats.push({
              id: chatSnap.id,
              members,
              isGroup: true,
              groupName: data.groupName || "Group",
              otherUserName: "",
              otherUserEmail: "",
              otherUserPhotoBase64: null,
            });
            continue;
          }

          const otherUserId = members.find(
            (memberId) => memberId !== currentUid,
          );
          if (!otherUserId) continue;

          const userSnap = await getDoc(doc(db, "users", otherUserId));
          const userData = userSnap.exists()
            ? (userSnap.data() as UserDoc)
            : null;

          loadedChats.push({
            id: chatSnap.id,
            members,
            isGroup: false,
            groupName: "",
            otherUserName: userData?.fullName || "Unknown User",
            otherUserEmail: userData?.email || "",
            otherUserPhotoBase64: userData?.photoBase64 || null,
          });
        }

        setChats(loadedChats);
      } catch (error) {
        console.log("Error loading chats for forwarding:", error);
        Alert.alert("Error", "Could not load chats.");
      } finally {
        setLoading(false);
      }
    };

    loadChats();
  }, [currentUid]);

  const filteredChats = useMemo(() => {
    const q = search.trim().toLowerCase();

    if (!q) return chats;

    return chats.filter((chat) => {
      const name = chat.isGroup ? chat.groupName || "" : chat.otherUserName;
      const email = chat.otherUserEmail || "";

      return name.toLowerCase().includes(q) || email.toLowerCase().includes(q);
    });
  }, [chats, search]);

  const toggleSelectChat = (chatId: string) => {
    setSelectedChatIds((prev) =>
      prev.includes(chatId)
        ? prev.filter((id) => id !== chatId)
        : [...prev, chatId],
    );
  };

  const getForwardPreview = () => {
    if (messageType === "image") return "📷 Photo";
    if (messageType === "voice") return "🎤 Voice message";
    return text || "Message";
  };

  const handleForward = async () => {
    if (!currentUid) return;

    if (selectedChatIds.length === 0) {
      Alert.alert("Error", "Select at least one chat.");
      return;
    }

    try {
      setSending(true);

      for (const chatId of selectedChatIds) {
        const payload: Record<string, any> = {
          senderId: currentUid,
          seen: false,
          createdAt: serverTimestamp(),
          forwarded: true,
          reactions: {},
          isEdited: false,
        };

        if (messageType === "image") {
          payload.type = "image";
          payload.imageBase64 = imageBase64;
        } else if (messageType === "voice") {
          payload.type = "voice";
          payload.audioBase64 = audioBase64;
          payload.audioMime = audioMime;
        } else {
          payload.type = "text";
          payload.text = text;
        }

        await addDoc(collection(db, "chats", chatId, "messages"), payload);

        await updateDoc(doc(db, "chats", chatId), {
          lastMessage:
            messageType === "image"
              ? "📷 Photo"
              : messageType === "voice"
                ? "🎤 Voice message"
                : text,
          lastMessageAt: serverTimestamp(),
          lastMessageSenderId: currentUid,
        });
      }

      Alert.alert("Success", "Message forwarded successfully.");
      router.back();
    } catch (error) {
      console.log("Forward error:", error);
      Alert.alert("Error", "Could not forward message.");
    } finally {
      setSending(false);
    }
  };

  const renderChat = ({ item }: { item: ChatItem }) => {
    const selected = selectedChatIds.includes(item.id);
    const displayName = item.isGroup
      ? item.groupName || "Group"
      : item.otherUserName;
    const subtitle = item.isGroup ? "Group chat" : item.otherUserEmail;
    const avatarUri =
      !item.isGroup && item.otherUserPhotoBase64
        ? `data:image/jpeg;base64,${item.otherUserPhotoBase64}`
        : null;

    return (
      <Pressable
        style={[styles.chatRow, { backgroundColor: theme.card }]}
        onPress={() => toggleSelectChat(item.id)}
      >
        {avatarUri ? (
          <Image source={{ uri: avatarUri }} style={styles.avatarImage} />
        ) : (
          <View
            style={[
              styles.avatar,
              { backgroundColor: item.isGroup ? "#0F766E" : theme.primary },
            ]}
          >
            <Text style={styles.avatarText}>
              {displayName.charAt(0).toUpperCase()}
            </Text>
          </View>
        )}

        <View style={styles.chatInfo}>
          <Text
            style={[styles.chatName, { color: theme.text }]}
            numberOfLines={1}
          >
            {displayName}
          </Text>
          <Text
            style={[styles.chatSubtext, { color: theme.subtext }]}
            numberOfLines={1}
          >
            {subtitle}
          </Text>
        </View>

        <View
          style={[
            styles.checkCircle,
            {
              borderColor: theme.border,
              backgroundColor: selected ? theme.primary : "transparent",
            },
          ]}
        >
          {selected ? <Text style={styles.checkText}>✓</Text> : null}
        </View>
      </Pressable>
    );
  };

  if (loading) {
    return (
      <View style={[styles.loadingWrap, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View
        style={[
          styles.header,
          {
            borderColor: theme.border,
            backgroundColor: theme.card,
          },
        ]}
      >
        <Pressable onPress={() => router.back()}>
          <Text style={[styles.backText, { color: theme.primary }]}>Back</Text>
        </Pressable>
      </View>

      <View style={[styles.previewCard, { backgroundColor: theme.card }]}>
        <Text style={[styles.previewLabel, { color: theme.primary }]}>
          Forwarding
        </Text>
        <Text
          style={[styles.previewText, { color: theme.text }]}
          numberOfLines={2}
        >
          {getForwardPreview()}
        </Text>
      </View>

      <View style={styles.searchWrap}>
        <TextInput
          placeholder="Search chats"
          placeholderTextColor={theme.subtext}
          value={search}
          onChangeText={setSearch}
          style={[
            styles.searchInput,
            {
              borderColor: theme.border,
              backgroundColor: theme.input,
              color: theme.text,
            },
          ]}
          autoCapitalize="none"
        />
      </View>

      <Text style={[styles.selectedText, { color: theme.primary }]}>
        Selected: {selectedChatIds.length}
      </Text>

      <FlatList
        data={filteredChats}
        keyExtractor={(item) => item.id}
        renderItem={renderChat}
        ItemSeparatorComponent={() => (
          <View style={[styles.separator, { backgroundColor: theme.border }]} />
        )}
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <Text style={[styles.emptyText, { color: theme.subtext }]}>
              {search.trim() ? "No matching chats" : "No chats available"}
            </Text>
          </View>
        }
        contentContainerStyle={{ paddingBottom: 24 }}
      />

      <View
        style={[
          styles.footer,
          {
            borderColor: theme.border,
            backgroundColor: theme.card,
          },
        ]}
      >
        <Pressable
          style={[
            styles.forwardButton,
            {
              backgroundColor: theme.primary,
              opacity: sending ? 0.7 : 1,
            },
          ]}
          onPress={handleForward}
          disabled={sending}
        >
          <Text style={styles.forwardButtonText}>
            {sending ? "Forwarding..." : "Forward Selected"}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  loadingWrap: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  container: {
    flex: 1,
  },
  header: {
    paddingTop: 18,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  backText: {
    fontSize: 16,
    fontWeight: "600",
  },
  previewCard: {
    marginHorizontal: 16,
    marginTop: 16,
    marginBottom: 12,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  previewLabel: {
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 6,
  },
  previewText: {
    fontSize: 15,
    lineHeight: 20,
  },
  searchWrap: {
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  searchInput: {
    height: 46,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  selectedText: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    fontSize: 14,
    fontWeight: "700",
  },
  chatRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  avatarImage: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "#E5E7EB",
    marginRight: 12,
  },
  avatarText: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 18,
  },
  chatInfo: {
    flex: 1,
    minWidth: 0,
  },
  chatName: {
    fontSize: 16,
    fontWeight: "600",
  },
  chatSubtext: {
    fontSize: 13,
    marginTop: 2,
  },
  checkCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
    marginLeft: 8,
  },
  checkText: {
    color: "#fff",
    fontWeight: "700",
  },
  separator: {
    height: 1,
    marginLeft: 74,
  },
  emptyWrap: {
    paddingTop: 50,
    alignItems: "center",
  },
  emptyText: {
    fontSize: 15,
  },
  footer: {
    padding: 16,
    borderTopWidth: 1,
  },
  forwardButton: {
    paddingVertical: 15,
    borderRadius: 14,
  },
  forwardButtonText: {
    color: "#fff",
    textAlign: "center",
    fontWeight: "700",
    fontSize: 15,
  },
});
