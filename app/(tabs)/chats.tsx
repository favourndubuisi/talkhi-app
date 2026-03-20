import { useActionSheet } from "@expo/react-native-action-sheet";
import { router } from "expo-router";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
} from "firebase/firestore";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { auth, db } from "../../lib/firebase";
import { useAppTheme } from "../../lib/theme";

type PinnedByMap = Record<string, boolean>;

type ChatItem = {
  id: string;
  members: string[];
  lastMessage: string;
  lastMessageAt: {
    seconds?: number;
    nanoseconds?: number;
  } | null;
  lastMessageSenderId: string;
  otherUserName: string;
  otherUserEmail: string;
  otherUserPhotoBase64?: string | null;
  unreadCount: number;
  isGroup?: boolean;
  groupName?: string;
  pinnedBy?: PinnedByMap;
};

export default function ChatsScreen() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { showActionSheetWithOptions } = useActionSheet();

  const [chats, setChats] = useState<ChatItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");

  const currentUid = auth.currentUser?.uid;

  const loadChats = useCallback(async () => {
    if (!currentUid) {
      setChats([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      const chatsRef = collection(db, "chats");
      const chatsQuery = query(chatsRef, orderBy("lastMessageAt", "desc"));
      const chatsSnapshot = await getDocs(chatsQuery);

      const loadedChats: ChatItem[] = [];

      for (const chatDoc of chatsSnapshot.docs) {
        const data = chatDoc.data();

        if (!data.members || !Array.isArray(data.members)) continue;
        if (!data.members.includes(currentUid)) continue;

        const isGroup = !!data.isGroup;

        let otherUserName = "";
        let otherUserEmail = "";
        let otherUserPhotoBase64: string | null = null;

        if (!isGroup) {
          const otherUserId = data.members.find(
            (memberId: string) => memberId !== currentUid,
          );

          if (!otherUserId) continue;

          const userRef = doc(db, "users", otherUserId);
          const userSnap = await getDoc(userRef);
          const otherUserData = userSnap.exists() ? userSnap.data() : null;

          otherUserName = otherUserData?.fullName || "Unknown User";
          otherUserEmail = otherUserData?.email || "";
          otherUserPhotoBase64 = otherUserData?.photoBase64 || null;
        }

        const messagesRef = collection(db, "chats", chatDoc.id, "messages");
        const messagesSnapshot = await getDocs(messagesRef);

        let unreadCount = 0;

        messagesSnapshot.forEach((messageDoc) => {
          const messageData = messageDoc.data();

          if (
            messageData.senderId !== currentUid &&
            messageData.seen !== true
          ) {
            unreadCount += 1;
          }
        });

        loadedChats.push({
          id: chatDoc.id,
          members: Array.isArray(data.members) ? data.members : [],
          lastMessage: data.lastMessage || "",
          lastMessageAt: data.lastMessageAt || null,
          lastMessageSenderId: data.lastMessageSenderId || "",
          otherUserName,
          otherUserEmail,
          otherUserPhotoBase64,
          unreadCount,
          isGroup,
          groupName: data.groupName || "",
          pinnedBy: data.pinnedBy || {},
        });
      }

      setChats(loadedChats);
    } catch (error) {
      console.log("Error loading chats:", error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [currentUid]);

  useEffect(() => {
    loadChats();

    const chatsRef = collection(db, "chats");
    const chatsQuery = query(chatsRef, orderBy("lastMessageAt", "desc"));

    const unsubscribe = onSnapshot(
      chatsQuery,
      () => {
        loadChats();
      },
      (error) => {
        console.log("Error listening to chats:", error);
        setLoading(false);
        setRefreshing(false);
      },
    );

    return unsubscribe;
  }, [loadChats]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadChats();
  };

  const sortedChats = useMemo(() => {
    return [...chats].sort((a, b) => {
      const aPinned = !!(currentUid && a.pinnedBy?.[currentUid]);
      const bPinned = !!(currentUid && b.pinnedBy?.[currentUid]);

      if (aPinned !== bPinned) {
        return aPinned ? -1 : 1;
      }

      const aTime = a.lastMessageAt?.seconds || 0;
      const bTime = b.lastMessageAt?.seconds || 0;

      return bTime - aTime;
    });
  }, [chats, currentUid]);

  const filteredChats = useMemo(() => {
    const searchText = search.trim().toLowerCase();

    if (!searchText) return sortedChats;

    return sortedChats.filter((item) => {
      return (
        (item.isGroup ? item.groupName || "" : item.otherUserName)
          .toLowerCase()
          .includes(searchText) ||
        item.otherUserEmail.toLowerCase().includes(searchText) ||
        item.lastMessage.toLowerCase().includes(searchText)
      );
    });
  }, [sortedChats, search]);

  const formatChatTime = (
    timestamp?: { seconds?: number; nanoseconds?: number } | null,
  ) => {
    if (!timestamp?.seconds) return "";

    const date = new Date(timestamp.seconds * 1000);
    const now = new Date();

    const isToday =
      date.getDate() === now.getDate() &&
      date.getMonth() === now.getMonth() &&
      date.getFullYear() === now.getFullYear();

    if (isToday) {
      let hours = date.getHours();
      const minutes = date.getMinutes();
      const ampm = hours >= 12 ? "PM" : "AM";

      hours = hours % 12 || 12;

      return `${hours}:${minutes.toString().padStart(2, "0")} ${ampm}`;
    }

    return `${date.getDate()}/${date.getMonth() + 1}/${date
      .getFullYear()
      .toString()
      .slice(-2)}`;
  };

  const getLastMessagePreview = (item: ChatItem) => {
    if (!currentUid) return item.lastMessage || "No messages yet";

    if (!item.lastMessage) return "No messages yet";

    if (item.lastMessage === "📷 Photo") {
      return item.lastMessageSenderId === currentUid
        ? "You: 📷 Photo"
        : "📷 Photo";
    }

    if (item.lastMessage === "🎤 Voice message") {
      return item.lastMessageSenderId === currentUid
        ? "You: 🎤 Voice message"
        : "🎤 Voice message";
    }

    if (item.lastMessage === "This message was deleted") {
      return item.lastMessage;
    }

    if (item.lastMessageSenderId === currentUid) {
      return `You: ${item.lastMessage}`;
    }

    return item.lastMessage;
  };

  const openChat = (chatId: string) => {
    router.push(`/chat/${chatId}`);
  };

  const deleteChat = async (chatId: string) => {
    try {
      const messagesRef = collection(db, "chats", chatId, "messages");
      const messagesSnapshot = await getDocs(messagesRef);

      for (const messageDoc of messagesSnapshot.docs) {
        await deleteDoc(doc(db, "chats", chatId, "messages", messageDoc.id));
      }

      await deleteDoc(doc(db, "chats", chatId));
      await loadChats();
    } catch (error) {
      console.log("Error deleting chat:", error);
      Alert.alert("Delete failed", "Could not delete chat.");
    }
  };

  const togglePinChat = async (item: ChatItem) => {
    if (!currentUid) return;

    try {
      const nextPinnedBy = { ...(item.pinnedBy || {}) };

      if (nextPinnedBy[currentUid]) {
        delete nextPinnedBy[currentUid];
      } else {
        nextPinnedBy[currentUid] = true;
      }

      await updateDoc(doc(db, "chats", item.id), {
        pinnedBy: nextPinnedBy,
      });

      await loadChats();
    } catch (error) {
      console.log("Pin toggle error:", error);
      Alert.alert("Error", "Could not update pin state.");
    }
  };

  const openChatOptions = (item: ChatItem) => {
    const isPinned = !!(currentUid && item.pinnedBy?.[currentUid]);

    const options = [
      isPinned ? "Unpin Chat" : "Pin Chat",
      "Delete Chat",
      "Cancel",
    ];
    const cancelButtonIndex = 2;
    const destructiveButtonIndex = 1;

    showActionSheetWithOptions(
      {
        options,
        cancelButtonIndex,
        destructiveButtonIndex,
      },
      (selectedIndex?: number) => {
        if (selectedIndex === 0) {
          togglePinChat(item);
          return;
        }

        if (selectedIndex === 1) {
          deleteChat(item.id);
        }
      },
    );
  };

  const renderChatItem = ({ item }: { item: ChatItem }) => {
    const displayName = item.isGroup
      ? item.groupName || "Group"
      : item.otherUserName;
    const initial = displayName.charAt(0).toUpperCase() || "?";
    const avatarUri =
      !item.isGroup && item.otherUserPhotoBase64
        ? `data:image/jpeg;base64,${item.otherUserPhotoBase64}`
        : null;
    const isPinned = !!(currentUid && item.pinnedBy?.[currentUid]);

    return (
      <Pressable
        style={[
          styles.chatItem,
          {
            backgroundColor: theme.card,
          },
        ]}
        onPress={() => openChat(item.id)}
        onLongPress={() => openChatOptions(item)}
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
            <Text style={styles.avatarText}>{initial}</Text>
          </View>
        )}

        <View style={styles.chatContent}>
          <View style={styles.topRow}>
            <View style={styles.nameRow}>
              <Text
                style={[styles.name, { color: theme.text }]}
                numberOfLines={1}
              >
                {displayName}
              </Text>

              {isPinned ? <Text style={styles.pinIcon}>📌</Text> : null}
            </View>

            <Text style={[styles.time, { color: theme.subtext }]}>
              {formatChatTime(item.lastMessageAt)}
            </Text>
          </View>

          <View style={styles.bottomRow}>
            <Text
              style={[
                styles.message,
                { color: theme.subtext },
                item.unreadCount > 0 && {
                  color: theme.text,
                  fontWeight: "600",
                },
              ]}
              numberOfLines={1}
            >
              {getLastMessagePreview(item)}
            </Text>

            {item.unreadCount > 0 && (
              <View
                style={[
                  styles.badge,
                  {
                    backgroundColor: theme.badge,
                  },
                ]}
              >
                <Text style={styles.badgeText}>
                  {item.unreadCount > 99 ? "99+" : item.unreadCount}
                </Text>
              </View>
            )}
          </View>
        </View>
      </Pressable>
    );
  };

  if (loading) {
    return (
      <View
        style={[styles.loadingContainer, { backgroundColor: theme.background }]}
      >
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.background,
          paddingTop: insets.top,
        },
      ]}
    >
      <View style={styles.titleRow}>
        <Text style={[styles.title, { color: theme.text }]}>Chats</Text>

        <Pressable
          style={[styles.groupButton, { backgroundColor: theme.primary }]}
          onPress={() => router.push("/create-group")}
        >
          <Text style={styles.groupButtonText}>New Group</Text>
        </Pressable>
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

      <FlatList
        data={filteredChats}
        keyExtractor={(item) => item.id}
        renderItem={renderChatItem}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingBottom: Math.max(insets.bottom, 16) + 80,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[theme.primary]}
            tintColor={theme.primary}
          />
        }
        ItemSeparatorComponent={() => (
          <View style={[styles.separator, { backgroundColor: theme.border }]} />
        )}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={[styles.emptyText, { color: theme.text }]}>
              {search.trim() ? "No matching chats" : "No conversations yet"}
            </Text>
            <Text style={[styles.emptySubtext, { color: theme.subtext }]}>
              {search.trim()
                ? "Try another name, email, or message"
                : "Start a chat from the People tab or create a group"}
            </Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  title: {
    fontSize: 28,
    fontWeight: "700",
  },
  groupButton: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
  },
  groupButtonText: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 13,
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
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  emptyContainer: {
    paddingHorizontal: 24,
    paddingTop: 80,
    alignItems: "center",
  },
  emptyText: {
    fontSize: 20,
    fontWeight: "600",
    marginBottom: 8,
    textAlign: "center",
  },
  emptySubtext: {
    fontSize: 14,
    textAlign: "center",
  },
  chatItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  avatarImage: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "#E5E7EB",
    marginRight: 12,
  },
  avatarText: {
    color: "#fff",
    fontSize: 20,
    fontWeight: "700",
  },
  chatContent: {
    flex: 1,
    minWidth: 0,
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    minWidth: 0,
    marginRight: 8,
  },
  bottomRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  name: {
    flex: 1,
    fontSize: 17,
    fontWeight: "600",
  },
  pinIcon: {
    marginLeft: 6,
    fontSize: 14,
  },
  time: {
    fontSize: 12,
  },
  message: {
    flex: 1,
    fontSize: 14,
    marginRight: 10,
  },
  badge: {
    minWidth: 24,
    height: 24,
    paddingHorizontal: 7,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  badgeText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "700",
  },
  separator: {
    height: 1,
    marginLeft: 80,
  },
});
