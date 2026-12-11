FROM node:22-bookworm-slim AS frontend
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html studio.html tsconfig.json vite.config.ts ./
COPY public/ public/
COPY shared/ shared/
COPY src/ src/
COPY output/pdf/ output/pdf/
RUN npm run build:studio

FROM python:3.12-slim-bookworm
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY backend/app/ backend/app/
COPY shared/ shared/
COPY public/assets/photos/ public/assets/photos/
COPY --from=frontend /app/dist/ dist/
COPY --from=frontend /app/dist-studio/ dist-studio/
EXPOSE 8000
CMD ["sh", "-c", "exec python -m uvicorn backend.app.main:app --host 0.0.0.0 --port \"${PORT:-8000}\""]
