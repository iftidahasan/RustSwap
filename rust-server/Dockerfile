# CPU Build — Multi-stage minimal image
FROM rust:1.82-bookworm AS builder
WORKDIR /app

COPY Cargo.toml ./
RUN mkdir -p src && echo "fn main() {}" > src/main.rs && cargo build --release && rm -rf src

COPY src ./src
RUN cargo build --release

FROM debian:bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates libssl3 libgomp1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=builder /app/target/release/rustswap-server /usr/local/bin/rustswap-server
COPY config.example.toml /app/config.toml
RUN mkdir -p /app/models /app/public

ENV RUSTSWAP_CONFIG=/app/config.toml
ENV RUSTSWAP_EP=cpu
ENV RUST_LOG=rustswap_server=info,tower_http=info

EXPOSE 8080
CMD ["rustswap-server"]
