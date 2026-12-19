import json

import numpy as np
import pytest

from openbooks.statements.llamaparse import (
    LlamaParseEngine,
    grounded_words,
    storage_url,
)
from openbooks.statements.ocr_cloud import Backoff, HttpResponse
from openbooks.statements.ocr_providers import (
    CapabilityRefused,
    ProviderConfig,
    ProviderError,
    ProviderSettings,
    select_engine,
)


def sidecar():
    return json.dumps(
        {
            "page_number": 1,
            "page_width": 100,
            "page_height": 200,
            "success": True,
            "items": [
                {
                    "md": "शेष 12.00",
                    "grounding": {
                        "source": "md",
                        "lines": [
                            {
                                "words": [
                                    {
                                        "span": [0, 9],
                                        "bbox": {"x": 1, "y": 2, "w": 10, "h": 4},
                                        "confidence": 0.95,
                                    },
                                    {
                                        "span": [10, 15],
                                        "bbox": {"x": 20, "y": 2, "w": 10, "h": 4},
                                        "confidence": 0.9,
                                    },
                                ]
                            }
                        ],
                    },
                }
            ],
            "extraction_words": [],
        },
        ensure_ascii=False,
    ).encode()


def test_grounded_words_use_utf8_spans_and_source_geometry():
    words = grounded_words(sidecar(), 1, 3, (200, 400))
    assert [w.text for w in words] == ["शेष", "12.00"]
    assert (words[1].x0, words[1].y0, words[1].x1, words[1].y1, words[1].page) == (
        40,
        4,
        60,
        12,
        3,
    )


@pytest.mark.parametrize(
    "url",
    [
        "http://s3.amazonaws.com/a",
        "https://127.0.0.1/a",
        "https://s3.amazonaws.com.evil.test/a",
        "https://user@s3.amazonaws.com/a",
    ],
)
def test_untrusted_storage_urls_refused(url):
    with pytest.raises(ProviderError):
        storage_url(url)


def test_missing_or_invalid_grounding_refused():
    with pytest.raises(ProviderError):
        grounded_words(b'{"success":false}', 1, 1, (100, 200))
    data = json.loads(sidecar())
    data["items"][0]["grounding"]["lines"][0]["words"][0]["span"] = [1, 3]
    with pytest.raises(ProviderError):
        grounded_words(json.dumps(data).encode(), 1, 1, (100, 200))


def test_opt_in_and_complete_mock_job():
    cfg = ProviderConfig("llama", "llamaparse", {}, {}, True)
    settings = ProviderSettings("llama", None, True, {"llama": cfg})
    env = {"LLAMA_CLOUD_API_KEY": "test-key"}
    with pytest.raises(CapabilityRefused):
        select_engine(settings, env)
    calls = []
    responses = iter(
        [
            HttpResponse(200, {}, b'{"id":"job-1"}'),
            HttpResponse(
                200,
                {},
                b'{"job":{"status":"COMPLETED"},"result_content_metadata":{"grounded_items":{"presigned_url":"https://bucket.s3.amazonaws.com/key"}}}',
            ),
            HttpResponse(200, {}, sidecar()),
        ]
    )

    def transport(request):
        calls.append(request)
        return next(responses)

    engine = LlamaParseEngine(cfg, env, transport, Backoff(sleep=lambda _: None))
    words = engine.read_page(np.zeros((20, 10), dtype=np.uint8), 1, 1, (100, 200))
    assert len(words) == 2 and [c.method for c in calls] == ["POST", "GET", "GET"]
    assert "Authorization" not in calls[-1].headers
    assert b'"granular_bboxes": ["word", "line", "cell"]' in calls[0].body
