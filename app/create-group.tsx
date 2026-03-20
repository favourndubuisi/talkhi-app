import { router } from "expo-router";
import {
  addDoc,
  collection,
  getDocs,
  serverTimestamp,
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
import { SafeAreaView } from "react-native-safe-area-context";
import { auth, db } from "../lib/firebase";
import { useAppTheme } from "../lib/theme";

type UserItem = {
  id: string;
  fullName: string;
  email: string;
  photoBase64?: string | null;
};

export default function CreateGroupScreen() {
  const theme = useAppTheme();
  const currentUid = auth.currentUser?.uid;

  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [search, setSearch] = useState("");
  const [users, setUsers] = useState<UserItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    const loadUsers = async () => {
      if (!currentUid) {
        setLoading(false);
        return;
      }

      try {
        const usersSnap = await getDocs(collection(db, "users"));
        const loadedUsers: UserItem[] = [];

        usersSnap.forEach((userSnap) => {
          if (userSnap.id === currentUid) return;

          const data = userSnap.data();

          loadedUsers.push({
            id: userSnap.id,
            fullName: data.fullName || "User",
            email: data.email || "",
            photoBase64: data.photoBase64 || null,
          });
        });

        loadedUsers.sort((a, b) => a.fullName.localeCompare(b.fullName));
        setUsers(loadedUsers);
      } catch (error) {
        console.log("Error loading users for group creation:", error);
        Alert.alert("Error", "Could not load users.");
      } finally {
        setLoading(false);
      }
    };

    loadUsers();
  }, [currentUid]);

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

  const toggleSelect = (userId: string) => {
    setSelectedIds((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId],
    );
  };

  const createGroup = async () => {
    if (!currentUid) return;

    const trimmedName = groupName.trim();

    if (!trimmedName) {
      Alert.alert("Error", "Enter a group name.");
      return;
    }

    if (selectedIds.length === 0) {
      Alert.alert("Error", "Select at least one member.");
      return;
    }

    try {
      setCreating(true);

      const members = [currentUid, ...selectedIds];

      const docRef = await addDoc(collection(db, "chats"), {
        isGroup: true,
        groupName: trimmedName,
        createdBy: currentUid,
        members,
        typingBy: null,
        lastMessage: "",
        lastMessageAt: serverTimestamp(),
        lastMessageSenderId: "",
        pinnedBy: {},
        mutedBy: {},
      });

      router.replace(`/chat/${docRef.id}`);
    } catch (error) {
      console.log("Create group error:", error);
      Alert.alert("Error", "Could not create group.");
    } finally {
      setCreating(false);
    }
  };

  const renderUser = ({ item }: { item: UserItem }) => {
    const selected = selectedIds.includes(item.id);
    const avatarUri = item.photoBase64
      ? `data:image/jpeg;base64,${item.photoBase64}`
      : null;

    return (
      <Pressable
        style={[styles.userRow, { backgroundColor: theme.card }]}
        onPress={() => toggleSelect(item.id)}
      >
        {avatarUri ? (
          <Image source={{ uri: avatarUri }} style={styles.avatarImage} />
        ) : (
          <View style={[styles.avatar, { backgroundColor: theme.primary }]}>
            <Text style={styles.avatarText}>
              {item.fullName.charAt(0).toUpperCase()}
            </Text>
          </View>
        )}

        <View style={styles.userInfo}>
          <Text
            style={[styles.userName, { color: theme.text }]}
            numberOfLines={1}
          >
            {item.fullName}
          </Text>
          <Text
            style={[styles.userEmail, { color: theme.subtext }]}
            numberOfLines={1}
          >
            {item.email}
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
      <SafeAreaView
        style={[styles.loadingWrap, { backgroundColor: theme.background }]}
        edges={["top", "bottom", "left", "right"]}
      >
        <ActivityIndicator size="large" color={theme.primary} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: theme.background }]}
      edges={["top", "bottom", "left", "right"]}
    >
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
            <Text style={[styles.backText, { color: theme.primary }]}>
              Back
            </Text>
          </Pressable>
        </View>

        <Text style={[styles.title, { color: theme.text }]}>Create Group</Text>

        <View style={styles.formWrap}>
          <TextInput
            placeholder="Group name"
            placeholderTextColor={theme.subtext}
            value={groupName}
            onChangeText={setGroupName}
            style={[
              styles.groupNameInput,
              {
                borderColor: theme.border,
                backgroundColor: theme.input,
                color: theme.text,
              },
            ]}
          />

          <TextInput
            placeholder="Search people"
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
          Selected: {selectedIds.length}
        </Text>

        <FlatList
          data={filteredUsers}
          keyExtractor={(item) => item.id}
          renderItem={renderUser}
          ItemSeparatorComponent={() => (
            <View
              style={[styles.separator, { backgroundColor: theme.border }]}
            />
          )}
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <Text style={[styles.emptyText, { color: theme.subtext }]}>
                {search.trim()
                  ? "No matching users found"
                  : "No users available"}
              </Text>
            </View>
          }
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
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
              styles.createButton,
              {
                backgroundColor: theme.primary,
                opacity: creating ? 0.7 : 1,
              },
            ]}
            onPress={createGroup}
            disabled={creating}
          >
            <Text style={styles.createButtonText}>
              {creating ? "Creating..." : "Create Group"}
            </Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  loadingWrap: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  backText: {
    fontSize: 16,
    fontWeight: "600",
  },
  title: {
    fontSize: 26,
    fontWeight: "700",
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 12,
  },
  formWrap: {
    paddingHorizontal: 16,
  },
  groupNameInput: {
    height: 48,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    fontSize: 15,
    marginBottom: 12,
  },
  searchInput: {
    height: 46,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    fontSize: 15,
    marginBottom: 12,
  },
  selectedText: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    fontSize: 14,
    fontWeight: "700",
  },
  listContent: {
    paddingBottom: 24,
  },
  userRow: {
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
  userInfo: {
    flex: 1,
    minWidth: 0,
  },
  userName: {
    fontSize: 16,
    fontWeight: "600",
  },
  userEmail: {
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
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
    borderTopWidth: 1,
  },
  createButton: {
    paddingVertical: 15,
    borderRadius: 14,
  },
  createButtonText: {
    color: "#fff",
    textAlign: "center",
    fontWeight: "700",
    fontSize: 15,
  },
});
