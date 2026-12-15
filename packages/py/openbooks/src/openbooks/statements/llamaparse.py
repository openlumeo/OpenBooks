"""Opt-in LlamaParse V2 word extraction from grounded page results."""

import json
import math
import re
import time
from collections.abc import Mapping
from urllib.parse import quote, urlsplit
from uuid import uuid4

from .ocr_cloud import (
    POLL_DEADLINE_SECONDS,
    POLL_INTERVAL_SECONDS,
    POLL_LIMIT,
    Backoff,
    HttpRequest,
    Transport,
    _CloudEngine,
    _json_object,
    _required_env,
    _send,
    encode_png,
    urlopen_transport,
)
from .ocr_providers import ConfigError, ProviderError, ProviderUnavailable
from .pdf_words import Word

API = "https://api.cloud.llamaindex.ai/api/v2/parse"
JOB_ID = re.compile(r"[A-Za-z0-9_-]{1,128}")
STORAGE_HOST = re.compile(r"(?:[a-z0-9-]+\.)*s3(?:\.[a-z0-9-]+)?\.amazonaws\.com")


def storage_url(value):
    if not isinstance(value, str):
        raise ProviderError("llamaparse missing grounded items URL")
    try:
        url = urlsplit(value)
        valid = (
            url.scheme == "https"
            and url.hostname
            and STORAGE_HOST.fullmatch(url.hostname)
            and url.username is None
            and url.password is None
            and url.port in (None, 443)
            and not url.fragment
        )
    except ValueError:
        valid = False
    if not valid:
        raise ProviderError("llamaparse returned an unsupported storage URL")
    return value


def _number(value):
    if (
        isinstance(value, bool)
        or not isinstance(value, (int, float))
        or not math.isfinite(value)
    ):
        raise ProviderError("llamaparse returned invalid coordinates")
    return float(value)


def grounded_words(body, scale, page_number, page_size):
    try:
        rows = [json.loads(line) for line in body.splitlines() if line.strip()]
    except (ValueError, UnicodeError):
        raise ProviderError("llamaparse returned invalid grounded items") from None
    if (
        len(rows) != 1
        or not isinstance(rows[0], dict)
        or rows[0].get("success") is not True
    ):
        raise ProviderError("llamaparse did not ground the complete page")
    page = rows[0]
    width, height = _number(page.get("page_width")), _number(page.get("page_height"))
    if (
        width <= 0
        or height <= 0
        or abs(width / height / (page_size[0] / page_size[1]) - 1) > 0.02
    ):
        raise ProviderError("llamaparse page geometry differs from the source")
    words = []

    def append(text, box, confidence):
        if not isinstance(text, str) or not text.strip() or not isinstance(box, dict):
            raise ProviderError("llamaparse returned an invalid word")
        x, y, w, h = (_number(box.get(key)) for key in ("x", "y", "w", "h"))
        if (
            _number(box.get("r", 0)) != 0
            or min(x, y) < 0
            or min(w, h) <= 0
            or x + w > width
            or y + h > height
        ):
            raise ProviderError("llamaparse returned an unsupported word box")
        conf = 0.0 if confidence is None else _number(confidence)
        if not 0 <= conf <= 1:
            raise ProviderError("llamaparse returned invalid confidence")
        pw, ph = page_size
        words.append(
            Word(
                text.strip(),
                x * pw / width,
                y * ph / height,
                (x + w) * pw / width,
                (y + h) * ph / height,
                page_number,
                conf,
                pw,
                ph,
            )
        )

    def walk(node, source):
        if isinstance(node, list):
            for child in node:
                walk(child, source)
        elif isinstance(node, dict):
            for key, child in node.items():
                if key == "words" and isinstance(child, list):
                    for word in child:
                        span = word.get("span") if isinstance(word, dict) else None
                        if (
                            not isinstance(span, list)
                            or len(span) != 2
                            or any(type(v) is not int for v in span)
                            or not 0 <= span[0] < span[1] <= len(source)
                        ):
                            raise ProviderError(
                                "llamaparse returned an invalid word span"
                            )
                        try:
                            text = source[span[0] : span[1]].decode("utf-8")
                        except UnicodeError:
                            raise ProviderError(
                                "llamaparse returned an invalid UTF-8 span"
                            ) from None
                        append(text, word.get("bbox"), word.get("confidence"))
                else:
                    walk(child, source)

    items = page.get("items")
    if not isinstance(items, list):
        raise ProviderError("llamaparse returned invalid items")
    for item in items:
        if not isinstance(item, dict):
            raise ProviderError("llamaparse returned invalid items")
        grounding = item.get("grounding", {})
        if not isinstance(grounding, dict) or grounding.get("source", "md") != "md":
            raise ProviderError("llamaparse returned unsupported grounding")
        source = item.get("md", "")
        if not isinstance(source, str):
            raise ProviderError("llamaparse returned invalid item text")
        before = len(words)
        walk(grounding, source.encode("utf-8"))
        if source.strip() and len(words) == before:
            raise ProviderError("llamaparse item lacks word grounding")
    extra = page.get("extraction_words", [])
    if not isinstance(extra, list):
        raise ProviderError("llamaparse returned invalid extraction words")
    for word in extra:
        if not isinstance(word, dict):
            raise ProviderError("llamaparse returned invalid extraction words")
        append(word.get("text"), word.get("bbox"), word.get("confidence"))
    if not words or len(words) > 20_000:
        raise ProviderError("llamaparse word count is outside the supported range")
    return words


