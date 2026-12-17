# Builds the game and packs it with its small server, which also links players together.
#
#   docker build -t hollow-hill .
#   docker run -d --name hollow-hill -p 8083:80 --restart unless-stopped hollow-hill
#
# Then open http://<server-address>:8083 on the iPad. (Or use ./deploy.sh.)

# Step 1: build the game with Node (this part is thrown away afterwards).
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY src ./src
COPY server ./server
# The beach house's name (deploy.sh passes it from .env)
ARG VITE_HOUSE_NAME=
ENV VITE_HOUSE_NAME=$VITE_HOUSE_NAME
RUN npm run build

# Step 2: keep only the server and the built files (the dist/ folder).
FROM node:24-alpine
ENV NODE_ENV=production PORT=80
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server ./server
COPY --from=build /app/dist ./dist
USER node
EXPOSE 80
CMD ["node", "server/index.js"]
