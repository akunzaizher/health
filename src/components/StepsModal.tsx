import React, { useRef, useState } from 'react';
import {
  Activity,
  Camera,
  Check,
  CheckCircle2,
  Footprints,
  Link2,
  Loader2,
  MessageCircle,
  Play,
  Power,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { CountryCode, VisionApiSettings } from '../types/health';
import type { DailyExerciseRecommendation } from '../utils/exerciseRecommendation';
import {
  checkPedometerSupport,
  estimateStepCalories,
  estimateStepDistanceKm,
  getRecommendedDailySteps,
  type PedometerTelemetry,
} from '../services/pedometerService';
import {
  analyzeWeChatStepsScreenshot,
  compressImageToDataUrl,
  getActiveVisionModel,
  isModelVisionCapable,
} from '../services/visionService';
import { AppImeKeyboard } from './AppImeKeyboard';

interface StepsModalProps {
  isOpen: boolean;
  steps: number;
  sensorSteps: number;
  wechatSteps: number;
  stepsSource?: 'sensor' | 'wechat' | 'manual';
  stepsSyncedAt?: string;
  stepMergeMode: 'max' | 'replace';
  wechatAuthorized: boolean;
  wechatAuthUrl: string;
  targetSteps?: number;
  dynamicRec?: DailyExerciseRecommendation;
  countryCode: CountryCode;
  age: number;
  heightCm: number;
  weightKg: number;
  isTracking: boolean;
  trackingError: string | null;
  telemetry?: PedometerTelemetry | null;
  visionSettings: VisionApiSettings;
  onToggleTracking: () => void;
  onChangeMergeMode: (mode: 'max' | 'replace') => void;
  onUpdateWeChatSteps: (nextWeChatSteps: number, authorized?: boolean) => void;
  onUpdateWeChatAuthConfig: (url: string, authorized?: boolean) => void;
  onOpenSettings?: () => void;
  onClose: () => void;
}

interface WeChatMiniProgramWindow extends Window {
  __wxjs_environment?: string;
  wx?: {
    miniProgram?: {
      navigateTo?: (options: { url: string }) => void;
      postMessage?: (options: { data: Record<string, unknown> }) => void;
    };
  };
}

export const StepsModal: React.FC<StepsModalProps> = ({
  isOpen,
  steps,
  sensorSteps,
  wechatSteps,
  stepsSource,
  stepsSyncedAt,
  stepMergeMode,
  wechatAuthorized,
  wechatAuthUrl,
  targetSteps,
  dynamicRec,
  countryCode,
  age,
  heightCm,
  weightKg,
  isTracking,
  trackingError,
  telemetry,
  visionSettings,
  onToggleTracking,
  onChangeMergeMode,
  onUpdateWeChatSteps,
  onUpdateWeChatAuthConfig,
  onOpenSettings,
  onClose,
}) => {
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [authTip, setAuthTip] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showVisionUnsupported, setShowVisionUnsupported] = useState(false);
  const [showAuthConfig, setShowAuthConfig] = useState(false);
  const [draftAuthUrl, setDraftAuthUrl] = useState(wechatAuthUrl);
  const [urlImeOpen, setUrlImeOpen] = useState(false);
  const [isAnalyzingShot, setIsAnalyzingShot] = useState(false);
  const shotInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const rec = getRecommendedDailySteps(countryCode, age);
  const effectiveTarget = dynamicRec?.isActive
    ? dynamicRec.recommendedSteps
    : targetSteps && targetSteps >= 500
      ? targetSteps
      : rec.target;
  const pct = Math.min(100, Math.round((steps / Math.max(1, effectiveTarget)) * 100));
  const km = estimateStepDistanceKm(steps, heightCm);
  const kcal = estimateStepCalories(steps, weightKg);
  const supportState = checkPedometerSupport();
  const activeModel = getActiveVisionModel(visionSettings);
  const hasVisionKey = Boolean(activeModel?.apiKey.trim());
  const hasVisionSupport = isModelVisionCapable(activeModel);

  const sourceLabel =
    stepMergeMode === 'replace'
      ? '微信步数'
      : stepsSource === 'wechat'
        ? '微信步数'
        : stepsSource === 'sensor'
          ? '实时计步'
          : '';

  const handleWeChatAuthorize = () => {
    setAuthError(null);
    setAuthNotice(null);
    setAuthTip(null);

    const w = window as WeChatMiniProgramWindow;
    const isMiniProgram =
      w.__wxjs_environment === 'miniprogram' ||
      /miniProgram/i.test(navigator.userAgent);

    // 1. 若在微信小程序 WebView 内运行，直接唤起小程序微信运动授权页（wx.getWeRunData）
    if (isMiniProgram && w.wx?.miniProgram?.navigateTo) {
      const returnUrl = window.location.href.split('?')[0];
      w.wx.miniProgram.navigateTo({
        url: `/pages/werun-auth/index?redirect=${encodeURIComponent(returnUrl)}`,
      });
      setAuthTip('正在跳转微信小程序授权微信运动步数…');
      return;
    }

    // 2. 若已配置微信开放平台 / 小程序授权回调地址，直接跳转执行真实 OAuth2 授权
    const cleanEndpoint = wechatAuthUrl.trim();
    if (cleanEndpoint && /^https?:\/\//i.test(cleanEndpoint)) {
      const cleanReturnUrl = window.location.href.split('?')[0];
      const sep = cleanEndpoint.includes('?') ? '&' : '?';
      window.location.href = `${cleanEndpoint}${sep}redirect_uri=${encodeURIComponent(cleanReturnUrl)}`;
      return;
    }

    // 3. 普通手机浏览器环境无法绕过微信安全机制静默读取 WeRunData，诚实提示并提供授权配置入口
    setAuthNotice(
      '微信官方安全机制规定，微信运动步数（WeRunData）需在微信小程序 WebView 内授权，或通过已接入微信开放平台的授权回调接口获取。'
    );
    setShowAuthConfig(true);
  };

  const handleSaveAuthUrl = () => {
    const clean = draftAuthUrl.trim();
    if (clean && !/^https?:\/\//i.test(clean)) {
      setAuthError('授权接口地址须以 https:// 或 http:// 开头');
      return;
    }
    setAuthError(null);
    setUrlImeOpen(false);
    onUpdateWeChatAuthConfig(clean);
    setAuthTip(clean ? '已保存微信授权接口，点击上方按钮即可跳转授权' : '已清除授权接口配置');
    window.setTimeout(() => setAuthTip(null), 2600);
  };

  const handleRevokeWeChatAuth = () => {
    onUpdateWeChatAuthConfig(wechatAuthUrl, false);
    setAuthTip('已取消微信步数授权状态');
    window.setTimeout(() => setAuthTip(null), 2200);
  };

  const handleWeChatScreenshot = async (file: File) => {
    setAuthError(null);
    setShowVisionUnsupported(false);
    if (!hasVisionSupport) {
      setShowVisionUnsupported(true);
      return;
    }
    setIsAnalyzingShot(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      const res = await analyzeWeChatStepsScreenshot(dataUrl, visionSettings);
      onUpdateWeChatSteps(res.steps, true);
      setAuthNotice(null);
      setAuthTip(`已识别并更新微信步数 ${res.steps.toLocaleString()} 步`);
      window.setTimeout(() => setAuthTip(null), 2600);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '截图识别失败';
      if (msg === 'NO_VISION_SUPPORT') {
        setShowVisionUnsupported(true);
      } else {
        setAuthError(msg);
      }
    } finally {
      setIsAnalyzingShot(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 t-modal-backdrop flex items-end sm:items-center justify-center">
      <div className="w-full max-w-md max-h-[90dvh] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden t-modal-glass">
        {/* 顶栏 */}
        <div
          className="px-4 py-3 flex items-center justify-between shrink-0"
          style={{ borderBottom: '1px solid var(--t-border)' }}
        >
          <span className="text-sm font-bold flex items-center gap-1.5">
            <Footprints className="w-4 h-4" style={{ color: 'var(--t-protein)' }} />
            步数
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full t-card-muted active:scale-95 transition"
            aria-label="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
          {/* 今日步数总览（已删除运动推荐入口） */}
          <div className="t-card-muted p-3.5 space-y-2.5">
            <div className="flex items-baseline justify-between tabular-nums">
              <div className="flex items-baseline gap-1">
                <span className="text-3xl font-black leading-none">
                  {steps.toLocaleString()}
                </span>
                <span className="text-xs opacity-55">
                  / {effectiveTarget.toLocaleString()} 步
                </span>
              </div>
              <span className="text-xs font-bold t-pill-soft px-2 py-0.5 rounded-full">
                {pct}%
              </span>
            </div>

            <div className="h-1.5 rounded-full t-card overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${pct}%`, backgroundColor: 'var(--t-protein)' }}
              />
            </div>

            <div
              className="flex items-center justify-between gap-2 text-[11px] tabular-nums"
              style={{ color: 'var(--t-text-secondary)' }}
            >
              <span className="truncate">
                {km} km · {kcal} kcal
                {sourceLabel ? ` · ${sourceLabel}${stepsSyncedAt ? ` ${stepsSyncedAt}` : ''}` : ''}
              </span>
              <span className="shrink-0 opacity-75">
                {stepMergeMode === 'max' ? '最大值模式' : '微信覆盖'}
              </span>
            </div>
          </div>

          {/* 实时计步（仅在「最大值」模式下展示；切换「覆盖」时隐藏并停用） */}
          {stepMergeMode === 'max' && (
            <div className="t-card-muted px-3.5 py-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold flex items-center gap-1.5">
                    <Activity
                      className={`w-3.5 h-3.5 ${isTracking ? 'animate-pulse' : ''}`}
                      style={{ color: 'var(--t-protein)' }}
                    />
                    <span>实时计步</span>
                    {sensorSteps > 0 && (
                      <span className="text-[10px] font-semibold opacity-65 tabular-nums">
                        {sensorSteps.toLocaleString()} 步
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] opacity-60 mt-0.5 truncate">
                    {isTracking
                      ? (() => {
                          const gaitLabel =
                            telemetry?.activity === 'run'
                              ? `奔跑中 · ${telemetry.cadenceSpm} 步/分`
                              : telemetry?.activity === 'brisk_walk'
                                ? `快走中 · ${telemetry.cadenceSpm} 步/分`
                                : telemetry?.activity === 'walk'
                                  ? `步行中 · ${telemetry.cadenceSpm} 步/分`
                                  : telemetry?.activity === 'slow_walk'
                                    ? `慢走中 · ${telemetry.cadenceSpm} 步/分`
                                    : '静止待机 · 连续规律步态自动计步（防轻晃误触）';
                          return telemetry?.isOffline ? `${gaitLabel} · 离线模式` : gaitLabel;
                        })()
                      : supportState === 'needs_https'
                        ? '需在 HTTPS 网址下启用运动传感器'
                        : '人体运动学步态算法（支持离线运行）'}
                  </div>
                </div>

                {/* 单按钮切换：开启 <-> 关闭 */}
                <button
                  type="button"
                  onClick={onToggleTracking}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold shrink-0 inline-flex items-center gap-1 active:scale-95 transition ${
                    isTracking ? 't-pill-soft' : 't-btn-accent'
                  }`}
                >
                  {isTracking ? (
                    <>
                      <Power className="w-3.5 h-3.5" /> 关闭
                    </>
                  ) : (
                    <>
                      <Play className="w-3 h-3" /> 开启
                    </>
                  )}
                </button>
              </div>

              {trackingError && (
                <div className="text-[11px] leading-snug" style={{ color: 'var(--t-danger)' }}>
                  {trackingError}
                </div>
              )}
            </div>
          )}

          {/* 微信步数（最大值 / 覆盖 + 微信授权获取步数） */}
          <div className="t-card-muted p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold flex items-center gap-1.5">
                <MessageCircle className="w-3.5 h-3.5" style={{ color: '#07C160' }} />
                微信步数
              </span>
              <div className="flex gap-1 p-0.5 rounded-xl t-card text-[10px]">
                <button
                  type="button"
                  onClick={() => onChangeMergeMode('max')}
                  className={`px-2.5 py-0.5 rounded-lg font-bold transition ${
                    stepMergeMode === 'max' ? 't-btn-accent' : 'opacity-60'
                  }`}
                >
                  最大值
                </button>
                <button
                  type="button"
                  onClick={() => onChangeMergeMode('replace')}
                  className={`px-2.5 py-0.5 rounded-lg font-bold transition ${
                    stepMergeMode === 'replace' ? 't-btn-accent' : 'opacity-60'
                  }`}
                >
                  覆盖
                </button>
              </div>
            </div>

            <div className="text-[11px] leading-relaxed" style={{ color: 'var(--t-text-secondary)' }}>
              {stepMergeMode === 'max'
                ? `当前自动显示实时计步（${sensorSteps.toLocaleString()} 步）与微信步数（${wechatSteps.toLocaleString()} 步）的最大值。`
                : `已切换为覆盖模式：实时计步已隐藏并停用，仅显示微信步数（${wechatSteps.toLocaleString()} 步）。`}
            </div>

            {/* 微信授权状态栏 */}
            <div className="t-card rounded-2xl px-3 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {wechatAuthorized ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: '#07C160' }} />
                ) : (
                  <ShieldCheck className="w-4 h-4 shrink-0 opacity-55" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate">
                    {wechatAuthorized ? '已授权微信步数' : '尚未授权微信步数'}
                  </div>
                  <div className="text-[10px] opacity-60 tabular-nums truncate">
                    {wechatAuthorized
                      ? `微信步数 ${wechatSteps.toLocaleString()} 步`
                      : '授权后可同步微信运动当日步数'}
                  </div>
                </div>
              </div>
              {wechatAuthorized && (
                <button
                  type="button"
                  onClick={handleRevokeWeChatAuth}
                  className="text-[11px] font-semibold opacity-60 hover:opacity-100 shrink-0"
                >
                  取消授权
                </button>
              )}
            </div>

            {/* 微信授权主按钮 */}
            <button
              type="button"
              onClick={handleWeChatAuthorize}
              className="w-full py-2.5 rounded-2xl t-btn-accent text-xs font-bold flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
            >
              <MessageCircle className="w-4 h-4" />
              <span>{wechatAuthorized ? '重新授权并刷新微信步数' : '微信授权获取步数'}</span>
            </button>

            {/* 若已配置多模态视觉 API，可作为微信截图辅助读步 */}
            {hasVisionKey && (
              <>
                <input
                  ref={shotInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleWeChatScreenshot(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!hasVisionSupport) {
                      setShowVisionUnsupported(true);
                      return;
                    }
                    shotInputRef.current?.click();
                  }}
                  disabled={isAnalyzingShot}
                  className="w-full py-2 rounded-2xl t-card text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition disabled:opacity-50"
                >
                  {isAnalyzingShot ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Camera className="w-3.5 h-3.5" />
                  )}
                  <span>{isAnalyzingShot ? '正在识别微信运动截图…' : 'AI 识别微信运动截图获取步数'}</span>
                </button>
                {showVisionUnsupported && (
                  <div className="t-card rounded-2xl p-2.5 space-y-2 text-[11px]">
                    <div className="font-bold" style={{ color: 'var(--t-danger)' }}>
                      当前模型「{activeModel?.name}」暂不支持视觉识图
                    </div>
                    <div style={{ color: 'var(--t-text-secondary)' }}>
                      识别微信运动截图需要具备多模态识图能力的模型，请前往「多模态AI配置」更换。
                    </div>
                    {onOpenSettings && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenSettings();
                        }}
                        className="w-full py-1.5 rounded-xl t-btn-accent text-xs font-bold"
                      >
                        前往更换多模态模型
                      </button>
                    )}
                  </div>
                )}
              </>
            )}

            {/* 授权说明与可选微信回调接口配置 */}
            <div className="pt-1 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setShowAuthConfig((v) => !v);
                  if (showAuthConfig) setUrlImeOpen(false);
                }}
                className="text-[11px] font-semibold inline-flex items-center gap-1 opacity-70 hover:opacity-100"
              >
                <Link2 className="w-3 h-3" />
                <span>{showAuthConfig ? '收起微信授权接口配置' : '配置微信 OAuth / 小程序授权接口'}</span>
              </button>

              {authNotice && (
                <div
                  className="text-[11px] leading-relaxed p-2.5 rounded-xl t-card"
                  style={{ color: 'var(--t-text-secondary)' }}
                >
                  {authNotice}
                </div>
              )}

              {showAuthConfig && (
                <div className="t-card rounded-2xl p-2.5 space-y-2">
                  <div className="text-[10px] opacity-65 leading-relaxed">
                    填写您的微信运动 OAuth2 / 小程序解密服务地址，授权完成后回调至本页并附带{' '}
                    <code className="font-mono">?wechat_steps=步数&amp;wechat_auth=1</code> 即可自动更新。
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setUrlImeOpen(true)}
                      className="flex-1 min-w-0 t-input rounded-xl px-2.5 py-2 text-[11px] text-left truncate"
                      style={
                        urlImeOpen
                          ? {
                              borderColor: 'var(--t-accent)',
                              boxShadow:
                                '0 0 0 2px color-mix(in srgb, var(--t-accent) 20%, transparent)',
                            }
                          : undefined
                      }
                    >
                      {draftAuthUrl || (
                        <span className="opacity-45">点击填写 https://... 授权接口</span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveAuthUrl}
                      className="px-3 py-2 rounded-xl t-btn-accent text-[11px] font-bold shrink-0 active:scale-95 transition"
                    >
                      保存
                    </button>
                  </div>
                </div>
              )}
            </div>

            {authTip && (
              <div
                className="text-[11px] font-bold flex items-center gap-1"
                style={{ color: 'var(--t-protein)' }}
              >
                <Check className="w-3.5 h-3.5 shrink-0" /> {authTip}
              </div>
            )}
            {authError && (
              <div className="text-[11px]" style={{ color: 'var(--t-danger)' }}>
                {authError}
              </div>
            )}
          </div>
        </div>

        {/* 配置授权接口 URL 时使用应用内置键盘 */}
        <AppImeKeyboard
          isOpen={urlImeOpen}
          value={draftAuthUrl}
          onChange={setDraftAuthUrl}
          onClose={() => setUrlImeOpen(false)}
          onSubmit={handleSaveAuthUrl}
          submitLabel="保存"
          defaultMode="qwerty"
        />
      </div>
    </div>
  );
};
