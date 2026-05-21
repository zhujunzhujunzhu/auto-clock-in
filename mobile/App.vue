<template>
  <view class="app-root">
    <slot />
  </view>
</template>

<script setup lang="ts">
</script>

<style>
 .app-root {
  min-height: 100vh;
}

page {
  min-height: 100%;
  background: #f2f4f7;
  color: #1f2933;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  font-size: 28rpx;
}

view,
text,
input,
textarea,
button {
  box-sizing: border-box;
}

button {
  border-radius: 8rpx;
}

.page {
  min-height: 100vh;
  padding: 24rpx;
}

.surface {
  background: #ffffff;
  border: 1rpx solid #d8dee6;
  border-radius: 8rpx;
}
</style>
