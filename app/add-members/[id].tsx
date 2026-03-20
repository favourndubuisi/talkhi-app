import { router, useLocalSearchParams } from "expo-router";
import {
    collection,
    doc,
    getDoc,
    getDocs,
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
import { db } from "../../lib/firebase";
import { useAppTheme } from "../../lib/theme";

type UserItem = {
  id: string;
  fullName: string;
  email: string;
  photoBase64?: string | null;
};

type ChatDoc = {
  groupName?: string;
  members?: string[];
  isGroup?: boolean;
};

type UserDoc = {
  fullName?: string;
  email?: string;
  photoBase64?: string | null;
};

export default function AddMembersScreen() {
  const theme = useAppTheme();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [groupName, setGroupName] = useState("Group");
  const [existingMemberIds, setExistingMemberIds] = useState<string[]>([]);
  const [users, setUsers] = useState<UserItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");

  const loadData = async () => {
    if (!id) return;

    try {
      setLoading(true);

      const chatSnap = await getDoc(doc(db, "chats", id));

      if (!chatSnap.exists()) {
        Alert.alert("Error", "Group not found.");
        router.back();
        return;
      }

      const chatData = chatSnap.data() as ChatDoc;
      const currentMembers = Array.isArray(chatData.members)
        ? chatData.members
        : [];

      setGroupName(chatData.groupName || "Group");
      setExistingMemberIds(currentMembers);

      const usersSnap = await getDocs(collection(db, "users"));
      const availableUsers: UserItem[] = [];

      usersSnap.forEach((userSnap) => {
        if (currentMembers.includes(userSnap.id)) return;

        const userData = userSnap.data() as UserDoc;

        availableUsers.push({
          id: userSnap.id,
          fullName: userData.fullName || "User",
          email: userData.email || "",
          photoBase64: userData.photoBase64 || null,
        });
      });

      setUsers(availableUsers);
    } catch (error) {
      console.log("Error loading add members data:", error);
      Alert.alert("Error", "Could not load users.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [id]);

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

  const addMembers = async () => {
    if (!id) return;

    if (selectedIds.length === 0) {
      Alert.alert("Error", "Select at least one person.");
      return;
    }

    try {
      setSaving(true);

      const updatedMembers = [...existingMemberIds, ...selectedIds];

      await updateDoc(doc(db, "chats", id), {
        members: updatedMembers,
      });

      Alert.alert("Success", "Members added successfully.");
      router.back();
    } catch (error) {
      console.log("Add members error:", error);
      Alert.alert("Error", "Could not add members.");
    } finally {
      setSaving(false);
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

      <Text style={[styles.title, { color: theme.text }]}>Add Members</Text>
      <Text
        style={[styles.subtitle, { color: theme.subtext }]}
        numberOfLines={1}
      >
        {groupName}
      </Text>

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

      <Text style={[styles.selectedText, { color: theme.primary }]}>
        Selected: {selectedIds.length}
      </Text>

      <FlatList
        data={filteredUsers}
        keyExtractor={(item) => item.id}
        renderItem={renderUser}
        ItemSeparatorComponent={() => (
          <View style={[styles.separator, { backgroundColor: theme.border }]} />
        )}
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <Text style={[styles.emptyText, { color: theme.subtext }]}>
              {search.trim()
                ? "No matching users found"
                : "No more users to add"}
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
            styles.addButton,
            {
              backgroundColor: theme.primary,
              opacity: saving ? 0.7 : 1,
            },
          ]}
          onPress={addMembers}
          disabled={saving}
        >
          <Text style={styles.addButtonText}>
            {saving ? "Adding..." : "Add Selected Members"}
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
  title: {
    fontSize: 26,
    fontWeight: "700",
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  subtitle: {
    fontSize: 14,
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 12,
  },
  searchInput: {
    marginHorizontal: 16,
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
    padding: 16,
    borderTopWidth: 1,
  },
  addButton: {
    paddingVertical: 15,
    borderRadius: 14,
  },
  addButtonText: {
    color: "#fff",
    textAlign: "center",
    fontWeight: "700",
    fontSize: 15,
  },
});
