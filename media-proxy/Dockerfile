FROM node:20-alpine
WORKDIR /app
COPY package.json ./
COPY server.js ./
COPY nimbus.js ./
ENV PORT=8080
EXPOSE 8080
CMD ["node", "server.js"]
