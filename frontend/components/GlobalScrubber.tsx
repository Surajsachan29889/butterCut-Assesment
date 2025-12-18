import { useEffect, useRef } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import Slider from "@react-native-community/slider";
import { Feather } from "@expo/vector-icons";

import { COLORS } from "../theme";

interface Props {
  currentTime: number;
  videoDuration: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onScrubStart: () => void;
  onScrubComplete: (value: number) => void;
}

export const GlobalScrubber = ({
  currentTime,
  videoDuration,
  isPlaying,
  onTogglePlay,
  onScrubStart,
  onScrubComplete,
}: Props) => {
  const timeTextRef = useRef<TextInput>(null);

  useEffect(() => {
    if (videoDuration > 0) {
      timeTextRef.current?.setNativeProps({
        text: formatTime(currentTime),
      });
    }
  }, [currentTime, videoDuration]);

  const sliderValue = videoDuration > 0 ? currentTime / videoDuration : 0;

  return (
    <View style={styles.transportContainer}>
      <View style={styles.playPauseBtn}>
        <View style={styles.playIconBg}>
          <Feather
            name={isPlaying ? "pause" : "play"}
            size={20}
            color="black"
            onPress={onTogglePlay}
          />
        </View>
      </View>

      <View style={styles.scrubberTouchArea}>
        <Slider
          style={{ width: "100%", height: 40 }}
          value={sliderValue}
          minimumValue={0}
          maximumValue={1}
          minimumTrackTintColor={COLORS.primary}
          maximumTrackTintColor={COLORS.surfaceHighlight}
          thumbTintColor={COLORS.primary}
          onSlidingStart={onScrubStart}
          onSlidingComplete={onScrubComplete}
        />
      </View>

      <TextInput
        ref={timeTextRef}
        style={styles.globalTimeText}
        editable={false}
        defaultValue="0:00"
      />
    </View>
  );
};

const formatTime = (seconds: number) => {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
};

const styles = StyleSheet.create({
  transportContainer: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 24,
    height: 60,
    marginBottom: 10,
  },
  playPauseBtn: { marginRight: 16 },
  playIconBg: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.primary,
    justifyContent: "center",
    alignItems: "center",
  },
  scrubberTouchArea: { flex: 1, height: 40, justifyContent: "center" },
  globalTimeText: {
    color: COLORS.textDim,
    fontSize: 14,
    marginLeft: 16,
    width: 45,
    textAlign: "right",
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
});


