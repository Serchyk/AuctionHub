FROM golang:1.26-bookworm

RUN apt-get update && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

RUN go install github.com/air-verse/air@latest

COPY go.mod go.sum ./
RUN go mod download

COPY . .

RUN go build -o /bin/app .

EXPOSE 8080

# Run the compiled binary directly in the container so it receives SIGTERM/SIGINT
# as PID 1 and performs a graceful shutdown (closing WebSockets, stopping the
# ticker). For live reload during local development use `air`
# (installed in the image; config at .air.toml).
ENTRYPOINT ["/bin/app"]
