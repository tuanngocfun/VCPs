FROM node:24-alpine AS build
WORKDIR /lab
COPY package.json package-lock.json ./
RUN npm ci --include=dev --no-audit --no-fund
COPY index.html ./
COPY src/ ./src/
COPY public/ ./public/
RUN npm run build

FROM node:24-alpine
WORKDIR /lab
ENV NODE_ENV=production
COPY --from=build /lab/dist/ ./dist/
COPY package.json server.js ./
USER node
EXPOSE 3000
CMD ["node", "server.js"]
