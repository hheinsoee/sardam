# Built by scripts/engines.mjs. GGML is the folder with the ggml source that belongs to whisper.cpp.
cmake_minimum_required(VERSION 3.14)
project(conformer-cli C CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_RUNTIME_OUTPUT_DIRECTORY ${CMAKE_BINARY_DIR}/bin)
add_subdirectory(${GGML} ggml)
add_executable(conformer-cli main.cpp)
target_link_libraries(conformer-cli PRIVATE ggml)
