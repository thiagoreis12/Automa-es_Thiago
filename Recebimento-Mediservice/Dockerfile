FROM node:20-slim

WORKDIR /app

# Dependencias do sistema para Chromium/Playwright
RUN apt-get update && apt-get install -y --no-install-recommends \
    libnss3 libnspr4 libatk1.0-0 libatk-bridge2.0-0 libcups2 \
    libdbus-1-3 libdrm2 libxkbcommon0 libxcomposite1 libxdamage1 \
    libxfixes3 libxrandr2 libgbm1 libpango-1.0-0 libcairo2 \
    libasound2 libatspi2.0-0 libwayland-client0 \
    fonts-noto-color-emoji fonts-liberation \
    && rm -rf /var/lib/apt/lists/*

# Instalar dependencias do projeto
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm install -g tsx

# Instalar browsers do Playwright (apenas Chromium)
RUN npx playwright install chromium

# Copiar codigo fonte
COPY tsconfig.json ./
COPY src/ ./src/

# Criar pastas necessarias
RUN mkdir -p downloads/Analise downloads/Pagamento logs screenshots

# Variaveis de ambiente padrao para producao
ENV NODE_ENV=production
ENV HEADLESS=true
ENV LOG_LEVEL=info

CMD ["tsx", "src/index.ts"]