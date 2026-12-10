FROM node:20-bookworm

WORKDIR /app

# 复制依赖声明文件
COPY package*.json ./

# 安装依赖（本项目使用 PostgreSQL / pg，无需编译 better-sqlite3）
RUN npm install

# 复制所有项目源文件
COPY . .

# 构建期占位数据库连接串（运行时由 docker run -e DATABASE_URL 覆盖）
ENV DATABASE_URL=postgresql://postgres:postgres@postgres:5432/app_db

# 编译 Next.js
RUN npm run build

# 安装 nginx + openssl，提供 HTTPS 反向代理
RUN apt-get update \
    && apt-get install -y --no-install-recommends nginx openssl \
    && rm -rf /var/lib/apt/lists/*

COPY docker/nginx.conf.template /etc/nginx/nginx.conf
COPY docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh \
    && mkdir -p /etc/nginx/ssl

# 设置生产环境环境变量
ENV NODE_ENV=production
ENV PORT=3000

# HTTP 80（跳转）与 HTTPS 443
EXPOSE 80 443

# 通过 entrypoint 动态生成证书并启动 Next.js + nginx
CMD ["/usr/local/bin/entrypoint.sh"]
