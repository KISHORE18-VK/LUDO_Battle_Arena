# Ludo Battle Arena - Frontend Dockerfile (development)
FROM node:18-alpine

WORKDIR /app

# Copy dependency manifests first for better layer caching
COPY package.json ./

# Install dependencies
RUN npm install

# Copy application code
COPY . ./

# Expose the Vite dev server port
EXPOSE 5173

# Run the development server
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]
