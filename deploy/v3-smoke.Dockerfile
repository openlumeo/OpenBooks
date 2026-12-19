FROM python:3.13-slim
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-eng fonts-liberation \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY packages/py/openbooks/src/openbooks /app/openbooks
COPY scripts/v3_smoke.py /app/
RUN pip install --no-cache-dir jsonschema==4.26.0 'jsonschema-rs>=0.64,<0.65' openpyxl==3.1.5 pypdfium2==5.15.2 Pillow==13.0.0
ENV PYTHONDONTWRITEBYTECODE=1 OMP_THREAD_LIMIT=1 V3_FONT=/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf
USER 65534:65534
CMD ["python", "/app/v3_smoke.py"]
