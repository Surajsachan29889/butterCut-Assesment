import { memo, useEffect, useMemo, useRef } from "react";
import {
  Animated,
  Image,
  PanResponder,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Video, ResizeMode } from "expo-av";

import { COLORS } from "../theme";
import type { Overlay } from "../types";

interface Props {
  overlay: Overlay;
  isSelected: boolean;
  isPlaying: boolean;
  currentTime: number;
  onUpdate: (id: string, updates: Partial<Overlay>) => void;
  onSelect: (id: string) => void;
}

const GizmoOverlayComponent = ({
  overlay,
  isSelected,
  isPlaying,
  currentTime,
  onUpdate,
  onSelect,
}: Props) => {
  const videoRef = useRef<Video>(null);

  const animX = useRef(new Animated.Value(overlay.x)).current;
  const animY = useRef(new Animated.Value(overlay.y)).current;
  const animW = useRef(new Animated.Value(overlay.width)).current;
  const animH = useRef(new Animated.Value(overlay.height)).current;
  const curr = useRef({
    x: overlay.x,
    y: overlay.y,
    w: overlay.width,
    h: overlay.height,
  });

  const videoSource = useMemo(
    () => ({ uri: overlay.content }),
    [overlay.content]
  );

  useEffect(() => {
    if (overlay.type !== "video" || !videoRef.current) return;

    const localTime = currentTime - overlay.startTime;

    if (!isPlaying) {
      videoRef.current.setPositionAsync(Math.max(0, localTime * 1000), {
        toleranceMillisBefore: 10,
        toleranceMillisAfter: 10,
      });
    }
  }, [currentTime, isPlaying, overlay.startTime, overlay.type]);

  useEffect(() => {
    animX.setValue(overlay.x);
    animY.setValue(overlay.y);
    animW.setValue(overlay.width);
    animH.setValue(overlay.height);
    curr.current = {
      x: overlay.x,
      y: overlay.y,
      w: overlay.width,
      h: overlay.height,
    };
  }, [
    overlay.x,
    overlay.y,
    overlay.width,
    overlay.height,
    animX,
    animY,
    animW,
    animH,
  ]);

  const dragResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        onSelect(overlay.id);
        curr.current = {
          x: (animX as any)._value ?? overlay.x,
          y: (animY as any)._value ?? overlay.y,
          w: curr.current.w,
          h: curr.current.h,
        };
      },
      onPanResponderMove: (_, g) => {
        const nextX = curr.current.x + g.dx;
        const nextY = curr.current.y + g.dy;
        animX.setValue(nextX);
        animY.setValue(nextY);
      },
      onPanResponderRelease: (_, g) => {
        const nextX = curr.current.x + g.dx;
        const nextY = curr.current.y + g.dy;
        animX.setValue(nextX);
        animY.setValue(nextY);
        onUpdate(overlay.id, {
          x: nextX,
          y: nextY,
        });
      },
    })
  ).current;

  const resizeResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        curr.current = {
          x: (animX as any)._value ?? overlay.x,
          y: (animY as any)._value ?? overlay.y,
          w: (animW as any)._value ?? overlay.width,
          h: (animH as any)._value ?? overlay.height,
        };
      },
      onPanResponderMove: (_, g) => {
        const w = Math.max(40, curr.current.w + g.dx);
        const h = Math.max(40, curr.current.h + g.dy);
        animW.setValue(w);
        animH.setValue(h);
      },
      onPanResponderRelease: (_, g) => {
        onUpdate(overlay.id, {
          width: Math.max(40, curr.current.w + g.dx),
          height: Math.max(40, curr.current.h + g.dy),
        });
      },
    })
  ).current;

  return (
    <Animated.View
      {...dragResponder.panHandlers}
      style={[
        styles.overlayWrapper,
        {
          left: animX,
          top: animY,
          width: animW,
          height: animH,
          borderWidth: isSelected ? 2 : 0,
          borderColor: COLORS.primary,
          shadowColor: COLORS.primary,
          shadowOpacity: isSelected ? 0.3 : 0,
          shadowRadius: 8,
        },
      ]}
    >
      {isSelected && (
        <View {...resizeResponder.panHandlers} style={styles.resizeHandle} />
      )}

      {overlay.type === "text" ? (
        <Text style={styles.overlayText}>{overlay.content}</Text>
      ) : overlay.type === "image" ? (
        <Image
          source={{ uri: overlay.content }}
          style={{ width: "100%", height: "100%" }}
          resizeMode="contain"
        />
      ) : (
        <Video
          ref={videoRef}
          source={videoSource}
          style={{ width: "100%", height: "100%" }}
          resizeMode={ResizeMode.CONTAIN}
          shouldPlay={isPlaying}
          isMuted
          isLooping
        />
      )}
    </Animated.View>
  );
};

export const GizmoOverlay = memo(
  GizmoOverlayComponent,
  (prev, next) =>
    prev.overlay.x === next.overlay.x &&
    prev.overlay.y === next.overlay.y &&
    prev.overlay.width === next.overlay.width &&
    prev.overlay.height === next.overlay.height &&
    prev.overlay.content === next.overlay.content &&
    prev.isSelected === next.isSelected &&
    prev.isPlaying === next.isPlaying &&
    Math.abs(prev.currentTime - next.currentTime) < 0.1 &&
    prev.currentTime === next.currentTime
);

const styles = StyleSheet.create({
  overlayWrapper: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
  },
  overlayText: {
    color: "white",
    fontWeight: "bold",
    textShadowColor: "black",
    textShadowRadius: 4,
    textShadowOffset: { width: 1, height: 1 },
    textAlign: "center",
    fontSize: 32,
  },
  resizeHandle: {
    position: "absolute",
    width: 24,
    height: 24,
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    bottom: -12,
    right: -12,
    borderWidth: 3,
    borderColor: "black",
    zIndex: 999,
  },
});
