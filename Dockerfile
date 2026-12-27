# 知屿行舟 · 云部署镜像
# 构建（仓库根目录）：docker build -t zhiyu .
# 运行：docker run -d -p 8080:8080 -v zhiyu-data:/data \
#        -e ZHIYU_ACCESS_PASSWORD='你的长口令' -e ZHIYU_ALLOWED_HOST='你的域名' \
#        [-e ZHIYU_MODEL=... -e ZHIYU_API_KEY=... -e ZHIYU_BASE_URL=...] zhiyu
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /src
COPY java/pom.xml java/pom.xml
COPY java/src java/src
RUN mvn -q -B -f java/pom.xml -DskipTests package

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /src/java/target/zhiyu.jar zhiyu.jar
# 静态前端不内嵌在 jar 里，按约定放在 jar 同级的 public/
COPY public public
ENV ZHIYU_BIND=0.0.0.0 \
    ZHIYU_DATA_DIR=/data \
    PORT=8080
# 投影/里程碑等按"本地日"落字段——容器默认 UTC 会把用户本地 00:00-07:59 的事件记成前一天
ENV TZ=Asia/Shanghai
VOLUME /data
EXPOSE 8080
CMD ["java", "-jar", "zhiyu.jar"]
