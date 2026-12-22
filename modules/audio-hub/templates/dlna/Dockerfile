FROM ubuntu:24.04
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
    gmediarender \
    gstreamer1.0-alsa \
    gstreamer1.0-plugins-base \
    gstreamer1.0-plugins-good \
    gstreamer1.0-plugins-bad \
    gstreamer1.0-plugins-ugly \
    gstreamer1.0-libav \
    libasound2-plugins \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*
RUN printf "pcm.!default {\n  type pulse\n  fallback \"sysdefault\"\n}\nctl.!default {\n  type pulse\n  fallback \"sysdefault\"\n}\n" > /etc/asound.conf
ENTRYPOINT ["gmediarender"]
