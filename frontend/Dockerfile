FROM node:20-slim

WORKDIR /app

ENV NODE_ENV=development \
    EXPO_NO_TELEMETRY=1

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

EXPOSE 19000 19001 19002 8081 19006

CMD ["npm", "run", "web"]


