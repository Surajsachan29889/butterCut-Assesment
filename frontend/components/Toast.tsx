import { Animated, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";

import { COLORS } from "../theme";

type ToastType = "success" | "error" | "info";

interface ToastState {
  message: string;
  type: ToastType;
}

interface Props {
  toast: ToastState | null;
  toastAnim: Animated.Value;
}

export const Toast = ({ toast, toastAnim }: Props) => {
  if (!toast) return null;

  return (
    <Animated.View
      style={[
        styles.toast,
        {
          transform: [{ translateY: toastAnim }],
          backgroundColor:
            toast.type === "error" ? COLORS.accent : COLORS.primary,
          borderColor: toast.type === "error" ? "transparent" : COLORS.primary,
          borderWidth: 1,
        },
      ]}
    >
      <Feather
        name={
          toast.type === "success"
            ? "check-circle"
            : toast.type === "error"
            ? "alert-triangle"
            : "info"
        }
        size={20}
        color={toast.type === "error" ? "white" : "black"}
      />
      <Text
        style={[
          styles.toastText,
          { color: toast.type === "error" ? "white" : "black" },
        ]}
      >
        {toast.message}
      </Text>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  toast: {
    position: "absolute",
    top: 60,
    left: 20,
    right: 20,
    zIndex: 9999,
    padding: 16,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
  },
  toastText: { marginLeft: 12, fontWeight: "800", fontSize: 14 },
});


