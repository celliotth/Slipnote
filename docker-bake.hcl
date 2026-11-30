# Build multi-arch images for amd64, arm64 (Pi 4/5), and arm/v7 (Pi 3).
#   docker buildx bake
# Push example:
#   docker buildx bake --set *.output=type=registry

variable "REGISTRY" {
  default = "ghcr.io/your-org"
}

variable "TAG" {
  default = "latest"
}

group "default" {
  targets = ["app", "worker"]
}

target "app" {
  context = "."
  dockerfile = "Dockerfile"
  tags = ["${REGISTRY}/slipnote-app:${TAG}"]
  platforms = ["linux/amd64", "linux/arm64", "linux/arm/v7"]
}

target "worker" {
  context = "."
  dockerfile = "Dockerfile.worker"
  tags = ["${REGISTRY}/slipnote-worker:${TAG}"]
  platforms = ["linux/amd64", "linux/arm64", "linux/arm/v7"]
}