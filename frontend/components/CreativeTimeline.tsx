import { useEffect, useRef } from "react";
import { Animated, PanResponder, StyleSheet, Text, View } from "react-native";

import { COLORS, SCREEN_WIDTH } from "../theme";
import type { Overlay } from "../types";

interface Props {
  overlay: Overlay;
  videoDuration: number;
  currentTime: number;
  setIsPlaying: (value: boolean) => void;
  updateOverlay: (id: string, updates: Partial<Overlay>) => void;
}

export const CreativeTimeline = ({
  overlay,
  videoDuration,
  currentTime,
  setIsPlaying,
  updateOverlay,
}: Props) => {
  if (!videoDuration) return null;

  const trackWidth = SCREEN_WIDTH - 70;
  const pps = trackWidth / videoDuration;

  const animLeft = useRef(new Animated.Value(overlay.startTime * pps)).current;
  const animRight = useRef(new Animated.Value(overlay.endTime * pps)).current;

  useEffect(() => {
    animLeft.setValue(overlay.startTime * pps);
    animRight.setValue(overlay.endTime * pps);
  }, [overlay.startTime, overlay.endTime, animLeft, animRight, pps]);

  const activeBarWidth = Animated.subtract(animRight, animLeft);
  const currLeft = useRef(0);
  const currRight = useRef(0);

  const leftResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        setIsPlaying(false);
        currLeft.current = (animLeft as any)._value;
      },
      onPanResponderMove: (_, g) => {
        const val = currLeft.current + g.dx;
        if (val >= 0 && val < (animRight as any)._value - 30) {
          animLeft.setValue(val);
        }
      },
      onPanResponderRelease: (_, g) => {
        const newStart = Math.max(0, (currLeft.current + g.dx) / pps);
        updateOverlay(overlay.id, { startTime: newStart });
      },
    })
  ).current;

  const rightResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        setIsPlaying(false);
        currRight.current = (animRight as any)._value;
      },
      onPanResponderMove: (_, g) => {
        const val = currRight.current + g.dx;
        if (val > (animLeft as any)._value + 30 && val <= trackWidth) {
          animRight.setValue(val);
        }
      },
      onPanResponderRelease: (_, g) => {
        const newEnd = Math.min(
          videoDuration,
          (currRight.current + g.dx) / pps
        );
        updateOverlay(overlay.id, { endTime: newEnd });
      },
    })
  ).current;

  const centerResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        setIsPlaying(false);
        currLeft.current = (animLeft as any)._value;
        currRight.current = (animRight as any)._value;
      },
      onPanResponderMove: (_, g) => {
        const width = currRight.current - currLeft.current;
        let L = currLeft.current + g.dx;
        if (L < 0) L = 0;
        if (L + width > trackWidth) L = trackWidth - width;
        animLeft.setValue(L);
        animRight.setValue(L + width);
      },
      onPanResponderRelease: (_, g) => {
        const width = currRight.current - currLeft.current;
        let L = currLeft.current + g.dx;
        if (L < 0) L = 0;
        if (L + width > trackWidth) L = trackWidth - width;
        updateOverlay(overlay.id, {
          startTime: L / pps,
          endTime: (L + width) / pps,
        });
      },
    })
  ).current;

  return (
    <View style={styles.timelineContainer}>
      <View style={styles.timelineHeader}>
        <Text style={styles.badgeText}>SEQUENCE</Text>
        <Text style={styles.timelineValue}>
          {overlay.startTime.toFixed(1)}s — {overlay.endTime.toFixed(1)}s
        </Text>
      </View>
      <View style={styles.timelineTrack}>
        <View style={styles.rulerContainer}>
          {Array.from({ length: 20 }).map((_, i) => (
            <View
              key={i}
              style={[styles.rulerTick, { height: i % 5 === 0 ? 12 : 6 }]}
            />
          ))}
        </View>
        <Animated.View
          style={[styles.ribbon, { left: animLeft, width: activeBarWidth }]}
        >
          <View {...leftResponder.panHandlers} style={styles.ribbonGripLeft}>
            <View style={styles.gripBar} />
          </View>
          <View {...centerResponder.panHandlers} style={styles.ribbonBody}>
            <Text style={styles.ribbonLabel} numberOfLines={1}>
              {overlay.type.toUpperCase()}
            </Text>
          </View>
          <View {...rightResponder.panHandlers} style={styles.ribbonGripRight}>
            <View style={styles.gripBar} />
          </View>
        </Animated.View>
        <View
          style={[
            styles.playhead,
            {
              left:
                videoDuration > 0 ? (currentTime / videoDuration) * trackWidth : 0,
            },
          ]}
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  timelineContainer: {
    height: 100,
    backgroundColor: COLORS.bg,
    borderRadius: 16,
    padding: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  timelineHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  badgeText: {
    color: COLORS.primary,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  timelineValue: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  timelineTrack: {
    height: 44,
    width: "100%",
    backgroundColor: "#111",
    borderRadius: 8,
    overflow: "hidden",
    position: "relative",
    justifyContent: "center",
  },
  rulerContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    height: "100%",
    paddingHorizontal: 5,
    opacity: 0.2,
  },
  rulerTick: { width: 1, backgroundColor: "#fff", marginBottom: 0 },
  ribbon: {
    position: "absolute",
    height: "100%",
    backgroundColor: COLORS.ribbon,
    borderTopWidth: 2,
    borderBottomWidth: 2,
    borderColor: COLORS.ribbonBorder,
    flexDirection: "row",
  },
  ribbonGripLeft: {
    width: 24,
    height: "100%",
    backgroundColor: COLORS.ribbonBorder,
    justifyContent: "center",
    alignItems: "center",
    borderTopLeftRadius: 4,
    borderBottomLeftRadius: 4,
  },
  ribbonGripRight: {
    width: 24,
    height: "100%",
    backgroundColor: COLORS.ribbonBorder,
    justifyContent: "center",
    alignItems: "center",
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
  },
  ribbonBody: { flex: 1, justifyContent: "center", alignItems: "center" },
  ribbonLabel: {
    color: "black",
    fontSize: 10,
    fontWeight: "800",
    opacity: 0.8,
  },
  gripBar: {
    width: 4,
    height: 16,
    backgroundColor: "black",
    borderRadius: 2,
    opacity: 0.3,
  },
  playhead: {
    position: "absolute",
    width: 2,
    height: "100%",
    backgroundColor: COLORS.accent,
    zIndex: 10,
    shadowColor: COLORS.accent,
    shadowOpacity: 0.8,
    shadowRadius: 4,
  },
});


