/**
 * Phase 3 跨端原生打包配置（Capacitor）
 * 如需生成原生 Android APK 或 iOS IPA，只需执行：
 *   npm i @capacitor/core @capacitor/cli
 *   npm run build
 *   npx cap add android && npx cap add ios
 *   npx cap sync
 */
const config = {
  appId: 'com.vitallite.health',
  appName: '轻衡健康',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  ios: {
    contentInset: 'always',
  },
};

export default config;
