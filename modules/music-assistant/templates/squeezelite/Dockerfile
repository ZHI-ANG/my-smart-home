FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends squeezelite libasound2-plugins && rm -rf /var/lib/apt/lists/*
RUN printf "pcm.!default {\n  type pulse\n  fallback \"sysdefault\"\n}\nctl.!default {\n  type pulse\n  fallback \"sysdefault\"\n}\n" > /etc/asound.conf
ENTRYPOINT ["squeezelite"]
