#!/bin/sh
set -eu

cd "$(dirname "$0")"
umask 077
runtime="$(pwd -P)/.local"
mkdir -p "$runtime"

download() {
  file="$runtime/$1"
  if [ ! -f "$file" ]; then
    curl --fail --location --silent --show-error "$2" --output "$file.partial"
    printf '%s  %s\n' "$3" "$file.partial" | shasum -a 256 --check --status
    mv "$file.partial" "$file"
  fi
  printf '%s  %s\n' "$3" "$file" | shasum -a 256 --check --status
}

download halo-2.28.1.jar \
  https://github.com/halo-dev/halo/releases/download/v2.28.1/halo-2.28.1.jar \
  93130feea1fffc61f6a1e079ef70739203d33efefbc027e3f96dc0073cad4dc7
download theme-hao-1.7.4.zip \
  https://github.com/chengzhongxue/halo-theme-hao/releases/download/1.7.4/theme-hao-1.7.4.zip \
  91bfbfa5d263b0253f88fa5243723409aa4316422b9ff77f2d1ad1aa5970c819
download willow-mde-1.2.0.jar \
  https://github.com/guqing/willow-mde/releases/download/v1.2.0/willow-mde-1.2.0.jar \
  a9550a0981012d48fea5525eddf1c03341c25a4b9288ecb112e1a2526e2d6732
download redirects-0.3.0.jar \
  https://github.com/Leezj9671/halo-redirects/releases/download/v0.3.0/redirects-0.3.0.jar \
  43a3d8efd09084e3cff812292bfe73c8ef77cddd1118f531c76779cb6b44670a

if [ "${1:-}" = "--download-only" ]; then
  exit 0
fi

work="$runtime/instance"
port="${HALO_LOCAL_PORT:-8090}"
mkdir -p "$work"
java_bin=java
if [ -n "${JAVA_HOME:-}" ]; then
  java_bin="$JAVA_HOME/bin/java"
fi

exec "$java_bin" -Xms256m -Xmx768m -jar "$runtime/halo-2.28.1.jar" \
  --server.address=127.0.0.1 \
  "--server.port=$port" \
  "--halo.security.basic-auth.disabled=${HALO_LOCAL_DISABLE_BASIC_AUTH:-true}" \
  "--halo.work-dir=$work" \
  "--halo.external-url=http://127.0.0.1:$port" \
  "--halo.theme.initializer.location=file:$runtime/theme-hao-1.7.4.zip"
