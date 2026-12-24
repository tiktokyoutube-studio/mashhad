---
title: Mashhad Render
emoji: 🎬
colorFrom: purple
colorTo: pink
sdk: docker
app_port: 7860
pinned: false
---

# مشهد — سيرفر الرندر

يستقبل مشروع المونتاج (manifest + أصول) ويرندر MP4 بـ ffmpeg.

- `GET /health` — للتنبيه/التأكد إن السيرفر صاحي.
- `POST /api/jobs` — ينشئ مهمة، يرجّع `{id}`.
- `PUT /api/jobs/:id/asset/:name` — يرفع أصل (بايتات خام).
- `POST /api/jobs/:id/start` — يبدأ الرندر.
- `GET /api/jobs/:id` — الحالة والنسبة.
- `GET /api/jobs/:id/out` — ملف MP4.

حد أقصى 200MB للمشروع، تنضيف بعد ساعة، مهمة واحدة في نفس الوقت.
