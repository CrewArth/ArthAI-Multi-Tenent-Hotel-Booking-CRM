FROM node:22-bookworm-slim AS build
WORKDIR /app

ARG VITE_SA_API_BASE_URL
ENV VITE_SA_API_BASE_URL=$VITE_SA_API_BASE_URL

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

FROM nginx:1.27-alpine
COPY nginx.spa.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
