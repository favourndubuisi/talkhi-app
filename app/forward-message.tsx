import { router, useLocalSearchParams } from "expo-router";
import {
  addDoc,
  collection,
  doc,
  getDocs,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { useEffect, useMemo, useState } from "react";
import {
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
import { auth, db } from "../lib/firebase";

type UserItem = {
  id: string;
  fullName: string;
  email: string;
  photoBase64?: string | null;
};

type GroupItem = {
  id: string;
  name: string;
};

export default function ForwardScreen() {
  const { text, imageBase64, audioBase64, audioMime, type } =
    useLocalSearchParams<{
      text?: string;
      imageBase64?: string;
      audioBase64?: string;
      audioMime?: string;
      type?: string;
    }>();

  const [users, setUsers] = useState<UserItem[]>([]);
  const [groups, setGroups] = useState<GroupItem[]>([]);
  const [search, setSearch] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const currentUid = auth.currentUser?.uid;

  const loadTargets = async () => {
    if (!currentUid) {
      setRefreshing(false);
      return;
    }

    try {
      const usersSnapshot = await getDocs(collection(db, "users"));
      const chatsSnapshot = await getDocs(collection(db, "chats"));

      const userList: UserItem[] = [];
      const groupList: GroupItem[] = [];

      usersSnapshot.forEach((docSnap) => {
        const data = docSnap.data();

        if (docSnap.id !== currentUid) {
          userList.push({
            id: docSnap.id,
            fullName: data.fullName || "User",
            email: data.email || "",
            photoBase64: data.photoBase64 || null,
          });
        }
      });

      chatsSnapshot.forEach((docSnap) => {
        const data = docSnap.data();

        if (
          data.isGroup === true &&
          Array.isArray(data.members) &&
          data.members.includes(currentUid)
        ) {
          groupList.push({
            id: docSnap.id,
            name: data.groupName || "Group",
          });
        }
      });

      setUsers(userList);
      setGroups(groupList);
    } catch (error) {
      console.log("Error loading forward targets:", error);
      Alert.alert("Error", "Could not load chats.");
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadTargets();
  }, [currentUid]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadTargets();
  };

  const getForwardPreviewText = () => {
    if (type === "image") return "📷 Photo";
    if (type === "voice") return "🎤 Voice message";
    return text || "";
  };

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();

    if (!q) return users;

    return users.filter((user) => {
      return (
        user.fullName.toLowerCase().includes(q) ||
        user.email.toLowerCase().includes(q)
      );
    });
  }, [users, search]);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();

    if (!q) return groups;

    return groups.filter((group) => group.name.toLowerCase().includes(q));
  }, [groups, search]);

  const forwardToUser = async (user: UserItem) => {
    if (!currentUid) return;

    try {
      const chatId = [currentUid, user.id].sort().join("_");

      await setDoc(
        doc(db, "chats", chatId),
        {
          id: chatId,
          members: [currentUid, user.id],
          isGroup: false,
          lastMessage: getForwardPreviewText(),
          lastMessageAt: serverTimestamp(),
          lastMessageSenderId: currentUid,
        },
        { merge: true },
      );

      await addDoc(collection(db, "chats", chatId, "messages"), {
        type: type || "text",
        text: type === "text" ? text || "" : null,
        imageBase64: type === "image" ? imageBase64 || null : null,
        audioBase64: type === "voice" ? audioBase64 || null : null,
        audioMime: type === "voice" ? audioMime || "audio/mp4" : null,
        senderId: currentUid,
        seen: false,
        createdAt: serverTimestamp(),
        forwarded: true,
      });

      router.replace(`/chat/${chatId}`);
    } catch (error) {
      console.log("Error forwarding to user:", error);
      Alert.alert("Forward failed", "Could not forward message.");
    }
  };

  const forwardToGroup = async (group: GroupItem) => {
    if (!currentUid) return;

    try {
      await setDoc(
        doc(db, "chats", group.id),
        {
          lastMessage: getForwardPreviewText(),
          lastMessageAt: serverTimestamp(),
          lastMessageSenderId: currentUid,
        },
        { merge: true },
      );

      await addDoc(collection(db, "chats", group.id, "messages"), {
        type: type || "text",
        text: type === "text" ? text || "" : null,
        imageBase64: type === "image" ? imageBase64 || null : null,
        audioBase64: type === "voice" ? audioBase64 || null : null,
        audioMime: type === "voice" ? audioMime || "audio/mp4" : null,
        senderId: currentUid,
        seen: false,
        createdAt: serverTimestamp(),
        forwarded: true,
      });

      router.replace(`/chat/${group.id}`);
    } catch (error) {
      console.log("Error forwarding to group:", error);
      Alert.alert("Forward failed", "Could not forward message.");
    }
  };

  const renderUser = ({ item }: { item: UserItem }) => {
    const avatarUri = item.photoBase64
      ? `data:image/jpeg;base64,${item.photoBase64}`
      : null;

    return (
      <Pressable style={styles.row} onPress={() => forwardToUser(item)}>
        {avatarUri ? (
          <Image source={{ uri: avatarUri }} style={styles.avatarImage} />
        ) : (
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>
              {item.fullName.charAt(0).toUpperCase()}
            </Text>
          </View>
        )}

        <View style={styles.info}>
          <Text style={styles.name} numberOfLines={1}>
            {item.fullName}
          </Text>
          <Text style={styles.subtext} numberOfLines={1}>
            {item.email}
          </Text>
        </View>
      </Pressable>
    );
  };

  const renderGroup = ({ item }: { item: GroupItem }) => {
    return (
      <Pressable style={styles.row} onPress={() => forwardToGroup(item)}>
        <View style={[styles.avatar, styles.groupAvatar]}>
          <Text style={styles.avatarText}>
            {item.name.charAt(0).toUpperCase()}
          </Text>
        </View>

        <View style={styles.info}>
          <Text style={styles.name} numberOfLines={1}>
            {item.name}
          </Text>
          <Text style={styles.subtext} numberOfLines={1}>
            Group chat
          </Text>
        </View>
      </Pressable>
    );
  };

  const showEmpty = filteredGroups.length === 0 && filteredUsers.length === 0;

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Forward Message</Text>

      <View style={styles.previewBox}>
        <Text style={styles.previewLabel}>Message to forward</Text>
        <Text style={styles.previewText} numberOfLines={2}>
          {getForwardPreviewText() || "No message selected"}
        </Text>
      </View>

      <View style={styles.searchWrap}>
        <TextInput
          placeholder="Search chats or people"
          value={search}
          onChangeText={setSearch}
          style={styles.searchInput}
          autoCapitalize="none"
        />
      </View>

      <FlatList
        data={filteredGroups}
        keyExtractor={(item) => `group-${item.id}`}
        renderItem={renderGroup}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={["#128C7E"]}
            tintColor="#128C7E"
          />
        }
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListHeaderComponent={
          <>
            {filteredGroups.length > 0 && (
              <Text style={styles.sectionTitle}>Groups</Text>
            )}

            {filteredUsers.length > 0 && (
              <>
                <Text style={styles.sectionTitle}>People</Text>
                <FlatList
                  data={filteredUsers}
                  keyExtractor={(item) => `user-${item.id}`}
                  renderItem={renderUser}
                  scrollEnabled={false}
                  ItemSeparatorComponent={() => (
                    <View style={styles.separator} />
                  )}
                />
              </>
            )}
          </>
        }
        ListEmptyComponent={
          showEmpty ? (
            <View style={styles.emptyWrap}>
              <Text style={styles.emptyText}>
                {search.trim() ? "No matching chats found" : "No chats found"}
              </Text>
            </View>
          ) : null
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#fff",
    paddingTop: 20,
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
    paddingHorizontal: 16,
    marginBottom: 14,
    color: "#111827",
  },
  previewBox: {
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#F9FAFB",
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  previewLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#128C7E",
    marginBottom: 4,
  },
  previewText: {
    fontSize: 14,
    color: "#374151",
  },
  searchWrap: {
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  searchInput: {
    height: 46,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 14,
    paddingHorizontal: 14,
    fontSize: 15,
    backgroundColor: "#F9FAFB",
    color: "#111827",
  },
  sectionTitle: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 8,
    fontSize: 13,
    fontWeight: "700",
    color: "#128C7E",
    backgroundColor: "#fff",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: "#fff",
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#128C7E",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  groupAvatar: {
    backgroundColor: "#0F766E",
  },
  avatarImage: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#E5E7EB",
    marginRight: 12,
  },
  avatarText: {
    color: "#fff",
    fontWeight: "700",
  },
  info: {
    flex: 1,
    minWidth: 0,
  },
  name: {
    fontSize: 16,
    fontWeight: "600",
    color: "#111827",
  },
  subtext: {
    fontSize: 13,
    color: "#6B7280",
    marginTop: 2,
  },
  separator: {
    height: 1,
    backgroundColor: "#F3F4F6",
    marginLeft: 72,
  },
  emptyWrap: {
    paddingTop: 60,
    alignItems: "center",
  },
  emptyText: {
    fontSize: 15,
    color: "#6B7280",
  },
});
