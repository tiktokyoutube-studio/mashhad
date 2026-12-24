FROM node:20-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg fonts-noto-core fonts-noto-naskh-arabic fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY server.js /app/server.js
COPY package.json /app/package.json
ENV PORT=7860
EXPOSE 7860
CMD ["node","/app/server.js"]
