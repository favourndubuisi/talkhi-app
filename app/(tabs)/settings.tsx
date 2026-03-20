import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { signOut } from "firebase/auth";
import { doc, getDoc, updateDoc } from "firebase/firestore";
import { useEffect, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    Image,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { auth, db } from "../../lib/firebase";
import { useAppTheme } from "../../lib/theme";

type UserProfile = {
  fullName?: string;
  email?: string;
  photoBase64?: string | null;
};

export default function SettingsScreen() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const user = auth.currentUser;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);

  useEffect(() => {
    const loadProfile = async () => {
      if (!user) {
        setLoading(false);
        return;
      }

      try {
        const userSnap = await getDoc(doc(db, "users", user.uid));

        if (userSnap.exists()) {
          const data = userSnap.data() as UserProfile;
          setFullName(data.fullName || "");
          setEmail(data.email || user.email || "");
          setPhotoBase64(data.photoBase64 || null);
        } else {
          setFullName("");
          setEmail(user.email || "");
          setPhotoBase64(null);
        }
      } catch (error) {
        console.log("Load profile error:", error);
        Alert.alert("Error", "Could not load profile.");
      } finally {
        setLoading(false);
      }
    };

    loadProfile();
  }, [user]);

  const pickPhoto = async () => {
    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        Alert.alert("Permission needed", "Please allow photo access.");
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
        Alert.alert("Error", "Could not read selected image.");
        return;
      }

      setPhotoBase64(asset.base64);
    } catch (error) {
      console.log("Pick photo error:", error);
      Alert.alert("Error", "Could not pick photo.");
    }
  };

  const saveProfile = async () => {
    if (!user) {
      Alert.alert("Error", "You are not logged in.");
      return;
    }

    const trimmedName = fullName.trim();

    if (!trimmedName) {
      Alert.alert("Error", "Enter your full name.");
      return;
    }

    try {
      setSaving(true);

      await updateDoc(doc(db, "users", user.uid), {
        fullName: trimmedName,
        email: email || user.email || "",
        photoBase64: photoBase64 || null,
      });

      Alert.alert("Success", "Profile updated successfully.");
    } catch (error) {
      console.log("Save profile error:", error);
      Alert.alert("Error", "Could not save profile.");
    } finally {
      setSaving(false);
    }
  };

  const removePhoto = () => {
    setPhotoBase64(null);
  };

  const handleLogout = () => {
    Alert.alert("Log Out", "Are you sure you want to log out?", [
      {
        text: "Cancel",
        style: "cancel",
      },
      {
        text: "Log Out",
        style: "destructive",
        onPress: async () => {
          try {
            setLoggingOut(true);
            await signOut(auth);
            router.replace("/(auth)/login");
          } catch (error) {
            console.log("Logout error:", error);
            Alert.alert("Error", "Could not log out.");
          } finally {
            setLoggingOut(false);
          }
        },
      },
    ]);
  };

  const avatarUri = photoBase64
    ? `data:image/jpeg;base64,${photoBase64}`
    : null;

  const avatarLetter = fullName.trim()
    ? fullName.trim().charAt(0).toUpperCase()
    : "U";

  if (loading) {
    return (
      <View style={[styles.loadingWrap, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={[
        styles.container,
        {
          backgroundColor: theme.background,
          paddingTop: insets.top,
          paddingBottom: Math.max(insets.bottom, 16) + 80,
        },
      ]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.text }]}>Settings</Text>
      </View>

      <View
        style={[
          styles.profileCard,
          {
            backgroundColor: theme.card,
            borderColor: theme.border,
          },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          Profile
        </Text>
        <Text style={[styles.sectionSubtext, { color: theme.subtext }]}>
          Manage your profile photo and display name.
        </Text>

        <View style={styles.avatarSection}>
          <Pressable
            style={[
              styles.avatarWrap,
              {
                backgroundColor: theme.cardSoft,
                borderColor: theme.border,
              },
            ]}
            onPress={pickPhoto}
          >
            {avatarUri ? (
              <Image source={{ uri: avatarUri }} style={styles.avatarImage} />
            ) : (
              <View
                style={[
                  styles.avatarPlaceholder,
                  { backgroundColor: theme.primary },
                ]}
              >
                <Text style={styles.avatarPlaceholderText}>{avatarLetter}</Text>
              </View>
            )}
          </Pressable>

          <View style={styles.avatarButtonsRow}>
            <Pressable
              style={[
                styles.secondaryButton,
                { backgroundColor: theme.cardSoft },
              ]}
              onPress={pickPhoto}
            >
              <Text
                style={[styles.secondaryButtonText, { color: theme.primary }]}
              >
                {photoBase64 ? "Change Photo" : "Choose Photo"}
              </Text>
            </Pressable>

            {photoBase64 ? (
              <Pressable
                style={[
                  styles.secondaryButton,
                  {
                    backgroundColor:
                      theme.mode === "dark" ? "#3A1F1F" : "#FEE2E2",
                  },
                ]}
                onPress={removePhoto}
              >
                <Text
                  style={[styles.secondaryButtonText, { color: theme.danger }]}
                >
                  Remove
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        <View style={styles.fieldBlock}>
          <Text style={[styles.fieldLabel, { color: theme.text }]}>
            Full Name
          </Text>
          <TextInput
            placeholder="Enter your full name"
            placeholderTextColor={theme.subtext}
            value={fullName}
            onChangeText={setFullName}
            style={[
              styles.input,
              {
                borderColor: theme.border,
                backgroundColor: theme.input,
                color: theme.text,
              },
            ]}
          />
        </View>

        <View style={styles.fieldBlock}>
          <Text style={[styles.fieldLabel, { color: theme.text }]}>Email</Text>
          <View
            style={[
              styles.readonlyBox,
              {
                borderColor: theme.border,
                backgroundColor: theme.cardSoft,
              },
            ]}
          >
            <Text style={[styles.readonlyText, { color: theme.subtext }]}>
              {email || "No email"}
            </Text>
          </View>
        </View>

        <Pressable
          style={[
            styles.saveButton,
            {
              backgroundColor: theme.primary,
              opacity: saving ? 0.7 : 1,
            },
          ]}
          onPress={saveProfile}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.saveButtonText}>Save Profile</Text>
          )}
        </Pressable>
      </View>

      <View
        style={[
          styles.accountCard,
          {
            backgroundColor: theme.card,
            borderColor: theme.border,
          },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          Account
        </Text>
        <Text style={[styles.sectionSubtext, { color: theme.subtext }]}>
          Manage your account session.
        </Text>

        <Pressable
          style={[
            styles.logoutButton,
            {
              backgroundColor: theme.danger,
              opacity: loggingOut ? 0.7 : 1,
            },
          ]}
          onPress={handleLogout}
          disabled={loggingOut}
        >
          {loggingOut ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.logoutButtonText}>Log Out</Text>
          )}
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  loadingWrap: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  container: {
    flexGrow: 1,
    paddingHorizontal: 16,
  },
  header: {
    marginBottom: 16,
  },
  title: {
    fontSize: 28,
    fontWeight: "700",
  },
  profileCard: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    marginBottom: 18,
  },
  accountCard: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: "700",
    marginBottom: 6,
  },
  sectionSubtext: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 16,
  },
  avatarSection: {
    alignItems: "center",
    marginBottom: 18,
  },
  avatarWrap: {
    width: 118,
    height: 118,
    borderRadius: 59,
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
    borderWidth: 1,
    marginBottom: 14,
  },
  avatarPlaceholder: {
    width: 94,
    height: 94,
    borderRadius: 47,
    justifyContent: "center",
    alignItems: "center",
  },
  avatarPlaceholderText: {
    color: "#fff",
    fontSize: 32,
    fontWeight: "700",
  },
  avatarImage: {
    width: "100%",
    height: "100%",
  },
  avatarButtonsRow: {
    flexDirection: "row",
    gap: 10,
    flexWrap: "wrap",
    justifyContent: "center",
  },
  secondaryButton: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
  },
  secondaryButtonText: {
    fontSize: 14,
    fontWeight: "700",
  },
  fieldBlock: {
    marginBottom: 14,
  },
  fieldLabel: {
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 8,
  },
  input: {
    height: 50,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  readonlyBox: {
    minHeight: 50,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    justifyContent: "center",
  },
  readonlyText: {
    fontSize: 15,
  },
  saveButton: {
    height: 50,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 4,
  },
  saveButtonText: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 15,
  },
  logoutButton: {
    height: 50,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 6,
  },
  logoutButtonText: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 15,
  },
});
