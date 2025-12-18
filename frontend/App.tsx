import { useState, useRef, useMemo, useEffect } from "react";
import { StatusBar } from "expo-status-bar";
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  Animated,
  TextInput,
  SafeAreaView,
  Platform,
  Linking,
  Clipboard,
} from "react-native";
import { Video, ResizeMode } from "expo-av";
import * as ImagePicker from "expo-image-picker";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { COLORS, SCREEN_WIDTH, VIDEO_HEIGHT } from "./theme";
import { GizmoOverlay } from "./components/GizmoOverlay";
import { RenderingOverlay } from "./components/RenderingOverlay";
import { GlobalScrubber } from "./components/GlobalScrubber";
import { CreativeTimeline } from "./components/CreativeTimeline";
import { Toast } from "./components/Toast";
import type { Overlay } from "./types";

const API_BASE_URL = "http://192.168.31.217:8000";

export default function App() {
  const [selectedVideo, setSelectedVideo] = useState<string | null>(null);
  const [videoFileName, setVideoFileName] = useState<string | null>(null);
  const [overlays, setOverlays] = useState<Overlay[]>([]);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [videoDuration, setVideoDuration] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [jobStatus, setJobStatus] = useState<
    "idle" | "processing" | "completed" | "failed"
  >("idle");
  const [currentJobId, setCurrentJobId] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    type: "success" | "error" | "info";
  } | null>(null);

  const toastAnim = useRef(new Animated.Value(-100)).current;
  const videoRef = useRef<Video>(null);
  const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const isScrubbing = useRef(false);

  // We filter visible overlays here
  const visibleOverlays = useMemo(
    () =>
      overlays.filter(
        (o) => currentTime >= o.startTime && currentTime <= o.endTime
      ),
    [overlays, currentTime]
  );
  const selectedOverlay = overlays.find((o) => o.id === selectedId);

  const showToast = (
    message: string,
    type: "success" | "error" | "info" = "info"
  ) => {
    setToast({ message, type });
    Animated.spring(toastAnim, {
      toValue: 60,
      useNativeDriver: true,
      tension: 50,
      friction: 8,
    }).start();
    Haptics.notificationAsync(
      type === "success"
        ? Haptics.NotificationFeedbackType.Success
        : Haptics.NotificationFeedbackType.Warning
    );
    setTimeout(() => {
      Animated.timing(toastAnim, {
        toValue: -100,
        duration: 300,
        useNativeDriver: true,
      }).start(() => setToast(null));
    }, 3000);
  };

  const updateOverlay = (id: string, updates: Partial<Overlay>) => {
    setOverlays((prev) =>
      prev.map((o) => (o.id === id ? { ...o, ...updates } : o))
    );
  };

  const pickVideo = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") return showToast("Permission denied", "error");
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Videos,
      allowsEditing: false,
      quality: 1,
    });
    if (!result.canceled && result.assets[0]) {
      setSelectedVideo(result.assets[0].uri);
      setVideoFileName(result.assets[0].fileName || "video.mp4");
      setOverlays([]);
      setSelectedId(null);
      setJobStatus("idle");
      setDownloadUrl(null);
    }
  };

  const addOverlay = async (type: "text" | "image" | "video") => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    let content = "";
    if (type === "text") {
      content = "Tap to Edit";
    } else {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes:
          type === "image"
            ? ImagePicker.MediaTypeOptions.Images
            : ImagePicker.MediaTypeOptions.Videos,
      });
      if (result.canceled) return;
      content = result.assets[0].uri;
    }
    const defaultSize =
      type === "text"
        ? { width: 160, height: 60 }
        : { width: 120, height: 120 };
    const newOverlay: Overlay = {
      id: Date.now().toString(),
      type,
      content,
      x: SCREEN_WIDTH / 2 - defaultSize.width / 2,
      y: VIDEO_HEIGHT / 2 - defaultSize.height / 2,
      width: defaultSize.width,
      height: defaultSize.height,
      startTime: currentTime,
      endTime: Math.min(currentTime + 5, videoDuration || 10),
    };
    setOverlays([...overlays, newOverlay]);
    setSelectedId(newOverlay.id);
    showToast(`${type} layer added`, "success");
  };

  const submitVideo = async () => {
    if (!selectedVideo || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("video", {
        uri: selectedVideo,
        type: "video/mp4",
        name: videoFileName || "video.mp4",
      } as any);

      const processedOverlays = overlays.map((overlay) => {
        const base = {
          ...overlay,
          canvas_width: SCREEN_WIDTH,
          canvas_height: VIDEO_HEIGHT,
        };
        if (overlay.type === "image" || overlay.type === "video") {
          const uri = overlay.content;
          const filename =
            uri.split("/").pop() ||
            `${overlay.id}.${overlay.type === "image" ? "jpg" : "mp4"}`;
          formData.append("overlay_files", {
            uri: uri,
            type: overlay.type === "image" ? "image/jpeg" : "video/mp4",
            name: filename,
          } as any);
          return { ...base, content: filename };
        }
        return base;
      });

      formData.append("overlays", JSON.stringify(processedOverlays));

      const response = await fetch(`${API_BASE_URL}/upload`, {
        method: "POST",
        body: formData,
      });
      if (!response.ok) throw new Error("Upload failed");
      const data = await response.json();
      setCurrentJobId(data.job_id);
      setJobStatus("processing");
      pollIntervalRef.current = setInterval(
        () => checkStatus(data.job_id),
        3000
      );
    } catch (error) {
      showToast("Connection failed", "error");
      setIsSubmitting(false);
    }
  };

  const checkStatus = async (jobId: string) => {
    try {
      const res = await fetch(`${API_BASE_URL}/status/${jobId}`);
      const data = await res.json();
      if (data.status === "completed") {
        clearInterval(pollIntervalRef.current!);
        setJobStatus("completed");
        setIsSubmitting(false);
        setDownloadUrl(`${API_BASE_URL}/result/${jobId}`);
        showToast("Video Ready!", "success");
      } else if (data.status === "failed") {
        clearInterval(pollIntervalRef.current!);
        setJobStatus("failed");
        setIsSubmitting(false);
        showToast("Rendering Failed", "error");
      }
    } catch (e) {
      console.log("Polling error");
    }
  };

  const downloadVideo = async () => {
    if (!downloadUrl) return;
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      const canOpen = await Linking.canOpenURL(downloadUrl);
      if (canOpen) {
        await Linking.openURL(downloadUrl);
        showToast("Opening video...", "success");
      } else {
        showToast("Cannot open URL", "error");
      }
    } catch (error) {
      showToast("Download failed", "error");
    }
  };

  const handleScrubStart = () => {
    setIsPlaying(false);
    Haptics.selectionAsync();
    videoRef.current?.pauseAsync();
  };

  const handleScrubComplete = (value: number) => {
    if (videoDuration <= 0) return;
    const newTime = value * videoDuration;
    setCurrentTime(newTime);
    videoRef.current?.setPositionAsync(newTime * 1000);
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />
      <Toast toast={toast} toastAnim={toastAnim} />
      <View style={styles.header}>
        <View>
          <Text style={styles.logoText}>
            BUTTERCUT<Text style={{ color: COLORS.primary }}>.AI</Text>
          </Text>
          <Text style={styles.logoSubText}>MOBILE EDITOR</Text>
        </View>
        {!isSubmitting &&
          jobStatus !== "processing" &&
          (jobStatus === "completed" ? (
            <View style={styles.statusBadge}>
              <Feather name="check" size={14} color="black" />
              <Text style={styles.statusText}> READY</Text>
            </View>
          ) : (
            <TouchableOpacity
              style={[styles.exportBtn, { opacity: selectedVideo ? 1 : 0.5 }]}
              onPress={submitVideo}
              disabled={!selectedVideo}
            >
              {" "}
              <Text style={styles.exportText}>EXPORT</Text>{" "}
              <Feather name="arrow-up-right" size={16} color="black" />{" "}
            </TouchableOpacity>
          ))}
      </View>

      <View style={styles.stageContainer}>
        {!selectedVideo ? (
          <TouchableOpacity
            style={styles.uploadPlaceholder}
            onPress={pickVideo}
          >
            {" "}
            <View style={styles.uploadIconCircle}>
              <Feather name="plus" size={32} color={COLORS.primary} />
            </View>{" "}
            <Text style={styles.uploadText}>Import Footage</Text>{" "}
            <Text style={styles.uploadSub}>Tap to select from library</Text>{" "}
          </TouchableOpacity>
        ) : (
          <View
            style={styles.canvas}
            onStartShouldSetResponder={() => {
              setSelectedId(null);
              return true;
            }}
          >
            <Video
              ref={videoRef}
              source={{ uri: selectedVideo }}
              style={styles.bgVideo}
              resizeMode={ResizeMode.CONTAIN}
              shouldPlay={isPlaying}
              isLooping
              onPlaybackStatusUpdate={(status) => {
                if (!status.isLoaded || !status.durationMillis) return;

                const nextTime = status.positionMillis / 1000;
                const nextDuration = status.durationMillis / 1000;
                if (!isScrubbing.current) {
                  if (Math.abs(nextTime - currentTime) > 0.03) {
                    setCurrentTime(nextTime);
                  }
                }

                if (nextDuration !== videoDuration) {
                  setVideoDuration(nextDuration);
                }
              }}
            />
            {visibleOverlays.map((o) => (
              <GizmoOverlay
                key={o.id}
                overlay={o}
                isSelected={o.id === selectedId}
                isPlaying={isPlaying}
                currentTime={currentTime}
                onUpdate={updateOverlay}
                onSelect={setSelectedId}
              />
            ))}
          </View>
        )}
      </View>
      {selectedVideo && (
        <GlobalScrubber
          currentTime={currentTime}
          videoDuration={videoDuration}
          isPlaying={isPlaying}
          onTogglePlay={() => setIsPlaying(!isPlaying)}
          onScrubStart={handleScrubStart}
          onScrubComplete={handleScrubComplete}
        />
      )}

      <View style={styles.controlDeck}>
        {isSubmitting || jobStatus === "processing" ? (
          <RenderingOverlay
            status={isSubmitting ? "uploading" : "processing"}
          />
        ) : jobStatus === "completed" && downloadUrl ? (
          <View style={styles.successCard}>
            <View style={styles.ticketTop}>
              <View style={styles.fileIconBadge}>
                <Feather name="video" size={32} color="black" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.successTitle}>RENDER COMPLETE</Text>
                <Text style={styles.successSub}>Full HD • 1080p • MP4</Text>
              </View>
              <View style={styles.checkCircle}>
                <Feather name="check" size={20} color={COLORS.primary} />
              </View>
            </View>
            <View style={styles.dashedLine} />
            <View style={styles.urlContainer}>
              <Text style={styles.urlLabel}>FILE LINK</Text>
              <TouchableOpacity
                style={styles.urlRow}
                onPress={() => {
                  if (downloadUrl) {
                    Clipboard.setString(downloadUrl);
                    Haptics.notificationAsync(
                      Haptics.NotificationFeedbackType.Success
                    );
                    showToast("Link Copied!", "info");
                  }
                }}
              >
                <Text style={styles.urlText} numberOfLines={1}>
                  {downloadUrl}
                </Text>
                <Feather name="copy" size={16} color={COLORS.primary} />
              </TouchableOpacity>
            </View>
            <View style={styles.successActions}>
              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={() => {
                  setJobStatus("idle");
                  setDownloadUrl(null);
                }}
              >
                <Text style={styles.secondaryBtnText}>Dismiss</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={downloadVideo}
              >
                <Text style={styles.primaryBtnText}>DOWNLOAD</Text>
                <Feather
                  name="download"
                  size={18}
                  color="black"
                  style={{ marginLeft: 8 }}
                />
              </TouchableOpacity>
            </View>
          </View>
        ) : !selectedId ? (
          <View style={styles.menuContainer}>
            <Text style={styles.deckTitle}>ADD OVERLAY</Text>
            <View style={styles.gridRow}>
              <TouchableOpacity
                style={styles.toolCard}
                onPress={() => addOverlay("text")}
              >
                <View
                  style={[
                    styles.toolIcon,
                    { backgroundColor: "rgba(255,255,255,0.1)" },
                  ]}
                >
                  <Feather name="type" size={24} color="white" />
                </View>
                <View>
                  <Text style={styles.toolLabel}>Text</Text>
                  <Text style={styles.toolSub}>Add titles</Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.toolCard}
                onPress={() => addOverlay("image")}
              >
                <View
                  style={[
                    styles.toolIcon,
                    { backgroundColor: "rgba(255, 215, 0, 0.1)" },
                  ]}
                >
                  <Feather name="image" size={24} color="#FFD700" />
                </View>
                <View>
                  <Text style={styles.toolLabel}>Image</Text>
                  <Text style={styles.toolSub}>Import PNG/JPG</Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.toolCard}
                onPress={() => addOverlay("video")}
              >
                <View
                  style={[
                    styles.toolIcon,
                    { backgroundColor: "rgba(255, 41, 92, 0.1)" },
                  ]}
                >
                  <Feather name="film" size={24} color={COLORS.accent} />
                </View>
                <View>
                  <Text style={styles.toolLabel}>Video</Text>
                  <Text style={styles.toolSub}>PiP Layer</Text>
                </View>
              </TouchableOpacity>
            </View>
            {selectedVideo && (
              <TouchableOpacity
                style={styles.changeVideoCard}
                onPress={pickVideo}
              >
                <Feather name="refresh-cw" size={20} color={COLORS.primary} />
                <Text style={styles.changeVideoText}>Choose Another Video</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <View style={styles.editMenu}>
            <View style={styles.editHeader}>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <View
                  style={{
                    width: 4,
                    height: 16,
                    backgroundColor: COLORS.primary,
                    marginRight: 8,
                    borderRadius: 2,
                  }}
                />
                <Text style={styles.deckTitle}>EDIT LAYER</Text>
              </View>
              <TouchableOpacity
                onPress={() => setSelectedId(null)}
                style={styles.closeEditBtn}
              >
                <Feather name="x" size={16} color="white" />
              </TouchableOpacity>
            </View>
            {selectedOverlay && (
              <CreativeTimeline
                overlay={selectedOverlay}
                videoDuration={videoDuration}
                currentTime={currentTime}
                setIsPlaying={setIsPlaying}
                updateOverlay={updateOverlay}
              />
            )}
            <View style={styles.editControls}>
              {selectedOverlay?.type === "text" && (
                <View style={styles.inputWrapper}>
                  <Text style={styles.controlLabel}>CONTENT</Text>
                  <TextInput
                    style={styles.miniInput}
                    value={selectedOverlay.content}
                    onChangeText={(t) =>
                      updateOverlay(selectedOverlay.id, { content: t })
                    }
                    placeholderTextColor={COLORS.textDim}
                  />
                </View>
              )}{" "}
              <TouchableOpacity
                style={styles.deleteBtn}
                onPress={() => {
                  setOverlays((prev) =>
                    prev.filter((o) => o.id !== selectedId)
                  );
                  setSelectedId(null);
                }}
              >
                <Feather name="trash-2" size={18} color="white" />
                <Text style={styles.deleteText}>Remove Layer</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const formatTime = (seconds: number) => {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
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
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 24,
    paddingTop: Platform.OS === "android" ? 40 : 10,
    paddingBottom: 20,
  },
  logoText: {
    color: COLORS.text,
    fontSize: 22,
    fontWeight: "900",
    letterSpacing: -0.5,
  },
  logoSubText: {
    color: COLORS.textDim,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 2,
    marginTop: 2,
  },
  exportBtn: {
    backgroundColor: COLORS.primary,
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
    shadowColor: COLORS.primary,
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  exportText: {
    color: "black",
    fontWeight: "800",
    fontSize: 12,
    marginRight: 6,
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.primary,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
  },
  statusText: { color: "black", fontWeight: "800", fontSize: 10 },
  stageContainer: {
    height: VIDEO_HEIGHT + 40,
    justifyContent: "center",
    alignItems: "center",
    zIndex: 10,
  },
  uploadPlaceholder: {
    width: SCREEN_WIDTH - 40,
    height: 220,
    backgroundColor: COLORS.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderStyle: "dashed",
    justifyContent: "center",
    alignItems: "center",
  },
  uploadIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: COLORS.surfaceHighlight,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
  },
  uploadText: { color: COLORS.text, fontSize: 18, fontWeight: "600" },
  uploadSub: { color: COLORS.textDim, fontSize: 14, marginTop: 4 },
  canvas: {
    width: SCREEN_WIDTH,
    height: VIDEO_HEIGHT,
    backgroundColor: "#000",
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.5,
    shadowRadius: 20,
  },
  bgVideo: { width: "100%", height: "100%" },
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
  scrubberTrackBackground: {
    height: 6,
    backgroundColor: COLORS.surfaceHighlight,
    borderRadius: 3,
    width: "100%",
    overflow: "hidden",
  },
  scrubberFill: {
    height: "100%",
    backgroundColor: COLORS.primary,
    borderRadius: 3,
  },
  globalTimeText: {
    color: COLORS.textDim,
    fontSize: 14,
    marginLeft: 16,
    width: 45,
    textAlign: "right",
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  controlDeck: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    padding: 24,
    overflow: "hidden",
  },
  deckTitle: {
    color: COLORS.textDim,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
  },
  menuContainer: { flex: 1 },
  changeVideoCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.surfaceHighlight,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: 24,
  },
  changeVideoText: {
    color: COLORS.primary,
    fontSize: 13,
    fontWeight: "700",
    marginLeft: 10,
  },
  gridRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 20,
  },
  toolCard: {
    width: (SCREEN_WIDTH - 48 - 20) / 3,
    height: 110,
    backgroundColor: COLORS.surfaceHighlight,
    borderRadius: 16,
    padding: 12,
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  toolIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 8,
  },
  toolLabel: { color: COLORS.text, fontSize: 13, fontWeight: "700" },
  toolSub: { color: COLORS.textDim, fontSize: 10, marginTop: 2 },
  editMenu: { flex: 1 },
  editHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 20,
    alignItems: "center",
  },
  closeEditBtn: {
    padding: 8,
    backgroundColor: COLORS.surfaceHighlight,
    borderRadius: 20,
  },
  editControls: { marginTop: 10 },
  inputWrapper: { marginBottom: 16 },
  controlLabel: {
    color: COLORS.textDim,
    fontSize: 10,
    fontWeight: "700",
    marginBottom: 8,
    marginLeft: 4,
  },
  miniInput: {
    backgroundColor: COLORS.bg,
    color: "white",
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    fontSize: 16,
  },
  deleteBtn: {
    backgroundColor: COLORS.surfaceHighlight,
    padding: 16,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
    borderWidth: 1,
    borderColor: COLORS.accent,
  },
  deleteText: { color: COLORS.accent, fontWeight: "700", marginLeft: 8 },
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

  // --- SUCCESS TICKET STYLES ---
  successCard: {
    backgroundColor: COLORS.bg,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: COLORS.primary,
    overflow: "hidden",
  },
  ticketTop: {
    backgroundColor: COLORS.primary,
    padding: 20,
    flexDirection: "row",
    alignItems: "center",
  },
  fileIconBadge: {
    width: 48,
    height: 48,
    backgroundColor: "rgba(0,0,0,0.1)",
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 16,
  },
  successTitle: {
    color: "black",
    fontSize: 16,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  successSub: {
    color: "rgba(0,0,0,0.6)",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 2,
  },
  checkCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "black",
    justifyContent: "center",
    alignItems: "center",
  },
  dashedLine: {
    height: 1,
    width: "100%",
    borderStyle: "dashed",
    borderWidth: 1,
    borderColor: COLORS.primaryDim,
    marginVertical: 0,
  },
  urlContainer: { padding: 20 },
  urlLabel: {
    color: COLORS.textDim,
    fontSize: 10,
    fontWeight: "bold",
    marginBottom: 8,
    letterSpacing: 1,
  },
  urlRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.surfaceHighlight,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  urlText: {
    color: COLORS.primary,
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
    marginRight: 10,
  },
  successActions: { flexDirection: "row", padding: 20, paddingTop: 0, gap: 12 },
  secondaryBtn: {
    flex: 1,
    backgroundColor: COLORS.surfaceHighlight,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  secondaryBtnText: { color: COLORS.text, fontWeight: "700" },
  primaryBtn: {
    flex: 2,
    backgroundColor: COLORS.primary,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
    shadowColor: COLORS.primary,
    shadowOpacity: 0.4,
    shadowRadius: 10,
  },
  primaryBtnText: { color: "black", fontWeight: "900", fontSize: 14 },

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
