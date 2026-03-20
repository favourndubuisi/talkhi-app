import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { doc, updateDoc } from "firebase/firestore";
import { useState } from "react";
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
import { auth, db } from "../../lib/firebase";
import { useAppTheme } from "../../lib/theme";

export default function ProfileSetupScreen() {
  const theme = useAppTheme();
  const user = auth.currentUser;

  const [fullName, setFullName] = useState("");
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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
        email: user.email || "",
        photoBase64: photoBase64 || null,
      });

      router.replace("/(tabs)/chats");
    } catch (error) {
      console.log("Save profile error:", error);
      Alert.alert("Error", "Could not save profile.");
    } finally {
      setSaving(false);
    }
  };

  const avatarUri = photoBase64
    ? `data:image/jpeg;base64,${photoBase64}`
    : null;

  return (
    <ScrollView
      contentContainerStyle={[
        styles.container,
        { backgroundColor: theme.background },
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.content}>
        <Text style={[styles.title, { color: theme.text }]}>
          Set up your profile
        </Text>
        <Text style={[styles.subtitle, { color: theme.subtext }]}>
          Add your name and a photo so people can recognize you.
        </Text>

        <Pressable
          style={[
            styles.avatarWrap,
            { backgroundColor: theme.cardSoft, borderColor: theme.border },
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
              <Text style={styles.avatarPlaceholderText}>
                {fullName.trim()
                  ? fullName.trim().charAt(0).toUpperCase()
                  : "P"}
              </Text>
            </View>
          )}
        </Pressable>

        <Pressable
          style={[styles.photoButton, { backgroundColor: theme.cardSoft }]}
          onPress={pickPhoto}
        >
          <Text style={[styles.photoButtonText, { color: theme.primary }]}>
            {photoBase64 ? "Change Photo" : "Choose Photo"}
          </Text>
        </Pressable>

        <TextInput
          placeholder="Full name"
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

        <Pressable
          style={[
            styles.saveButton,
            { backgroundColor: theme.primary, opacity: saving ? 0.7 : 1 },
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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
  },
  content: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 40,
    paddingBottom: 30,
    alignItems: "center",
  },
  title: {
    fontSize: 28,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    textAlign: "center",
    marginBottom: 28,
    lineHeight: 20,
  },
  avatarWrap: {
    width: 124,
    height: 124,
    borderRadius: 62,
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
    borderWidth: 1,
    marginBottom: 14,
  },
  avatarPlaceholder: {
    width: 100,
    height: 100,
    borderRadius: 50,
    justifyContent: "center",
    alignItems: "center",
  },
  avatarPlaceholderText: {
    color: "#fff",
    fontSize: 34,
    fontWeight: "700",
  },
  avatarImage: {
    width: "100%",
    height: "100%",
  },
  photoButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
    marginBottom: 22,
  },
  photoButtonText: {
    fontWeight: "700",
    fontSize: 14,
  },
  input: {
    width: "100%",
    height: 50,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    fontSize: 15,
    marginBottom: 18,
  },
  saveButton: {
    width: "100%",
    height: 50,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
  },
  saveButtonText: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 15,
  },
});
