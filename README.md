# Buttercut Video Overlay Editor

## Project Overview

Buttercut is a mobile-friendly video overlay editor backed by a FastAPI rendering service.  
Users import a base video, add text/image/video overlays on a canvas, and the backend renders a final composited MP4 using ffmpeg.

Core features:

- **Overlay editor**: Drag, resize, and time overlays (text, images, PiP videos).
- **Timeline control**: Scrub global time and adjust per-overlay in/out points.
- **Async rendering jobs**: Upload footage + overlay config, then poll for status until the render is ready.
- **Downloadable result**: Get a shareable MP4 from the backend.

## Tech Stack

- **Frontend**
  - React Native / Expo (web target)
  - `expo-av` for video playback
  - `expo-image-picker` for media selection
  - `expo-haptics` for tactile feedback
  - `@react-native-community/slider` for the scrubber UI

- **Backend**
  - FastAPI
  - Uvicorn ASGI server
  - Python `subprocess` + ffmpeg for video composition

- **Infrastructure / Tooling**
  - Docker (separate `frontend` and `backend` images)
  - `docker-compose` to run both services together
  - ffmpeg (installed in backend container)

## Setup

### 1. Prerequisites

- Node.js 18+ (for local frontend dev)
- Python 3.11+ (for local backend dev)
- ffmpeg (only needed locally; Docker image already installs it)
- Docker + Docker Compose (for containerized setup)

### 2. Backend Setup (Local)

From repo root:

```bash
cd backend
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
```

Run the API:

```bash
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

The backend will be available at `http://localhost:8000`.

#### ffmpeg (local only)

- macOS (brew):

```bash
brew install ffmpeg
```

- Ubuntu/Debian:

```bash
sudo apt-get update
sudo apt-get install -y ffmpeg
```

The backend image already installs ffmpeg via `apt` in `backend/Dockerfile`, so no extra steps are needed when using Docker.

### 3. Frontend Setup (Local)

From repo root:

```bash
cd frontend
npm install
```

Run Expo web:

```bash
npm run web
```

By default, Expo web runs on `http://localhost:19006`.

#### Pointing frontend → backend

In `frontend/App.tsx` there is an `API_BASE_URL` constant. For local dev without Docker, set it to:

```ts
const API_BASE_URL = "http://localhost:8000";
```

When running inside Docker Compose, the compose file already wires `API_BASE_URL=http://backend:8000` for the frontend container.

## Docker Setup

From the project root:

```bash
docker-compose up --build
```

This will:

- Build and run **backend**:
  - Based on `python:3.11-slim`
  - Installs ffmpeg
  - Serves FastAPI on `http://localhost:8000`
- Build and run **frontend**:
  - Based on `node:20-slim`
  - Runs `npm run web`
  - Serves Expo web on `http://localhost:19006`

Volumes:

- `backend/jobs/` and `backend/output/` are mounted into the backend container so rendered files persist.

## API Documentation

### Base URL

- Local dev: `http://localhost:8000`
- Docker Compose: `http://localhost:8000`

### Health Check

**GET** `/health`

- **Response 200**

```json
{ "status": "healthy" }
```

### Upload Video + Overlays

**POST** `/upload`

- **Content-Type**: `multipart/form-data`
- **Fields**:
  - `video`: the base video file (`UploadFile`)
  - `overlays`: JSON string describing overlay layers (text/image/video)
  - `overlay_files`: optional list of files referenced by overlays (`UploadFile[]`)

**Overlay JSON shape** (simplified):

```json
[
  {
    "id": "string",
    "type": "text | image | video",
    "content": "TEXT OR FILENAME",
    "x": 100,
    "y": 150,
    "width": 200,
    "height": 80,
    "startTime": 0,
    "endTime": 5,
    "canvas_width": 390,
    "canvas_height": 219
  }
]
```

- For `text` overlays: `content` is the actual text string.
- For `image` / `video` overlays:
  - In the JSON, `content` is a **filename** (e.g., `"overlay1.png"`) that must match a file uploaded in `overlay_files`.
  - The backend maps filenames → real paths and passes them to ffmpeg.

**Response 200**

```json
{ "job_id": "uuid-string" }
```

### Check Job Status

**GET** `/status/{job_id}`

- **Path params**:
  - `job_id`: UUID returned by `/upload`

**Responses**

- **200 OK** (job exists):

```json
{
  "status": "processing",
  "percentage": 42
}
```

- `status` values:
  - `"pending"`: queued
  - `"processing"`: ffmpeg running (may include `percentage`)
  - `"completed"`: final MP4 ready to download
  - `"failed"`: job failed

- **404** if `job_id` is unknown.

### Download Result

**GET** `/result/{job_id}`

- Serves the final MP4 file if the job is `completed`.

**Responses**

- **200 OK** – `Content-Type: video/mp4`, streaming the file.
- **400** – job not ready or failed:

```json
{ "detail": "Job processing failed" }
```

or

```json
{ "detail": "Job not ready. Current status: processing" }
```

- **404** – job not found or file missing.

## Example Request/Response Flow

### Example: Upload with a text overlay

`overlays` JSON:

```json
[
  {
    "id": "1",
    "type": "text",
    "content": "Tap to Edit",
    "x": 100,
    "y": 120,
    "width": 160,
    "height": 60,
    "startTime": 0,
    "endTime": 5,
    "canvas_width": 390,
    "canvas_height": 219
  }
]
```

**cURL upload**

```bash
curl -X POST "http://localhost:8000/upload" \
  -F "video=@/path/to/video.mp4" \
  -F 'overlays=[{"id":"1","type":"text","content":"Tap to Edit","x":100,"y":120,"width":160,"height":60,"startTime":0,"endTime":5,"canvas_width":390,"canvas_height":219}]'
```

**Upload Response**

```json
{ "job_id": "c6f1b8a0-2c0b-4a63-bdd6-7f9cf73a9e55" }
```

**Poll Status**

```bash
curl "http://localhost:8000/status/c6f1b8a0-2c0b-4a63-bdd6-7f9cf73a9e55"
```

Example response while rendering:

```json
{
  "status": "processing",
  "percentage": 37
}
```

When completed:

```json
{
  "status": "completed"
}
```

**Download Result**

```bash
curl -o result.mp4 "http://localhost:8000/result/c6f1b8a0-2c0b-4a63-bdd6-7f9cf73a9e55"
```

## How to Run the Demo

### Option 1: Local (no Docker)

1. **Start backend**

   ```bash
   cd backend
   python -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   uvicorn main:app --reload --host 0.0.0.0 --port 8000
   ```

2. **Start frontend (web)**

   ```bash
   cd ../frontend
   npm install
   npm run web
   ```

3. **Open the editor UI**

   - Visit `http://localhost:19006` in your browser.
   - Import a video, add overlays, export.
   - The app calls the backend on `http://localhost:8000`.

### Option 2: Docker Compose

From the project root:

```bash
docker-compose up --build
```

- Open the frontend at `http://localhost:19006`.
- Backend is available at `http://localhost:8000` (reachable from the frontend container as `http://backend:8000`).
- Use the UI the same way: import video → add overlays → export → wait for render → download link.

# butterCut-Assesment
