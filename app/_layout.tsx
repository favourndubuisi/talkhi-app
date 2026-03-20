import { ActionSheetProvider } from "@expo/react-native-action-sheet";
import * as Notifications from "expo-notifications";
import {
  router,
  Stack,
  useRootNavigationState,
  useSegments,
} from "expo-router";
import { StatusBar } from "expo-status-bar";
import { onAuthStateChanged, User } from "firebase/auth";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { auth } from "../lib/firebase";
import { useAppTheme } from "../lib/theme";

export default function RootLayout() {
  const theme = useAppTheme();
  const segments = useSegments();
  const navigationState = useRootNavigationState();

  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthLoading(false);
    });

    return unsubscribe;
  }, []);

  useEffect(() => {
    const subscription = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const data = response.notification.request.content.data as {
          chatId?: string;
        };

        if (data?.chatId) {
          router.push(`/chat/${data.chatId}`);
        }
      },
    );

    return () => {
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!navigationState?.key) return;

    const inAuthGroup = segments[0] === "(auth)";
    const inTabsGroup = segments[0] === "(tabs)";

    if (!user && !inAuthGroup) {
      router.replace("/(auth)/login");
      return;
    }

    if (user && inAuthGroup) {
      router.replace("/(tabs)/chats");
      return;
    }

    if (!segments.length) {
      router.replace(user ? "/(tabs)/chats" : "/(auth)/login");
      return;
    }

    if (!user && inTabsGroup) {
      router.replace("/(auth)/login");
    }
  }, [user, authLoading, navigationState?.key, segments]);

  if (authLoading || !navigationState?.key) {
    return (
      <SafeAreaProvider>
        <ActionSheetProvider>
          <View
            style={{
              flex: 1,
              justifyContent: "center",
              alignItems: "center",
              backgroundColor: theme.background,
            }}
          >
            <StatusBar style={theme.mode === "dark" ? "light" : "dark"} />
            <ActivityIndicator size="large" color={theme.primary} />
          </View>
        </ActionSheetProvider>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <ActionSheetProvider>
        <>
          <StatusBar style={theme.mode === "dark" ? "light" : "dark"} />
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: theme.background },
            }}
          >
            <Stack.Screen name="index" />
            <Stack.Screen name="(auth)" />
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="chat/[id]" />
            <Stack.Screen name="profile/setup" />
            <Stack.Screen name="image-viewer" />
            <Stack.Screen name="forward" />
            <Stack.Screen name="create-group" />
            <Stack.Screen name="group-info/[id]" />
            <Stack.Screen name="add-members/[id]" />
          </Stack>
        </>
      </ActionSheetProvider>
    </SafeAreaProvider>
  );
}
