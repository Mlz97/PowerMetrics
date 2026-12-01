FROM python:3.12-slim
# ffmpeg normalizes uploads (iPhone .mov/HEVC) and re-encodes the tracked video; OpenCV needs libgl and glib
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg libgl1 libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /service
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
# The heavy pose model (model_complexity=2) is not in the wheel: MediaPipe downloads it on first use into
# site-packages, which the non-root user cannot write. Fetch it at build time so analyses never need it.
RUN python -c "import mediapipe as mp; mp.solutions.pose.Pose(model_complexity=2).close()" \
    && test -s /usr/local/lib/python3.12/site-packages/mediapipe/modules/pose_landmark/pose_landmark_heavy.tflite
COPY app ./app
RUN useradd --system --uid 1001 pwr && mkdir -p /data/videos && chown pwr /data/videos
USER pwr
WORKDIR /service/app
ENV PWR_REQUIRE_FFMPEG=true
EXPOSE 8000
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
