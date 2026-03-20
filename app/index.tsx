import { Redirect } from "expo-router";
import { onAuthStateChanged, User } from "firebase/auth";
import { doc, updateDoc } from "firebase/firestore";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { auth, db } from "../lib/firebase";
import { registerForPushNotificationsAsync } from "../lib/notifications";

export default function Index() {
  const [user, setUser] = useState<User | null | undefined>(undefined);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);

      if (currentUser) {
        try {
          const expoPushToken = await registerForPushNotificationsAsync();

          if (expoPushToken) {
            await updateDoc(doc(db, "users", currentUser.uid), {
              expoPushToken,
            });
          }
        } catch (error) {
          console.log("Error saving push token:", error);
        }
      }
    });

    return unsubscribe;
  }, []);

  if (user === undefined) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <ActivityIndicator size="large" color="#128C7E" />
      </View>
    );
  }

  if (user) {
    return <Redirect href="/(tabs)/chats" />;
  }

  return <Redirect href="/(auth)/login" />;
}
