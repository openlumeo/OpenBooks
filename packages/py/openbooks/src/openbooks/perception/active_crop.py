"""Bounded blind retries on host-approved local raster inputs."""

from io import BytesIO
from multiprocessing import get_context
from time import monotonic


def open_page(source):
    from PIL import Image

    if type(source) is not bytes or len(source) > 20 * 1024**2:
        raise ValueError
    image = Image.open(BytesIO(source), formats=["PNG"])
    if image.width * image.height > 16_000_000 or image.is_animated:
        raise ValueError
    image.load()
    return image


def _run(send, recognize, crops):
    with send:
        for crop in crops:
            raw = recognize(crop)
            if type(raw) is not str or len(raw) > 22:
                return
            send.send_bytes(raw.encode("ascii"))


def reread(image, cells, recognize):
    if len(cells) > 15:
        raise ValueError
    crops = []
    pixels = 0
    for cell in cells:
        x, y, r, b = cell.box
        dx, dy = round((r - x) * 0.15), round((b - y) * 0.15)
        box = (
            max(0, x - dx),
            max(0, y - dy),
            min(image.width, r + dx),
            min(image.height, b + dy),
        )
        pixels += (box[2] - box[0]) * (box[3] - box[1])
        if pixels > 4_000_000:
            raise ValueError
        buf = BytesIO()
        image.crop(box).convert("RGB").save(buf, format="PNG")
        crops.append(buf.getvalue())
    ctx = get_context("spawn")
    recv, send = ctx.Pipe(duplex=False)
    worker = ctx.Process(target=_run, args=(send, recognize, crops), daemon=True)
    deadline = monotonic() + 10
    with recv, send:
        worker.start()
        send.close()
        try:
            result = []
            for _ in crops:
                if not recv.poll(max(0, deadline - monotonic())):
                    raise TimeoutError
                result.append(recv.recv_bytes(22).decode("ascii"))
            return result
        finally:
            if worker.is_alive():
                worker.kill()
            worker.join()
