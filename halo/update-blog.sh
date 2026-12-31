#!/bin/sh
set -eu

compose() {
    docker compose --env-file halo/.env -f halo/compose.yaml "$@"
}

main() {
    cd "$(dirname "$0")/.."

    if [ "$(git symbolic-ref --quiet --short HEAD)" != release ]; then
        echo '请在 release 分支运行更新脚本。' >&2
        exit 1
    fi

    # These paths supply the Docker build context that the image uses.
    set -- Dockerfile .dockerignore package.json package-lock.json README.md \
        .vuepress blogs docs halo/announcement.mjs halo/content.mjs server
    if [ -n "$(git status --porcelain --untracked-files=all -- "$@")" ]; then
        echo '博客镜像源文件有本地改动，请先处理这些改动再更新。' >&2
        exit 1
    fi

    git pull --ff-only origin release

    source_tree=$(git ls-tree HEAD -- "$@")
    source_hash=$(printf '%s\n' "$source_tree" | git hash-object --stdin)
    container_id=$(compose ps -aq blog)
    image_hash=
    if [ -n "$container_id" ]; then
        image=$(docker container inspect --format '{{.Config.Image}}' "$container_id")
        image_hash=$(docker image inspect --format '{{ index .Config.Labels "cn.isaacyn.blog.source-hash" }}' "$image" 2>/dev/null) || image_hash=
    fi

    if [ "$image_hash" != "$source_hash" ]; then
        compose build --build-arg "BLOG_SOURCE_HASH=$source_hash" blog
    fi
    compose up -d --no-deps --no-build --wait blog
}

main "$@"
