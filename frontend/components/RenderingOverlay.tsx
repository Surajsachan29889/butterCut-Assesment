import { useEffect, useRef, useState } from "react";
import { Animated, StyleSheet, Text, View, Platform } from "react-native";
import { Feather } from "@expo/vector-icons";

import { COLORS } from "../theme";

interface Props {
  status: "uploading" | "processing";
}

export const RenderingOverlay = ({ status }: Props) => {
  const progressAnim = useRef(new Animated.Value(0)).current;
  const [logIndex, setLogIndex] = useState(0);
  const [percentage, setPercentage] = useState(0);

  const LOGS = [
    "Initializing encoder...",
    "Analyzing layers...",
    "Stitching video frames...",
    "Optimizing audio stream...",
    "Finalizing render...",
  ];

  useEffect(() => {
    const logInterval = setInterval(() => {
      setLogIndex((prev) => (prev + 1) % LOGS.length);
    }, 800);
    const pctInterval = setInterval(() => {
      setPercentage((prev) => (prev < 99 ? prev + 1 : 99));
    }, 150);
    return () => {
      clearInterval(logInterval);
      clearInterval(pctInterval);
    };
  }, [LOGS]);

  useEffect(() => {
    Animated.timing(progressAnim, {
      toValue: percentage,
      duration: 250,
      useNativeDriver: false,
    }).start();
  }, [percentage, progressAnim]);

  const widthInterp = progressAnim.interpolate({
    inputRange: [0, 100],
    outputRange: ["0%", "100%"],
  });

  return (
    <View style={styles.loaderContainer}>
      <View style={styles.loaderCard}>
        <View style={styles.loaderHeader}>
          <Feather name="cpu" size={24} color={COLORS.primary} />
          <Text style={styles.loaderTitle}>
            {status === "processing" ? "RENDERING" : "UPLOADING"}
          </Text>
          <Text style={styles.loaderPct}>{percentage}%</Text>
        </View>
        <View style={styles.progressBarTrack}>
          <Animated.View
            style={[styles.progressBarFill, { width: widthInterp }]}
          />
          <Animated.View
            style={[
              styles.progressBarFill,
              {
                width: widthInterp,
                position: "absolute",
                opacity: 0.5,
                shadowColor: COLORS.primary,
                shadowRadius: 10,
                shadowOpacity: 1,
              },
            ]}
          />
        </View>
        <View style={styles.terminalWindow}>
          <Text style={styles.terminalText}>
            <Text style={{ color: COLORS.primary }}>{">"}</Text>{" "}
            {LOGS[logIndex]}
          </Text>
          <Text
            style={[
              styles.terminalText,
              { opacity: 0.5, fontSize: 10, marginTop: 4 },
            ]}
          >
            ID: {Math.random().toString(36).substring(7).toUpperCase()}
          </Text>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  loaderContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingBottom: 20,
  },
  loaderCard: {
    width: "100%",
    backgroundColor: COLORS.surfaceHighlight,
    padding: 20,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  loaderHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 20,
  },
  loaderTitle: {
    color: COLORS.primary,
    fontSize: 14,
    fontWeight: "900",
    letterSpacing: 1,
    marginLeft: 10,
    flex: 1,
  },
  loaderPct: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "900",
    fontVariant: ["tabular-nums"],
  },
  progressBarTrack: {
    width: "100%",
    height: 12,
    backgroundColor: COLORS.bg,
    borderRadius: 6,
    overflow: "hidden",
    marginBottom: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  progressBarFill: { height: "100%", backgroundColor: COLORS.primary },
  terminalWindow: {
    backgroundColor: COLORS.bg,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  terminalText: {
    color: COLORS.textDim,
    fontFamily: Platform.OS === "ios" ? "Courier" : "monospace",
    fontSize: 12,
  },
});


