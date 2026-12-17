#!/bin/sh
# Builds the game's Docker image and pushes it to the home registry as "latest".
#
#   ./deploy.sh
#
# Then on the homelab:
#   docker pull registry.cbf.nz/hollow-hill:latest
#   docker rm -f hollow-hill
#   docker run -d --name hollow-hill -p 8083:80 --restart unless-stopped registry.cbf.nz/hollow-hill:latest

set -eu  # stop at the first error

IMAGE="registry.cbf.nz/hollow-hill:latest"

# Run from the project folder, wherever the script is started from.
cd "$(dirname "$0")"

echo "Building $IMAGE ..."
docker build -t "$IMAGE" .

echo "Pushing $IMAGE ..."
docker push "$IMAGE"

echo "Done! Now pull and restart it on the homelab (see the top of this script)."
