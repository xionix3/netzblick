# Lokale KI für Netzblick: llama.cpp (MIT) plus ein kleiner eigener Kern.
#  - Android: libnetzblick_ki.so (JNI), CPU-Varianten werden zur Laufzeit gewählt
#  - Desktop: netzblick-ki (Programm, liest Anfragen als JSON-Zeilen, schreibt Text-Stücke zurück)
cmake_minimum_required(VERSION 3.22)
project(netzblick_ki C CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)
# Windows: Laufzeit fest einbinden, damit keine Visual-C++-Pakete nötig sind
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded")

set(KI_LLAMA_TAG "b12949" CACHE STRING "llama.cpp-Version")
# x86: avx2 (übliche Rechner seit 2013) oder compat (ältere/kleine CPUs)
set(KI_X86 "avx2" CACHE STRING "avx2 | compat")

# 32-Bit-Android: nur eine Platzhalter-Bibliothek, damit die App für diese Geräte im Play Store bleibt
if (ANDROID AND NOT (ANDROID_ABI STREQUAL "arm64-v8a" OR ANDROID_ABI STREQUAL "x86_64"))
  add_library(netzblick_abi SHARED abi_stub.c)
  return()
endif()

include(FetchContent)

macro(ki_set name value)
  set(${name} ${value} CACHE BOOL "" FORCE)
endmacro()

ki_set(LLAMA_BUILD_COMMON OFF)
ki_set(LLAMA_BUILD_TESTS OFF)
ki_set(LLAMA_BUILD_TOOLS OFF)
ki_set(LLAMA_BUILD_EXAMPLES OFF)
ki_set(LLAMA_BUILD_SERVER OFF)
ki_set(LLAMA_BUILD_APP OFF)
ki_set(LLAMA_OPENSSL OFF)
ki_set(LLAMA_CONNECT OFF)
ki_set(GGML_NATIVE OFF)
ki_set(GGML_OPENMP OFF)
ki_set(GGML_CPU_KLEIDIAI OFF)

if (ANDROID)
  # wie im Android-Beispiel von llama.cpp: alle CPU-Varianten als eigene Bibliotheken, Auswahl zur Laufzeit
  ki_set(BUILD_SHARED_LIBS ON)
  ki_set(GGML_BACKEND_DL ON)
  ki_set(GGML_CPU_ALL_VARIANTS ON)
  ki_set(GGML_LLAMAFILE OFF)
  ki_set(GGML_VULKAN OFF)
else()
  ki_set(BUILD_SHARED_LIBS OFF)
  ki_set(GGML_BACKEND_DL OFF)
  ki_set(GGML_BLAS OFF)
  if (CMAKE_SYSTEM_PROCESSOR MATCHES "x86_64|AMD64|amd64" OR CMAKE_OSX_ARCHITECTURES STREQUAL "x86_64")
    ki_set(GGML_METAL OFF)
    if (KI_X86 STREQUAL "compat")
      ki_set(GGML_SSE42 ON)
      ki_set(GGML_AVX OFF)
      ki_set(GGML_AVX2 OFF)
      ki_set(GGML_BMI2 OFF)
      ki_set(GGML_FMA OFF)
      ki_set(GGML_F16C OFF)
    else()
      ki_set(GGML_SSE42 ON)
      ki_set(GGML_AVX ON)
      ki_set(GGML_AVX2 ON)
      ki_set(GGML_BMI2 ON)
      ki_set(GGML_FMA ON)
      ki_set(GGML_F16C ON)
    endif()
    ki_set(GGML_AVX512 OFF)
    ki_set(GGML_AVX_VNNI OFF)
  endif()
endif()

# Quelle: KI_LLAMA_SRC (lokal) oder das Release-Archiv von GitHub
if (DEFINED ENV{KI_LLAMA_SRC})
  set(FETCHCONTENT_SOURCE_DIR_LLAMA "$ENV{KI_LLAMA_SRC}")
endif()
FetchContent_Declare(llama
  GIT_REPOSITORY https://github.com/ggml-org/llama.cpp.git
  GIT_TAG ${KI_LLAMA_TAG}
  GIT_SHALLOW TRUE)
FetchContent_MakeAvailable(llama)

add_library(ki_core STATIC ki_core.cpp)
target_link_libraries(ki_core PUBLIC llama ggml)

if (ANDROID)
  add_library(netzblick_ki SHARED ki_jni.cpp)
  target_link_libraries(netzblick_ki PRIVATE ki_core android log)
else()
  add_executable(netzblick-ki ki_runner.cpp)
  target_include_directories(netzblick-ki PRIVATE ${llama_SOURCE_DIR}/vendor)
  target_link_libraries(netzblick-ki PRIVATE ki_core)
  if (UNIX AND NOT APPLE)
    find_package(Threads REQUIRED)
    target_link_libraries(netzblick-ki PRIVATE Threads::Threads)
    # libstdc++ fest einbinden, damit das Programm auch auf älteren Distributionen läuft
    target_link_options(netzblick-ki PRIVATE -static-libstdc++ -static-libgcc)
  endif()
endif()
