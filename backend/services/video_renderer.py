import subprocess
import shutil
import logging
import os
import json
from pathlib import Path
from typing import List, Dict, Tuple

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

def get_executable_path(name: str) -> str:
    """Finds ffmpeg or ffprobe in common paths."""
    path = shutil.which(name)
    if path:
        return path
    for p in ['/opt/homebrew/bin/', '/usr/local/bin/', '/usr/bin/']:
        combined = Path(p) / name
        if combined.exists():
            return str(combined)
    return name

def get_video_resolution(video_path: Path) -> Tuple[int, int]:
    """Uses ffprobe to get the actual video width and height."""
    ffprobe = get_executable_path('ffprobe')
    try:
        cmd = [
            ffprobe, "-v", "error", "-select_streams", "v:0",
            "-show_entries", "stream=width,height", "-of", "csv=s=x:p=0",
            str(video_path)
        ]
        result = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        if result.returncode == 0:
            w, h = map(int, result.stdout.strip().split('x'))
            return w, h
    except Exception as e:
        logger.error(f"Error getting resolution: {e}")
    
    # Fallback to standard HD if detection fails
    return 1920, 1080

def cleanup_files(file_paths: List[Path]):
    for path in file_paths:
        try:
            if path.exists():
                os.remove(path)
                logger.info(f"Deleted temp file: {path.name}")
        except Exception as e:
            logger.error(f"Failed to delete {path}: {e}")

def render_video_with_overlays(
    input_video_path: Path,
    overlays: List[Dict],
    output_path: Path
) -> bool:
    temp_files_to_delete = [input_video_path]

    try:
        ffmpeg = get_executable_path('ffmpeg')
        if not input_video_path.exists():
            return False

        # 1. Detect Real Video Resolution
        vid_w, vid_h = get_video_resolution(input_video_path)
        logger.info(f"Detected Video Resolution: {vid_w}x{vid_h}")

        # --- Build FFmpeg Command ---
        cmd = [ffmpeg, "-i", str(input_video_path)]
        
        filter_chains = []
        current_bg_label = "[0:v]"
        input_index = 1
        overlay_label_idx = 1

        for overlay in overlays:
            o_type = overlay.get("type")
            content = overlay.get("content")
            
            # --- SCALING LOGIC START ---
            # Get dimensions sent from React Native
            canvas_w = float(overlay.get("canvas_width", 0))
            canvas_h = float(overlay.get("canvas_height", 0))
            
            raw_x = float(overlay.get("x", 0))
            raw_y = float(overlay.get("y", 0))
            raw_w = float(overlay.get("width", -1))
            raw_h = float(overlay.get("height", -1))

            # Calculate Scale Factor (Video / Canvas)
            # Default to 1.0 if canvas data is missing
            scale_x = vid_w / canvas_w if canvas_w > 0 else 1.0
            scale_y = vid_h / canvas_h if canvas_h > 0 else 1.0
            
            # Apply scaling
            final_x = int(raw_x * scale_x)
            final_y = int(raw_y * scale_y)
            final_w = int(raw_w * scale_x) if raw_w > 0 else -1
            final_h = int(raw_h * scale_y) if raw_h > 0 else -1
            # --- SCALING LOGIC END ---

            start = overlay.get("startTime", 0)
            end = overlay.get("endTime", 0)
            enable_expr = f"between(t,{start},{end})"

            if o_type == "text":
                text_content = content.replace(":", "\\:").replace("'", "'\\''")
                next_label = f"[v{overlay_label_idx}]"
                
                # --- INCREASED FONT SCALING ---
                # We use the scale_x factor directly to map mobile font size to video
                # Base size 80 provides a much larger default than 40
                font_size = int(80 * (vid_w / 1000)) 
                
                filter_chains.append(
                    f"{current_bg_label}drawtext=text='{text_content}':"
                    f"x={final_x}:y={final_y}:fontsize={font_size}:fontcolor=white:"
                    f"shadowcolor=black:shadowx=4:shadowy=4:"
                    f"enable='{enable_expr}'{next_label}"
                )
                current_bg_label = next_label
                overlay_label_idx += 1

            elif o_type in ["image", "video"]:
                asset_path = Path(content)
                if not asset_path.exists(): continue
                if asset_path not in temp_files_to_delete: temp_files_to_delete.append(asset_path)

                if o_type == "image": cmd.extend(["-loop", "1", "-i", str(asset_path)])
                else: cmd.extend(["-i", str(asset_path)])

                scaled_label = f"[scaled{input_index}]"
                
                # Ensure dimensions are even (FFmpeg requirement for some codecs)
                if final_w > 0 and final_h > 0:
                    # Make sure w/h are divisible by 2
                    final_w = final_w + 1 if final_w % 2 != 0 else final_w
                    final_h = final_h + 1 if final_h % 2 != 0 else final_h
                    
                    filter_chains.append(f"[{input_index}:v]scale={final_w}:{final_h}{scaled_label}")
                else:
                    scaled_label = f"[{input_index}:v]"

                next_label = f"[v{overlay_label_idx}]"
                filter_chains.append(
                    f"{current_bg_label}{scaled_label}overlay={final_x}:{final_y}:"
                    f"enable='{enable_expr}':eof_action=pass{next_label}"
                )
                
                current_bg_label = next_label
                input_index += 1
                overlay_label_idx += 1

        if filter_chains:
            cmd.extend(["-filter_complex", ";".join(filter_chains)])
            cmd.extend(["-map", current_bg_label])
        else:
            cmd.extend(["-map", "0:v"])

        cmd.extend(["-map", "0:a?", "-c:v", "libx264", "-preset", "ultrafast", 
                   "-crf", "26", "-c:a", "aac", "-movflags", "+faststart", "-y", str(output_path)])

        logger.info(f"Running: {' '.join(cmd)}")
        result = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        
        if result.returncode != 0:
            logger.error(f"FFmpeg Error: {result.stderr}")
            return False
        return True

    except Exception as e:
        logger.error(f"Render Exception: {str(e)}")
        return False
    finally:
        cleanup_files(temp_files_to_delete)