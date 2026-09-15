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

# Build the OpenSylab backend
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

WORKDIR /opt/opensylab

# Copy built binary from builder stage
COPY --from=builder /app/build/OpenSylab /opt/opensylab/bin/OpenSylab
COPY --from=builder /app/config /opt/opensylab/config

# Create data directories
RUN mkdir -p /opt/opensylab/data /opt/opensylab/logs

# Set environment variables for data and config
ENV OPENSYLAB_DB_PATH=/opt/opensylab/data/opensylab.db
ENV OPENSYLAB_LOG_DIR=/opt/opensylab/logs
ENV OPENSYLAB_PORT=8443

# Expose backend API port
EXPOSE 8443

# Start backend
CMD ["/opt/opensylab/bin/OpenSylab", "-c", "/opt/opensylab/config/config.json"]
