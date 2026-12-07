import type { CapacitorConfig } from '@capacitor/cli';

/**
 * 跨端原生打包配置（Capacitor Android / iOS）
 * - 已内置原生硬件后台计步插件（BackgroundPedometer）：
 *   - Android：Sensor.TYPE_STEP_COUNTER 硬件协处理器 + 健康前台服务 + 开机/跨日自恢复
 *   - iOS：CoreMotion CMPedometer 硬件协处理器（退到后台或彻底关闭应用后仍保存最近 7 天步数）
 * - 构建并同步原生工程：npm run cap:sync
 */
const config: CapacitorConfig = {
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
