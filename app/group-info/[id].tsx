import { router, useLocalSearchParams } from "expo-router";
import {
    collection,
    doc,
    getDoc,
    getDocs,
    updateDoc,
    writeBatch,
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
import { auth, db } from "../../lib/firebase";
import { useAppTheme } from "../../lib/theme";

type MemberItem = {
  id: string;
  fullName: string;
  email: string;
  photoBase64?: string | null;
};

type ChatDoc = {
  groupName?: string;
  members?: string[];
  isGroup?: boolean;
  createdBy?: string;
};

type UserDoc = {
  fullName?: string;
  email?: string;
  photoBase64?: string | null;
};

export default function GroupInfoScreen() {
  const theme = useAppTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const currentUid = auth.currentUser?.uid;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [groupName, setGroupName] = useState("Group");
  const [members, setMembers] = useState<MemberItem[]>([]);
  const [createdBy, setCreatedBy] = useState<string | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState("");

  const isCreator = useMemo(() => {
    return !!currentUid && !!createdBy && currentUid === createdBy;
  }, [currentUid, createdBy]);

  const loadGroup = async () => {
    if (!id) return;

    try {
      setLoading(true);

      const chatSnap = await getDoc(doc(db, "chats", id));

      if (!chatSnap.exists()) {
        setLoading(false);
        return;
      }

      const chatData = chatSnap.data() as ChatDoc;

      const loadedGroupName = chatData.groupName || "Group";
      setGroupName(loadedGroupName);
      setNameInput(loadedGroupName);
      setCreatedBy(chatData.createdBy || null);

      const memberIds = Array.isArray(chatData.members) ? chatData.members : [];
      const memberList: MemberItem[] = [];

      for (const memberId of memberIds) {
        const userSnap = await getDoc(doc(db, "users", memberId));

        if (userSnap.exists()) {
          const userData = userSnap.data() as UserDoc;

          memberList.push({
            id: memberId,
            fullName: userData.fullName || "Member",
            email: userData.email || "",
            photoBase64: userData.photoBase64 || null,
          });
        }
      }

      setMembers(memberList);
    } catch (error) {
      console.log("Error loading group info:", error);
      Alert.alert("Error", "Could not load group info.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadGroup();
  }, [id]);

  const handleRenameGroup = async () => {
    if (!id || !isCreator) return;

    const nextName = nameInput.trim();

    if (!nextName) {
      Alert.alert("Error", "Group name cannot be empty.");
      return;
    }

    try {
      setSaving(true);

      await updateDoc(doc(db, "chats", id), {
        groupName: nextName,
      });

      setGroupName(nextName);
      setEditingName(false);
      Alert.alert("Success", "Group name updated.");
    } catch (error) {
      console.log("Rename group error:", error);
      Alert.alert("Error", "Could not rename group.");
    } finally {
      setSaving(false);
    }
  };

  const handleCancelRename = () => {
    setNameInput(groupName);
    setEditingName(false);
  };

  const removeMember = async (memberId: string, memberName: string) => {
    if (!id || !isCreator) return;

    const remainingMembers = members.filter((member) => member.id !== memberId);

    Alert.alert("Remove member", `Remove ${memberName} from this group?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          try {
            setSaving(true);

            if (remainingMembers.length === 0) {
              const messagesSnap = await getDocs(
                collection(db, "chats", id, "messages"),
              );
              const batch = writeBatch(db);

              messagesSnap.forEach((messageDoc) => {
                batch.delete(doc(db, "chats", id, "messages", messageDoc.id));
              });

              batch.delete(doc(db, "chats", id));
              await batch.commit();

              router.replace("/(tabs)/chats");
              return;
            }

            await updateDoc(doc(db, "chats", id), {
              members: remainingMembers.map((member) => member.id),
            });

            setMembers(remainingMembers);
            Alert.alert("Success", `${memberName} was removed.`);
          } catch (error) {
            console.log("Remove member error:", error);
            Alert.alert("Error", "Could not remove member.");
          } finally {
            setSaving(false);
          }
        },
      },
    ]);
  };

  const leaveGroup = async () => {
    if (!id || !currentUid) return;

    const me = members.find((member) => member.id === currentUid);
    const myName = me?.fullName || "You";
    const remainingMembers = members.filter(
      (member) => member.id !== currentUid,
    );

    Alert.alert("Leave group", `Are you sure you want to leave ${groupName}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Leave",
        style: "destructive",
        onPress: async () => {
          try {
            setSaving(true);

            if (remainingMembers.length === 0) {
              const messagesSnap = await getDocs(
                collection(db, "chats", id, "messages"),
              );
              const batch = writeBatch(db);

              messagesSnap.forEach((messageDoc) => {
                batch.delete(doc(db, "chats", id, "messages", messageDoc.id));
              });

              batch.delete(doc(db, "chats", id));
              await batch.commit();

              router.replace("/(tabs)/chats");
              return;
            }

            const updateData: Record<string, any> = {
              members: remainingMembers.map((member) => member.id),
            };

            if (createdBy === currentUid) {
              updateData.createdBy = remainingMembers[0].id;
            }

            await updateDoc(doc(db, "chats", id), updateData);

            Alert.alert("Left group", `${myName} left the group.`);
            router.replace("/(tabs)/chats");
          } catch (error) {
            console.log("Leave group error:", error);
            Alert.alert("Error", "Could not leave group.");
          } finally {
            setSaving(false);
          }
        },
      },
    ]);
  };

  const renderMember = ({ item }: { item: MemberItem }) => {
    const avatarUri = item.photoBase64
      ? `data:image/jpeg;base64,${item.photoBase64}`
      : null;

    const isMe = item.id === currentUid;
    const isGroupOwner = item.id === createdBy;
    const canRemove = isCreator && !isMe;

    return (
      <View style={[styles.memberRow, { backgroundColor: theme.card }]}>
        {avatarUri ? (
          <Image source={{ uri: avatarUri }} style={styles.avatarImage} />
        ) : (
          <View style={[styles.avatar, { backgroundColor: theme.primary }]}>
            <Text style={styles.avatarText}>
              {item.fullName.charAt(0).toUpperCase()}
            </Text>
          </View>
        )}

        <View style={styles.memberInfo}>
          <View style={styles.memberTopRow}>
            <Text
              style={[styles.memberName, { color: theme.text }]}
              numberOfLines={1}
            >
              {item.fullName}
            </Text>

            {isGroupOwner ? (
              <View
                style={[
                  styles.ownerBadge,
                  {
                    backgroundColor: theme.primarySoft,
                  },
                ]}
              >
                <Text style={[styles.ownerBadgeText, { color: theme.primary }]}>
                  Admin
                </Text>
              </View>
            ) : null}
          </View>

          <Text
            style={[styles.memberEmail, { color: theme.subtext }]}
            numberOfLines={1}
          >
            {isMe ? `${item.email} • You` : item.email}
          </Text>
        </View>

        {canRemove ? (
          <Pressable
            style={[
              styles.removeButton,
              {
                backgroundColor: theme.mode === "dark" ? "#3A1F1F" : "#FEE2E2",
              },
            ]}
            onPress={() => removeMember(item.id, item.fullName)}
            disabled={saving}
          >
            <Text style={[styles.removeButtonText, { color: theme.danger }]}>
              Remove
            </Text>
          </Pressable>
        ) : null}
      </View>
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

      <View style={[styles.groupCard, { backgroundColor: theme.card }]}>
        <View style={[styles.groupAvatar, { backgroundColor: "#0F766E" }]}>
          <Text style={styles.groupAvatarText}>
            {groupName.charAt(0).toUpperCase()}
          </Text>
        </View>

        {editingName ? (
          <>
            <TextInput
              value={nameInput}
              onChangeText={setNameInput}
              style={[
                styles.groupNameInput,
                {
                  borderColor: theme.border,
                  backgroundColor: theme.input,
                  color: theme.text,
                },
              ]}
              placeholder="Group name"
              placeholderTextColor={theme.subtext}
            />

            <View style={styles.nameActionRow}>
              <Pressable
                style={[
                  styles.smallButton,
                  {
                    backgroundColor: theme.cardSoft,
                  },
                ]}
                onPress={handleCancelRename}
                disabled={saving}
              >
                <Text
                  style={[
                    styles.cancelSmallButtonText,
                    { color: theme.subtext },
                  ]}
                >
                  Cancel
                </Text>
              </Pressable>

              <Pressable
                style={[
                  styles.smallButton,
                  {
                    backgroundColor: theme.primary,
                  },
                ]}
                onPress={handleRenameGroup}
                disabled={saving}
              >
                <Text style={styles.saveSmallButtonText}>
                  {saving ? "Saving..." : "Save"}
                </Text>
              </Pressable>
            </View>
          </>
        ) : (
          <>
            <Text style={[styles.groupName, { color: theme.text }]}>
              {groupName}
            </Text>
            <Text style={[styles.groupCount, { color: theme.subtext }]}>
              {members.length} member{members.length === 1 ? "" : "s"}
            </Text>

            <View style={styles.groupActionRow}>
              {isCreator ? (
                <Pressable
                  style={[
                    styles.renameButton,
                    { backgroundColor: theme.primary },
                  ]}
                  onPress={() => setEditingName(true)}
                  disabled={saving}
                >
                  <Text style={styles.renameButtonText}>Rename Group</Text>
                </Pressable>
              ) : null}

              <Pressable
                style={[
                  styles.addMembersButton,
                  {
                    backgroundColor: theme.primarySoft,
                  },
                ]}
                onPress={() => router.push(`/add-members/${id}`)}
                disabled={saving}
              >
                <Text
                  style={[
                    styles.addMembersButtonText,
                    { color: theme.primary },
                  ]}
                >
                  Add Members
                </Text>
              </Pressable>
            </View>
          </>
        )}
      </View>

      <Text
        style={[
          styles.sectionTitle,
          {
            color: theme.primary,
            backgroundColor: theme.cardSoft,
          },
        ]}
      >
        Members
      </Text>

      <FlatList
        data={members}
        keyExtractor={(item) => item.id}
        renderItem={renderMember}
        ItemSeparatorComponent={() => (
          <View style={[styles.separator, { backgroundColor: theme.border }]} />
        )}
        contentContainerStyle={{ paddingBottom: 20 }}
        ListFooterComponent={
          <View style={styles.footerActions}>
            <Pressable
              style={[styles.leaveButton, { backgroundColor: theme.danger }]}
              onPress={leaveGroup}
              disabled={saving}
            >
              <Text style={styles.leaveButtonText}>
                {saving ? "Please wait..." : "Leave Group"}
              </Text>
            </Pressable>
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
  loadingWrap: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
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
  groupCard: {
    alignItems: "center",
    paddingVertical: 24,
    paddingHorizontal: 16,
  },
  groupAvatar: {
    width: 84,
    height: 84,
    borderRadius: 42,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 12,
  },
  groupAvatarText: {
    color: "#fff",
    fontSize: 30,
    fontWeight: "700",
  },
  groupName: {
    fontSize: 24,
    fontWeight: "700",
    marginBottom: 4,
    textAlign: "center",
  },
  groupNameInput: {
    width: "100%",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    textAlign: "center",
    marginBottom: 12,
  },
  groupCount: {
    fontSize: 14,
    marginBottom: 10,
  },
  groupActionRow: {
    flexDirection: "row",
    gap: 10,
    flexWrap: "wrap",
    justifyContent: "center",
  },
  renameButton: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
  },
  renameButtonText: {
    color: "#fff",
    fontWeight: "700",
  },
  addMembersButton: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
  },
  addMembersButtonText: {
    fontWeight: "700",
  },
  nameActionRow: {
    flexDirection: "row",
    gap: 10,
  },
  smallButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  cancelSmallButtonText: {
    fontWeight: "700",
  },
  saveSmallButtonText: {
    color: "#fff",
    fontWeight: "700",
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  memberRow: {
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
  memberInfo: {
    flex: 1,
    minWidth: 0,
  },
  memberTopRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 2,
  },
  memberName: {
    flex: 1,
    fontSize: 16,
    fontWeight: "600",
    marginRight: 8,
  },
  memberEmail: {
    fontSize: 13,
  },
  ownerBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  ownerBadgeText: {
    fontSize: 11,
    fontWeight: "700",
  },
  removeButton: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    marginLeft: 8,
  },
  removeButtonText: {
    fontSize: 12,
    fontWeight: "700",
  },
  separator: {
    height: 1,
    marginLeft: 74,
  },
  footerActions: {
    paddingHorizontal: 16,
    paddingTop: 20,
  },
  leaveButton: {
    paddingVertical: 14,
    borderRadius: 14,
  },
  leaveButtonText: {
    color: "#fff",
    textAlign: "center",
    fontWeight: "700",
    fontSize: 15,
  },
});
