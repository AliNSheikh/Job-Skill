FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --omit=dev
COPY . .
ENV PORT=8787 DATA_FILE=/app/data/db.json
EXPOSE 8787
CMD ["node", "src/index.js"]
