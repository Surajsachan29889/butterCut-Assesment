# Quick Start Guide

## 🚀 Get Started in 5 Minutes

### 1. Install Dependencies

**Frontend:**
```bash
cd frontend
npm install
```

**Backend:**
```bash
cd backend
pip install -r requirements.txt
```

**ffmpeg (if not installed):**
```bash
brew install ffmpeg  # macOS
```

### 2. Start Backend

```bash
cd backend
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

Verify it's running:
```bash
curl http://localhost:8000/health
# Should return: {"status":"healthy"}
```

### 3. Start Frontend

```bash
cd frontend
npm start
```

Choose how to run:
- Press `i` for iOS Simulator
- Press `a` for Android Emulator
- Scan QR code with Expo Go app

### 4. Test the App

1. **Select a Video**: Tap "Select Video" → Choose a video
2. **Add Overlay**: Currently need to add via code (see below)
3. **Drag Overlay**: Drag it around the video preview
4. **Set Timing**: Adjust start/end times in the timing controls
5. **Submit**: Tap "Submit Video" → Get job_id
6. **Check Status**: Poll `/status/{job_id}` endpoint
7. **Download**: Get result from `/result/{job_id}` when ready

### 5. Quick Test: Add Sample Overlay

To quickly test overlays, temporarily modify `App.tsx`:

```typescript
// In App.tsx, around line 26, change:
const [overlays, setOverlays] = useState<Overlay[]>([]);

// To:
const [overlays, setOverlays] = useState<Overlay[]>([
  {
    id: 'test-1',
    type: 'text',
    content: 'Hello World!',
    x: 100,
    y: 100,
    startTime: 0,
    endTime: 10,
  }
]);
```

Now when you select a video, you'll see the text overlay that you can drag around!

### 6. Test Backend Processing

After submitting a video:

```bash
# Replace <job_id> with the ID from the upload response
curl http://localhost:8000/status/<job_id>

# When status is "completed":
curl http://localhost:8000/result/<job_id> -o output.mp4

# Play the video to verify overlays were rendered
open output.mp4  # macOS
```

## 📱 Testing on Physical Device

1. Make sure your phone and computer are on the same Wi-Fi network
2. Find your computer's local IP:
   ```bash
   ifconfig | grep "inet " | grep -v 127.0.0.1
   ```
3. Update `API_BASE_URL` in `frontend/App.tsx`:
   ```typescript
   const API_BASE_URL = 'http://YOUR_LOCAL_IP:8000';
   ```
4. Restart the frontend
5. Scan QR code with Expo Go app

## ✅ Success Indicators

- ✅ Backend health check returns `{"status":"healthy"}`
- ✅ Video selection works in app
- ✅ Overlays appear on video preview
- ✅ Dragging overlays updates their position
- ✅ Submit returns a job_id
- ✅ Status endpoint shows job progress
- ✅ Result endpoint returns processed video

## 🆘 Common Issues

**Backend won't start:**
- Check Python version: `python3 --version` (need 3.10+)
- Install dependencies: `pip install -r requirements.txt`

**Frontend network errors:**
- Check `API_BASE_URL` in `App.tsx`
- Ensure backend is running
- Check firewall settings

**ffmpeg errors:**
- Install ffmpeg: `brew install ffmpeg`
- Verify: `ffmpeg -version`

**Overlays not showing:**
- Check `currentTime` state (currently dummy value)
- Verify overlay `startTime` and `endTime` values
- Check overlay `x` and `y` positions are visible

