import { router, useLocalSearchParams } from "expo-router";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppTheme } from "../lib/theme";

export default function ImageViewerScreen() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { imageBase64 } = useLocalSearchParams<{ imageBase64?: string }>();

  const imageUri = imageBase64 ? `data:image/jpeg;base64,${imageBase64}` : null;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.mode === "dark" ? "#000000" : theme.background,
          paddingTop: insets.top,
        },
      ]}
    >
      <View
        style={[
          styles.header,
          {
            backgroundColor:
              theme.mode === "dark"
                ? "rgba(17,27,33,0.92)"
                : "rgba(255,255,255,0.96)",
            borderColor: theme.border,
          },
        ]}
      >
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={[styles.backText, { color: theme.primary }]}>Back</Text>
        </Pressable>
      </View>

      <View style={styles.imageWrap}>
        {imageUri ? (
          <Image
            source={{ uri: imageUri }}
            style={styles.image}
            resizeMode="contain"
          />
        ) : (
          <View style={styles.emptyWrap}>
            <Text style={[styles.emptyText, { color: theme.subtext }]}>
              No image found
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  backButton: {
    paddingTop: 8,
    alignSelf: "flex-start",
  },
  backText: {
    fontSize: 16,
    fontWeight: "600",
  },
  imageWrap: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  image: {
    width: "100%",
    height: "100%",
  },
  emptyWrap: {
    justifyContent: "center",
    alignItems: "center",
  },
  emptyText: {
    fontSize: 16,
  },
});
