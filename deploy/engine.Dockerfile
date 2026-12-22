FROM rust:1.92-slim AS rust-ml-build
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-dev \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /build
COPY packages/rust/openbooks-ml/Cargo.toml packages/rust/openbooks-ml/Cargo.lock ./
COPY packages/rust/openbooks-ml/src ./src
RUN cargo build --release --locked --features onnx

FROM python:3.12-slim
ARG PREFETCH_EASYOCR=0
ARG OPENBOOKS_RETENTION_ENABLED=0
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends libglib2.0-0 libgomp1 tesseract-ocr tesseract-ocr-eng \
    && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir torch torchvision --index-url https://download.pytorch.org/whl/cpu
ENV PYTHONUNBUFFERED=1 PIP_DISABLE_PIP_VERSION_CHECK=1 EASYOCR_MODULE_PATH=/opt/easyocr \
    OPENBOOKS_OCR_PROVIDER=ocria-nano OPENBOOKS_MODELS_DIR=/app/models OPENBOOKS_RUST_REQUIRED=1 \
    OPENBOOKS_RUST_ML=1 OPENBOOKS_RUST_ONNX_THREADS=2 \
    OPENBOOKS_RUST_ORT_LIBRARY=/opt/liteparse/models/ocria-nano/runtime/libonnxruntime.so \
    LITEPARSE_MODEL_DIR=/opt/liteparse/models OPENBOOKS_FREEZE_STARTUP_GC=1

COPY models/roles_head.pt models/roles_calibration.json models/roles_model_card.json ./models/
COPY packages/py/openbooks/ ./packages/py/openbooks/
COPY server/ ./server/
COPY scripts/export_onnx_roles.py scripts/eval_agami.py ./scripts/
COPY --from=rust-ml-build /build/target/release/lib_openbooks_ml.so /tmp/_openbooks_ml.so
RUN if [ "$OPENBOOKS_RETENTION_ENABLED" = "1" ]; then SERVER_EXTRAS="scan,retention"; else SERVER_EXTRAS="scan"; fi \
    && pip install --no-cache-dir "./packages/py/openbooks[ocria,office]" "./server[$SERVER_EXTRAS]" \
    && python -c "import shutil; from pathlib import Path; import openbooks.statements; shutil.copy2('/tmp/_openbooks_ml.so', Path(openbooks.statements.__file__).parent / '_openbooks_ml.so')" \
    && install -d /opt/easyocr /opt/liteparse/models \
    && LITEPARSE_MODEL_DIR=/opt/liteparse/models lit models pull ocria-nano@1.0.0 \
    && pip install --no-cache-dir onnx onnxscript \
    && env -u OPENBOOKS_RUST_REQUIRED python scripts/export_onnx_roles.py --dynamic --synthetic --out /tmp/rust-role-model \
    && cp /tmp/rust-role-model/role-net.dynamic.onnx ./models/role-net.dynamic.onnx \
    && python -c "import hashlib; from pathlib import Path; p=Path('models/role-net.dynamic.onnx'); p.with_suffix(p.suffix + '.sha256').write_text(hashlib.sha256(p.read_bytes()).hexdigest(), encoding='ascii')" \
    && pip uninstall -y onnx onnxscript onnx-ir \
    && python -c "from openbooks.statements.roles import RoleModel; from openbooks.statements.rust_inference import RustOnnxNet; model=RoleModel.load(); assert model is not None and isinstance(model.net, RustOnnxNet), 'Rust RoleNet is not active'" \
    && pip check \
    && tesseract --list-langs | grep -x eng \
    && useradd --system --uid 10001 openbooks \
    && chown -R openbooks:openbooks /opt/liteparse /opt/easyocr

COPY deploy/ready.py ./
USER openbooks
RUN if [ "$PREFETCH_EASYOCR" = "1" ]; then python -c "import easyocr; easyocr.Reader(['en'], gpu=False, verbose=False)"; fi
CMD ["python", "-m", "uvicorn", "openbooks_server.app:app", "--host", "0.0.0.0", "--port", "8765", "--limit-concurrency", "8", "--timeout-graceful-shutdown", "120"]
