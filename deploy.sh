#!/bin/sh
# Builds the game's Docker image and pushes it to your registry as "latest".
# Settings come from .env (copy .env.example to start).
#
#   ./deploy.sh
#
# Then on the server (with your registry in place of $REGISTRY):
#   docker pull $REGISTRY/hollow-hill:latest
#   docker rm -f hollow-hill
#   docker run -d --name hollow-hill -p 8083:80 --restart unless-stopped $REGISTRY/hollow-hill:latest

set -eu  # stop at the first error

# Run from the project folder, wherever the script is started from.
cd "$(dirname "$0")"

[ -f .env ] || { echo "No .env file: copy .env.example to .env and fill it in."; exit 1; }
set -a; . ./.env; set +a
: "${REGISTRY:?Set REGISTRY in .env}"
IMAGE="$REGISTRY/hollow-hill:latest"

echo "Building $IMAGE ..."
docker build --build-arg VITE_HOUSE_NAME="${VITE_HOUSE_NAME:-}" -t "$IMAGE" .

echo "Pushing $IMAGE ..."
docker push "$IMAGE"

echo "Done! Now pull and restart it on the server (see the top of this script)."
