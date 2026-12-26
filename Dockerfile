FROM node:22-alpine

WORKDIR /usr/src/app

# Install dependencies first for caching
COPY package*.json ./
RUN npm install

# Copy source code
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src

# Build TypeScript
RUN npm run build

# Expose the app port
EXPOSE 3000

# Start the application
CMD ["node", "dist/index.js"]