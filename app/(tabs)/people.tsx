import { router } from "expo-router";
import { collection, getDocs } from "firebase/firestore";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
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

type UserItem = {
  id: string;
  fullName: string;
  email: string;
  photoBase64?: string | null;
};

export default function PeopleScreen() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();

  const [users, setUsers] = useState<UserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");

  const currentUid = auth.currentUser?.uid;

  const loadUsers = useCallback(async () => {
    if (!currentUid) {
      setUsers([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      const usersSnapshot = await getDocs(collection(db, "users"));
      const loadedUsers: UserItem[] = [];

      usersSnapshot.forEach((docSnap) => {
        const data = docSnap.data();

        if (docSnap.id === currentUid) return;

        loadedUsers.push({
          id: docSnap.id,
          fullName: data.fullName || "User",
          email: data.email || "",
          photoBase64: data.photoBase64 || null,
        });
      });

      loadedUsers.sort((a, b) => a.fullName.localeCompare(b.fullName));
      setUsers(loadedUsers);
    } catch (error) {
      console.log("Error loading users:", error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [currentUid]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadUsers();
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

  const openChat = (userId: string) => {
    if (!currentUid) return;

    const chatId = [currentUid, userId].sort().join("_");
    router.push(`/chat/${chatId}`);
  };

  const renderUser = ({ item }: { item: UserItem }) => {
    const avatarUri = item.photoBase64
      ? `data:image/jpeg;base64,${item.photoBase64}`
      : null;

    return (
      <Pressable
        style={[styles.userRow, { backgroundColor: theme.card }]}
        onPress={() => openChat(item.id)}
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
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.text }]}>People</Text>
      </View>

      <View style={styles.searchWrap}>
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

      <FlatList
        data={filteredUsers}
        keyExtractor={(item) => item.id}
        renderItem={renderUser}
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
          <View style={styles.emptyWrap}>
            <Text style={[styles.emptyText, { color: theme.text }]}>
              {search.trim() ? "No matching people" : "No people found"}
            </Text>
            <Text style={[styles.emptySubtext, { color: theme.subtext }]}>
              {search.trim()
                ? "Try another name or email"
                : "Users will appear here after they sign up"}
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
  header: {
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  title: {
    fontSize: 28,
    fontWeight: "700",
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
  userRow: {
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
  userInfo: {
    flex: 1,
    minWidth: 0,
  },
  userName: {
    fontSize: 17,
    fontWeight: "600",
  },
  userEmail: {
    fontSize: 14,
    marginTop: 3,
  },
  separator: {
    height: 1,
    marginLeft: 80,
  },
  emptyWrap: {
    paddingTop: 80,
    alignItems: "center",
    paddingHorizontal: 24,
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
});
