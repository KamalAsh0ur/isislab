# Stage 1: Build the C++ Backend
FROM ubuntu:22.04 AS builder

ENV DEBIAN_FRONTEND=noninteractive

# Install build dependencies
RUN apt-get update && apt-get install -y \
    build-essential \
    cmake \
    git \
    libsqlite3-dev \
    libssl-dev \
    nlohmann-json3-dev \
    libspdlog-dev \
    pkg-config

WORKDIR /build

# Clone and install jwt-cpp (header-only, but CMake setup helps)
RUN git clone https://github.com/Thalhammer/jwt-cpp.git && \
    cd jwt-cpp && \
    mkdir build && cd build && \
    cmake .. && make install

# Copy source code
COPY CMakeLists.txt /app/
COPY include/ /app/include/
COPY src/ /app/src/
COPY config/ /app/config/

WORKDIR /app/build

# Build the ISIS Lab backend
RUN cmake -DCMAKE_BUILD_TYPE=Release .. && \
    make -j$(nproc)

# Stage 2: Runtime environment
FROM ubuntu:22.04

ENV DEBIAN_FRONTEND=noninteractive

# Install runtime dependencies
RUN apt-get update && apt-get install -y \
    libsqlite3-0 \
    libssl3 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /opt/isislab

# Copy built binary from builder stage
COPY --from=builder /app/build/isislab /opt/isislab/bin/isislab
COPY --from=builder /app/config /opt/isislab/config

# Create data directories
RUN mkdir -p /opt/isislab/data /opt/isislab/logs

# Set environment variables for data and config
ENV ISISLAB_DB_PATH=/opt/isislab/data/isislab.db
ENV ISISLAB_LOG_DIR=/opt/isislab/logs
ENV ISISLAB_PORT=8080

EXPOSE 8080

# Default command: run API server
ENTRYPOINT ["/opt/isislab/bin/isislab"]
CMD ["--api", "--api-port", "8080"]
