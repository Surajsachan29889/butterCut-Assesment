import json
import os
import uuid
import asyncio
import random
import time
from pathlib import Path
from typing import Dict, Optional
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, BackgroundTasks
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from services.video_renderer import render_video_with_overlays

app = FastAPI(title="Video Editing API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

JOBS_DIR = Path("jobs")
OUTPUT_DIR = Path("output")
JOBS_DIR.mkdir(exist_ok=True)
OUTPUT_DIR.mkdir(exist_ok=True)

job_statuses: Dict[str, str] = {}
job_start_times: Dict[str, float] = {}

async def process_video(job_id: str, video_path: Path, overlays_data: list, output_dir: Path):
    try:
        print(f"Starting processing for job {job_id}")
        job_statuses[job_id] = "processing"
        job_start_times[job_id] = time.time()
        
        output_path = output_dir / f"{job_id}.mp4"
        
        print(f"Rendering video with {len(overlays_data)} overlays")
        print(f"Input: {video_path}, Output: {output_path}")
        
        success = await asyncio.to_thread(
            render_video_with_overlays,
            video_path,
            overlays_data,
            output_path
        )
        
        if success and output_path.exists():
            job_statuses[job_id] = "completed"
            if job_id in job_start_times:
                del job_start_times[job_id]
            print(f"Job {job_id} completed successfully")
        else:
            job_statuses[job_id] = "failed"
            if job_id in job_start_times:
                del job_start_times[job_id]
            print(f"Job {job_id} failed - success: {success}, output exists: {output_path.exists()}")
    except Exception as e:
        job_statuses[job_id] = "failed"
        if job_id in job_start_times:
            del job_start_times[job_id]
        print(f"Processing failed for job {job_id}: {str(e)}")
        import traceback
        traceback.print_exc()

@app.get("/health")
async def health_check():
    return {"status": "healthy"}

@app.get("/status/{job_id}")
async def get_job_status(job_id: str):
    if job_id not in job_statuses:
        raise HTTPException(status_code=404, detail="Job not found")
    
    status = job_statuses[job_id]
    response = {"status": status}
    
    if status == "processing" and job_id in job_start_times:
        elapsed = time.time() - job_start_times[job_id]
        estimated_total = 30
        percentage = min(90, int((elapsed / estimated_total) * 90))
        response["percentage"] = max(5, percentage)
    
    return response

@app.get("/result/{job_id}")
async def get_job_result(job_id: str):
    if job_id not in job_statuses:
        raise HTTPException(status_code=404, detail="Job not found")
    
    status = job_statuses[job_id]
    
    if status != "completed":
        if status == "failed":
            raise HTTPException(status_code=400, detail="Job processing failed")
        raise HTTPException(status_code=400, detail=f"Job not ready. Current status: {status}")
    
    output_path = OUTPUT_DIR / f"{job_id}.mp4"
    
    if not output_path.exists():
        raise HTTPException(status_code=404, detail="Output file not found")
    
    return FileResponse(
        path=str(output_path),
        media_type="video/mp4",
        filename=f"{job_id}.mp4"
    )

@app.post("/upload")
async def upload_video(
    background_tasks: BackgroundTasks,
    video: UploadFile = File(...),
    overlays: str = Form(...),
    overlay_files: list[UploadFile] = File(None)
):
    try:
        job_id = str(uuid.uuid4())
        job_statuses[job_id] = "pending"
        
        job_dir = JOBS_DIR / job_id
        job_dir.mkdir(exist_ok=True)
        
        video_path = job_dir / video.filename
        with open(video_path, "wb") as f:
            content = await video.read()
            f.write(content)
        
        overlays_data = json.loads(overlays)
        
        overlay_file_map = {}
        if overlay_files:
            for overlay_file in overlay_files:
                if overlay_file.filename:
                    file_path = job_dir / overlay_file.filename
                    with open(file_path, "wb") as f:
                        content = await overlay_file.read()
                        f.write(content)
                    overlay_file_map[overlay_file.filename] = str(file_path)
        
        for overlay in overlays_data:
            if overlay.get("type") in ["image", "video"]:
                filename = overlay.get("content", "")
                if filename in overlay_file_map:
                    overlay["content"] = overlay_file_map[filename]
                    print(f"Mapped overlay file: {filename} -> {overlay_file_map[filename]}")
                else:
                    print(f"Warning: Overlay file not found for {filename}. Available files: {list(overlay_file_map.keys())}")
        
        job_metadata = {
            "job_id": job_id,
            "video_filename": video.filename,
            "video_path": str(video_path),
            "overlays": overlays_data,
            "status": "pending"
        }
        
        metadata_path = job_dir / "metadata.json"
        with open(metadata_path, "w") as f:
            json.dump(job_metadata, f, indent=2)
        
        background_tasks.add_task(
            process_video,
            job_id,
            video_path,
            overlays_data,
            OUTPUT_DIR
        )
        
        return {"job_id": job_id}
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid overlays JSON")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Upload failed: {str(e)}")

