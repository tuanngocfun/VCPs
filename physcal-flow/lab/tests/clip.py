"""Generate a small test video with a moving square and one synthetic impulse."""
import sys
import av
import numpy as np

with av.open(sys.argv[1], "w") as container:
    video = container.add_stream("libvpx", rate=12)
    video.codec_context.width, video.codec_context.height, video.codec_context.pix_fmt = 160, 120, "yuv420p"
    audio = container.add_stream("libopus", rate=48000)
    audio.codec_context.layout = "mono"
    for i in range(84):
        image = np.zeros((120, 160, 3), dtype=np.uint8)
        image[30:80, i:i+40] = [220, 140, 0]
        f = av.VideoFrame.from_ndarray(image, format="rgb24")
        f.pts = i
        container.mux(video.encode(f))
        samples = np.zeros((1,4000), dtype=np.int16)
        if i == 24:
            samples[0, :10] = 16000
        a = av.AudioFrame.from_ndarray(samples, format="s16", layout="mono")
        a.pts, a.sample_rate = i*4000,48000
        container.mux(audio.encode(a))
    container.mux(video.encode())
    container.mux(audio.encode())
