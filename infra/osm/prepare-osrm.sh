#!/usr/bin/env bash
# Downloads the free Philippines OpenStreetMap extract and prepares it for OSRM routing.
# Needs Docker and ~4 GB free RAM. Run from the repo root: bash infra/osm/prepare-osrm.sh
set -euo pipefail

DATA_DIR="$(cd "$(dirname "$0")" && pwd)/data"
PBF="philippines-latest.osm.pbf"
IMAGE="ghcr.io/project-osrm/osrm-backend:v5.27.1"

mkdir -p "$DATA_DIR"

# Git Bash on Windows rewrites "/opt/..." arguments into Windows paths; stop that,
# and give Docker a Windows-style path for the volume instead.
if command -v cygpath > /dev/null 2>&1; then
  export MSYS_NO_PATHCONV=1
  DATA_DIR="$(cygpath -w "$DATA_DIR")"
fi
if [ ! -f "$DATA_DIR/$PBF" ]; then
  echo "Downloading $PBF from Geofabrik..."
  curl -L -o "$DATA_DIR/$PBF" "https://download.geofabrik.de/asia/philippines/$PBF"
fi

docker run --rm -t -v "$DATA_DIR:/data" "$IMAGE" osrm-extract -p /opt/car.lua "/data/$PBF"
docker run --rm -t -v "$DATA_DIR:/data" "$IMAGE" osrm-partition /data/philippines-latest.osrm
docker run --rm -t -v "$DATA_DIR:/data" "$IMAGE" osrm-customize /data/philippines-latest.osrm

echo "Done. Start routing with: docker compose -f infra/docker-compose.yml --profile routing up -d"
