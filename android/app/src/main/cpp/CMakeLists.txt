cmake_minimum_required(VERSION 3.22.1)
project("seed_tinyasr_jni")

add_library(tinyasr_prebuilt STATIC IMPORTED)
set_target_properties(tinyasr_prebuilt PROPERTIES
    IMPORTED_LOCATION ${CMAKE_CURRENT_SOURCE_DIR}/prebuilt/${ANDROID_ABI}/libtinyasr.a
)

add_library(seed_tinyasr_jni SHARED
    native-lib.cpp
)

target_include_directories(seed_tinyasr_jni PRIVATE
    ${CMAKE_CURRENT_SOURCE_DIR}/include
)

find_library(log-lib log)

target_link_libraries(seed_tinyasr_jni
    tinyasr_prebuilt
    ${log-lib}
    m
    dl
)