class LlamaParseEngine(_CloudEngine):
    def __init__(
        self,
        config,
        environ: Mapping[str, str],
        transport: Transport = urlopen_transport,
        backoff: Backoff = Backoff(),
    ):
        key = _required_env(config, environ, "key", "LLAMA_CLOUD_API_KEY")
        super().__init__(config, (key,), backoff)
        self._tier = config.options.get("tier", "agentic_plus")
        if self._tier not in {"fast", "cost_effective", "agentic", "agentic_plus"}:
            raise ConfigError("unsupported llamaparse tier")
        self._key, self._transport = key, transport

    def _read(self, image, scale, page_number, page_size):
        boundary = "openbooks-" + uuid4().hex
        config = json.dumps(
            {
                "tier": self._tier,
                "version": "latest",
                "output_options": {"granular_bboxes": ["word", "line", "cell"]},
            }
        ).encode()
        body = (
            f'--{boundary}\r\nContent-Disposition: form-data; name="configuration"\r\n\r\n'.encode()
            + config
            + f'\r\n--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="page.png"\r\nContent-Type: image/png\r\n\r\n'.encode()
            + encode_png(image)
            + f"\r\n--{boundary}--\r\n".encode()
        )
        auth = {"Authorization": "Bearer " + self._key}
        submit = HttpRequest(
            "POST",
            API + "/upload",
            {**auth, "Content-Type": "multipart/form-data; boundary=" + boundary},
            body,
        )
        job = _json_object(
            _send(self._transport, submit, self.id, self._backoff), self.id
        ).get("id")
        if not isinstance(job, str) or not JOB_ID.fullmatch(job):
            raise ProviderError("llamaparse returned an invalid job ID")
        poll = HttpRequest("GET", API + "/" + quote(job, safe=""), auth)
        deadline = time.monotonic() + POLL_DEADLINE_SECONDS
        for _ in range(POLL_LIMIT):
            result = _json_object(
                _send(self._transport, poll, self.id, self._backoff), self.id
            )
            status = result.get("job", {}).get("status")
            if status == "COMPLETED":
                break
            if status not in {"PENDING", "PROCESSING", "RUNNING", "QUEUED"}:
                raise ProviderError(
                    "llamaparse job failed or returned an unknown status"
                )
            if time.monotonic() >= deadline:
                raise ProviderUnavailable("llamaparse job timed out")
            self._backoff.sleep(POLL_INTERVAL_SECONDS)
        else:
            raise ProviderUnavailable("llamaparse job timed out")
        location = result.get("result_content_metadata", {}).get("grounded_items", {})
        url = storage_url(
            location.get("presigned_url") if isinstance(location, dict) else location
        )
        download = _send(
            self._transport, HttpRequest("GET", url, {}), self.id, self._backoff
        )
        return grounded_words(download.body, scale, page_number, page_size)
